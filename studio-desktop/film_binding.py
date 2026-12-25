"""Shared LOM stage bindings and procedural performance contracts."""
from copy import deepcopy
import math
import re
import base64
import hashlib
from film_scene import num,vec,req,preset,validate as validate_scene
from film.ocular_rig import facial_controls,validate_ocular_rig

def validate_surface_links(rig):
    """The native film boundary must preserve the same welded edit contract."""
    found = {}
    for p in rig.get("parts", []):
        if "surfaceLinks" not in p:
            continue
        group, links = p.get("surfaceGroup"), p["surfaceLinks"]
        req(isinstance(group, str) and 0 < len(group) <= 160 and isinstance(links, list)
            and len(links) == len(p["points"]) and all(type(i) is int and 0 <= i <= 90000 for i in links)
            and "joints" in p and "weights" in p, "Invalid welded surface links.")
        for i, link in enumerate(links):
            key = group, link
            if key not in found:
                found[key] = p, i
                continue
            q, j = found[key]
            req(p["points"][i] == q["points"][j] and p["joints"][i] == q["joints"][j]
                and p["weights"][i] == q["weights"][j], "Joined surface border must move and bind together.")
            if p.get("normals") is not None and q.get("normals") is not None:
                req(p["normals"][i] == q["normals"][j], "Joined surface normals must match.")
            pm = {m["name"]: m["deltas"][i] for m in p.get("morphs", [])}
            qm = {m["name"]: m["deltas"][j] for m in q.get("morphs", [])}
            req(all(pm.get(name, [0, 0, 0]) == qm.get(name, [0, 0, 0]) for name in pm.keys() | qm.keys()),
                "Joined surface morph must move together.")

    for p in rig.get("parts",[]):
        if "lidAttachments" not in p:continue
        a=p["lidAttachments"]
        req(type(a) is dict and type(a.get("surfaceGroup")) is str and type(a.get("roots")) is list and 0<len(a["roots"])<=64 and "joints" in p and "weights" in p,"Invalid eyelash surface attachment.")
        occupied=set()
        for r in a["roots"]:
            req(type(r) is dict and type(r.get("rootVertices")) is list and len(r["rootVertices"])==3 and all(type(k) is int and 0<=k<len(p["points"]) for k in r["rootVertices"]) and type(r.get("lidLink")) is int,"Invalid eyelash strand attachment indices.")
            roots=r["rootVertices"];tip=r.get("tipVertex")
            req(roots==list(range(roots[0],roots[0]+3)) and type(tip) is int and tip==roots[0]+9 and tip<len(p["points"]),"Invalid eyelash strand attachment indices.")
            key=(a["surfaceGroup"],r["lidLink"]);req(key in found,"Eyelash attachment requires its measured lid vertex.")
            q,j=found[key]
            mean=lambda values:[sum(values[v][k] for v in roots)/3 for k in range(3)]
            req(math.dist(mean(p["points"]),q["points"][j])<=3e-6,"Eyelash root must remain on its measured lid.")
            for k in range(roots[0],tip+1):
                req(k not in occupied and p["joints"][k]==q["joints"][j] and p["weights"][k]==q["weights"][j],"Eyelash attachment weights must follow the lid.")
                occupied.add(k)
            pm={m["name"]:mean(m["deltas"]) for m in p.get("morphs",[])};qm={m["name"]:m["deltas"][j] for m in q.get("morphs",[])}
            req(all(math.dist(pm.get(n,[0,0,0]),qm.get(n,[0,0,0]))<=3e-6 for n in pm.keys()|qm.keys()),"Eyelash root morph must follow the lid.")
        req(len(occupied)==len(p["points"]),"Every eyelash fiber requires its lid attachment.")


def validate(doc):
    s=doc.get("filmScene",{})
    if not s.get("stageBinding"):return
    req(s["stageBinding"] is True,"Invalid stage binding.")
    stage=doc.get("stage3d",{})
    objects=stage.get("objects")
    req(type(objects) is list and 0<len(objects)<=24,"Create a 3D stage first.")
    ids=set();total_triangles=0
    for o in objects:
        req(type(o) is dict and type(o.get("id")) is str and re.fullmatch(r"[A-Za-z0-9_-]{1,100}",o["id"]) and o["id"] not in ids,"Duplicate or invalid stage identity.")
        # IDs only ever become internal numeric renderer keys, never filesystem paths.
        ids.add(o["id"])
        req(isinstance(o.get("color"),str) and re.fullmatch(r"#[0-9a-fA-F]{6}",o["color"]) and num(o.get("roughness"),0,1) and num(o.get("metallic"),0,1),"Invalid stage material.")
        req(o.get("kind") in ("character","box","sphere","cylinder","mesh"),"Native render supports rigged characters, meshes and basic geometry; unsupported object in stage.")
        req(all(num(o.get(k),.05,12) for k in ("width","height","depth")) and all(num(o.get(k),-12,12) for k in ("x","y","z")) and num(o.get("rotation"),-180,180),"Invalid stage placement.")
        req(not o.get("motion") and not o.get("power"),"Bake stage physics/power effects before a native film render.")
        req(o.get("kind")!="mesh" or ("geometry" in o and not o.get("topology")),"Bake procedural topology to a mesh before native output.")
        req(all(o.get(k, "guide" if k=="hairPreview" else "cinematic") in ("guide","detail","cinematic") for k in ("hairPreview","hairFinal")),"Invalid hair render quality.")
        if o.get("kind")!="character":continue
        r=o.get("rig",{});parts=r.get("parts",[]);nodes=r.get("nodes",[]);skins=r.get("skins",[]);clips=r.get("clips",[])
        req(0<len(nodes)<=256 and 0<len(parts)<=128 and len(skins)<=128 and len(clips)<=24,"Invalid character rig size.")
        count=sum(len(p.get("indices",[])) for p in parts)//3;total_triangles+=count
        req(count<=90000 and total_triangles<=120000,"Character or stage exceeds the bounded mesh budget.")
        def idx(i,n):return type(i) is int and 0<=i<n
        for i,n in enumerate(nodes):
            req(isinstance(n.get("name"),str) and 0<len(n["name"])<=100,"Invalid joint name.")
            for k,size in (("translation",3),("rotation",4),("scale",3),("matrix",16)):
                if k in n:req(type(n[k]) is list and len(n[k])==size and all(num(v,-10000,10000) for v in n[k]),"Invalid joint transform.")
            req(n.get("parent")==-1 or idx(n.get("parent"),len(nodes)),"Invalid skeleton parent.")
            seen=set()
            while i!=-1:
                req(i not in seen,"Cyclic skeleton.");seen.add(i);i=nodes[i]["parent"]
        if 'hairDynamics' in r:
            from film.hair_dynamics import validate
            validate(r['hairDynamics'],nodes)
        for sk in skins:
            req(len(sk["joints"])==len(sk["bind"]) and 0<len(sk["joints"])<=256 and all(idx(j,len(nodes)) for j in sk["joints"]) and all(len(b)==16 and all(num(v,-10000,10000) for v in b) for b in sk["bind"]),"Invalid inverse bind matrices.")
        cfg=r.get('hairDynamics',{})
        if 'profileJoints' in cfg:
            bound=set(skins[0]['joints']) if skins else set()
            req(all(j in bound for j in cfg['profileJoints']+[nodes[l['mid']]['parent'] for l in cfg['locks']]),'Pose-aware hair collision joints need inverse bind matrices.')
        mats=r.get("materials",[]);req(type(mats) is list and len(mats)<=64,"Invalid character material list.")
        from film.character_contract import valid_map,MAP_KEYS
        if "characterDesign" in o:
            from film.character_contract import design_profile
            profile=o["characterDesign"];req(isinstance(profile,dict) and profile.get("version")==1 and num(profile.get("age"),0,1),"Invalid character design metadata.");design_profile({k:v for k,v in profile.items() if k not in ("version","age")})
        for m in mats:
            req(type(m.get("base")) is list and len(m["base"])==4 and all(num(x,0,1) for x in m["base"]) and num(m.get("roughness"),0,1) and num(m.get("metallic"),0,1),"Invalid character material.")
            req("physicalSurface" not in m or m["physicalSurface"] in ("skin/1","ocular/1","lip/1"),"Invalid physical surface profile.")
            if m.get("physicalSurface"):
                req(all(m.get(k) for k in ("baseMap","surfaceMap")+(("normalMap",) if m["physicalSurface"] in ("skin/1","lip/1") else ())),"Physical surface requires its embedded optical maps.")
            req(all(k not in m or valid_map(m[k]) for k in MAP_KEYS),"Invalid character material map.")
        for p in parts:
            req("material" not in p or idx(p["material"],len(mats)),"Invalid character material slot.")
            v=p["points"];f=p["indices"];req(3<=len(v)<=40000 and all(vec(x,-100,100) for x in v) and len(f)%3==0 and all(idx(i,len(v)) for i in f) and idx(p["node"],len(nodes)),"Invalid mesh topology.")
            uv=p.get("uv");req(uv is None or isinstance(uv,list) and len(uv)==len(v) and all(isinstance(x,list) and len(x)==2 and all(num(y,-100,100) for y in x) for x in uv),"Invalid UV coordinates.")
            if "skin" in p:
                req(idx(p["skin"],len(skins)) and len(p["joints"])==len(v)==len(p["weights"]) and all(len(j)==4 and all(idx(i,len(skins[p["skin"]]["joints"])) for i in j) for j in p["joints"]) and all(len(w)==4 and all(num(x,0,1) for x in w) for w in p["weights"]),"Invalid skin influences.")
            if "morphs" in p:
                req(len(p["morphs"])<=32 and all(len(m["deltas"])==len(v) and all(vec(d,-2,2) for d in m["deltas"]) for m in p["morphs"]),"Invalid facial target.")
        validate_surface_links(r)
        validate_ocular_rig(r)
        req(o.get("clip",-1)==-1 or idx(o["clip"],len(clips)),"Invalid selected animation.")
        for c in clips:
            req(len(c["channels"])<=256,"Animation channel limit.")
            for ch in c["channels"]:
                t=ch["times"];v=ch["values"];req(idx(ch["node"],len(nodes)) and ch["path"] in ("translation","rotation","scale") and ch["mode"] in ("LINEAR","STEP","CUBICSPLINE") and 0<len(t)<=40000 and all(num(x,0,3600) for x in t) and all(b>a for a,b in zip(t,t[1:])) and len(v)==len(t)*(3 if ch["mode"]=="CUBICSPLINE" else 1) and all(len(x)==(4 if ch["path"]=="rotation" else 3) and all(num(y,-10000,10000) for y in x) for x in v),"Invalid animation channel.")
        fit=r.get("fit",{});req(vec(fit.get("center"),-100,100) and num(fit.get("size"),.00001,100) and num(fit.get("bottom"),-100,100),"Invalid rig fitting.")
        def curve(keys):
            req(type(keys) is list and 0<len(keys)<=256 and all(num(k.get("time"),0,doc["duration"]) and num(k.get("value"),0,1) for k in keys) and all(a["time"]<b["time"] for a,b in zip(keys,keys[1:])),"Invalid performance curve.")
        for rule in o.get("ik",[]):
            req(idx(rule.get("root"),len(nodes)) and idx(rule.get("tip"),len(nodes)) and vec(rule.get("target"),-12,12) and num(rule.get("influence"),0,1),"Invalid IK chain.")
        if "filmBlend" in o:
            b=o["filmBlend"];req(idx(b.get("clip"),len(clips)),"Unknown blend clip.");curve(b["keys"])
        names=facial_controls(r)
        if "morphWeights" in o:
            w=o["morphWeights"];req(type(w) is dict and set(w)<=names and all(num(v,0,1) for v in w.values()),"Unknown or invalid facial control.")
        if "filmExpressions" in o:
            expressions=o["filmExpressions"]
            req(type(expressions) is dict and set(expressions)<=names,"Unknown facial shape.")
            for keys in expressions.values():curve(keys)
        if "filmCloth" in o:
            c=o["filmCloth"];req(c.get("solver","bullet") in ("bullet","pbd"),"Unknown cloth solver.");req(idx(c.get("part"),len(parts)),"Choose a garment mesh part.")
            req("+" not in parts[c["part"]].get("surfaceGroup",""),"Joined garment requires a group-wide cloth solve.")
            n=len(parts[c["part"]]["points"]);pins=c.get("pins")
            req(n<=2000 and type(pins) is list and 1<=len(pins)<n and len(set(pins))==len(pins) and all(idx(i,n) for i in pins) and num(c.get("mass",.18),.01,5) and num(c.get("stiffness",35),1,100),"Invalid cloth pins or material.")
            req(len(c.get("colliders",[]))<=24 and all(idx(k.get("joint"),len(nodes)) and num(k.get("radius"),.01,1) and ("toJoint" not in k or idx(k["toJoint"],len(nodes))) and vec(k.get("offset",[0,0,0]),-2,2) for k in c.get("colliders",[])),"Invalid cloth collider.")
    material_bindings(s,objects)
    sh=next((x for x in doc["shots"] if x["id"]==s["shot"]),None)
    if sh and "camera3d" in sh:
        c=sh["camera3d"]
        req(all(num(c.get(k),-180,180) for k in ("azimuth","elevation")) and num(c.get("distance"),.1,100) and all(num(c.get(k),-30,30) for k in ("targetX","targetY","targetZ")),"Invalid bound camera.")
    a=s.get("filmAtmosphere")
    if a is not None:req(vec(a.get("center"),-30,30) and vec(a.get("size"),.05,60) and vec(a.get("color"),0,1) and num(a.get("density"),0,2) and num(a.get("anisotropy",0),-.8,.8),"Invalid participating medium.")

    if a and "field" in a:
        f=a["field"];req(type(f) is dict and type(f.get("resolution")) is int and 16<=f["resolution"]<=96 and type(f.get("seed")) is int and 0<=f["seed"]<=2147483647 and num(f.get("variation"),0,1),"Invalid sparse density field.")

def material_bindings(scene, objects):
    rows=scene.get("materialBindings",[])
    req(type(rows) is list and len(rows)<=1536,"Invalid surface assignments.")
    materials={m["id"]:m for m in scene["filmMaterials"] if "cutout" not in m}
    targets={o["id"]:o["rig"] for o in objects if o["kind"]=="character"}
    result={}
    for row in rows:
        req(type(row) is dict and set(row)=={"object","slot","material"},"Invalid surface override.")
        key,slot,m=row["object"],row["slot"],row["material"]
        req(type(key) is str and key in targets and type(slot) is int and type(m) is str and m in materials,"Unknown character or material.")
        parts=[p for p in targets[key]["parts"] if p.get("material")==slot]
        req(parts and (key,slot) not in result,"Unknown or duplicate character surface.")
        if any(k in materials[m] for k in ("texture","roughTexture","metalTexture","normalTexture")):
            req(all(p.get("uv") for p in parts),"Textured overrides require UVs.")
        result[key,slot]=m
    return result


def character_review_scene():
    """Neutral studio lighting for checking actual skin, hair, eyes and cloth.

    A small constant HDR environment is real radiance, not a generated preview.
    No unrelated scene assets, character geometry or materials are imported.
    """
    ambient=b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n"+bytes([128,128,128,129])*32
    asset=dict(id="neutral",name="Neutral ambient",source="LS procedural neutral radiance",license="Lightek-owned",
               sha256=hashlib.sha256(ambient).hexdigest(),data="data:application/x-radiance;base64,"+base64.b64encode(ambient).decode("ascii"))
    return dict(schema="lightek.film-scene/1",shot="master",stageBinding=True,filmAssets=[asset],
        filmMaterials=[dict(id="ground",name="Neutral matte floor",color=[.23,.23,.23],roughness=.82,metalness=0)],
        filmObjects=[dict(id="floor",name="Review floor",shape="rectangle",material="ground",position=[0,0,0],size=[16,16,1],rotation=[-90,0,0])],
        filmLights=[
            dict(id="key",name="Soft key",position=[-2.4,3.1,3.8],target=[0,1.0,0],color=[1,.96,.92],power=6,size=3),
            dict(id="fill",name="Neutral fill",position=[2.3,2.0,3],target=[0,1.0,0],color=[.96,.98,1],power=3,size=2.5),
            dict(id="rim",name="Hair rim",position=[.8,3.3,-2.4],target=[0,1.15,0],color=[1,.98,.95],power=5,size=2)],
        filmCamera=dict(id="camera",start=[0,1,5.2],end=[0,1,5.2],target=[0,1,0],fstop=8),
        filmEnvironment=dict(id="ambient",asset="neutral",strength=.25,rotation=0),filmGrade=dict(id="grade",exposure=0))

def bind_stage(doc,shot_id=None,profile=None,renderer=None):
    """Native camera/light defaults; geometry remains in the single stage3d tree."""
    d=deepcopy(doc);req(d.get("format")=="lightek.studio" and d.get("stage3d",{}).get("objects"),"Create a 3D stage first.")
    req(profile in (None,"character-review"),"Unknown film binding profile.")
    req(renderer in (None,"mitsuba","cycles","cycles-host"),"Unsupported local render provider.")
    existing=d.get("filmScene")
    if existing and existing.get("stageBinding"):
        s=existing
    elif profile=="character-review":
        s=character_review_scene();d["filmScene"]=s
    else:
        s=preset()["filmScene"]
        s["filmAssets"]=[a for a in s["filmAssets"] if a["id"] in ("stone","rough","normal","sky")]
        s["filmMaterials"]=[m for m in s["filmMaterials"] if m["id"]=="ground"]
        s["filmObjects"]=[o for o in s["filmObjects"] if o["id"]=="floor"]
        s.pop("score",None);s["stageBinding"]=True
        d["filmScene"]=s
    sh=next((x for x in d["shots"] if x["id"]==(shot_id or d["shots"][0]["id"])),None)
    req(sh is not None,"Unknown camera shot.");s["shot"]=sh["id"]
    sh.setdefault("camera3d",{"azimuth":25,"elevation":15,"distance":7,"targetX":0,"targetY":1,"targetZ":0})
    # Native renderer computes camera from the same shot at render time.
    if renderer is not None:s["renderer"]=renderer
    if profile is not None or renderer is not None:validate_scene(s,d["shots"],d["duration"])
    validate(d);return d

def performance(doc,p):
    d=deepcopy(doc);o=next((o for o in d.get("stage3d",{}).get("objects",[]) if o["id"]==p["object"] and o["kind"]=="character"),None)
    req(o is not None,"Select an existing rigged character.")
    for source,target in (("blend","filmBlend"),("expressions","filmExpressions"),("cloth","filmCloth")):
        if source in p:
            if p[source] is None:o.pop(target,None)
            else:o[target]=deepcopy(p[source])
    validate(d);return d

def motion_clip(rig, source, mapping):
    """Prepare exactly the channels the target can evaluate, in its local space."""
    req(type(source) is dict and source.get("format")=="lightek.desktop.rig-motion" and source.get("version")==1,"Choose a Studio motion.")
    req(type(source.get("name")) is str and 0<len(source["name"].strip())<=100 and type(source.get("channels")) is list and 0<len(source["channels"])<=256,"Invalid source motion.")
    req(type(mapping) is dict and all(type(k) is str and (v is None or type(v) is str) for k,v in mapping.items()),"Use joint names or null to omit a channel.")
    req(type(rig.get("nodes")) is list and 0<len(rig["nodes"])<=256 and type(rig.get("clips")) is list and len(rig["clips"])<24,"Choose a rig with room for another clip.")
    def normal(name):return re.sub("[^a-z0-9]","",name.lower()).removeprefix("mixamorig")
    names={}
    for i,node in enumerate(rig["nodes"]):
        req(type(node.get("name")) is str and normal(node["name"]), "Invalid target joint name.")
        k=normal(node["name"]);names[k]=i if k not in names else -1
    result={"name":source["name"],"channels":[]};seen=set();missing=set()
    used=set()
    for channel in source["channels"]:
        req(type(channel) is dict and type(channel.get("node")) is str and 0<len(channel["node"].strip())<=100,"Invalid source joint.")
        joint=channel["node"]
        used.add(joint)
        path,mode=channel.get("path"),channel.get("mode")
        req(path in ("translation","rotation","scale") and mode in ("LINEAR","STEP","CUBICSPLINE"),"Invalid motion channel type.")
        times,values=channel.get("times"),channel.get("values")
        req(type(times) is list and 0<len(times)<=40000 and all(num(t,0,3600) for t in times) and all(b>a for a,b in zip(times,times[1:])),"Invalid motion time keys.")
        req(type(values) is list and len(values)==len(times)*(3 if mode=="CUBICSPLINE" else 1) and all(type(v) is list and len(v)==(4 if path=="rotation" else 3) and all(num(x,-10000,10000) for x in v) for v in values),"Invalid motion key values.")
        if joint in mapping and mapping[joint] is None:
            continue
        key=names.get(normal(mapping.get(joint,joint)),-1)
        if key<0:
            missing.add(joint)
            continue
        c={k:deepcopy(channel[k]) for k in ("path","mode","times","values")};c["node"]=key
        if c["path"]=="translation":
            rest=channel.get("rest")
            target=rig["nodes"][key].get("translation",[0,0,0])
            req(vec(rest,-100,100) and vec(target,-100,100),"Provide the source and target translation rest points.")
            c["values"]=[v if c["mode"]=="CUBICSPLINE" and i%3!=1 else [x-y+z for x,y,z in zip(v,rest,target)] for i,v in enumerate(c["values"])]
            req(all(vec(v,-10000,10000) for v in c["values"]), "Retargeted key exceeds motion range.")
        pair=(key,path);req(pair not in seen,"Duplicate mapped motion channel.");seen.add(pair)
        result["channels"].append(c)
    req(set(mapping)<=used,"Mapping contains an unknown source joint.")
    req(not missing,"Map or explicitly omit missing joints: "+", ".join(sorted(missing)))
    req(result["channels"],"No source motion joints matched this skeleton.")
    return result


def retarget(doc,p):
    """Transfer named local-space motion channels to the existing target skeleton."""
    d=deepcopy(doc);o=next((o for o in d.get("stage3d",{}).get("objects",[]) if o["id"]==p["object"] and o["kind"]=="character"),None)
    req(o is not None,"Select a rigged target character.")
    rig=o["rig"]
    result=motion_clip(rig,p["motion"],p.get("mapping",{}))
    rig["clips"].append(result);o["clip"]=len(rig["clips"])-1
    validate(d);return d


def human(doc,p):
    """Create an anatomical resource through the same engine used by the composer."""
    import film_jobs
    d=deepcopy(doc)
    req(d.get("format")=="lightek.studio","Open a Studio scene.")
    req(type(p["object"]) is str and re.fullmatch(r"[A-Za-z0-9_-]{1,100}",p["object"]) and type(p["name"]) is str and 0<len(p["name"])<=100 and num(p["age"],0,1),"Invalid anatomical variation.")
    stage=d.setdefault("stage3d",{"objects":[],"floor":"#444b55","sky":"#252936","light":75})
    req(len(stage["objects"])<24 and all(o["id"]!=p["object"] for o in stage["objects"]),"Choose a unique character identity.")
    result=film_jobs.run_native({"operation":"human","age":p["age"],"design":p.get("design")})
    o=result["object"];o["id"]=p["object"];o["name"]=p["name"];o["filmCloth"]=result["cloth"]
    n=len(stage["objects"]);o["x"]=[0,-1.5,1.5,-3,3][n%5];o["z"]=-(n//5)*1.5
    d["use3D"]=True;stage["objects"].append(o)
    req(sum(sum(len(p["indices"])//3 for p in x.get("rig",{}).get("parts",[])) for x in stage["objects"])<=120000,"Scene exceeds the current 120,000 triangle budget.")
    validate(d)
    return d

def contact(doc,p):
    """One immutable bake through the normal scene revision and animation library."""
    import film_jobs
    d=deepcopy(doc)
    o=next((o for o in d.get("stage3d",{}).get("objects",[]) if o["id"]==p["object"] and o["kind"]=="character"),None)
    req(o is not None,"Select a rigged target character.")
    validate(d)
    result=film_jobs.run_native({"operation":"contact","object":o,"contact":p["contact"],"duration":d["duration"]})
    o["rig"]["clips"].append(result["clip"]);o["clip"]=len(o["rig"]["clips"])-1;o["clipStart"]=0;o["clipRate"]=1
    for k in ("filmBlend","jointRolls","jointYaws","pose","ik"):o.pop(k,None)
    o["filmContact"]={"request":result["request"],"receipt":result["receipt"],"clip":o["clip"]}
    validate(d)
    return d

