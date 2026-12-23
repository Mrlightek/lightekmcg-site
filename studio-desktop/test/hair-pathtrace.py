"""Opt-in low-level hosted Cycles acceptance. No external AI or Blender authoring.
The production LS pose, hair packet and hosted film worker are used. This
deliberately bypasses MaterialX/OIIO/OTIO for the restricted test machine;
full native film integration is a separate gate.
"""
import argparse,base64,hashlib,json,os,subprocess,sys
from copy import deepcopy
from pathlib import Path
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from film_binding import bind_stage
from film_scene import decode_asset,validate
from film.lai_v1.library import prepare_cast
from film.hair_render import stage_plans,render_packet
from film.rig_runtime import skin,placement
from film.cycles_runtime import host
from film.character_contract import valid_map

def run(source,out,angle=0,spp=8,width=1920,height=1080,frames=1,require_curves=False):
    out=Path(out).resolve();out.mkdir(parents=True,exist_ok=True)
    doc=bind_stage(prepare_cast(json.loads(Path(source).read_text())))
    o=doc['stage3d']['objects'][0];o['hairFinal']='cinematic'
    s=doc['filmScene'];s['renderer']='cycles-host'
    shot=deepcopy(doc['shots'][0]);shot['camera3d'].update(azimuth=angle,aperture=8)
    doc['shots']=[shot];s['shot']=shot['id']
    # Authored three-point test lighting; positions face the canonical +Z front.
    # It is saved in the actual bound project, not post-processed onto the render.
    s['filmLights']=[
        dict(id='key',name='Warm soft key',position=[-2,3.4,3.4],target=[0,1.5,0],color=[1,.80,.61],power=8,size=2.6),
        dict(id='fill',name='Neutral fill',position=[2,2.3,2],target=[0,1.4,0],color=[.76,.86,1],power=3.5,size=2.7),
        dict(id='rim',name='Warm edge',position=[-1,3.1,-2],target=[0,1.5,0],color=[1,.83,.64],power=6,size=2)]
    s['filmGrade']['exposure']=-.35;s['filmEnvironment']['strength']=.18
    s['filmMaterials'].append(dict(id='studio-backdrop',name='Neutral studio backdrop',color=[.025,.032,.047],roughness=.94,metalness=0))
    s['filmObjects'].append(dict(id='studio-backdrop',name='Neutral studio backdrop',shape='cube',material='studio-backdrop',position=[0,2,-2.4],size=[8,6,.1],rotation=[0,0,0]))
    validate(s,doc['shots'],doc['duration'])
    # Save portable LOM state before adding job-local material paths.
    (out/'portrait.ltkstudio').write_text(json.dumps(doc))
    s=deepcopy(s)
    assets={}
    for a in s['filmAssets']:
        mime,raw=decode_asset(a);ext={'image/png':'.png','image/jpeg':'.jpg','application/x-radiance':'.hdr'}[mime]
        p=out/(a['id']+ext);p.write_bytes(raw);assets[a['id']]=str(p)
    # Existing embedded texture bytes are used; no generated image or retouch.
    def local_map(value,label):
        assert valid_map(value)
        p=out/(label+'.png');p.write_bytes(base64.b64decode(value.split(',',1)[1],validate=True));return p
    mats={}
    for i,m in enumerate(o['rig']['materials']):
        style=dict(name=m.get('name','Surface'),color=m['base'][:3],roughness=m['roughness'],metalness=m['metallic'])
        if 'skin' in style['name'].lower():style['subsurface']=m.get('subsurface',.12)
        if m.get('baseMap'):
            style['image']=str(local_map(m['baseMap'],f'mat-{i}-base'));style['color']=[1,1,1]
        if m.get('normalMap'):style['normalImage']=str(local_map(m['normalMap'],f'mat-{i}-normal'))
        if m.get('surfaceMap'):
            p=local_map(m['surfaceMap'],f'mat-{i}-surface');im=Image.open(p).convert('RGB')
            for k,channel in [('roughImage','G'),('metalImage','B')]:
                name=out/f'mat-{i}-{k}.png';im.getchannel(channel).save(name);style[k]=str(name)
        if m.get('traceUnlit') or m.get('alphaMode')=='MASK':style['alpha']=True
        mats[i]=style
    # Set renderer material maps via the exact hosted worker naming contract.
    for m in s['filmMaterials']:
        for k,target in [('normalTexture','normalImage'),('roughTexture','roughImage'),('metalTexture','metalImage')]:
            if k in m:m[target]=assets[m[k]]
    plans=stage_plans([o])[o['id']]
    assert 1<=frames<=12
    times=[0] if frames==1 else [min(doc['duration']-.001,i*.9) for i in range(frames)]
    vertices=[skin(o,t) for t in times];matrices=[placement(o,t).tolist() for t in times]
    parts=[];poses={}
    for j,p in enumerate(o['rig']['parts']):
        ident=f'rig-0-{j}';uv=p.get('uv')
        if uv and o['rig']['materials'][p['material']].get('traceUnlit'):uv=[[u,1-v] for u,v in uv]
        packet=render_packet(p,ident,dict(mats[p['material']]),uv,plans.get(j),o['rig']['fit']['bottom'],top_left=not o['rig']['materials'][p['material']].get('traceUnlit'))
        if 'hairRender' in packet:packet['hairRender']['placements']=matrices
        parts.append(packet);poses[ident]=np.asarray([v[j] for v in vertices],dtype=np.float32)
    payload=dict(portrait=False,linearPass=False,width=width,height=height,spp=spp,frames=frames,duration=doc['duration'],curvePoseEvidence=True,
                 mode='still' if frames==1 else 'clip',scene={k:v for k,v in s.items() if k!='filmAssets'},assets=assets,shot=shot,parts=parts)
    (out/'cycles-scene.json').write_text(json.dumps(payload));np.savez(out/'cycles-poses.npz',**poses)
    cmd=[host(),'-b','--factory-startup','-t',str(min(6,os.cpu_count() or 1)),'--python-exit-code','1','--python',str(ROOT/'film/cycles_host.py'),'--',str(out)]
    with (out/'provider.log').open('w') as log:subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=600)
    images=[out/('frame-%04d.png'%i) for i in range(frames)]
    assert all(Image.open(image).size==(width,height) for image in images)
    hashes=[hashlib.sha256(image.read_bytes()).hexdigest() for image in images]
    assert len(set(hashes))==frames
    image=images[0]
    a=np.asarray(Image.open(image).convert('RGB'));assert np.std(a)>4
    hair_provider=json.loads((out/'hair-provider.json').read_text())
    assert hair_provider['hairProvider'] in ('cycles-native-curves','anisotropic-mesh-fallback')
    if require_curves:assert hair_provider['hairProvider']=='cycles-native-curves',hair_provider
    if hair_provider['hairProvider']=='cycles-native-curves':
        assert hair_provider['curveCount']==sum(p['count'] for p in plans.values())
        assert len({p['positionsSHA256'] for p in hair_provider['actualCurvePoses']})==frames
    joined=[p for p in parts if p.get('joinedSurface')]
    if joined:
        welds=json.loads((out/'joined-surface-provider.json').read_text())
        assert len(welds)==frames and all(w['parts']==len(joined) and w['comparisons']>0 and w['maxGap']<2e-6 and w['independentSubdivision']==0 for w in welds)
        hair_provider['joinedSurfaceEvidence']=welds
    receipt=dict(**hair_provider,provider='optional local hosted Cycles',scope='actual LS scene packet and hosted film worker only',width=width,height=height,spp=spp,angle=angle,frames=frames,frameSHA256=hashes,
                 fiberCount=sum(p['count'] for p in plans.values()),fiberTriangles=sum(p['triangles'] for p in plans.values()),sha256=hashlib.sha256(image.read_bytes()).hexdigest(),artistic='pending')
    (out/'receipt.json').write_text(json.dumps(receipt,indent=2));print(receipt,flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',required=True);p.add_argument('--output',required=True);p.add_argument('--angle',type=float,default=0);p.add_argument('--spp',type=int,default=8);p.add_argument('--width',type=int,default=1920);p.add_argument('--height',type=int,default=1080)
    p.add_argument('--frames',type=int,default=1);p.add_argument('--require-curves',action='store_true');a=p.parse_args();run(a.source,a.output,a.angle,a.spp,a.width,a.height,a.frames,a.require_curves)
