"""Actual geometry, pose and collision operations from the local filmmaking runtime."""
import argparse,json,math,os,re,subprocess,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_scene as fs

def helper():
    p=os.environ.get("LIGHTEK_FILM_GEOMETRY")
    if not p:p=str(Path.home()/".lightek-studio/film-runtime/bin/ltk-film-geometry")
    if not Path(p).is_file():raise ValueError("Build the native OpenSubdiv/Ozz geometry executable first.")
    return p

def native(mode,body):
    r=subprocess.run([helper(),mode],input=body,text=True,capture_output=True,timeout=90)
    if r.returncode:raise ValueError("Native "+mode+" evaluation failed: "+r.stderr[-500:])
    return r.stdout

def mesh(data=None,level=0):
    import openmesh as om
    with tempfile.TemporaryDirectory() as tmp:
        source=Path(tmp)/"source.obj"
        source.write_bytes(data if data is not None else (fs.ROOT/"assets/film/human.obj").read_bytes())
        # Import geometry only; skip material-file directives to avoid external file access.
        lines=source.read_text(errors="strict").splitlines()
        fs.req(all(not line.lstrip().startswith(("mtllib ","call ","csh ")) for line in lines),"External OBJ references are unsupported.")
        m=om.read_polymesh(str(source))
        fs.req(3<=m.n_vertices()<=100000 and 1<=m.n_faces()<=100000,"Mesh exceeds native geometry limit.")
        out={"vertices":m.n_vertices(),"edges":m.n_edges(),"faces":m.n_faces(),"engine":"OpenMesh"}
        if level:
            # Authoring geometry is retained; the refined derivative is geometry-only (no UV/rig overwrite).
            verts=m.points();faces=[[v.idx() for v in m.fv(f)] for f in m.faces()]
            body="{} {} {}\n".format(len(verts),len(faces),level)+"".join(" ".join(map(str,v))+"\n" for v in verts)+"".join(str(len(f))+" "+" ".join(map(str,f))+"\n" for f in faces)
            obj=native("subdivide",body)
            derived=Path(tmp)/"detail.obj";derived.write_text(obj)
            out["derived"]=fs.embedded("anatomy-detail",derived,"model/obj","MakeHuman CC0 base; OpenSubdiv geometry derivative","CC0-1.0")
            out["refinedVertices"]=sum(1 for l in obj.splitlines() if l.startswith("v "))
            out["refinedFaces"]=sum(1 for l in obj.splitlines() if l.startswith("f "))
            out["subdivisionEngine"]="OpenSubdiv CPU"
        return out

def blend(req):
    a,b,w=req.get("a"),req.get("b"),req.get("weight")
    fs.req(type(a) is list and type(b) is list and 0<len(a)==len(b)<=512 and fs.num(w,0,1),"Invalid pose blend.")
    lines=[]
    for x,y in zip(a,b):
        for pose in (x,y):
            fs.req(type(pose) is list and len(pose)==7 and all(fs.num(v,-1000,1000) for v in pose),"Invalid local joint transform.")
            fs.req(abs(sum(q*q for q in pose[3:])-1)<.01,"Expected normalized quaternion.")
            lines.append(" ".join(map(str,pose)))
    out=native("blend",f"{len(a)} {w}\n"+"\n".join(lines)+"\n")
    poses=[[float(x) for x in line.split()] for line in out.splitlines()]
    fs.req(len(poses)==len(a) and all(len(p)==7 and all(math.isfinite(v) for v in p) for p in poses),"Invalid Ozz result.")
    return {"engine":"Ozz Animation","poses":poses}

def physics(req):
    import pybullet as pb
    o=req["object"];seconds=req["duration"];mass=req.get("mass",1)
    fs.req(o.get("shape")=="cube" and fs.vec(o.get("size"),.005,100) and fs.vec(o.get("position"),-100,100) and fs.num(mass,.01,100) and fs.num(seconds,1,15),"Unsupported physical object.")
    pid=pb.connect(pb.DIRECT)
    try:
        pb.setGravity(0,-9.81,0,physicsClientId=pid)
        pb.setTimeStep(1/240,physicsClientId=pid)
        # Explicit Y-up floor and box collision shape.
        floor=pb.createCollisionShape(pb.GEOM_PLANE,planeNormal=[0,1,0],physicsClientId=pid)
        pb.createMultiBody(0,floor,physicsClientId=pid)
        shape=pb.createCollisionShape(pb.GEOM_BOX,halfExtents=[x/2 for x in o["size"]],physicsClientId=pid)
        p=pb.createMultiBody(mass,shape,basePosition=o["position"],baseOrientation=pb.getQuaternionFromEuler([math.radians(v) for v in o["rotation"]]),physicsClientId=pid)
        pb.changeDynamics(p,-1,restitution=.15,lateralFriction=.65,physicsClientId=pid)
        keys=[]
        for f in range(round(seconds*24)):
            pos,q=pb.getBasePositionAndOrientation(p,physicsClientId=pid)
            angles=[math.degrees(v) for v in pb.getEulerFromQuaternion(q)]
            keys.append({"id":str(f),"time":f/24,"position":list(pos),"rotation":angles})
            for _ in range(10):pb.stepSimulation(physicsClientId=pid)
        return {"engine":"Bullet Physics","keys":keys}
    finally:pb.disconnect(pid)

if __name__=="__main__":
    q=json.load(sys.stdin);op=q.get("operation")
    if op in ("laiImage","laiMesh","laiCurves"):
        from film.lai_v1.preview import run
        result=run(q)
    elif op=="atelier":
        from film.lai_v1.library import build,operate
        result=operate(q["doc"],q["request"]) if "doc" in q else build(q["request"])
    elif op=="surfaceCatalog":
        from film.surface_library import catalog,maps
        result=[dict(item,preview=maps(item["id"],112)["texture"]) for item in catalog()]
    elif op=="surface":
        from film.surface_library import maps,dress
        result=maps(q["key"]) if "key" in q else dress(q["doc"],q["actor"])
    elif op=="mesh":result=mesh(level=q.get("level",0))
    elif op=="blend":result=blend(q)
    elif op=="physics":result=physics(q)
    elif op=="contact":
        from film.contact_ik import bake,planted
        obj,contact=(q["object"],q["contact"]) if q["contact"] is not None else planted(q["object"],q["duration"])
        result=bake(obj,contact,q["duration"]);result["request"]=contact
    elif op=="human":
        from film.human_author import build
        age=q.get("age",1)
        fs.req(fs.num(age,0,1),"Invalid anatomy variation.")
        obj,cloth=build(age,q.get("design"))
        result={"object":obj,"cloth":cloth}
    else:raise ValueError("Unknown native film operation.")
    print(json.dumps(result))
