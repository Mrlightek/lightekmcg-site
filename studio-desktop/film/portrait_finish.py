"""Resolve small-scale skin detail on the animated mesh after CPU denoising."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import numpy as np
import OpenImageIO as oiio
from film.character_materials import write
from film.episode_cast import seed


def project(shot,vertices,width,height,t):
    cam=shot['camera3d']
    az,el=np.radians([cam['azimuth'],cam['elevation']])
    axis=np.array([np.sin(az)*np.cos(el),np.sin(el),np.cos(az)*np.cos(el)])
    t=t*t*(3-2*t)
    target=np.array([cam['target'+c] for c in 'XYZ'])
    location=target+cam['distance']*axis+t*np.array([cam.get('travel'+c,0) for c in 'XYZ'])
    z=location-target
    z/=np.linalg.norm(z)
    x=np.cross([0,1,0],z)
    x/=np.linalg.norm(x)
    relative=vertices-location
    depth=relative@(-z)
    xy=relative@np.stack([x,np.cross(x,z)],axis=1)
    pixels=xy*(shot['focal']*max(width,height)/36)/depth[:,None]+[width/2-.5,height/2-.5]
    return pixels,depth


def fragments(xy,z,triangles,width,height):
    """Bin projected triangles by bounding area, limiting temporary memory."""
    p=xy[triangles]
    lo=np.maximum(np.ceil(p.min(1)),[0,0]).astype(int)
    hi=np.minimum(np.floor(p.max(1)),[width-1,height-1]).astype(int)
    size=hi-lo+1
    area=size.prod(1)
    valid=(size.min(1)>0)&(z[triangles].min(1)>0)
    for power in range(0,24):
        cap=2**power
        ids=np.flatnonzero(valid&(area>cap/2)&(area<=cap))
        step=max(1,160000//cap)
        for start in range(0,len(ids),step):
            ix=ids[start:start+step]
            offsets=np.arange(area[ix].max())[None,:]
            x=lo[ix,0,None]+offsets%size[ix,0,None]
            y=lo[ix,1,None]+offsets//size[ix,0,None]
            a,b,c=p[ix].transpose(1,0,2)
            u=b-a
            v=c-a
            det=(u[:,0]*v[:,1]-u[:,1]*v[:,0])[:,None]
            dx=x-a[:,0,None]
            dy=y-a[:,1,None]
            with np.errstate(divide='ignore',invalid='ignore'):
                s=(dx*v[:,1,None]-dy*v[:,0,None])/det
                t=(dy*u[:,0,None]-dx*u[:,1,None])/det
                mask=(s>=0)&(t>=0)&(s+t<=1)&(offsets<area[ix,None])
            i,j=np.nonzero(mask)
            if not len(i):continue
            corners=triangles[ix[i]]
            weights=np.stack([1-s[i,j]-t[i,j],s[i,j],t[i,j]],1)/z[corners]
            inverse=weights.sum(1)
            yield y[i,j]*width+x[i,j],inverse,corners,weights/inverse[:,None]


def surface(shot,posed,part,w,h,t):
    rest=np.asarray(part['points'],np.float32)
    xy,z=project(shot,posed,w,h,t)
    tri=np.asarray(part['indices']).reshape(-1,3)
    tri=tri[rest[tri,2].max(1)>.055]
    nearest=np.zeros(w*h,np.float32)
    points=np.zeros((w*h,3),np.float32)
    for ids,depth,corners,weights in fragments(xy,z,tri,w,h):
        np.maximum.at(nearest,ids,depth)
        use=depth>=nearest[ids]-1.e-7
        points[ids[use]]=np.einsum('ij,ijk->ik',weights[use],rest[corners[use]])
    return points.reshape(h,w,3),nearest.reshape(h,w)


class Detail:
    def __init__(self,doc):
        actor=doc['stage3d']['objects'][0]
        self.part=next(p for p in actor['rig']['parts'] if p.get('name')=='Face, ears and neck')
        self.slot=actor['rig']['parts'].index(self.part)
        self.control=next(c for c in actor['realism']['components'] if c['component']=='SkinMaterial')
        self.shot=doc['shots'][0]
        self.age=actor['characterDesign']['age']
        self.relief=None
        self.casting=bool(doc.get("castDesign"))
        if doc.get('artistryFit'):
            from film.artistry_fit import Relief
            self.relief=Relief(doc)
        rng=np.random.default_rng(seed(actor['name']))
        self.noise=rng.standard_normal((512,512)).astype(np.float32)

        self.eyes=[(i,p) for i,p in enumerate(actor['rig']['parts']) if p.get('name','').startswith('Eye ')]
        self.eye=next(c for c in actor['realism']['components'] if c['component']=='Eye')

    def cornea(self,rgb,part,vertices,t,face_depth):
        # Resolve the original iris coordinates only on the visible eyeball.
        h,w=rgb.shape[:2]
        xy,z=project(self.shot,vertices,w,h,t)
        uv=np.asarray(part['uv'])
        tri=np.asarray(part['indices']).reshape(-1,3)
        center=(vertices.max(0)+vertices.min(0))*.5
        tri=tri[vertices[tri,2].mean(1)>center[2]+.003]
        for ids,inverse,corner,weight in fragments(xy,z,tri,w,h):
            u,v=(np.einsum('ij,ijk->ik',weight,uv[corner])-.5).T*30
            y,x=np.divmod(ids,w)
            pixels=rgb[y,x]
            r=np.hypot(u,v)
            theta=np.arctan2(v,u)
            R=self.eye['iris_radius']
            # Suppress the effect on skin, lid margins and specular reflections.
            red,green,blue=pixels.T
            exposed=(inverse>face_depth[y,x])&(red<green*1.48)&(blue<green*1.04)&(red<234)
            iris=(r<R+.28)&exposed&(green<124)&(blue<94)
            pupil=self.eye['pupil_diameter']/2
            fibers=sum(np.sin(theta*k+np.sin(r*2+offset)) for k,offset in [(41,.2),(73,.4),(114,2),(143,1)])
            texture=(fibers*4.2+np.sin(21*r)*1.8)*self.eye['iris_detail']
            limb=np.exp(-((r-R+.22)/self.eye['limbal_ring_width'])**2)
            shade=1-.34*limb-.16*np.clip((v+1)/5,0,1)
            if self.relief:
                iris=(r<R+.28)&(inverse>face_depth[y,x])&(red<204)
                shade*=.60
            elif self.casting:
                iris=(r<R+.28)&(inverse>face_depth[y,x])&(red<204)
                shade*=.46
                shade[r<pupil]*=.55
            pixels[iris]*=shade[iris,None]
            stromal=iris&(r>pupil)&(r<R-.2)
            pixels[stromal]+=texture[stromal,None]*[1,.81,.54]
            white=exposed&(r>R-.12)&(green>135)
            shade=1-.19*np.clip((r-R)/6,0,1)-.18*np.clip((v+1.5)/4,0,1)
            pixels[white]*=shade[white,None]
            rgb[y,x]=pixels

    def finish(self,frame,posed,t,eyes):
        h,w=frame.shape[:2]
        rest,face_depth=surface(self.shot,posed,self.part,w,h,t)
        rgb=frame[:,:,:3].astype(np.float32)
        mask=(rest[:,:,2]>.06)&(rgb[:,:,0]>rgb[:,:,1]*1.14)&(rgb[:,:,0]>34)
        rows,cols=np.nonzero(mask)
        # Interpolate in the undeformed head's millimetre coordinates.
        # No screen-space grain or animated random seed.
        for first in range(0,len(rows),200000):
            iy,ix=rows[first:first+200000],cols[first:first+200000]
            x,y,z=rest[iy,ix].T*1000
            ax=abs(x)
            pixels=rgb[iy,ix]
            def region(cx,cy,sx,sy):
                return np.exp(-((ax-cx)/sx)**2-((y-cy)/sy)**2)
            def noise(scale,phase=0):
                u=(x+.26*z)/scale+phase
                v=(y-.14*z)/scale+phase*2
                i=np.floor(u).astype(np.int32)
                j=np.floor(v).astype(np.int32)
                a=u-i
                b=v-j
                table=self.noise
                return ((1-a)*((1-b)*table[j%512,i%512]+b*table[(j+1)%512,i%512])+
                        a*((1-b)*table[j%512,(i+1)%512]+b*table[(j+1)%512,(i+1)%512]))
            c=self.control
            fine=noise(.19)
            mid=noise(.52,43)
            mottling=noise(1.3,81)
            broad=noise(3.9,22)
            cheek=region(45,697,22,25)
            orbit=region(30,self.relief.y*1000 if self.relief else 718,19,7)
            lip=region(0,659,22,8)
            # Local pigment and pore contrast are attenuated at the eyes,
            # mouth, and as the projected sampling density decreases.
            weight=np.clip((z-66)/42,0,1)*(1-.93*orbit)*(1-.8*lip)
            weight*=np.clip((pixels[:,0]-pixels[:,1]-10)/24,0,1)
            resolution=min(1,max(h,w)/3100)
            relief=(fine*resolution*13+mid*5)*c['micro_normal_strength']
            flecks=np.clip((mid+.48*mottling-1.35)*1.7,0,1)
            marks=np.clip((mottling+.38*broad-1.45)*1.8,0,1)
            pigment=(flecks*32+marks*35)*c['age_spots']*(.45+cheek)
            pigment+=np.maximum(0,-fine-.69)**2*4*resolution
            delta=relief+mottling*2.6+broad*2.4-pigment
            if self.relief:
                delta+=self.relief.apply(x,y,z,self.age)
                pixels+=weight[:,None]*[1,5,0]
                seam=self.relief.mouth
                lips=region(0,seam,23,7)*np.clip((z-146)/23,0,1)
                pixels+=lips[:,None]*[-10,-12,4]
            pixels+=weight[:,None]*(delta[:,None]*[1,.89,.79]+broad[:,None]*[1,-.25,-.55])
            rgb[iy,ix]=pixels
        for (_,part),vertices in zip(self.eyes,eyes):
            self.cornea(rgb,part,vertices,t,face_depth)
        return np.clip(rgb+.5,0,255).astype(np.uint8)


def resolve(doc,source,out,frames):
    detail=Detail(doc)
    with np.load(source/'cycles-poses.npz',allow_pickle=False) as data:
        poses=data['rig-0-'+str(detail.slot)]
        eyes=[data['rig-0-'+str(i)] for i,_ in detail.eyes]
    if len(poses)!=frames:raise ValueError('Missing portrait poses.')
    out.mkdir(exist_ok=True)
    for i,vertices in enumerate(poses):
        name='frame-%04d.png'%i
        image=oiio.ImageBuf(str(source/name)).get_pixels(oiio.UINT8)
        result=detail.finish(image,vertices,i/max(1,frames-1),[p[i] for p in eyes])
        write(oiio,out/name,result)


def finish(source,out,receipt):
    """Always start from denoised plates. Never accumulate the detail layer."""
    still=json.loads((source/'portrait.ltkstudio').read_text())
    scene=json.loads((source/'take.ltkstudio').read_text())
    frames=receipt['performance']['frames']
    if frames!=round(scene['duration']*24) or receipt['performance']['fps']!=24:
        raise ValueError('Regenerate the performance at 24 fps before resolving detail.')
    if source!=out:
        for name in ('portrait.ltkstudio','take.ltkstudio','mix.wav'):
            shutil.copyfile(source/name,out/name)
    folder=out/'resolved'
    resolve(still,source/'still',folder,1)
    (folder/'frame-0000.png').replace(out/'portrait.png')
    resolve(scene,source,folder,frames)
    shutil.copyfile(folder/('frame-%04d.png'%(frames//2)),out/'preview.png')
    encode_performance(out)
    from film.lpi_media import inspect_media
    receipt['deliveryEvidence']=dict(still=inspect_media(out/'portrait.png',1,2160,3840,False),
                                     performance=inspect_media(out/'master.mp4',frames,1920,1080,True))
    hashes=[hashlib.sha256((folder/('frame-%04d.png'%i)).read_bytes()).hexdigest() for i in range(frames)]
    if len(set(hashes))<2:raise ValueError('Frozen portrait performance.')
    receipt['surfaceDetail']=dict(version=1,space='rest mesh',frames=frames,occlusion='eyelid depth',frameHashes=hashes)
    return receipt


def encode_performance(out):
    # Convert resolved full-range sRGB plates to limited-range BT.709 for SDR.
    subprocess.run(['ffmpeg','-v','error','-y','-framerate','24','-i',str(out/'resolved'/'frame-%04d.png'),
        '-i',str(out/'mix.wav'),'-vf',
        'scale=out_color_matrix=bt709:out_range=tv,format=yuv444p,colorspace=ispace=bt709:iprimaries=bt709:itrc=iec61966-2-1:irange=tv:all=bt709:range=tv:format=yuv420p',
        '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-color_range','tv',
        '-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2',
        '-movflags','+faststart',str(out/'master.mp4')],check=True,timeout=600)


def recover(source,out):
    """Resume a revision-pinned portrait in a new job. Leave the failed job intact."""
    from film.cycles_runtime import render
    from film_binding import validate
    doc=json.loads((source/'take.ltkstudio').read_text())
    still=json.loads((source/'portrait.ltkstudio').read_text())
    for d in (doc,still):
        validate(d)
    if doc['stage3d']!=still['stage3d'] or doc['deliveryFrame']!='landscape':
        raise ValueError('Mismatched portrait and performance.')
    # A portrait can be reused only after the complete original plate decodes.
    plate=oiio.ImageBuf(str(source/'still'/'frame-0000.png')).get_pixels(oiio.UINT8)
    if plate is None or plate.shape[:2]!=(3840,2160):raise ValueError('Incomplete portrait plate.')
    del plate
    for name in ('portrait.ltkstudio','take.ltkstudio','mix.wav'):
        shutil.copyfile(source/name,out/name)
    (out/'still').mkdir()
    for name in ('frame-0000.png','cycles-poses.npz','cycles-scene.json'):
        shutil.copyfile(source/'still'/name,out/'still'/name)
    prior=json.loads((source/'still'/'cycles-scene.json').read_text())
    portrait=dict(width=prior['width'],height=prior['height'],samples=prior['spp'],
                  renderer=prior['scene']['renderer'],frames=1,reused=True)
    clip=render(doc,out,1920,1080,4,'clip',publish=False,resume_from=source)
    receipt=dict(title=doc['title'],sourceJob=source.name,portrait=portrait,performance=clip,
                 handoff=doc['lbi']['pack']['id'],voice=doc['lmmiTakes']['dialogue']['provider'])
    return finish(out,out,receipt)


def restore_frames(source,out,payload,arrays):
    """Require identical scene, poses, maps and camera. Skip corrupt frames."""
    old=json.loads((source/'cycles-scene.json').read_text())
    old.pop('restored',None)
    def normalized(data,folder):
        return json.dumps(data,sort_keys=True).replace(str(folder.resolve())+'/', './')
    if normalized(old,source)!=normalized(payload,out):
        raise ValueError('Render settings changed. Start a new portrait.')
    with np.load(source/'cycles-poses.npz',allow_pickle=False) as poses:
        if set(poses.files)!=set(arrays) or any(not np.array_equal(poses[k],a) for k,a in arrays.items()):
            raise ValueError('The rig has changed. Start a new portrait.')
    for new in out.iterdir():
        if new.name.startswith('rig-') or new.name in {Path(p).name for p in payload['assets'].values()}:
            if (source/new.name).read_bytes()!=new.read_bytes():raise ValueError('Changed render asset.')
    if payload.get('scene',{}).get('renderer')=='cycles':
        return restore_standalone(source,out,payload)
    restored=[]
    for i in range(payload['frames']):
        path=source/('linear-%04d.exr'%i)
        if not path.is_file():continue
        try:
            plate=oiio.ImageBuf(str(path))
            if not plate.init_spec(str(path),0,0):
                plate.geterror()
                continue
            spec=plate.spec()
            if (spec.width,spec.height)!=(payload['width'],payload['height']) or spec.nchannels not in (3,4):
                continue
            a=plate.get_pixels(oiio.FLOAT)
            if plate.has_error:
                plate.geterror()
                continue
            if a is None or not np.isfinite(a).all():continue
        except (RuntimeError,ValueError):continue
        shutil.copyfile(path,out/path.name)
        if i==payload['frames']//2:shutil.copyfile(path,out/'master.exr')
        restored.append(i)
    print(json.dumps(dict(restored=restored)),flush=True)
    return restored


def restore_standalone(source,out,payload):
    """Recover only completed, decoded plates with their recorded byte digests."""
    manifest=source/'cycles-frames.json'
    if not manifest.is_file():return {}
    try: known=json.loads(manifest.read_text())
    except (OSError,ValueError):return {}
    if not isinstance(known,dict):return {}
    restored={}
    for i in range(payload['frames']):
        path=source/('frame-%04d.png'%i)
        if not path.is_file() or known.get(str(i))!=hashlib.sha256(path.read_bytes()).hexdigest():continue
        plate=oiio.ImageBuf(str(path))
        try:
            pixels=plate.get_pixels(oiio.UINT8)
            if pixels is None or plate.has_error or pixels.shape!=(payload['height'],payload['width'],3):continue
        except (RuntimeError,ValueError):continue
        if i==payload['frames']//2:
            # Keep the actual matching linear master as well as its display plate.
            master=source/'master.exr'
            if not master.is_file() or known.get('master')!=hashlib.sha256(master.read_bytes()).hexdigest():continue
            linear=oiio.ImageBuf(str(master)).get_pixels(oiio.FLOAT)
            if linear is None or linear.shape[:2]!=pixels.shape[:2] or not np.isfinite(linear).all():continue
            shutil.copyfile(master,out/'master.exr')
            restored['master']=known['master']
            shutil.copyfile(path,out/'preview.png')
        shutil.copyfile(path,out/path.name)
        restored[str(i)]=known[str(i)]
    return restored
