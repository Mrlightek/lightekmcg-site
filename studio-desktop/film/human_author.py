"""Construct an editable human rig from the CC0 MakeHuman anatomy sources."""
import gzip,json,math,base64,struct,zlib
from collections import defaultdict
from pathlib import Path
import numpy as np
from film.rig_runtime import axq,trs
from film.character_surface import skin_detail, iris_map, eye_mesh, groom, hair_ground_map, woven_madras

ROOT=Path(__file__).resolve().parents[1]/"assets/film"
DATA=ROOT/"anatomy"

MORPH_NAMES=["eye-left-closure","eye-right-closure","mouth-corner-puller","eyebrows-left-inner-up","eyebrows-right-inner-up","eye-left-slit","eye-right-slit","eyebrows-left-down","eyebrows-right-down","mouth-open","mouth-pursing","mouth-depression","mouth-elevation","mouth-compression","neck-platysma"]

def verify_sources():
    required=[ROOT/"human.obj",DATA/"elder-skin.jpg"]
    required += [DATA/(name+".gz") for name in (
        "african-female-young.target","african-female-old.target","default.mhskel",
        "default_weights.mhw","female_elegantsuit01.mhclo","female_elegantsuit01.obj",
        *(name+".target" for name in MORPH_NAMES))]
    missing=[p.name for p in required if not p.is_file() or not p.stat().st_size]
    if missing:raise ValueError("Restore the local anatomy library: "+", ".join(missing))
    for p in required:
        if p.suffix==".gz":gzip.decompress(p.read_bytes()).decode()
    return required


def read(name):return gzip.decompress((DATA/(name+".gz")).read_bytes()).decode()
def target(name,n):
    d=np.zeros((n,3))
    for line in read(name).splitlines():
        if line and line[0].isdigit():
            i,*x=line.split();d[int(i)]=[float(k) for k in x[:3]]
    return d

def floral_cotton(wardrobe="indigo"):
    """Original, tileable print, generated offline as a reusable material."""
    n=512;y,x=np.mgrid[:n,:n];u=x/n;v=y/n
    rgb=np.empty((n,n,3),float);rgb[:]=[35,66,77] if wardrobe=="indigo" else [115,56,34]
    # Staggered hand-sized botanical sprigs, deliberately quiet palette.
    for j in range(-1,5):
        for i in range(-1,5):
            cx=(i+.5*(j%2))*.25+.045;cy=j*.25+.055
            dx=(u-cx);dy=(v-cy)
            stem=np.exp(-((dx+.22*dy)/.0038)**2)*np.exp(-((dy-.018)/.04)**6)
            leaf=np.exp(-(((dx-.017)+.6*(dy-.025))/.015)**2-((dy-.025)/.009)**2)+np.exp(-(((dx+.02)-.6*(dy-.036))/.014)**2-((dy-.036)/.008)**2)
            for mask,col in [(stem,[103,144,117]),(leaf,[112,151,128])]:
                a=np.clip(mask,0,1)[...,None];rgb=rgb*(1-a)+np.array(col)*a
            for angle in np.linspace(0,2*math.pi,5,endpoint=False):
                px=dx-.014*math.cos(angle);py=dy-.014*math.sin(angle)
                a=np.exp(-(px*px+py*py)/.000055)[...,None];rgb=rgb*(1-a)+np.array([222,185,136])*a
            a=np.exp(-(dx*dx+dy*dy)/.000024)[...,None];rgb=rgb*(1-a)+np.array([181,105,79])*a
    fiber=2*np.sin(x*math.pi)+2*np.cos(y*math.pi)+1.2*np.sin((x+y)*.7)
    pixels=np.clip(rgb+fiber[...,None],0,255).astype(np.uint8)
    def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
    raw=b''.join(b'\0'+row.tobytes() for row in pixels)
    png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')
    return 'data:image/png;base64,'+base64.b64encode(png).decode()

from film.character_contract import design_profile

def build(age=1,design=None):
    design=design_profile(design)
    verts=[];uv_list=[];corner_faces=defaultdict(list);faces=defaultdict(list);group=""
    for line in (ROOT/"human.obj").read_text().splitlines():
        a=line.split()
        if not a:continue
        if a[0]=="v":verts.append([float(x) for x in a[1:4]])
        elif a[0]=="vt":uv_list.append([float(x) for x in a[1:3]])
        elif a[0]=="g":group=a[1]
        elif a[0]=="f":
            refs=[x.split("/") for x in a[1:]];faces[group].append([int(x[0])-1 for x in refs])
            corner_faces[group].append([(int(x[0])-1,int(x[1])-1) for x in refs])
    neutral=np.array(verts)
    adult=target("african-female-young.target",len(verts))
    v=(neutral+adult*(1-age)+target("african-female-old.target",len(verts))*age)*.1
    # Local shape accent: subtly soften the jaw and cheeks on near-elderly
    # variations. Bind points and garments are fitted to this geometry.
    x,y,z=v.T.copy();a=np.abs(x)
    face=np.exp(-((y-.666)/.065)**4)*np.exp(-((a-.047)/.038)**4)*np.clip((z-.10)/.045,0,1)
    v[:,1]-=.0045*age*face
    v[:,0]+=.0028*age*face*np.sign(x)
    # Nasolabial crease and lower eyelid pouch as sculpted geometry (not ink).
    line=.029+.34*(.698-y)
    fold=np.exp(-((a-line)/.0048)**2)*np.exp(-((y-.685)/.023)**4)*np.clip((z-.13)/.04,0,1)
    pouch=np.exp(-((a-.029)/.018)**2-((y-.703)/.008)**2)*np.clip((z-.13)/.025,0,1)
    v[:,2]+=age*(.0026*pouch-.0018*fold)
    # Shape choices alter the actual anatomic surface before fitting the rig.
    silhouette=np.exp(-((y-.663)/.078)**4)*np.exp(-((a-.047)/.035)**4)
    shape={"rounded":1,"angular":-1,"balanced":0}[design["face"]]
    v[:,0]+=.006*shape*silhouette*np.sign(x)
    v[:,2]+=.0032*shape*silhouette*np.clip((z-.09)/.055,0,1)
    # Narrow the eye aperture subtly by moving the anatomical lid region.
    eye_zone=np.exp(-((a-.030)/.019)**6)*np.exp(-((y-.718)/.012)**6)*np.clip((z-.143)/.014,0,1)
    v[:,1]-=.0009*eye_zone*np.tanh((y-.718)*800)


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
    morph_names=MORPH_NAMES
    morphs=[target(n+".target",len(v))*.1 for n in morph_names]
    parts=[];materials=[]
    def material(name,base,rough=.65,metal=0,texture=None,alpha=False):
        m={"name":name,"base":[*base,1],"roughness":rough,"metallic":metal}
        if texture:
            mime="png" if texture.endswith(".png") else "jpeg"
            m["baseMap"]="data:image/"+mime+";base64,"+base64.b64encode((DATA/texture).read_bytes()).decode()
        if alpha:m["alphaMode"]="MASK"
        materials.append(m);return len(materials)-1
    tint=[1,1,1] if design["complexion"]=="warm" else [.68,.56,.50]
    skin=material("Skin · photographic albedo and anatomical relief",tint,.58,texture="elder-skin.jpg")
    materials[skin]["subsurface"]=.12
    cloth=material("Botanical cotton blouse",[1,1,1],.78)
    materials[cloth]["baseMap"]=floral_cotton(design["wardrobe"])
    skirt=material("Woven skirt",[.035,.105,.153] if design["wardrobe"]=="indigo" else [.123,.045,.025],.82)
    wrap=material("Madras-inspired woven headwrap",[1,1,1],.77)
    materials[wrap]["baseMap"]=woven_madras()
    cap_material=material("Hair · close cropped roots",[1,1,1],.86);materials[cap_material]["baseMap"]=hair_ground_map()
    hair_slots=[material("Hair · dark coils",[.017,.014,.013],.79),material("Hair · pewter coils",[.065,.06,.056],.79),material("Hair · silver coils",[.17,.16,.15],.79)]
    iris=material("Eye · radial iris and sclera",[1,1,1],.12);materials[iris]["baseMap"]=iris_map()
    teeth=material("Natural ivory enamel",[.59,.50,.37],.32)
    tongue=material("Oral tissue",[.20,.045,.04],.57)
    lash=material("Eyelashes",[.033,.020,.017],.72)
    def part(fs,slot,expression=False,name=None,rigid=None):
        if not fs:return
        # Preserve full authored topology and actual corner UVs. Duplicated seam
        # vertices share identical positions, morphs and skin influences.
        lookup={};keys=[];uv=[];indices=[];joint=[];wts=[]
        for face in fs:
            ring=[]
            for i,u in face:
                k=(i,u) if slot==skin else (i,0)
                if k not in lookup:
                    lookup[k]=len(keys);keys.append(i);uv.append(uv_list[u]);
                    a=[(ids[rigid]-1,1)] if rigid else sorted(influences_for(i),key=lambda x:-x[1])[:4]
                    a += [(0,0)]*(4-len(a));total=sum(x[1] for x in a) or 1
                    joint.append([j for j,w in a]);wts.append([round(w/total,7) for j,w in a])
                ring.append(lookup[k])
            for i in range(1,len(ring)-1):indices.extend([ring[0],ring[i],ring[i+1]])
        p={"node":0,"skin":0,"points":v[keys].round(6).tolist(),"indices":indices,"uv":uv if slot==skin else None,"joints":joint,"weights":wts,"material":slot}
        if name:p["name"]=name
        if expression:p["morphs"]=[{"name":n,"deltas":d[keys].round(6).tolist()} for n,d in zip(morph_names,morphs)]
        parts.append(p)
    def proxy(name,slot,rigid=False,top_only=False):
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
            if top_only and np.mean([positions[x[0]][1] for x in face])<.09:continue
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
    covered=proxy("female_elegantsuit01",cloth,top_only=True)
    parts[-1]["uv"]=(np.array(parts[-1]["uv"])*3).tolist()
    parts[-1]["name"]="Botanical cotton blouse"
    # Do not render hidden anatomy or intersect the fitted dress.
    source=corner_faces["body"]
    def verts_of(f):return [i for i,u in f]
    def mean(f):return neutral[verts_of(f)].mean(0)
    head=[f for f in source if (mean(f)[1]>5 or mean(f)[1]>4.3 and abs(mean(f)[0])<.95) and not all(i in covered for i,u in f)]
    hands=[f for f in source if abs(mean(f)[0])>3.42 and mean(f)[1]<2.65]
    feet=[f for f in source if mean(f)[1]<-3.3 and v[verts_of(f),1].mean()<-.58]
    materials[skin]["normalMap"],materials[skin]["surfaceMap"]=skin_detail(v,head,uv_list,age)
    part(head,skin,True,name="Face, ears and neck")
    part(hands,skin,name="Hands and fingers")
    part(feet,skin,name="Feet and ankles")
    def weighted_surface(points,indices,slot,joint,uv=None,name=None):
        p={"node":0,"skin":0,"points":points,"indices":indices,"uv":uv,
            "joints":[[ids[joint]-1,0,0,0] for _ in points],"weights":[[1,0,0,0] for _ in points],"material":slot}
        if name:p["name"]=name
        parts.append(p)
    # Real eyeball surface fits the provided eye-bone position and measures.
    for side in "LR":
        group="helper-"+side.lower()+"-eye";points=v[sorted({i for f in faces[group] for i in f})];lo=points.min(0);hi=points.max(0);cent=(lo+hi)/2;rad=(hi-lo)/2
        cent[1]-=.0010;cent[2]+=.0006
        p,ind,uv=eye_mesh(cent,rad,seg=32,rings=16)
        weighted_surface(p,ind,iris,"eye."+side,uv,name="Eye "+side+" · independent gaze")
    part(corner_faces["helper-upper-teeth"],teeth,name="Upper dentition",rigid="head")
    part(corner_faces["helper-lower-teeth"],teeth,True,name="Lower dentition",rigid="jaw")
    part(corner_faces["helper-tongue"],tongue,True,name="Tongue",rigid="jaw")
    # Fitted coiffure reuses actual scalp surface, not an imported hairstyle image.
    tri=[[f[0][0],f[i][0],f[i+1][0]] for f in head for i in range(1,len(f)-1)]
    if design["hair"]=="coils":
        cap,curls=groom(v,tri,age,strands=750)
        weighted_surface(*cap[:2],cap_material,"head",cap[2],name="Fitted cropped hair roots")
        for j,(p,ind,uv) in enumerate(curls):
            if p:weighted_surface(p,ind,hair_slots[j],"head",uv,name=["Dark curls","Pewter curls","Silver curls"][j])
    else:
        # Cloth cap with fitted seams, overlapping pleats and a twisted tie.
        from film.character_surface import headwrap
        for name,p,ind,uv in headwrap(v,tri):weighted_surface(p,ind,wrap,"head",uv,name=name)
    # Construct a separate flared skirt around the fitted pelvis. It uses a
    # closed non-duplicated topology; the waistband pins stay on the body.
    garment=len(parts);rows,cols=17,28;points=[];indices=[]
    for r in range(rows):
        a=r/(rows-1);radx=.177+.055*math.sin(a*math.pi*.8)+.135*a;radz=.130+.05*a
        for c in range(cols):
            u=2*math.pi*c/cols;fold=.010*a*math.sin(11*u+.5*a)
            points.append([(radx+fold)*math.sin(u),.13-.73*a+.008*a*math.sin(7*u),.048+(radz+fold)*math.cos(u)])
    for r in range(rows-1):
        for c in range(cols):
            i=r*cols+c;j=r*cols+(c+1)%cols;indices.extend([i,i+cols,j,j,i+cols,j+cols])
    weighted_surface(points,indices,skirt,"root",name="Flared woven skirt")
    # Keyframed authored source performance, retargeted by named joints into the actual skeleton.
    def channels(name,angles,axis):
        return {"node":ids[name],"path":"rotation","mode":"LINEAR","times":[0,.65,1.5,2.5,3.0],"values":[axq(axis,a) for a in angles]}
    def clip(name,look):
        return {"name":name,"channels":[channels("head",look,[0,1,0]),channels("neck03",[6,4,0,-3,-3],[1,0,0]),
            channels("spine01",[0,-2,-1,0,0],[0,1,0]),channels("upperarm01.L",[32]*5,[0,0,-1]),channels("upperarm01.R",[32]*5,[0,0,1])]}
    rig={"nodes":nodes,"skins":[{"joints":list(range(1,len(nodes))),"bind":bind}],"parts":parts,"materials":materials,
      "clips":[clip("Quiet recognition",[-14,-10,2,12,13]),clip("Lift toward the light",[-5,0,15,22,24])],
      "fit":{"center":[0,0,0],"size":1,"bottom":float(v[body,1].min())}}
    obj={"id":"granny","name":"Anatomical character","kind":"character","x":0,"y":0,"z":0,"rotation":0,"height":1,"width":1,"depth":1,
      "color":"#9d6445","roughness":.58,"metallic":0,"assetFormat":"GLB","performer":True,"materialStyles":{str(skin):"skin",**{str(i):"hair" for i in [cap_material,*hair_slots]}},"characterDesign":{"version":1,"age":age,**design},"rig":rig,"clip":0}
    return json.loads(json.dumps(obj)),{"solver":"pbd","part":garment,"pins":list(range(cols*2)),"mass":.25,"stiffness":70,"colliders":[{"joint":ids["upperleg01."+side],"toJoint":ids["lowerleg01."+side],"radius":.085} for side in ("L","R")]+[{"joint":ids["lowerleg01."+side],"toJoint":ids["foot."+side],"radius":.06} for side in ("L","R")]}
