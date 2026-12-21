"""Integration test. Requires the full local film runtime, including both Cycles providers."""
import base64, hashlib, json, subprocess, sys, tempfile, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom, film_jobs
from film.engine_registry import TOOLS


def fixture(mesh=False):
    import struct,zlib
    def chunk(key,data):
        return struct.pack(">I",len(data))+key+data+struct.pack(">I",zlib.crc32(key+data))
    image=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">2I5B",128,64,8,2,0,0,0))
    image+=chunk(b"IDAT",zlib.compress((b"\0"+bytes([80,120,180])*128)*64))+chunk(b"IEND",b"")
    def asset(key,mime,data):
        return dict(id=key,name=key,sha256=hashlib.sha256(data).hexdigest(),
                    data="data:"+mime+";base64,"+base64.b64encode(data).decode())
    rig=dict(nodes=[dict(name="Root",parent=-1)],skins=[],fit=dict(center=[0,0,0],bottom=0,size=1),
        materials=[dict(base=[1,.4,.2,1],roughness=.4,metallic=0)],
        parts=[dict(points=[[-.5,0,0],[.5,0,0],[0,1,0]],indices=[0,1,2],node=0)],
        clips=[dict(channels=[dict(node=0,path="translation",mode="LINEAR",times=[0,1],values=[[0,0,0],[1,0,0]])])])
    actor=dict(id="actor",kind="character",rig=rig,color="#aa8888",width=1,height=1,depth=1,
               x=0,y=0,z=0,rotation=0,roughness=.5,metallic=0,
               filmBlend=dict(id="mix",clip=0,keys=[dict(time=0,value=.5)]))
    scene=dict(schema="lightek.film-scene/1",shot="s",stageBinding=True,
        filmAssets=[asset("sky","image/png",image)],
        filmMaterials=[dict(id="m",name="red",color=[.6,.2,.1],metalness=0,roughness=.5)],
        filmCamera=dict(id="camera",start=[0,1,5],end=[0,1,4],target=[0,.5,0],fstop=5),
        filmGrade=dict(id="grade",exposure=0),
        filmEnvironment=dict(id="env",asset="sky",strength=.4,rotation=0),
        filmLights=[dict(id="key",name="Key",power=5,size=1,color=[1,1,1],position=[1,2,2],target=[0,0,0])],
        filmObjects=[dict(id="box",name="Box",shape="cube",position=[-.6,1,0],rotation=[0,0,0],size=[.4]*3,material="m")])
    if mesh:
        scene["filmAssets"].append(asset("model","model/obj",b"v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n"))
        scene["filmObjects"].append(dict(scene["filmObjects"][0],id="quad",shape="obj",asset="model"))
        scene["filmAtmosphere"]=dict(id="fog",center=[0,0,0],size=[1]*3,color=[1]*3,density=.1,
                                     field=dict(resolution=16,seed=5,variation=.5))
    return dict(format="lightek.studio",version=1,title="Direction",duration=1,actors=[],lines=[],
        shots=[dict(id="s",name="Shot",target="both",focal=40)],stage3d=dict(objects=[actor]),filmScene=scene)


def test(root):
    engine=lom.Engine(root/"db.sqlite3")
    projects=[engine.action(dict(action="import",document=fixture(m)))["project"] for m in (False,True)]
    def call(project,program):
        return engine.action(dict(action="intelligenceRun",project=project["id"],revision=project["revision"],program=program))["result"]
    entries=engine.action(dict(action="intelligenceCatalog"))["capabilities"]
    commands={e["engine"]:e["program"] for e in entries if e["selector"].startswith("film.")}
    assert set(commands)==set(TOOLS)
    commands["Director"]='Nevaeh.directFilm(look: "intimate", mode: "still")'
    commands["Clip"]='Nevaeh.directFilm(look: "auto", mode: "clip")'
    errors=[]
    for name,program in commands.items():
        if sys.argv[1:] and name not in sys.argv[1:]:continue
        p=projects[int(name in ("OpenMesh","OpenSubdiv","OpenVDB"))]
        job=call(p,program)
        history=engine.action(dict(action="intelligenceHistory",project=p["id"],revision=p["revision"]))
        assert history["runs"][0]["job"]==job["job"]
        folder=film_jobs.folder_for(engine,job)
        deadline=time.monotonic()+3600
        while job["job"] in film_jobs.RUNNING and time.monotonic()<deadline:time.sleep(.1)
        result=call(p,'Nevaeh.filmResult(job: "'+job["job"]+'")')
        if result["status"]!="completed":
            errors.append(name)
            print(name,(folder/"worker.log").read_text()[-1300:],flush=True)
            continue
        r=result["receipt"]
        assert r["engine"]==("Mitsuba" if name in ("Director","Clip") else name)
        for file in r["artifacts"]:
            data=base64.b64decode(engine.action(dict(action="filmArtifact",job=job["job"],file=file))["data"])
            assert data
            if file=="preview.png":assert data.startswith(b"\x89PNG")
            if file=="master.mp4":
                subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(folder/file),"-f","null","-"],check=True)
            if file=="take.ltkstudio":
                take=json.loads(data)
                if name in ("Director","Clip"):assert take["shots"][0]["focal"]==48.8
                else:assert len(take["filmScene"]["filmObjects"][0]["filmMotion"]["keys"])==24
                engine.action(dict(action="import",document=take))
        if name=="Clip":assert "master.mp4" in r["artifacts"] and r["frames"]==24 and r["look"]=="intimate"
        if name=="OpenSubdiv":assert r["refinedFaces"]==4
        if name=="OpenVDB":assert r["roundTrip"] and r["activeVoxels"]>0
        if name=="Ozz Animation":assert abs(r["worldTransforms"][0][0][3]-.25)<.001
        print(name,"PASS",r["artifacts"],flush=True)
    assert not errors,errors
    other=next(project for project in projects if project["id"]!=p["id"])
    for project,expr in [(other,'Nevaeh.filmResult(job: "'+job["job"]+'")'),
                         (dict(p,revision=0),program),(p,'Nevaeh.directFilm(look: "unknown", mode: "clip")')]:
        try:call(project,expr)
        except ValueError:continue
        raise AssertionError(expr)


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:test(Path(tmp))
