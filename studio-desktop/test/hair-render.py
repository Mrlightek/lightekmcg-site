"""WDD: verify actual posed dense groom, JS/native parity and local stage pixels."""
import argparse,hashlib,json,subprocess,sys
from pathlib import Path
from copy import deepcopy
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from film.hair_render import stage_plans,posed_mesh,material,frame_vertices,render_packet,renderer_uv,curve_geometry
from film.rig_runtime import skin,placement,hair_driver
from film.stage_preview import render
import lom

def run(orbit,motion,out,geometry_only=False):
    out.mkdir(parents=True,exist_ok=True)
    docs=[json.loads(Path(p).read_text()) for p in (orbit,motion)]
    obj=next(o for o in docs[1]['stage3d']['objects'] if o.get('rig',{}).get('hairDynamics'))
    subprocess.run(['node',str(ROOT/'test/hair-render.mjs'),str(motion),str(out/'geometry.json')],check=True)
    data=json.loads((out/'geometry.json').read_text());plans=stage_plans([obj])[obj['id']]
    assert data['plans']==list(plans.values())
    assert data['guideTriangles']<=60000
    assert data['fiberTriangles']<=1200000
    max_error=0.;normal_error=0.;uv_error=0.;motion_delta=0.
    first={};curve_first={};curve_max_motion=0.;curve_count=curve_points=0
    for time in [0,.9,2.3]:
        vertices=skin(obj,time);m=placement(obj,time)
        for s in (p for p in data['samples'] if p['time']==time):
            i=s['index'];mesh=posed_mesh(obj,time,vertices[i],plans[i]);ix=s['vertexIds']
            local=(mesh['vertices'][ix]-m[:3,3])@np.linalg.inv(m[:3,:3]).T
            local[:,1]+=obj['rig']['fit']['bottom']
            max_error=max(max_error,float(np.abs(local-np.array(s['positions'])).max()))
            uv_error=max(uv_error,float(np.abs(mesh['uv'][ix]-np.array(s['uv'])).max()))
            # Re-evaluate the exact fiber geometry and its normals before world placement.
            from film.hair_render import fiber_mesh
            guide=(vertices[i]-m[:3,3])@np.linalg.inv(m[:3,:3]).T;guide[:,1]+=obj['rig']['fit']['bottom']
            result=fiber_mesh(guide,plans[i])
            normal_error=max(normal_error,float(np.abs(result['normals'][ix]-np.array(s['normals'])).max()))
            packet=dict(id='hair',hairRender=dict(plan=plans[i],bottom=obj['rig']['fit']['bottom'],placements=[m.tolist()]))
            archived=frame_vertices(packet,{'hair':np.asarray([vertices[i]],dtype=np.float32)},0)
            assert np.allclose(archived,mesh['vertices'],atol=2e-6)
            assert len(vertices[i])<len(archived)
            assert mesh['indices'][-12:].tolist()==s['indices']
            assert np.isfinite(mesh['vertices']).all()
            packet.update(uv=mesh['uv'].tolist(),uvOrigin='top-left',material={})
            curve=curve_geometry(packet,mesh['vertices'])
            assert np.all(curve['radius']>0)
            assert np.allclose(curve['positions'],mesh['vertices'].reshape(-1,4,3).mean(axis=1),atol=1e-7)
            assert np.allclose(curve['uv'][:,1],1-mesh['uv'].reshape(-1,4,2).mean(axis=1)[:,1],atol=1e-6)
            if time==0:
                curve_first[i]=curve['positions'];curve_count+=curve['count'];curve_points+=len(curve['positions'])
            else:curve_max_motion=max(curve_max_motion,float(np.linalg.norm(curve['positions']-curve_first[i],axis=1).max()))

            if time==0:first[i]=local
            else:motion_delta=max(motion_delta,float(np.linalg.norm(local-first[i],axis=1).max()))
    assert max_error<2e-6 and uv_error<2e-6 and normal_error<2e-5,(max_error,uv_error,normal_error)
    assert motion_delta>.001,motion_delta
    assert curve_max_motion>.001 and curve_count==data['fiberCount']
    data.update(nativeCurveCount=curve_count,nativeCurvePoints=curve_points,curveMotionMetres=curve_max_motion)
    assert material(dict(roughness=.2,metalness=.6))['metalness']==0
    assert material(dict(roughness=.2))['roughness']==.34
    assert material(dict(roughness=.8))['roughness']==.8
    assert material(dict())['fiberAnisotropy']==.70
    from film.hair_dynamics import angles,contact_gap,validate,sample_position
    cfg=obj['rig']['hairDynamics'];validate(cfg,obj['rig']['nodes'])
    contact_error=0.;min_margin=1.
    for row in data.pop('contactSamples',[]):
        native=angles(cfg,row['time'],lambda t:hair_driver(obj,obj['rig'],cfg['driver'],t))
        gaps=[contact_gap(cfg,c,native) for c in cfg['contacts']]
        contact_error=max(contact_error,float(np.max(np.abs(np.asarray(gaps)-row['gaps']))))
        min_margin=min(min_margin,min(g-c['min'] for g,c in zip(gaps,cfg['contacts'])))
    assert contact_error<1e-7 and min_margin>=-1e-10
    if cfg.get('contacts'):assert data['guardInterventions']>0 and data['contactChecks']>=len(cfg['contacts'])*12
    data.update(contactParity=contact_error,nativeContactMinMargin=min_margin)

    from film.rig_runtime import world_poses,posed_hair_probe
    pose_error=0.;pose_min_margin=1.;pose_count=0
    rigid=deepcopy(obj);rigid['rig'].pop('hairDynamics')
    for row in data.pop('posedSamples',[]):
        probe=posed_hair_probe(obj['rig'],world_poses(rigid,row['time']))
        native=angles(cfg,row['time'],lambda at:hair_driver(obj,obj['rig'],cfg['driver'],at),probe)
        depths=[]
        for lock in cfg['locks']:
            for s in lock['samples']:
                depth=probe(lock,sample_position(lock,s,native))
                baseline=max(s[4],probe(lock,s[1:4]))
                pose_min_margin=min(pose_min_margin,baseline+.002-depth)
                depths.append(depth);pose_count+=1
        pose_error=max(pose_error,float(np.max(np.abs(np.asarray(depths)-row['depths']))))
    assert pose_error<1e-7 and pose_min_margin>=-1e-10
    assert pose_count==data['posedBodyChecks']
    data.update(posedBodyParity=pose_error,nativePosedBodyMinMargin=pose_min_margin)
    if docs[1]['reconstruction']['hairGroom'].get('geometryProfile') in ('layered','curl-ridge'):
        groom=docs[1]['reconstruction']['hairGroom']
        custom=deepcopy(obj);custom['clip']=0
        custom['rig']['clips']=[dict(name='Primary hair layer rotation',channels=[
            dict(node=node,path='rotation',mode='LINEAR',times=[0,1],
                 values=[[0,0,0,1],[0,0,float(np.sin(.13)),float(np.cos(.13))]])
            for node in sorted({lock['rootJoint'] for lock in groom['locks']})])]
        a,b=skin(custom,0),skin(custom,1)
        indices={p['name']:i for i,p in enumerate(custom['rig']['parts'])}
        root_gap=max(float(np.linalg.norm(a[indices[l['part']]][0]-b[indices[l['part']]][0])) for l in groom['locks'])
        edit=max(float(np.linalg.norm(a[indices[l['part']]]-b[indices[l['part']]],axis=1).max()) for l in groom['locks'])
        assert root_gap<1e-7 and edit>.001,(root_gap,edit)
        data.update(nativePrimaryEditRootGapMetres=root_gap,nativePrimaryEditMotionMetres=edit)


    # Exercise the actual standalone XML emitter with a compact guide archive.
    from film_binding import bind_stage
    from film.lai_v1.library import prepare_cast
    from film.cycles_standalone import write_scene
    import xml.etree.ElementTree as ET
    bound=bind_stage(prepare_cast(deepcopy(docs[1])))
    scene=bound['filmScene'];time=.9;plan=max(plans.values(),key=lambda p:p['triangles'])
    native=skin(obj,time)[plan['index']];m=placement(obj,time)
    dense=posed_mesh(obj,time,native,plan)
    mat=material(dict(color=[.28,.11,.04],roughness=.5,metalness=0))
    packet=render_packet(obj['rig']['parts'][plan['index']],'test-hair',mat,None,plan,obj['rig']['fit']['bottom'])
    packet['hairRender']['placements']=[m.tolist()]
    assert packet['uvOrigin']=='top-left' and np.allclose(np.asarray(renderer_uv(packet))[:,1],1-np.asarray(packet['uv'])[:,1])
    assert renderer_uv(dict(uv=[[.2,.3]],material={}))==[[.2,.3]]
    head=next(p for p in obj['rig']['parts'] if p.get('surfaceGroup') and p['name']=='head')
    joined=render_packet(head,'rig-0-head',{},head['uv'])
    assert joined['joinedSurface']=='rig-0/'+head['surfaceGroup'] and joined['surfaceLinks']==head['surfaceLinks']
    assert render_packet(head,'rig-1-head',{},head['uv'])['joinedSurface']!=joined['joinedSurface']

    payload=dict(scene=scene,assets={a['id']:a['id'] for a in scene['filmAssets']},parts=[packet],
                 frames=1,duration=bound['duration'],mode='still',shot=bound['shots'][0],width=1920,height=1080)
    xml=out/'hair-geometry.xml'
    write_scene(payload,{'test-hair':np.asarray([native],dtype=np.float32)},0,xml)
    mesh=ET.parse(xml).getroot().find("./state[@shader='test-hair']/mesh")
    assert len(mesh.attrib['P'].split())==dense['vertices'].size
    assert len(mesh.attrib['verts'].split())==len(dense['indices'])
    shader=ET.parse(xml).getroot().find("./shader[@name='test-hair']/principled_bsdf")
    assert float(shader.attrib['anisotropic'])==mat['fiberAnisotropy'] and float(shader.attrib['ior'])==mat['fiberIOR']
    # Execute the standalone scene compiler on the actual editable facial
    # parts, not a synthetic shader description. Binary execution is a separate
    # installation/verification gate.
    if any(m.get('physicalSurface') for m in obj['rig']['materials']):
        from film.character_materials import physical_surface
        import base64
        from PIL import Image
        optical_parts=[];optical_poses={};profiles={}
        for role in ('head','eye_R','iris_R','eye_L','iris_L','upper_lip'):
            pi=next(i for i,p in enumerate(obj['rig']['parts']) if p['name']==role)
            part=obj['rig']['parts'][pi];material_=obj['rig']['materials'][part['material']]
            style=dict(name=material_['name'],color=material_['base'][:3],roughness=material_['roughness'],metalness=material_['metallic'])
            style.update(physical_surface(material_))
            if not material_.get('physicalSurface'):continue
            for key,target in (('baseMap','image'),('normalMap','normalImage'),('surfaceMap','roughImage')):
                if key not in material_:continue
                path=out/(role+'-'+key+'.png')
                path.write_bytes(base64.b64decode(material_[key].split(',',1)[1],validate=True))
                if key=='surfaceMap':
                    with Image.open(path) as im:im.getchannel('G').save(path.with_name(role+'-rough.png'))
                    path=path.with_name(role+'-rough.png')
                style[target]=str(path)
            optical_parts.append(render_packet(part,role,style,part['uv']))
            optical_poses[role]=np.asarray([skin(obj,0)[pi]],dtype=np.float32)
            profiles[role]=style['physicalSurface']
        write_scene(dict(payload,parts=optical_parts),optical_poses,0,xml)
        root=ET.parse(xml).getroot()
        for role,profile in profiles.items():
            graph=root.find("./shader[@name='"+role+"']")
            bs=graph.find("./principled_bsdf")
            assert graph.find("./connect[@to='surface roughness']") is not None
            assert graph.find("./connect[@to='surface base_color']") is not None
            if profile=='ocular/1':
                assert abs(float(bs.get('ior'))-1.376)<1e-6 and abs(float(bs.get('specular_ior_level'))-.2)<1e-6
            else:
                assert abs(float(bs.get('subsurface_scale'))-(.00076 if profile=='lip/1' else .00115))<1e-7
                assert graph.find("./connect[@to='surface normal']") is not None
        data['physicalSurfaceXMLExport']=profiles
    data['cyclesXMLExport']='pass'
    data['archiveGuideVertices']=len(native);data['archiveExpandedVertices']=len(dense['vertices'])
    xml.unlink()
    data.pop('plans');data.pop('samples')
    data.update(technical='pass',artistic='pending',provider='LS EGL stage',positionParity=max_error,normalParity=normal_error,uvParity=uv_error,motionDeltaNormalized=motion_delta,nativeFilmGeometry='pass',standaloneCycles='not exercised',mitsuba='not exercised')
    if not geometry_only:
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            engine=lom.Engine(Path(tmp)/'roundtrip.db')
            for d in docs:
                for o in d['stage3d']['objects']:
                    if o.get('rig',{}).get('hairDynamics'):o.update(hairPreview='cinematic',hairFinal='cinematic')
                record=engine.action(dict(action='import',document=d))['project']
                assert engine.action(dict(action='open',project=record['id']))['document']==d
        for kind,d,times in [('orbit',docs[0],list(range(0,17,2))),('motion',docs[1],[0,.5,1,1.5,2,2.5,3,3.5])]:
            files=render(d,out/kind,times,1920,1080)
            hashes=[hashlib.sha256(p.read_bytes()).hexdigest() for p in files]
            assert len(set(hashes))==len(times)
            assert all(Image.open(p).size==(1920,1080) for p in files)
            data[kind]=hashes
    (out/'receipt.json').write_text(json.dumps(data,indent=2))
    print(json.dumps(data,indent=2),flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--orbit',required=True);p.add_argument('--motion',required=True);p.add_argument('--output',required=True,type=Path);p.add_argument('--geometry-only',action='store_true');a=p.parse_args();run(a.orbit,a.motion,a.output,a.geometry_only)
