"""WDD: verify actual posed dense groom, JS/native parity and local stage pixels."""
import argparse,hashlib,json,subprocess,sys
from pathlib import Path
from copy import deepcopy
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from film.hair_render import stage_plans,posed_mesh,material,frame_vertices
from film.rig_runtime import skin,placement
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
    first={}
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
            if time==0:first[i]=local
            else:motion_delta=max(motion_delta,float(np.linalg.norm(local-first[i],axis=1).max()))
    assert max_error<2e-6 and uv_error<2e-6 and normal_error<2e-5,(max_error,uv_error,normal_error)
    assert motion_delta>.001,motion_delta
    assert material(dict(roughness=.2,metalness=.6))['metalness']==0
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
    packet=dict(id='test-hair',indices=dense['indices'].tolist(),uv=dense['uv'].tolist(),material=mat,
                hairRender=dict(plan=plan,bottom=obj['rig']['fit']['bottom'],placements=[m.tolist()]))
    payload=dict(scene=scene,assets={a['id']:a['id'] for a in scene['filmAssets']},parts=[packet],
                 frames=1,duration=bound['duration'],mode='still',shot=bound['shots'][0],width=1920,height=1080)
    xml=out/'hair-geometry.xml'
    write_scene(payload,{'test-hair':np.asarray([native],dtype=np.float32)},0,xml)
    mesh=ET.parse(xml).getroot().find("./state[@shader='test-hair']/mesh")
    assert len(mesh.attrib['P'].split())==dense['vertices'].size
    assert len(mesh.attrib['verts'].split())==len(dense['indices'])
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
