"""Editable portrait and performance from an LMMI art direction brief."""
from pathlib import Path
import base64
import json
import subprocess
import wave
import numpy as np
from film.production3d import build_set, build_shot, surface, native_worker, RATE
from film.character_surface import png_map
from film_scene import validate
import film_binding

def compose(brief, out, take, renderer="cycles"):
    name=brief['name']
    scene=dict(heading='INT. VERANDA - NIGHT',recipe='interior',actions=[name+' smiles'],
               designs={name:brief['design']})
    frames,pcm,lines=dialogue(take,out)
    with wave.open(str(out/'mix.wav'),'wb') as fp:
        fp.setparams((1,2,RATE,0,'NONE',''))
        fp.writeframes(pcm)
    film,_=build_set(scene,renderer,out,None,bench=False)
    doc=build_shot(scene,[name],[name],0,frames,lines,surface(procedural=True),film,True)
    obj=doc['stage3d']['objects'][0]
    # Fit lips to the same phone boundaries as the recorded PCM.
    exp=obj['filmExpressions']
    for shape,phones,amount in [('mouth-compression',{'m','b','p'},.48),
                                ('mouth-pursing',{'w','uw','ow','ao','sh'},.45),
                                ('mouth-elevation',{'iy','ih','eh','s'},.16)]:
        keys=[dict(time=0,value=0)]
        last=0
        for phone,end in take['phones']:
            keys.append(dict(time=.12+(last+end)/(2*take['rate']),value=amount if phone in phones else 0))
            last=end
        exp[shape]=keys+[dict(time=doc['duration'],value=0)]
    if brief.get('artistry'):
        from film.portrait_landmarks import fit
        fit(obj['rig'],brief['artistry'])
    from film.portrait_realism import configure
    configure(obj,doc['duration'],take,brief.get('realism',{}))
    pigment(obj,brief,out)
    return doc,frames

def style(doc,brief):
    doc.update(title=brief['name']+' · Veranda',portraitBrief=brief)
    film=doc['filmScene']
    for light,(pos,col,power,size) in zip(film['filmLights'],[
        ([-.72,1.94,.95],[1,.87,.74],1.15,.98),
        ([.66,1.74,.88],[.68,.82,1],.24,.90),
        ([.55,1.92,-.46],[1,.75,.48],.86,.56)]):
        light.update(position=pos,color=col,power=power,size=size)
    film['filmLights'].append(dict(id='catch',name='Eye light',position=[-.17,1.69,1.07],
            target=[0,1.54,.15],color=[1,.94,.82],power=.064,size=.14))
    shot=doc['shots'][0]
    shot.update(focal=brief['focal'],camera3d=dict(azimuth=-14 if brief.get('artistry') else 0,elevation=1,distance=1.23,
        targetX=0,targetY=1.485,targetZ=.15,travelZ=0,aperture=4))
    obj=doc['stage3d']['objects'][0]
    obj['rotation']=2
    doc['deliveryFrame']='portrait'
    dress(obj,bool(brief.get("artistry")))
    if brief.get("artistry"):
        from film.portrait_landmarks import constrain
        constrain(obj["rig"],brief["artistry"])
    film['filmObjects']=[p for p in film['filmObjects'] if p['name']=='Back wall']
    next(m for m in film['filmMaterials'] if m['id']=='paint')['color']=[.018,.089,.097]
    return json.loads(json.dumps(doc,allow_nan=False))

def textiles(plaid,terracotta=False):
    y,x=np.mgrid[:512,:512]
    u,v=x%128,y%128
    rgb=np.zeros((512,512,3))+([135,54,36] if terracotta else [5,94,99])
    if plaid:
        for a in (u,v):
            rgb[a<54]*=.58
            rgb[(a>75)&(a<94)]+=[12,41,32]
            rgb[(abs(a-67)<2)|(abs(a-100)<2)]=[236,184,88]
            rgb[abs(a-25)<2]=[147,207,185]
    else:
        r=np.hypot(u-64,v-64)
        flower=29+10*np.cos(8*np.arctan2(v-64,u-64))
        rgb[abs(r-flower)<5]=[184,89,51] if terracotta else [16,135,135]
        rgb[(abs(r-flower)<1.6)|(r<6)|(abs(abs(u-64)+abs(v-64)-61)<2)]=[222,168,75]
    return png_map(np.clip(rgb+(4*np.cos(x*3.14)+4*np.sin(y*1.57))[...,None],0,255))

def dress(obj,tied=False):
    r=obj['rig']
    mats=r['materials']
    parts=r['parts']
    wrapped=obj['characterDesign']['hair']=='wrap'
    if wrapped:mats[3]['baseMap']=textiles(True)
    mats[1]['baseMap']=textiles(False,obj['characterDesign']['wardrobe']=='terracotta')
    gold=len(mats)-1
    silver=len(mats)
    if wrapped:
        color=[.47,.49,.51,1] if obj['characterDesign']['age']>=.65 else [.029,.022,.018,1]
        mats.append(dict(name='Silver curls' if obj['characterDesign']['age']>=.65 else 'Temple hair',base=color,roughness=.49,metallic=.18))
    nodes={n['name']:i-1 for i,n in enumerate(r['nodes'])}
    def add(name,slot,v,f,uv=None,bone='head'):
        p=dict(name=name,node=0,skin=0,material=slot,points=np.asarray(v).round(6).tolist(),
               indices=f,joints=[[nodes[bone],0,0,0]]*len(v),weights=[[1,0,0,0]]*len(v))
        if uv:p['uv']=uv
        parts.append(p)
    def grid(f,n,m,base=0):
        for i in range(n-1):
            for j in range(m-1):
                a=base+i*m+j
                f.extend([a,a+m,a+1,a+1,a+m,a+m+1])
    def strands(name,slot,paths,radius,bone='head',sides=5):
        v=[];f=[]
        for path in paths:
            path=np.asarray(path)
            t=np.gradient(path,axis=0)
            t/=np.linalg.norm(t,axis=1)[:,None]
            u=np.cross(t,[0,0,1])
            u/=np.maximum(np.linalg.norm(u,axis=1)[:,None],1e-9)
            w=np.cross(t,u)
            phi=np.linspace(0,np.pi*2,sides+1)
            grid(f,len(path),len(phi),len(v))
            v.extend((path[:,None]+radius*(u[:,None]*np.cos(phi)[:,None]+w[:,None]*np.sin(phi)[:,None])).reshape(-1,3))
        add(name,slot,v,f,bone=bone)
    # Fit layered bias-cut lengths around the anatomical wrap.
    for layer in range(3 if wrapped else 0):
        v=[];f=[];uv=[]
        for a in np.linspace(-np.pi,np.pi,81):
            for t in np.linspace(0,1,14):
                fold=.005*np.sin(np.pi*t)+.002*np.sin(5*np.pi*t+.6*np.sin(4*a))
                radius=.096+.005*layer+fold-.041*t**3*layer/2-.008*(1-t)**3
                y=.749+.023*layer+.056*t+.025*np.sin(a+layer*2.7)+.012*np.cos(a)
                v.append([radius*np.sin(a),y,.078+(radius+.017)*np.cos(a)])
                uv.append([a*.86+.19*t,t*.53])
        grid(f,81,14)
        add('Fold '+str(layer),3,v,f,uv)
    if wrapped and tied:
        # Bias-cut cloth loops gathered into an off-centre madras knot.
        for layer in range(3):
            v=[];f=[];uv=[]
            for a in np.linspace(0,2*np.pi,25):
                for t in np.linspace(-1,1,13):
                    width=(1-.62*t*t)*(.024+.002*np.sin(3*a+4*t))
                    x=width*np.cos(a)
                    y=.036*t
                    v.append([-.065+layer*.009+.78*x-.63*y,
                              .827+layer*.006+.63*x+.78*y,.143-layer*.014+width*np.sin(a)])
                    uv.append([a*.19,.46*t])
            grid(f,25,13)
            add('Madras loop '+str(layer),3,v,f,uv)
    rng=np.random.default_rng(49)
    lashes(r,rng)

    for s in ((-1,1) if wrapped else ()):
        ear=next(p for p in parts if p.get('name')=='Stud' and p['points'][0][0]*s>0)
        center=np.mean(ear['points'],axis=0)
        center[1]-=.013
        ear['points']=(center+(np.array(ear['points'])-center-[0,.013,0])*.74).tolist()
        a=np.linspace(0,2*np.pi,53)
        strands('Filigree hoop',gold,[center+np.stack([s*rad*np.sin(a),rad*(np.cos(a)-1),.009*np.sin(a)],1)
            for rad in (.017,.021)],.00145,sides=8)
        paths=[]
        for i in range(106):
            t=np.linspace(0,1,11)
            phase=t*rng.uniform(14,23)+rng.uniform(0,6.28)
            a=.76+i/170+.16*t
            paths.append(np.stack([s*(.080*np.sin(a)+.0023*np.sin(phase)),
                .773-.035*t-.024*(a-.69)+rng.uniform(-.006,.006)+.002*np.cos(phase),
                .08+.107*np.cos(a)+.0023*np.cos(phase)],1))
        strands('Temple curls',silver,paths,.00049,sides=3)
    brow=next(p for p in parts if p.get('name')=='Expressive brows')
    # Preserve the original facial weights and expression deltas on individual hairs.
    ids=[];points=[];f=[]
    for offset in (0,44):
        for i in range(235):
            t=rng.uniform(0,19.9)
            h=rng.uniform(-.1,.87)
            angle=rng.uniform(.14,.56)
            spread=rng.uniform(.8,1.6)
            for j in range(2):
                a=min(20.999,t+j*spread)
                k=offset+int(a)*2
                frac=a-int(a)
                q=np.array(brow['points'][k:k+4])
                low,high=(1-frac)*q[:2]+frac*q[2:]
                pos=low+(high-low)*(h+angle*j)
                for d in (-1,1):
                    points.append(pos+[0,d*.00012*(1-.78*j),.00025*rng.random()])
                    ids.append(k)
            grid(f,2,2,len(points)-4)
    for m in brow['morphs']:m['deltas']=[m['deltas'][i] for i in ids]
    for key in ('weights','joints'):brow[key]=[brow[key][i] for i in ids]
    brow.update(points=np.array(points).round(6).tolist(),indices=f)
    if not wrapped:return
    a=np.linspace(-1.32,1.32,60)
    strands('Necklace',gold,[np.stack([.076*np.sin(a),.596-d*np.cos(a),.055+.096*np.cos(a)],1)
        for d in (.068,.074)],.0015,'spine01')
    blouse=np.array(parts[0]['points'])
    blouse[:,1]+=.006*np.clip((abs(blouse[:,0])-.06)/.06,0,1)
    parts[0]['points']=blouse.tolist()
    # Close the choker toward the nape under the shirt collar.
    necklace=parts[-1]
    vertices=np.array(necklace['points'])
    vertices[:,2]-=.023*np.clip(abs(vertices[:,0])/.074,0,1)**3
    necklace['points']=vertices.round(6).tolist()

def dialogue(take,out):
    pcm=base64.b64decode(take['pcm'],validate=True)
    rate=take['rate']
    path=out/'line.wav'
    with wave.open(str(path),'wb') as fp:
        fp.setparams((1,2,rate,0,'NONE',''))
        fp.writeframes(pcm)
    seconds=len(pcm)/(rate*2)
    from film.production_admission import portrait_frames
    frames=portrait_frames(take)
    mix=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-ar',str(RATE),'-f','s16le','-'])
    cues=[]
    start=0
    for phone,tick in take['phones']:
        value='X' if phone in ('pau','p','b','m') else 'D' if phone[0] in 'aeiou' else 'B'
        cues.append(dict(start=start,end=tick/rate,value=value))
        start=tick/rate
    audio='data:audio/wav;base64,'+base64.b64encode(path.read_bytes()).decode()
    voice=dict(id='speech',label=take['provider'],audio=audio,duration=seconds,cues=cues)
    line=dict(id='line',actor='role-0',start=.12,text=take['text'],takes=[voice],active='speech')
    return frames,(bytes(5760)+mix).ljust(frames*2000,b'\0'),[line]

def produce(source,out):
    brief=source['portraitBrief']
    from film.production_admission import admit,portrait_frames,portrait_scratch
    renderer=source.get('renderer',brief.get('renderer','cycles'))
    admission=admit(out,portrait_scratch(portrait_frames(source.get('performanceTake') or source['lmmiTakes']['dialogue']),renderer,source.get('identityReview',False)))
    doc,frames=compose(brief,out,source.get('performanceTake') or source['lmmiTakes']['dialogue'],source.get('renderer',brief.get('renderer','cycles')))
    doc=style(doc,brief)
    doc['shots'][0]['focal']=source['focal']
    for key in ('lbi','lmmi','lmmiTakes'):doc[key]=source[key]
    if 'lpi' in source:
        doc['lpi']=source['lpi']
        doc['artistrySource']=source['artistrySource']
        from film.artistry_fit import apply
        report=apply(doc)
        from film.cast_correction import refine, styling
        from tempfile import TemporaryDirectory
        styling(doc)
        camera=doc['shots'][0]['camera3d']
        original=camera.copy()
        camera['azimuth']=max(-18,min(18,-100*report['reference']['turn']))
        camera['distance']*=.86
        # Evaluate the same casting pose before committing to delivery frames.
        def probe(candidate,folder):
            film_binding.validate(candidate)
            native_worker.render(candidate,folder,432,648,1,'still',publish=False)
        with TemporaryDirectory(dir=out) as tmp:
            probe(doc,Path(tmp)/'still')
            doc,_=refine(doc,Path(tmp),probe)
        doc['shots'][0]['camera3d']=original
    validate(doc['filmScene'],doc['shots'],doc['duration'])
    film_binding.validate(doc)
    (out/'portrait.ltkstudio').write_text(json.dumps(doc,allow_nan=False,separators=(',',':')))
    if source.get('identityReview'):
        from film.portrait_finish import resolve
        from lom_lpi import compare_rest_mesh
        still=native_worker.render(doc,out/'still',864,1536,10,'still',publish=False)
        resolve(doc,out/'still',out/'resolved',1)
        (out/'resolved'/'frame-0000.png').replace(out/'preview.png')
        return dict(identityReview=doc['artistryFit'],correspondence=compare_rest_mesh(doc,brief['artistry']),
                    render=still,admission=admission,finalApproved=False)
    return deliver(source,doc,out,admission)


def deliver(source,doc,out,admission):
    """Deliver the prepared portrait without recasting or synthesizing speech."""
    brief=source['portraitBrief']
    still=native_worker.render(doc,out/'still',2160,3840,12,'still',publish=False)
    (out/'still'/'preview.png').replace(out/'portrait.png')
    shot=doc['shots'][0]
    shot['camera3d'].update(distance=1.74,targetY=1.522,travelZ=-.055,azimuth=shot['camera3d']['azimuth'] if doc.get('artistryFit') else -10 if brief.get('artistry') else -3)
    doc['deliveryFrame']='landscape'
    validate(doc['filmScene'],doc['shots'],doc['duration'])
    (out/'take.ltkstudio').write_text(json.dumps(doc,allow_nan=False,separators=(',',':')))
    clip=native_worker.render(doc,out,1920,1080,4,'clip',publish=False)
    from film.portrait_finish import finish
    receipt=dict(title=doc['title'],admission=admission,portrait=still,performance=clip,voice=source['lmmiTakes']['dialogue']['provider'],
                 handoff=source['lbi']['pack']['id'])
    result=finish(out,out,receipt)
    if 'lpi' in source:
        from lom_lpi import review
        result['lpi']=review(out,source['lpi'])
    return result


def pigment(obj,brief,out):
    """Layer individual pigmentation over the anatomical UV atlas in Studio."""
    import OpenImageIO as oiio
    from film.episode_cast import seed
    from film.character_materials import write
    material=obj['rig']['materials'][0]
    atlas=out/'skin.jpg'
    atlas.write_bytes(base64.b64decode(material['baseMap'].split(',')[1]))
    image=oiio.ImageBuf(str(atlas)).get_pixels(oiio.UINT8)[:,:,:3].astype(np.float32)
    from film.portrait_realism import regional_color
    spec=regional_color(obj,image)
    rng=np.random.default_rng(seed(brief['name']))
    h,w=image.shape[:2]
    y,x=np.mgrid[:h,:w].astype(np.float32)
    variation=np.ones((h,w),np.float32)
    for scale,strength in [(61,.033),(17,.027),(5,.018),(2,.014)]:
        variation+=strength*np.sin(x/scale+rng.uniform(0,6))*np.cos(y/scale+rng.uniform(0,6))
    # Faint localized pigment spots. Keep the source skin landmarks intact.
    for _ in range(int(6300*spec['age_spots'])):
        i,j=rng.integers(6,h-6),rng.integers(6,w-6)
        area=np.s_[i-5:i+6,j-5:j+6]
        variation[area]-=rng.uniform(.06,.23)*np.exp(-((x[area]-j)**2+(y[area]-i)**2)/rng.uniform(1,7))
    variation+=rng.normal(0,.017,(h,w))
    write(oiio,atlas,np.clip(image*variation[...,None],0,255))
    material['baseMap']='data:image/jpeg;base64,'+base64.b64encode(atlas.read_bytes()).decode()

def lashes(rig,rng):
    """Find the upper lid margin from the actor's own closure displacement."""
    face=next(p for p in rig['parts'] if p.get('name')=='Face, ears and neck')
    points=np.asarray(face['points'])
    for sign,side in [(1,'left'),(-1,'right')]:
        morph=next(m for m in face['morphs'] if m['name']=='eye-'+side+'-closure')
        delta=np.asarray(morph['deltas'])
        margin=[]
        for x in np.linspace(.018,.043,10):
            near=np.where((abs(points[:,0]*sign-x)<.002)&(points[:,2]>.13)&
                          (points[:,1]>.715)&(delta[:,1]<-.001))[0]
            if len(near):
                k=int(near[np.argmin(delta[near,1])])
                if k not in margin:margin.append(k)
        if len(margin)<4:continue
        margin.sort(key=lambda i:points[i,0]*sign)
        v=[];f=[];j=[];w=[];d=[]
        for t in np.linspace(0,len(margin)-1.01,75):
            a,b=margin[int(t):int(t)+2]
            u=t-int(t)
            start=points[a]*(1-u)+points[b]*u
            length=rng.uniform(.0027,.0056)
            lateral=sign*(.1+.6*t/len(margin)+rng.uniform(-.2,.2))
            for i,s in enumerate((0,.35,.7,1)):
                pos=start+[length*lateral*s,.00055+length*(.69*s*s-.29*s),length*s+.00035]
                n=len(v)
                if i:f.extend([n-2,n-1,n,n,n-1,n+1])
                for side_sign in (-1,1):
                    v.append(pos+[side_sign*.000105*(1.05-s),0,0])
                    j.append(face['joints'][a]);w.append(face['weights'][a])
                    d.append(delta[a]*(1-u)+delta[b]*u+[0,-s*length*.7,0])
        rig['parts'].append(dict(name='Upper lashes '+side,node=0,skin=0,material=11,
            points=np.round(v,6).tolist(),indices=f,joints=j,weights=w,
            morphs=[dict(name=morph['name'],deltas=np.round(d,6).tolist())]))


def resume_prepared(original,out):
    """Resume from the saved, already validated Artistry actor and recorded mix."""
    import shutil
    from film.production_admission import admit,portrait_frames,portrait_scratch
    pinned=original/'prepared-source.json'
    if not pinned.is_file():pinned=original/'input.json'
    source=json.loads(pinned.read_text())
    doc=json.loads((original/'portrait.ltkstudio').read_text())
    renderer=source.get('renderer',source['portraitBrief'].get('renderer','cycles'))
    if (doc.get('portraitBrief')!=source['portraitBrief'] or doc.get('lbi')!=source['lbi']
            or doc.get('lmmiTakes')!=source['lmmiTakes'] or doc['filmScene']['renderer']!=renderer
            or doc.get('deliveryFrame')!='portrait'):
        raise ValueError('Prepared portrait is not the pinned source.')
    validate(doc['filmScene'],doc['shots'],doc['duration'])
    film_binding.validate(doc)
    frames=portrait_frames(source.get('performanceTake') or source['lmmiTakes']['dialogue'])
    with wave.open(str(original/'mix.wav'),'rb') as mix:
        if (mix.getframerate(),mix.getnchannels(),mix.getsampwidth(),mix.getnframes())!=(RATE,1,2,frames*1000):
            raise ValueError('Prepared portrait audio does not match the timeline.')
    admission=admit(out,portrait_scratch(frames,renderer))
    shutil.copyfile(pinned,out/'prepared-source.json')
    for name in ('portrait.ltkstudio','mix.wav'):
        shutil.copyfile(original/name,out/name)
    result=deliver(source,doc,out,admission)
    result['sourceJob']=original.name
    return result
