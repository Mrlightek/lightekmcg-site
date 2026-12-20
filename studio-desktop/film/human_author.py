"""Construct an editable human rig from the CC0 MakeHuman anatomy sources."""
import gzip,json,math,base64
from collections import defaultdict
from pathlib import Path
import numpy as np
from film.rig_runtime import axq,trs

ROOT=Path(__file__).resolve().parents[1]/"assets/film"
DATA=ROOT/"anatomy"

def read(name):return gzip.decompress((DATA/(name+".gz")).read_bytes()).decode()
def target(name,n):
    d=np.zeros((n,3))
    for line in read(name).splitlines():
        if line and line[0].isdigit():
            i,*x=line.split();d[int(i)]=[float(k) for k in x[:3]]
    return d

def build(age=1):
    import openmesh as om
    verts=[];uv_list=[];uv_by_vertex={};faces=defaultdict(list);group=""
    for line in (ROOT/"human.obj").read_text().splitlines():
        a=line.split()
        if not a:continue
        if a[0]=="v":verts.append([float(x) for x in a[1:4]])
        elif a[0]=="vt":uv_list.append([float(x) for x in a[1:3]])
        elif a[0]=="g":group=a[1]
        elif a[0]=="f":
            refs=[x.split("/") for x in a[1:]];faces[group].append([int(x[0])-1 for x in refs])
            for x in refs:
                if len(x)>1 and x[1]:uv_by_vertex.setdefault(int(x[0])-1,uv_list[int(x[1])-1])
    neutral=np.array(verts);v=(neutral+target("african-female-old.target",len(verts))*age)*.1
    # Keep source anatomical scale in metres. Fit is identity, bottom is actual floor.
    skeleton=json.loads(read("default.mhskel"));weights=json.loads(read("default_weights.mhw"))["weights"];bones=skeleton["bones"]
    names=list(bones);ids={name:i+1 for i,name in enumerate(names)}
    coords={n:v[skeleton["joints"][b["head"]]].mean(0) for n,b in bones.items()}
    nodes=[{"name":"Mesh","parent":-1}];bind=[]
    for n,b in bones.items():
        parent=b["parent"];offset=coords[n]-coords[parent] if parent else coords[n]
        nodes.append({"name":n,"parent":ids[parent] if parent else -1,"translation":offset.tolist()})
        mat=np.eye(4);mat[:3,3]=-coords[n];bind.append(mat.T.flatten().tolist())
    influences=defaultdict(list)
    for name,entries in weights.items():
        if name in ids:
            for i,w in entries:influences[i].append((ids[name]-1,w))
    # Helper garments are not included in many upstream skin weights.
    body=np.array(sorted(set(i for f in faces["body"] for i in f)))
    def influences_for(i):
        if not influences[i]:
            nearest=body[np.argmin(np.sum((v[body]-v[i])**2,axis=1))]
            return influences[nearest] or [(ids["head"]-1,1)]
        return influences[i]
    morph_names=["eye-left-closure","eye-right-closure","mouth-corner-puller","eyebrows-left-inner-up","eyebrows-right-inner-up"]
    morphs=[target(n+".target",len(v))*.1 for n in morph_names]
    parts=[];materials=[]
    def material(name,base,rough=.65,metal=0,texture=None,alpha=False):
        m={"name":name,"base":[*base,1],"roughness":rough,"metallic":metal}
        if texture:
            mime="png" if texture.endswith(".png") else "jpeg"
            m["baseMap"]="data:image/"+mime+";base64,"+base64.b64encode((DATA/texture).read_bytes()).decode()
        if alpha:m["alphaMode"]="MASK"
        materials.append(m);return len(materials)-1
    skin=material("Mature dark skin · photographic texture",[1,1,1],.54,texture="elder-skin.jpg")
    cloth=material("Tailored outfit",[.85,.80,.72],.76,texture="elegant-suit.jpg")
    skirt=material("Deep petrol woven skirt",[.045,.09,.105],.82)
    wrap=material("Copper-gold shawl",[.39,.15,.042],.8)
    hair=material("Silver natural hair",[1,1,1],.76,texture="afro-grey.png",alpha=True)
    white=material("Eye sclera",[.66,.61,.54],.23)
    iris=material("Dark brown iris",[.033,.014,.007],.28)
    def part(fs,slot,budget,expression=False,extra=0):
        if not fs:return
        keys=sorted(set(i for f in fs for i in f));mapping={i:j for j,i in enumerate(keys)}
        tri=np.array([[mapping[f[0]],mapping[f[i]],mapping[f[i+1]]] for f in fs for i in range(1,len(f)-1)],dtype=np.int32)
        points=v[keys].copy()
        if extra:
            rel=points.copy();rel[:,1]=0;rel[:,2]-=.05
            points+=rel*extra
        # Decimation preserves surviving input coordinates, weights and morph correspondence.
        if len(tri)>budget:
            m=om.TriMesh(points,tri);dec=om.TriMeshDecimater(m);h=om.TriMeshModQuadricHandle();dec.add(h);dec.initialize();dec.decimate_to_faces(0,budget);m.garbage_collection()
            new=m.points();keys=[keys[int(np.argmin(np.sum((points-x)**2,axis=1)))] for x in new];points=new.copy();tri=m.face_vertex_indices()
        joint=[];wts=[]
        for i in keys:
            a=sorted(influences_for(i),key=lambda x:-x[1])[:4];a += [(0,0)]*(4-len(a));total=sum(x[1] for x in a) or 1
            joint.append([x[0] for x in a]);wts.append([round(x[1]/total,7) for x in a])
        p={"node":0,"skin":0,"points":points.round(6).tolist(),"indices":tri.flatten().tolist(),"uv":[uv_by_vertex.get(i,[0,0]) for i in keys] if slot==skin else None,"joints":joint,"weights":wts,"material":slot}
        if expression:p["morphs"]=[{"name":n,"deltas":d[keys].round(6).tolist()} for n,d in zip(morph_names,morphs)]
        parts.append(p)
    def proxy(name,slot,rigid=False):
        # Use the proxy's barycentric fitting data, conserving source authored shape.
        lines=read(name+".mhclo").splitlines();i=next(i for i,l in enumerate(lines) if l.startswith("verts "))+1
        refs=[]
        scales=[]
        for axis in "xyz":
            row=next(x for x in lines if x.startswith(axis+"_scale")).split()
            j="xyz".index(axis)
            scales.append(abs((v[int(row[1]),j]-v[int(row[2]),j])*10)/float(row[3]))
        for l in lines[i:]:
            a=l.split()
            if not a or not a[0].isdigit():break
            if len(a)==1:refs.append(([int(a[0])],[1.],[0,0,0]))
            elif len(a)>=6:refs.append(([int(x) for x in a[:3]],[float(x) for x in a[3:6]],[float(x) for x in a[6:9]]))
            else:break
        ps=[];uv=[];fs=[]
        for l in read(name+".obj").splitlines():
            a=l.split()
            if not a:continue
            if a[0]=="v":ps.append([float(x)*.1 for x in a[1:4]])
            elif a[0]=="vt":uv.append([float(x) for x in a[1:3]])
            elif a[0]=="f":fs.append([tuple(int(y)-1 for y in x.split("/")[:2]) for x in a[1:]])
        assert len(ps)==len(refs),(name,len(ps),len(refs))
        positions=[];joint=[];wts=[]
        for p,(ix,weights_,offset) in zip(ps,refs):
            positions.append(np.sum(v[ix]*np.array(weights_)[:,None],axis=0)+np.array(offset)*np.array(scales)*.1)
            if rigid:a=[(ids["head"]-1,1)]
            else:
                acc=defaultdict(float)
                for index,w in zip(ix,weights_):
                    for j,k in influences_for(index):acc[j]+=max(0,w)*k
                a=sorted(acc.items(),key=lambda x:-x[1])[:4]
            a += [(0,0)]*(4-len(a));total=sum(x[1] for x in a) or 1
            joint.append([x[0] for x in a]);wts.append([round(x[1]/total,7) for x in a])
        lookup={};pp=[];pu=[];pj=[];pw=[];indices=[]
        for face in fs:
            face_indices=[]
            for vi,ui in face:
                k=(vi,ui)
                if k not in lookup:
                    lookup[k]=len(pp);pp.append(positions[vi].round(6).tolist());pu.append(uv[ui]);pj.append(joint[vi]);pw.append(wts[vi])
                face_indices.append(lookup[k])
            for i in range(1,len(face_indices)-1):indices.extend([face_indices[0],face_indices[i],face_indices[i+1]])
        parts.append({"node":0,"skin":0,"points":pp,"indices":indices,"uv":pu,"joints":pj,"weights":pw,"material":slot})
        covered=set()
        if "delete_verts" in lines:
            vals=" ".join(lines[lines.index("delete_verts")+1:]).split();i=0
            while i<len(vals):
                if not vals[i].isdigit():break
                a=int(vals[i])
                if i+2<len(vals) and vals[i+1]=="-":covered.update(range(a,int(vals[i+2])+1));i+=3
                else:covered.add(a);i+=1
        return covered
    covered=proxy("female_elegantsuit01",cloth)
    # Do not render hidden anatomy or intersect the fitted dress.
    head=[f for f in faces["body"] if (neutral[f,1].mean()>5 or neutral[f,1].mean()>4.3 and abs(neutral[f,0].mean())<.95) and not all(i in covered for i in f)]
    hands=[f for f in faces["body"] if abs(neutral[f,0].mean())>4.23 and neutral[f,1].mean()<2.65]
    legs=[f for f in faces["body"] if neutral[f,1].mean()<-3.3]
    part(head+hands+legs,skin,4900,True)
    proxy("afro01",hair,True)
    # Eye geometry from anatomical helper meshes. Front hemisphere assigned iris material.
    for group in ("helper-l-eye","helper-r-eye"):
        fs=faces[group];center=v[sorted(set(i for f in fs for i in f))].mean(0);zmax=max(v[i,2] for f in fs for i in f);zmin=min(v[i,2] for f in fs for i in f)
        front=[f for f in fs if v[f,2].mean()>zmax-.15*(zmax-zmin)]
        part([f for f in fs if f not in front],white,200);part(front,iris,100)
    # A separate pinned shawl is built as a deformable surface over the rear shoulder.
    # Each node initially follows the neck/spine skin; the free hem becomes Bullet cloth.
    garment=len(parts);rows,cols=12,15;points=[];joint=[];wts=[];indices=[]
    shoulder=coords["spine01"];y=shoulder[1]+.018
    for r in range(rows):
        a=r/(rows-1)
        for c in range(cols):
            u=c/(cols-1)*2-1
            points.append([.13+u*(.058+.01*a)*(1-.35*a**5),y+.062-.46*a-.023*abs(u),.153+.075*a+.010*math.cos(u*math.pi*2)])
            joint.append([ids["spine01"]-1,0,0,0]);wts.append([1,0,0,0])
    for r in range(rows-1):
        for c in range(cols-1):
            i=r*cols+c;indices.extend([i,i+cols,i+1,i+1,i+cols,i+cols+1])
    parts.append({"node":0,"skin":0,"points":points,"indices":indices,"uv":None,"joints":joint,"weights":wts,"material":wrap})
    # Keyframed authored source performance, retargeted by named joints into the actual skeleton.
    def channels(name,angles,axis):
        return {"node":ids[name],"path":"rotation","mode":"LINEAR","times":[0,.65,1.5,2.5,3.0],"values":[axq(axis,a) for a in angles]}
    def clip(name,look):
        return {"name":name,"channels":[channels("head",look,[0,1,0]),channels("neck03",[6,4,0,-3,-3],[1,0,0]),
            channels("spine01",[0,-2,-1,0,0],[0,1,0]),channels("upperarm01.L",[32]*5,[0,0,-1]),channels("upperarm01.R",[32]*5,[0,0,1])]}
    rig={"nodes":nodes,"skins":[{"joints":list(range(1,len(nodes))),"bind":bind}],"parts":parts,"materials":materials,
      "clips":[clip("Quiet recognition",[-14,-10,2,12,13]),clip("Lift toward the light",[-5,0,15,22,24])],
      "fit":{"center":[0,0,0],"size":1,"bottom":float(v[body,1].min())}}
    obj={"id":"granny","name":"Granny · anatomical study","kind":"character","x":0,"y":0,"z":0,"rotation":0,"height":1,"width":1,"depth":1,
      "color":"#9d6445","roughness":.58,"metallic":0,"assetFormat":"GLB","performer":True,"rig":rig,"clip":0}
    return json.loads(json.dumps(obj)),{"part":garment,"pins":list(range(cols)),"mass":.16,"stiffness":42,"colliders":[{"joint":ids["spine01"],"radius":.145,"offset":[0,-.03,.09]},{"joint":ids["spine02"],"radius":.15,"offset":[0,-.03,.10]}]}
