"""Optional local Cycles hosted renderer. Scene authoring/evaluation remains LOM.
This is deliberately not advertised as the standalone Cycles binary.
"""
import os,json,sys,subprocess,time,base64,re
from pathlib import Path
import numpy as np
from film_scene import validate,decode_asset,req
from film.rig_runtime import skin,world_poses,Cloth

def host():
    path=os.environ.get('LIGHTEK_CYCLES_HOST')
    if not path or not Path(path).is_file():raise RuntimeError('Optional Cycles host not configured. Set LIGHTEK_CYCLES_HOST to a trusted local Blender executable. Native Mitsuba remains available.')
    return path

def inventory():
    try:
        path=host()
        result=subprocess.run([path,'--version'],capture_output=True,text=True,timeout=10)
        if result.returncode or not result.stdout.startswith("Blender "):raise RuntimeError("Cycles host probe failed.")
        return {'status':'available','version':result.stdout.splitlines()[0],'provider':'optional hosted Cycles; not standalone'}
    except (OSError,RuntimeError,subprocess.TimeoutExpired) as e:return {'status':'unavailable','reason':str(e)}

def render(doc,out,width,height,spp,mode):
    standalone=doc.get("filmScene",{}).get("renderer")=="cycles"
    from film import cycles_standalone
    import film_binding,film.native_worker as common
    from film.openvdb_runtime import run as vdb
    import opentimelineio as otio
    start=time.monotonic();binary=cycles_standalone.binary() if standalone else host();s=validate(doc['filmScene'],doc['shots'],doc['duration']);film_binding.validate(doc)
    req(s.get('stageBinding'),'Hosted Cycles currently requires a bound 3D stage.')
    req(all(o['kind']=='character' for o in doc['stage3d']['objects']),'Hosted Cycles currently supports rigged stage characters and film set geometry.')
    req(all(o['shape'] in ('cube','rectangle','billboard') and not o.get('filmMotion') for o in s['filmObjects']),'Hosted Cycles currently supports static film-set cubes and planes.')
    out.mkdir(parents=True,exist_ok=True);assets={}
    ext={'image/png':'.png','image/jpeg':'.jpg','application/x-radiance':'.hdr','audio/mpeg':'.mp3','model/obj':'.obj'}
    for a in s['filmAssets']:
        mime,raw=decode_asset(a);p=out/(a['id']+ext[mime]);p.write_bytes(raw);assets[a['id']]=str(p.resolve())
    # Material graph exchange is identical to the native Mitsuba path.
    import MaterialX as mx
    common.material_document(s,{k:Path(p) for k,p in assets.items()},out,mx)
    frames=round(doc['duration']*24) if mode=='clip' else 1
    payload={'width':width,'height':height,'spp':spp,'frames':frames,'duration':doc['duration'],'mode':mode,'scene':{k:v for k,v in s.items() if k!='filmAssets'},'assets':assets,'shot':next(sh for sh in doc['shots'] if sh['id']==s['shot']),'parts':[]}
    cloths=[];dyn=[]
    try:
        for oi,o in enumerate(doc['stage3d']['objects']):
            w=world_poses(o,0);cl=None
            if o.get('filmCloth'):
                cl=Cloth(o,o['filmCloth']['part'],w,out);cloths.append(cl)
            slot=[]
            for j,p in enumerate(o['rig']['parts']):
                m=o['rig']['materials'][p.get('material',0)];mat={'name':m.get('name','Surface'),'color':m['base'][:3],'roughness':m['roughness'],'metalness':m['metallic']}
                if 'skin' in m.get('name','').lower():mat['subsurface']=.12
                if 'baseMap' in m:
                    a=re.fullmatch(r'data:image/(png|jpeg);base64,([A-Za-z0-9+/=]+)',m['baseMap'])
                    req(a is not None and len(a[2])<2700000,'Invalid material texture.')
                    file=out/f'rig-{oi}-{j}.{a[1]}';file.write_bytes(base64.b64decode(a[2],validate=True));mat['image']=str(file.resolve())
                    if m.get('alphaMode')=='MASK':mat['alpha']=True
                ident=f'rig-{oi}-{j}';slot.append(ident)
                payload['parts'].append({'id':ident,'indices':p['indices'],'uv':p.get('uv'),'material':mat})
            dyn.append((o,cl,slot))
        # Per-frame positions are evaluated by the exact native rig and cloth worker.
        arrays={}
        for o,cl,slot in dyn:
            positions=[[] for _ in slot]
            # A still simulates preceding cloth frames rather than teleporting pins.
            steps=range(frames) if mode=='clip' else range(round(doc['duration']*12)+1)
            for i in steps:
                t=i/24;w=world_poses(o,t);verts=skin(o,t,w)
                if cl:
                    j=o['filmCloth']['part'];verts[j]=cl.step(o,t,w,verts[j])
                if mode=='clip' or i==steps[-1]:
                    for j,v in enumerate(verts):positions[j].append(np.asarray(v,dtype=np.float32))
            for ident,vs in zip(slot,positions):arrays[ident]=np.stack(vs)
        np.savez(out/'cycles-poses.npz',**arrays)
    finally:
        for cl in cloths:cl.close()
    atmosphere=s.get('filmAtmosphere');volume=None
    if atmosphere and atmosphere.get('density',0)>0 and atmosphere.get('field'):
        volume=vdb(out,atmosphere['field']);payload['vdb']=str((out/'atmosphere.vdb').resolve())
    (out/'cycles-scene.json').write_text(json.dumps(payload))
    # Host executable and script paths are trusted installation paths, not project payload.
    if standalone:cycles_standalone.render(payload,out)
    else:
        result=subprocess.run([binary,'-b','--factory-startup','-t',str(min(6,os.cpu_count() or 1)),'--python-exit-code','1','--python',str(Path(__file__).with_name('cycles_host.py')),'--',str(out.resolve())],timeout=3500)
        if result.returncode:raise RuntimeError('Optional hosted Cycles render failed.')
    if not (out/'preview.png').is_file():raise RuntimeError('Cycles renderer produced no preview.')
    if mode=='clip':common.encode_clip(out,doc['duration'],assets[s['score']] if 'score' in s else None)
    timeline=otio.schema.Timeline(name=doc['title']);track=otio.schema.Track(name='Picture',kind=otio.schema.TrackKind.Video)
    clip=otio.schema.Clip(name=payload['shot']['name'],source_range=otio.opentime.TimeRange(otio.opentime.RationalTime(0,24),otio.opentime.RationalTime(frames,24)))
    clip.media_reference=otio.schema.ExternalReference(target_url='master.mp4' if mode=='clip' else 'preview.png');track.append(clip);timeline.tracks.append(track);otio.adapters.write_to_file(timeline,str(out/'timeline.otio'))
    receipt={'renderer':'Cycles standalone CPU' if standalone else 'Cycles CPU via optional local Blender host','provider':cycles_standalone.inventory() if standalone else inventory(),'width':width,'height':height,'fps':24,'frames':frames,'samples':spp,'seconds':round(time.monotonic()-start,2),'skinnedCharacters':len(dyn),'clothBodies':len(cloths),'clothSolvers':[type(c).__name__ for c in cloths],'openvdb':volume,'engines':common.inventory(),'stageBinding':True}
    (out/'receipt.pending').write_text(json.dumps(receipt,indent=2));(out/'receipt.pending').replace(out/'receipt.json')
    return receipt
