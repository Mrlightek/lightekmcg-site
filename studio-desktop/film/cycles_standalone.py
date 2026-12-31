"""Cycles CPU XML bridge. Only produces XML from trusted, validated LOM objects.

No Blender import or subprocess. The separate pinned Cycles build includes the
reviewed Lightek XML VDB reader. XML files are job artifacts, not user programs.
"""
import hashlib, json, math, os, re, subprocess, shutil
from pathlib import Path
from xml.etree import ElementTree as ET
import numpy as np

def binary():
    p=Path(os.environ.get('LIGHTEK_CYCLES_BINARY',str(Path.home()/'.lightek-studio/film-runtime/cycles/cycles'))).expanduser()
    if not p.is_file() or not os.access(p,os.X_OK):
        raise RuntimeError('Standalone Cycles executable missing. Build with film/install-cycles.sh.')
    return str(p.resolve())

def inventory():
    try:
        p=binary();r=subprocess.run([p,'--version'],capture_output=True,text=True,timeout=10,check=True)
        version=r.stdout.strip()
        if not re.fullmatch(r'\d+\.\d+(?:\.\d+)?(?:[ .+_-][A-Za-z0-9 .+_-]+)?',version):raise RuntimeError('Not a standalone Cycles version response.')
        return {'status':'available','version':version.splitlines()[0],'provider':'standalone Cycles executable'}
    except (OSError,RuntimeError,subprocess.SubprocessError) as e:return {'status':'unavailable','reason':str(e)}

def vals(v):return ' '.join(f'{float(x):.8g}' for x in np.asarray(v).ravel())
def node(parent,tag,**kw):
    return ET.SubElement(parent,tag,{k:str(v) for k,v in kw.items()})
def connect(p,a,b):node(p,'connect',**{'from':a,'to':b})
def normalized(v):
    a=np.array(v,dtype=float);length=np.linalg.norm(a)
    if length<1e-9:raise ValueError('Degenerate camera or light direction.')
    return a/length

def transform(parent,m):return node(parent,'transform',matrix=vals(m.T))
def pose(origin,target):
    f=normalized(np.array(target)-origin);right=normalized(np.cross([0,1,0],f));up=np.cross(f,right)
    m=np.eye(4);m[:3,:3]=np.column_stack([right,up,f]);m[:3,3]=origin;return m

def mesh(parent,name,verts,indices,uv=None,smooth=True):
    state=node(parent,'state',shader=name,interpolation='smooth' if smooth else 'flat')
    idx=np.asarray(indices,dtype=int).reshape(-1,3)
    kw={'P':vals(verts),'verts':' '.join(map(str,idx.ravel())),'nverts':' '.join(['3']*len(idx))}
    if uv is not None:kw['UV']=vals(np.asarray(uv)[idx.ravel()])
    node(state,'mesh',**kw)

def write_light(root,light):
    name='light-'+light['id'];a=node(root,'shader',name=name);node(a,'emission',name='em',color='1 1 1',strength=1)
    connect(a,'em emission','output surface')
    matrix=pose(np.array(light['position']),np.array(light['target']))
    matrix[:3,2]*=-1
    l=node(root,'state',shader=name)
    # Studio lighting fixtures illuminate the scene, not the camera plate.
    # Cycles' native use_camera socket excludes primary rays while keeping
    # reflected, diffuse and volume illumination enabled.
    return node(l,'light',light_type='area',tfm=vals(matrix[:3].ravel()),size=light['size'],sizeu=1,sizev=1,strength=vals(np.array(light['color'])*light['power']*4),use_mis='true',use_camera='false')

def write_scene(payload,poses,frame,path):
    p=payload;s=p['scene'];assets=p['assets'];root=ET.Element('cycles');n=p['frames'];duration=p['duration']
    t=frame/max(1,n-1) if p['mode']=='clip' else .5
    sh=p['shot'];c=s['filmCamera'];origin=np.array(c['start']);end=np.array(c['end']);target=np.array(c['target']);aperture=c['fstop']
    if sh.get('camera3d'):
        sc=sh['camera3d'];a,e=map(math.radians,[sc['azimuth'],sc['elevation']]);target=np.array([sc['targetX'],sc['targetY'],sc['targetZ']])
        origin=target+sc['distance']*np.array([math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e)])
        end=origin+np.array([sc.get('travelX',0),sc.get('travelY',0),sc.get('travelZ',0)]);aperture=sc.get('aperture',5.6)
    pos=origin+(end-origin)*(t*t*(3-2*t));focal=sh['focal']
    # Cycles XML looks along +Z and uses the shorter sensor dimension for FOV.
    # Preserve Studio's screen right and horizontal 36 mm sensor fit.
    camera=pose(pos,target)
    camera[:3,0]*=-1
    sensor=36*min(1,p['height']/p['width'])
    cam=transform(root,camera);node(cam,'camera',width=p['width'],height=p['height'],camera_type='perspective',fov=2*math.atan(sensor/(2*focal)),focaldistance=np.linalg.norm(target-pos),aperturesize=focal/1000/(2*aperture))
    node(root,'integrator',max_bounce=8,volume_bounce=4,use_adaptive_sampling='false')
    env=node(root,'background')
    node(env,'environment_texture',name='sky',filename=Path(assets[s['filmEnvironment']['asset']]).name,colorspace='raw',**{'tex_mapping.type':'vector','tex_mapping.rotation':vals([math.pi/2,0,math.radians(s['filmEnvironment']['rotation'])])})
    node(env,'background',name='bg',strength=s['filmEnvironment']['strength'])
    connect(env,'sky color','bg color');connect(env,'bg background','output surface')
    def material(name,m):
        a=node(root,'shader',name=name)
        params=dict(name='surface',base_color=vals(m['color']),roughness=m['roughness'],metallic=m.get('metalness',0))
        if m.get('subsurface'):params.update(subsurface_weight=m['subsurface'],subsurface_scale=.014,subsurface_radius='1 .45 .24')
        if 'openPBR' in m:
            op=m['openPBR']
            params.update(ior=op['specular_ior'],coat_weight=op['coat_weight'],coat_roughness=op['coat_roughness'],
                          sheen_weight=op['fuzz_weight'],transmission_weight=op['transmission_weight'])
        if m.get('photoPigment'):params.update(ior=1.18)
        if m.get('renderFiber'):params.update(ior=m['fiberIOR'],anisotropic=m['fiberAnisotropy'],anisotropic_rotation=.25)
        if m.get('optics')=='cornea/1':
            params.update(ior=1.376,transmission_weight=1.0,roughness=.027)
            # The photographed eye already contains a specular reflection.
            if m.get("photoLens"):params.update(alpha=.12,roughness=.006)
        if m.get('optics')=='enamel/1':
            params.update(ior=1.62,subsurface_weight=.22,subsurface_scale=.0008,coat_weight=.19,coat_roughness=.16)
        if m.get('skin'):
            skin=m['skin']
            params.update(ior=skin['spec_ior'],roughness=skin['roughness'],coat_weight=skin['coat_weight'],subsurface_weight=skin['sss_weight'],subsurface_scale=.001*skin['sss_scale'],subsurface_radius=vals(skin['sss_radius']))
        if m.get('eye'):
            eye=m['eye']
            params.update(ior=eye['cornea_ior'],coat_weight=eye['wetness']*.34)
            if 'specular_level' in eye:params['specular_ior_level']=eye['specular_level']
        if m.get('skinMaps'):params.update(subsurface_scale=.00032)
        node(a,'principled_bsdf',**params)
        if m.get('image') or m.get('texture'):
            # The UV coordinates remain the canonical material UVs. No external image processing.
            node(a,'image_texture',name='tex',filename=Path(m.get('image') or assets[m['texture']]).name,colorspace='raw' if m.get('linear') else 'sRGB')
            node(a,'texture_coordinate',name='coords');connect(a,'coords UV','tex vector');connect(a,'tex color','surface base_color')
            if m.get('alpha') or m.get('cutout'):connect(a,'tex alpha','surface alpha')
        for key,socket,imgname in [('normalImage','normal','normal_tex'),('roughImage','roughness','rough_tex'),('metalImage','metallic','metal_tex')]:
            if m.get(key):
                if a.find("./texture_coordinate[@name='coords']") is None:node(a,'texture_coordinate',name='coords')
                node(a,'image_texture',name=imgname,filename=Path(m[key]).name,colorspace='raw');connect(a,'coords UV',imgname+' vector')
                if key=='normalImage':
                    node(a,'normal_map',name='normalmap',strength=1.0);connect(a,imgname+' color','normalmap color');connect(a,'normalmap normal','surface normal')
                else:connect(a,imgname+' color','surface '+socket)
        if m.get('skinMaps'):
            prior='surface BSDF'
            for layer,scale,radii,weight in [('dermis',.0019,'1 .42 .24',.31),('hypodermis',.0045,'1 .71 .39',.067)]:
                tex=layer+'_map'
                node(a,'image_texture',name=tex,filename=Path(m['skinMaps'][layer]).name,colorspace='raw')
                connect(a,'coords UV',tex+' vector')
                node(a,'principled_bsdf',name=layer,roughness=.76,subsurface_weight=1,subsurface_scale=scale,subsurface_radius=radii)
                connect(a,tex+' color',layer+' base_color')
                connect(a,'tex alpha',layer+' alpha')
                mix=layer+'_mix'
                node(a,'mix_closure',name=mix,fac=weight)
                connect(a,prior,mix+' closure1')
                connect(a,layer+' BSDF',mix+' closure2')
                prior=mix+' closure'
            connect(a,prior,'output surface')
        elif m.get('layeredSkin') and (m.get('texture') or m.get('image')):
            node(a,'principled_bsdf',name='dermis',roughness=.68,subsurface_weight=1,subsurface_scale=.0032,subsurface_radius='1 .41 .19')
            connect(a,'tex color','dermis base_color')
            if m.get('alpha') or m.get('cutout'):connect(a,'tex alpha','dermis alpha')
            node(a,'mix_closure',name='layers',fac=.24)
            connect(a,'surface BSDF','layers closure1')
            connect(a,'dermis BSDF','layers closure2')
            connect(a,'layers closure','output surface')
        else:connect(a,'surface BSDF','output surface')
    from film.hair_render import frame_vertices,renderer_uv
    for part in p['parts']:
        name=part['id'];material(name,part['material']);mesh(root,name,frame_vertices(part,poses,frame),part['indices'],renderer_uv(part))
    mats={m['id']:m for m in s['filmMaterials']}
    for m in mats.values():material('set-'+m['id'],m)
    cube=np.array([[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],float)
    quads=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for o in s['filmObjects']:
        name='set-'+o['material'];a,b,c=map(math.radians,o['rotation'])
        rx=np.array([[1,0,0],[0,math.cos(a),-math.sin(a)],[0,math.sin(a),math.cos(a)]])
        ry=np.array([[math.cos(b),0,math.sin(b)],[0,1,0],[-math.sin(b),0,math.cos(b)]])
        rz=np.array([[math.cos(c),-math.sin(c),0],[math.sin(c),math.cos(c),0],[0,0,1]])
        if o['shape']=='cube':v=cube;faces=quads
        else:v=cube[:4].copy();v[:,2]=0;faces=[(0,1,2,3)]
        # Preserve independent face UVs, including the requested texture repeat.
        verts=[];uv=[];indices=[];repeat=mats[o['material']].get('repeat',1)
        for face in faces:
            offset=len(verts);verts.extend(v[list(face)]);uv.extend([[0,0],[repeat,0],[repeat,repeat],[0,repeat]]);indices.extend([offset,offset+1,offset+2,offset,offset+2,offset+3])
        verts=(rz@ry@rx@(np.array(verts)*np.array(o['size'])/2).T).T+o['position']
        mesh(root,name,verts,indices,uv,smooth=False)
    for light in s['filmLights']:
        write_light(root,light)
    at=s.get('filmAtmosphere')
    if at and at['density']>0:
        a=node(root,'shader',name='atmosphere');node(a,'principled_volume',name='fog',density=at['density'],color=vals(at['color']),anisotropy=at.get('anisotropy',0),density_attribute='density' if p.get('vdb') else '')
        connect(a,'fog volume','output volume')
        if p.get('vdb'):
            m=np.eye(4);m[:3,:3]=np.diag(np.array(at['size'])/(at['field']['resolution']-1));m[:3,3]=np.array(at['center'])-np.array(at['size'])/2
            state=node(transform(root,m),'state',shader='atmosphere')
            node(state,'lightek_volume',filename=Path(p['vdb']).name)
        else:
            verts=cube*np.array(at['size'])/2+at['center'];idx=[x for f in quads for x in (f[0],f[1],f[2],f[0],f[2],f[3])]
            mesh(root,'atmosphere',verts,idx,smooth=False)
    ET.ElementTree(root).write(path,encoding='utf-8',xml_declaration=True)

def render(payload,out,*,core=False):
    import OpenImageIO as oiio
    from film.native_worker import denoiser
    from film import native_worker
    poses=np.load(out/'cycles-poses.npz',allow_pickle=False);dn=denoiser(np)
    if payload.get('portrait') and not dn:
        poses.close();raise RuntimeError('OIDN is required for portrait delivery.')
    completed=dict(payload.get('restored') or {}) if isinstance(payload.get('restored'),dict) else {}
    manifest=out/'cycles-frames.json'
    def checkpoint():
        pending=manifest.with_suffix('.pending')
        pending.write_text(json.dumps(completed,sort_keys=True));pending.replace(manifest)
    checkpoint()
    try:
        for i in range(payload['frames']):
            if str(i) in completed:
                print(f'{{"frame":{i+1},"frames":{payload["frames"]},"restored":true}}',flush=True)
                continue
            xml=out/'cycles-frame.xml';write_scene(payload,poses,i,xml);exr=out/'cycles-frame.exr'
            if exr.exists():exr.unlink()
            log=out/'cycles-engine.log'
            # Use the native process in headless CPU mode. Treat upstream XML
            # parser diagnostics as errors rather than accepting a broken shader.
            timeout=min(2400,max(300,math.ceil(payload['width']*payload['height']*payload['spp']/100000)))
            with log.open('ab') as f:
                offset=f.tell()
                try:
                    if core:
                        from film.cycles_runtime import core_binary
                        command=[core_binary(),str(xml.resolve()),str(exr.resolve()),str(payload['width']),str(payload['height']),str(payload['spp']),str(min(6,os.cpu_count() or 1))]
                    else:
                        command=[binary(),'--background','--device','CPU','--threads',str(min(6,os.cpu_count() or 1)),'--width',str(payload['width']),'--height',str(payload['height']),'--samples',str(payload['spp']),'--output',str(exr.resolve()),str(xml.resolve())]
                    run=subprocess.run(command,stdout=f,stderr=f,timeout=timeout)
                except subprocess.TimeoutExpired as exc:
                    raise RuntimeError('Standalone Cycles frame timed out; see cycles-engine.log.') from exc
            with log.open('rb') as f:
                f.seek(offset);diagnostics=f.read().decode(errors='replace')
            if run.returncode or not exr.is_file():raise RuntimeError('Standalone Cycles failed; see cycles-engine.log.')
            invalid=next((line for line in diagnostics.splitlines() if re.search(r'Unknown (?:input|output|shader|node|object)|Invalid from or to value|read error:|Node type .* is not a shader node',line)),None)
            if invalid:raise RuntimeError('Standalone Cycles rejected the scene: '+invalid[:300])
            linear=oiio.ImageBuf(str(exr)).get_pixels(oiio.FLOAT)[:,:,:3]
            if linear.shape!=(payload['height'],payload['width'],3) or not np.isfinite(linear).all():raise RuntimeError('Cycles produced invalid radiance.')
            if dn:linear=dn[0](linear)
            if i==payload['frames']//2:
                shutil.copyfile(exr,out/'master.exr')
                completed['master']=hashlib.sha256(exr.read_bytes()).hexdigest()
            work=np.maximum(linear,0)*2**payload['scene']['filmGrade']['exposure'];work=work/(1+work);work=np.where(work<.0031308,12.92*work,1.055*work**(1/2.4)-.055)
            encoded=np.clip(work*255+.5,0,255).astype('uint8')
            f=out/f'frame-{i:04d}.png';pending=f.with_name(f.stem+'.pending.png');img=oiio.ImageOutput.create(str(pending))
            if not img.open(str(pending),oiio.ImageSpec(payload['width'],payload['height'],3,oiio.UINT8)) or not img.write_image(np.ascontiguousarray(encoded)):raise RuntimeError('Cycles frame write failed.')
            if not img.close():raise RuntimeError('Cycles frame close failed.')
            pending.replace(f)
            if i==payload['frames']//2:shutil.copyfile(f,out/'preview.png')
            completed[str(i)]=hashlib.sha256(f.read_bytes()).hexdigest();checkpoint()
            print(f'{{"frame":{i+1},"frames":{payload["frames"]}}}',flush=True)
    finally:
        if dn:dn[1]()
        poses.close()
    return "OIDN" if dn else None
