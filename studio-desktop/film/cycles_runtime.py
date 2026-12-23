"""Optional local Cycles hosted renderer. Scene authoring/evaluation remains LOM.
This is deliberately not advertised as the standalone Cycles binary.
"""
import math,os,json,sys,subprocess,time,base64,re
from pathlib import Path
import numpy as np
from film_scene import validate,decode_asset,req
from film.frame_links import sample
from film.rig_runtime import skin,world_poses,placement,Cloth

def linear_pigment(source, path):
    """Make the MaterialX sRGB transfer explicit on standalone builds without OCIO."""
    import OpenImageIO as oiio
    buf = oiio.ImageBuf(source)
    spec = buf.spec()
    req(0 < spec.width * spec.height <= 20_000_000, "Invalid albedo dimensions.")
    raw = buf.get_pixels(oiio.FLOAT)
    if raw.shape[2] < 3:
        raw = np.concatenate([raw[:, :, :1]] * 3 + [raw[:, :, 1:]], axis=2)
    # OIIO associates the alpha channel on PNG read. Decode straight colour.
    alpha = raw[:, :, 3:4] if raw.shape[2] == 4 else 1.
    c = raw[:, :, :3] / np.maximum(alpha, 1e-5)
    raw[:, :, :3] = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) * alpha
    if not oiio.ImageBuf(np.ascontiguousarray(raw)).write(str(path)):
        raise ValueError("Failed to write linear pigment")
    return str(path.resolve())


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

def render(doc,out,width,height,spp,mode,*,publish=True,step=1,resume_from=None):
    if step not in (1,2,3,4,6) or (step!=1 and (publish or mode!='clip')):
        raise ValueError('Held frames require an episode clip.')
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
    compiled=common.material_document(s,{k:Path(p) for k,p in assets.items()},out,mx)
    s=dict(s,filmMaterials=list(compiled.values()))
    linear_cache = {}
    for material in s['filmMaterials']:
        if standalone and 'openPBR' in material and 'texture' in material:
            key = material['texture']
            if key not in linear_cache:
                linear_cache[key] = linear_pigment(assets[key], out / (key + '-linear.exr'))
            material.update(image=linear_cache[key], linear=True)
        for source,target in [('roughTexture','roughImage'),('metalTexture','metalImage'),('normalTexture','normalImage')]:
            if source in material:material[target]=assets[material[source]]
    bound=film_binding.material_bindings(s,doc["stage3d"]["objects"])
    frames=math.ceil(round(doc['duration']*24)/step) if mode=='clip' else 1
    payload={'portrait':'portraitBrief' in doc,'linearPass':(not publish and width>=1920) or ('portraitBrief' in doc and not standalone),'width':width,'height':height,'spp':spp,'frames':frames,'duration':doc['duration'],'mode':mode,'scene':{k:v for k,v in s.items() if k!='filmAssets'},'assets':assets,'shot':next(sh for sh in doc['shots'] if sh['id']==s['shot']),'parts':[]}
    def optical(material,mat,ident):
        if not standalone:return
        if material.get('optics') in ('cornea/1','enamel/1'):
            mat['optics']=material['optics']
            if material.get('photoLens') is True:mat['photoLens']=True
        if material.get('skinLayers')=='pigment-perfusion/2' and mat.get('image') and not mat.get('metalness'):
            from film.lai_v1.optical_face import skin_maps
            layers=skin_maps(mat['image'],out,ident,mat.get('linear',False))
            mat.update(image=layers['epidermis'],linear=True,alpha=True,skinMaps=layers,subsurface=.055)
    cloths=[];dyn=[];grooms={}
    from film.hair_render import stage_plans,render_packet
    hair_plans=stage_plans(doc["stage3d"]["objects"])
    def render_part(o,j,p,ident,mat,uv):
        return render_packet(p,ident,mat,uv,hair_plans.get(o['id'],{}).get(j),o['rig']['fit']['bottom'],
                             top_left=bool(o['rig'].get('hairDynamics')) and not o['rig']['materials'][p.get('material',0)].get('traceUnlit'))
    try:
        for oi,o in enumerate(doc['stage3d']['objects']):
            w=world_poses(o,0);cl=None
            if o.get('filmCloth'):
                cl=Cloth(o,o['filmCloth']['part'],w,out);cloths.append(cl)
            slot=[]
            controls={}
            if payload['portrait'] and 'realism' in o:
                import lom_realism
                lom_realism.validate(o['realism'],o.get('characterType'))
                controls={c['component']:c for c in o['realism']['components']}
            for j,p in enumerate(o['rig']['parts']):
                uv=p.get("uv")
                if uv and o["rig"]["materials"][p.get("material",0)].get("traceUnlit"):
                    uv=[[u,1-v] for u,v in uv]
                override=bound.get((o['id'],p.get('material')))
                if override:
                    mat=dict(compiled[override])
                    scatter=o['rig']['materials'][p['material']].get('subsurface')
                    if type(scatter) in (int,float) and 0<scatter<=1 and not mat.get('metalness'):
                        mat.setdefault('subsurface',scatter)
                        if o['rig']['materials'][p['material']].get('skinLayers')=='epidermis-dermis/1':
                            mat['layeredSkin']=True
                    if o['rig']['materials'][p['material']].get('traceUnlit') and mat.get('texture'):mat['alpha']=True
                    ident=f'rig-{oi}-{j}';slot.append(ident)
                    if uv and mat.get('repeat',1)!=1:uv=(np.asarray(uv)*mat['repeat']).tolist()
                    optical(o['rig']['materials'][p['material']],mat,ident)
                    payload['parts'].append(render_part(o,j,p,ident,mat,uv))
                    continue
                m=o['rig']['materials'][p.get('material',0)];mat={'name':m.get('name','Surface'),'color':m['base'][:3],'roughness':m['roughness'],'metalness':m['metallic']}
                if 'skin' in m.get('name','').lower():mat['subsurface']=m.get('subsurface',.12)
                from film.character_materials import export_maps,physical_surface
                mat.update(export_maps(m,o,out,f'rig-{oi}-{j}'))
                mat.update(physical_surface(m))
                if mat.get('image'):mat['color']=[1,1,1]
                if standalone and m.get('photoPigment') is True and mat.get('image'):
                    mat.update(image=linear_pigment(mat['image'],out/f'rig-{oi}-{j}-pigment.exr'),linear=True,photoPigment=True)
                if m.get('skinLayers')=='epidermis-dermis/1' and mat.get('image') and not mat['metalness']:
                    mat.update(layeredSkin=True,subsurface=.09)
                    if m.get('traceUnlit'):mat['alpha']=True
                ident=f'rig-{oi}-{j}';slot.append(ident)
                optical(m,mat,ident)
                if 'subsurface' in mat and 'SkinMaterial' in controls:
                    mat['skin']=controls['SkinMaterial']
                if mat['name'].startswith('Eye ·') and 'Eye' in controls:
                    mat['eye']=controls['Eye']
                if (not standalone and p.get('name')=='Temple curls' and 0<len(p['points'])<=128*44 and len(p['points'])%44==0 and
                        'HairGroom' in controls and 'HairMaterial' in controls):
                    hair=controls['HairMaterial']
                    mat.update(color=[.033+.41*hair['grey_fraction']]*3,roughness=hair['roughness'],metalness=0)
                    grooms[ident]=(controls['HairGroom'],hair)
                payload['parts'].append(render_part(o,j,p,ident,mat,uv))
            dyn.append((o,cl,slot))
        # Per-frame positions are evaluated by the exact native rig and cloth worker.
        arrays={}
        part_payload={p['id']:p for p in payload['parts']}
        for o,cl,slot in dyn:
            positions=[[] for _ in slot]
            # A still simulates preceding cloth frames rather than teleporting pins.
            steps=range(frames) if mode=='clip' else range(1 if 'portraitBrief' in doc else round(doc['duration']*12)+1)
            for i in steps:
                t=i*step/24;pose=sample(doc["stage3d"],t)[o["id"]];w=world_poses(pose,t);verts=skin(pose,t,w)
                if cl:
                    j=o['filmCloth']['part'];verts[j]=cl.step(pose,t,w,verts[j])
                if mode=='clip' or i==steps[-1]:
                    for j,v in enumerate(verts):
                        part=part_payload[slot[j]]
                        if 'hairRender' in part:part['hairRender']['placements'].append(placement(pose,t).tolist())
                        # Keep only the small posed authoring guides in the archive.
                        positions[j].append(np.asarray(v,dtype=np.float32))
            for ident,vs in zip(slot,positions):
                arrays[ident]=np.stack(vs)
                if ident in grooms:
                    from film.portrait_realism import fibers
                    part=next(p for p in payload['parts'] if p['id']==ident)
                    arrays[ident],part['indices']=fibers(arrays[ident],*grooms[ident])
        np.savez(out/'cycles-poses.npz',**arrays)
    finally:
        for cl in cloths:cl.close()
    atmosphere=s.get('filmAtmosphere');volume=None
    if atmosphere and atmosphere.get('density',0)>0 and atmosphere.get('field'):
        volume=vdb(out,atmosphere['field']);payload['vdb']=str((out/'atmosphere.vdb').resolve())
    if resume_from is not None:
        from film.portrait_finish import restore_frames
        payload['restored']=restore_frames(resume_from,out,payload,arrays)
    (out/'cycles-scene.json').write_text(json.dumps(payload))
    # Host executable and script paths are trusted installation paths, not project payload.
    denoiser=None
    if standalone:denoiser=cycles_standalone.render(payload,out)
    else:
        result=subprocess.run([binary,'-b','--factory-startup','-t',str(min(6,os.cpu_count() or 1)),'--python-exit-code','1','--python',str(Path(__file__).with_name('cycles_host.py')),'--',str(out.resolve())],timeout=3500)
        if result.returncode:raise RuntimeError(f'Optional hosted Cycles render failed (exit {result.returncode}); inspect the worker log.')
        if payload['linearPass']:
            import OpenImageIO as oiio
            from film.character_materials import write
            # Manual re-renders should use the same finishing math as the director.
            detail=None
            if publish and payload['portrait'] and len(dyn)==1 and 'Eye' in controls and 'SkinMaterial' in controls:
                from film.portrait_finish import Detail
                actor=dyn[0][0]
                if any(part.get('name')=='Face, ears and neck' for part in actor['rig']['parts']):
                    detail=Detail(doc)
            dn=common.denoiser(np)
            req(dn,'OIDN is required for the HD master.')
            try:
                for i in range(frames):
                    raw=out/('linear-%04d.exr'%i)
                    a=oiio.ImageBuf(str(raw)).get_pixels(oiio.FLOAT)[:,:,:3]
                    req(a.shape==(height,width,3) and np.isfinite(a).all(),'Invalid hosted linear frame.')
                    a=np.maximum(0,dn[0](a))*2**s['filmGrade']['exposure']
                    a=a/(1+a)
                    rgb=np.where(a<.0031308,12.92*a,1.055*a**(1/2.4)-.055)
                    image=out/('frame-%04d.png'%i)
                    pixels=np.uint8(np.clip(rgb*255+.5,0,255))
                    if detail:
                        pixels=detail.finish(pixels,arrays['rig-0-'+str(detail.slot)][i],
                            i/max(1,frames-1),[arrays['rig-0-'+str(k)][i] for k,_ in detail.eyes])
                    write(oiio,image,pixels)
                    if i==frames//2:
                        import shutil
                        shutil.copyfile(image,out/'preview.png')
                    raw.unlink()
            finally:
                dn[1]()
            denoiser='OIDN'
    if not (out/'preview.png').is_file():raise RuntimeError('Cycles renderer produced no preview.')
    if mode=='clip' and step==1 and (publish or not payload['portrait']):common.encode_clip(out,doc['duration'],assets[s['score']] if 'score' in s else None)
    timeline=otio.schema.Timeline(name=doc['title']);track=otio.schema.Track(name='Picture',kind=otio.schema.TrackKind.Video)
    clip=otio.schema.Clip(name=payload['shot']['name'],source_range=otio.opentime.TimeRange(otio.opentime.RationalTime(0,24),otio.opentime.RationalTime(frames,24//step)))
    clip.media_reference=otio.schema.ExternalReference(target_url='master.mp4' if mode=='clip' else 'preview.png');track.append(clip);timeline.tracks.append(track);otio.adapters.write_to_file(timeline,str(out/'timeline.otio'))
    receipt={'renderer':'Cycles standalone CPU' if standalone else 'Cycles CPU via optional local Blender host','provider':cycles_standalone.inventory() if standalone else inventory(),'width':width,'height':height,'fps':24//step,'frames':frames,'samples':spp,'seconds':round(time.monotonic()-start,2),'skinnedCharacters':len(dyn),'clothBodies':len(cloths),'clothSolvers':[type(c).__name__ for c in cloths],'openvdb':volume,'engines':common.inventory() if publish else {},'stageBinding':True}
    receipt['materials']=common.material_receipt(compiled,mx)
    receipt['denoiser']=denoiser
    if any('hairRender' in part for part in payload['parts']):
        if standalone:
            receipt['hairProvider']={'hairProvider':'standalone-anisotropic-mesh'}
        else:
            info=json.loads((out/'hair-provider.json').read_text())
            expected=sum(part['hairRender']['plan']['count'] for part in payload['parts'] if 'hairRender' in part)
            req(info.get('hairProvider') in ('cycles-native-curves','anisotropic-mesh-fallback'),'Invalid hosted hair provider receipt.')
            if info['hairProvider']=='cycles-native-curves':req(info.get('curveCount')==expected,'Hosted hair curve count mismatch.')
            receipt['hairProvider']=info
            if info.get('denoiser'):receipt['denoiser']=info['denoiser']
    if resume_from is not None:
        restored=payload['restored']
        receipt['restoredFrames']=sorted(int(k) for k in restored if k.isdecimal()) if isinstance(restored,dict) else restored
    if publish:
        (out/'receipt.pending').write_text(json.dumps(receipt,indent=2));(out/'receipt.pending').replace(out/'receipt.json')
    return receipt
