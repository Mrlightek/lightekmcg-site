"""Typed native filmmaking layer within an ordinary LOM Studio project.

Only validated scene parameters and embedded local assets execute; no user paths,
Python expressions, renderer XML, network requests or subprocess arguments.
"""
import base64
import hashlib
import json
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
SCHEMA = "lightek.film-scene/1"
MIMES = {"image/png", "image/jpeg", "application/x-radiance", "model/obj", "audio/mpeg"}
TYPES = {"filmScene":"Film.Scene", "filmAssets":"Film.Asset", "filmMaterials":"Material.StandardSurface",
         "filmObjects":"Film.Geometry", "filmLights":"Light.Area", "filmCamera":"Camera.Production",
         "filmAtmosphere":"Environment.Volume","filmBlend":"Motion.Blend","filmExpressions":"Performance.ExpressionCurves","filmCloth":"Physics.Cloth","filmContact":"Motion.ContactBake","filmMotion":"Motion.PhysicsBake","filmGrade":"Color.Grade", "filmEnvironment":"Environment.HDRI"}

def req(ok, message):
    if not ok: raise ValueError(message)

def num(v, low, high):
    return type(v) in (int,float) and math.isfinite(v) and low <= v <= high

def vec(v, low, high):
    return type(v) is list and len(v)==3 and all(num(x, low, high) for x in v)

def unique(seq, limit, label):
    req(type(seq) is list and 0<len(seq)<=limit, "Invalid "+label+" count.")
    req(all(type(x) is dict and isinstance(x.get("id"),str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}",x["id"]) for x in seq), "Invalid "+label+" identity.")
    result={x["id"]:x for x in seq}
    req(len(result)==len(seq),"Duplicate "+label+" identity.")
    return result

def decode_asset(asset):
    content=asset.get("data","")
    req(isinstance(content,str) and len(content)<24_000_000,"Invalid cinema asset size.")
    m=re.fullmatch(r"data:([\w.+/-]+);base64,([A-Za-z0-9+/=]+)",content)
    req(m is not None and m[1] in MIMES,"Unsupported cinema asset type.")
    try: data=base64.b64decode(m[2],validate=True)
    except Exception as error: raise ValueError("Corrupt cinema asset.") from error
    req(hashlib.sha256(data).hexdigest()==asset.get("sha256"),"Cinema asset digest does not match.")
    return m[1],data

# Explicit opt-in keeps existing Standard Surface projects unchanged.
OPEN_PBR = {
    'specular_ior': (1.01, 3), 'coat_weight': (0, 1),
    'coat_roughness': (0, 1), 'fuzz_weight': (0, 1), 'transmission_weight': (0, 1)
}

def validate_surface(m):
    req(vec(m.get('color'),0,1) and num(m.get('roughness'),.03,1) and num(m.get('metalness'),0,1),'Invalid material values.')
    if 'openPBR' not in m:
        return
    req('cutout' not in m,'Use a solid surface for OpenPBR. Cutouts retain their authored alpha.')
    p=m['openPBR']
    req(type(p) is dict and p.keys()==OPEN_PBR.keys(),'Missing or unsupported OpenPBR inputs.')
    for key,limits in OPEN_PBR.items():
        req(num(p[key],*limits),'Invalid OpenPBR '+key)


def validate(scene, shots, duration, deep=True):
    req(type(scene) is dict and scene.get("schema")==SCHEMA,"Unsupported film scene.")
    req(scene.get("renderer","mitsuba") in ("mitsuba","cycles-host","cycles-core","cycles"),"Unsupported local render provider.")
    req(scene.get("shot") in {x["id"] for x in shots},"Film stage references an unknown shot.")
    assets=unique(scene.get("filmAssets"),96,"film asset")
    if deep:
        for a in assets.values():
            mime,data=decode_asset(a)
            if mime=="model/obj":
                req(all(not x.lstrip().startswith(("mtllib ","call ","csh ")) for x in data.decode("utf-8").splitlines()),"External mesh references are unsupported.")
            elif mime=="image/png":req(data.startswith(b"\x89PNG\r\n\x1a\n"),"Invalid PNG asset.")
            elif mime=="image/jpeg":req(data.startswith(b"\xff\xd8"),"Invalid JPEG asset.")
            elif mime=="application/x-radiance":req(data.startswith((b"#?RADIANCE",b"#?RGBE")),"Invalid HDR asset.")
    req(not scene.get("materialBindings") or scene.get("stageBinding") is True,"Surface assignments require a bound stage.")
    if 'laiRevisions' in scene:
        from film.lai_v1.library import validate as validate_lai
        validate_lai(scene)
    mats=unique(scene.get("filmMaterials"),96,"material")
    for m in mats.values():
        validate_surface(m)
        for key in ("texture","roughTexture","metalTexture","normalTexture","cutout"):
            if key in m:
                req(type(m[key]) is str and m[key] in assets,"Missing material asset.")
                req(assets[m[key]]["data"].startswith(("data:image/png;","data:image/jpeg;")),"Choose a PNG or JPEG texture.")
        req(num(m.get("repeat",1),.1,20),"Invalid texture repeat.")
    for o in unique(scene.get("filmObjects"),80,"film object").values():
        req(o.get("shape") in ("cube","rectangle","billboard","obj") and o.get("material") in mats,"Invalid film geometry.")
        req(vec(o.get("position"),-100,100) and vec(o.get("size"),.005,100) and vec(o.get("rotation"),-360,360),"Invalid geometry transform.")
        req(o["shape"]!="obj" or o.get("asset") in assets,"Missing mesh asset.")
        if "filmMotion" in o:
            motion=o["filmMotion"]
            req(type(motion) is dict and motion.get("engine")=="Bullet Physics","Unknown motion provider.")
            keys=motion.get("keys")
            req(type(keys) is list and 1<=len(keys)<=360 and all(type(k) is dict and num(k.get("time"),0,duration) and vec(k.get("position"),-100,100) and vec(k.get("rotation"),-360,360) for k in keys),"Invalid motion keys.")
            req(all(b["time"]>a["time"] for a,b in zip(keys,keys[1:])),"Motion keys out of order.")
    for l in unique(scene.get("filmLights"),16,"light").values():
        req(vec(l.get("position"),-100,100) and vec(l.get("target"),-100,100) and l["position"]!=l["target"] and vec(l.get("color"),0,100) and num(l.get("size"),.01,30) and num(l.get("power"),0,1000),"Invalid area light.")
    c=scene.get("filmCamera",{})
    req(all(vec(c.get(k),-100,100) for k in ("start","end","target")) and c["start"]!=c["target"] and c["end"]!=c["target"],"Invalid camera path.")
    shot=next(x for x in shots if x["id"]==scene["shot"])
    req(num(shot.get("focal"),12,150) and num(c.get("fstop"),1.4,22),"Invalid lens.")
    grade=scene.get("filmGrade",{})
    req(num(grade.get("exposure"),-4,4),"Invalid exposure.")
    e=scene.get("filmEnvironment",{})
    req(e.get("asset") in assets and num(e.get("strength"),0,4) and num(e.get("rotation"),-360,360),"Invalid environment.")
    req(num(duration,1,60),"Invalid duration.")
    req("score" not in scene or scene["score"] in assets,"Missing score.")
    return scene

def embedded(id, path, mime, source, license):
    raw=Path(path).read_bytes()
    return {"id":id,"name":id.replace("-"," ").title(),"source":source,"license":license,
            "sha256":hashlib.sha256(raw).hexdigest(),"data":"data:"+mime+";base64,"+base64.b64encode(raw).decode("ascii")}

def preset():
    bundle=ROOT/"assets/film"
    provenance=json.loads((ROOT/"film/asset-provenance.json").read_text())["assets"]
    a=[]
    for id,filename,mime in (("stone","ground.jpg","image/jpeg"),("rough","ground-rough.jpg","image/jpeg"),("normal","ground-normal.jpg","image/jpeg"),("sky","storm.hdr","application/x-radiance")):
        p=provenance[filename]
        a.append(embedded(id,bundle/filename,mime,p["source"],p["license"]))
    a.append(embedded("gatekeeper",ROOT/"web/assets/gatekeeper.png","image/png","Lightek approved character","Lightek-owned"))
    a.append(embedded("score",bundle/"threshold-score.mp3","audio/mpeg","Lightek approved opening master excerpt","Lightek-owned"))
    mats=[
        {"id":"ground","name":"Weathered stone","color":[.50,.66,.86],"roughness":.28,"metalness":.15,"texture":"stone","normalTexture":"normal","roughTexture":"rough","repeat":5},
        {"id":"architecture","name":"Obsidian masonry","color":[.28,.39,.60],"roughness":.35,"metalness":.25,"texture":"stone","normalTexture":"normal","repeat":2},
        {"id":"figure","name":"Original Gatekeeper • cutout","color":[1,1,1],"roughness":.7,"metalness":0,"texture":"gatekeeper","cutout":"gatekeeper"},
        {"id":"trim","name":"Dark chrome","color":[.16,.19,.24],"roughness":.23,"metalness":.85}
    ]
    objects=[]
    def obj(id,shape,mat,position,size,rotation=[0,0,0]):
        objects.append({"id":id,"name":id.replace("-"," ").title(),"shape":shape,"material":mat,"position":position,"size":size,"rotation":rotation})
    # Coordinates are metres, Y is up, camera looks down +Z. Full dimensions.
    obj("floor","rectangle","ground",[0,0,4],[16,20,1],[-90,0,0])
    obj("dais","cube","architecture",[0,.075,1.65],[3.9,.15,2.65])
    obj("dais-top","cube","ground",[0,.16,1.65],[3.64,.04,2.4])
    obj("dais-lower-step","cube","architecture",[0,.04,.20],[4.2,.08,.8])
    obj("dais-upper-step","cube","trim",[0,.085,.49],[3.95,.10,.54])
    for side in [-1,1]:
        for i in range(3):
            obj("inlay-"+str(side)+"-"+str(i),"cube","trim",[side*(1.88+i*.08),.024,2.2],[.025,.04,7.4])
    obj("gatekeeper","billboard","figure",[0,1.42,1.4],[2.35,2.5,1])
    for depth in [-.7,2.6,5.9]:
        for side in [-1,1]:
            pos=side*3.1
            suffix=str(len(objects))
            obj("pier-"+suffix,"cube","architecture",[pos,2.55,depth],[.86,5.1,.86])
            obj("base-"+suffix,"cube","trim",[pos,.14,depth],[1.08,.28,1.08])
            obj("cap-"+suffix,"cube","trim",[pos,4.88,depth],[1.12,.35,1.12])
            obj("pilaster-"+suffix,"cube","trim",[pos+side*.37,2.55,depth-.48],[.11,4.42,.1])
            obj("pilaster-inner-"+suffix,"cube","trim",[pos-side*.37,2.55,depth-.48],[.11,4.42,.1])
        obj("lintel-"+str(len(objects)),"cube","architecture",[0,5.0,depth],[7.15,.6,.90])
    # A pair of slabs frame the opening yet leave sky visible.
    obj("left-wall","cube","architecture",[-4.4,2.5,6],[2.0,5,1])
    obj("right-wall","cube","architecture",[4.4,2.5,6],[2.0,5,1])
    lights=[
        {"id":"key","name":"Large soft cool key","position":[-2.2,3.6,-2.5],"target":[0,1.5,1.4],"color":[.34,.52,1],"power":5,"size":3},
        {"id":"fill","name":"Neutral face fill","position":[2.9,2.0,-3.2],"target":[0,1.5,1.4],"color":[.78,.86,1],"power":6,"size":2.5},
        {"id":"rim","name":"Gold horizon spill","position":[0,5.9,4.2],"target":[0,1.1,0],"color":[.49,.68,1],"power":9,"size":2.6}
    ]
    return {"format":"lightek.studio","version":1,"title":"Gatekeeper — The Threshold","show":"Lightek Studio","scene":"The Threshold",
            "duration":4,"bpm":95,"music":False,"musicGain":.7,"scoreNotes":[],"emptyStage":True,"showChair":False,
            "chair":{"style":"LOUNGE","finish":"LEATHER","x":.71,"depth":1.02,"height":.85},
            "actors":[],"shots":[{"id":"master","name":"Threshold · measured dolly","start":0,"focal":40,"target":"both"}],"lines":[],
            "filmScene":{"schema":SCHEMA,"shot":"master","filmAssets":a,"filmMaterials":mats,"filmObjects":objects,"filmLights":lights,
                         "filmCamera":{"id":"camera","start":[.30,1.38,-5.6],"end":[-.13,1.43,-4.9],"target":[0,1.43,1.4],"fstop":5.6},
                         "filmEnvironment":{"id":"sky","asset":"sky","strength":.50,"rotation":20},
                         "filmGrade":{"id":"grade","exposure":.25},"score":"score"}}
