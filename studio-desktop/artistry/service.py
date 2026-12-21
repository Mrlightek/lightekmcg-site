"""Canonical LOM and UI boundary for hand-authored character assets."""
from copy import deepcopy
import json,os,re,subprocess,sys
from pathlib import Path
from .contract import validate,require,ID
from .granny import build
ROOT=Path(__file__).resolve().parent

def source(template):
    if template=="loft":
        from .loft import build as loft
        return loft()
    if template=="granny":return build()
    if template=="blank":return {"format":"lightek.character-artistry","version":1,"name":"New character","canvas":[840,1400],"height":1.65,"surfaces":[]}
    raise ValueError("Unknown authored character source.")

def compile(source,preview=False,crop=None,view=None):
    validate(source)
    # Existing local image rig runtime is reused, without requiring OpenCV,
    # remote inference, a DCC editor, or the physically-based 3D engine.
    from chibirig_bridge import runtime_path
    python=runtime_path()/("Scripts/python.exe" if os.name=="nt" else "bin/python")
    candidates=[str(python),sys.executable]
    for candidate in candidates:
        if not Path(candidate).is_file():continue
        try:
            probe=subprocess.run([candidate,"-c","import PIL,numpy"],capture_output=True,timeout=12)
            if probe.returncode:continue
            result=subprocess.run([candidate,str(ROOT/"worker.py")],input=json.dumps({"source":source,"view":view,"preview":bool(preview),**({"crop":crop} if crop is not None else {})}),text=True,capture_output=True,timeout=3600 if view=="artistryPerformance" else 420 if any("loft" in l for l in source["surfaces"]) else 150)
            if result.returncode:raise ValueError("Local character artwork failed: "+result.stderr[-450:])
            return json.loads(result.stdout)
        except subprocess.TimeoutExpired:raise ValueError("Local character artwork timed out.") from None
    raise ValueError("Set up the existing local image rig tools (Pillow and NumPy) before rendering authored artwork.")

def edit(doc,edits):
    d=deepcopy(doc)
    require(type(edits) is list and len(edits)<=150,"Too many character edits.")
    for e in edits:
        require(type(e) is dict and set(e)<={"surface","shape","variant","field","value"} and set(e)>={"surface","field","value"},"Invalid artwork edit.")
        l=next((s for s in d["surfaces"] if s["id"]==e["surface"]),None);require(l is not None,"Unknown anatomical surface.")
        require(type(e["field"]) is str,"Invalid field name.")
        if "loft" in l and "shape" not in e and e["field"].startswith("muscle."):
            from .loft import override
            override(l["loft"],e["field"][7:],e["value"])
            continue
        if "loft" in l and "shape" not in e and e["field"] in l["loft"]:
            l["loft"][e["field"]]=deepcopy(e["value"])
            continue
        if "shape" in e:
            ss=l["shapes"] if not e.get("variant") else l.get("variants",{}).get(e["variant"],[])
            s=next((s for s in ss if s["id"]==e["shape"]),None);require(s is not None,"Unknown authored paint path.")
            require(e["field"] in {"d","fill","stroke","width","opacity","feather","lift","softness"},"Unknown paint property.");s[e["field"]]=e["value"]
        else:
            require(e["field"] in {"name","offset","scale","rotation","pivot","depth","z","finish"},"Unknown anatomical property.");l[e["field"]]=e["value"]
    return validate(d)

def apply(project,p):
    d=deepcopy(project)
    require(type(p.get("object")) is str and re.fullmatch(r"[A-Za-z0-9_-]{1,100}",p["object"]) and type(p.get("name")) is str and 0<len(p["name"])<=100,"Invalid character identity.")
    require(not ("preset" in p and "source" in p),"Choose one character source.")
    actors=d.get("actors");require(type(actors) is list,"Open a Studio scene.")
    existing=next((a for a in actors if a.get("id")==p["object"]),None)
    old=existing.get("chibiRig",{}) if existing else {}
    if "source" in p:s=deepcopy(p["source"])
    elif "preset" in p:s=source(p["preset"])
    else:
        s=old.get("meta",{}).get("artistry");require(s is not None,"Choose an authored character source.")
    if existing:require(old.get("meta",{}).get("artistry"),"Create a separate object instead of replacing an unrelated character.")
    s=deepcopy(s);s["name"]=p["name"];s=edit(s,p.get("edits",[]));r=compile(s);rig=r["rig"]
    if existing:
        # Preserve the scene and the authored performance across appearance rebakes.
        names={b["name"] for b in rig["bones"]}
        for k,a in old.get("animations",{}).items():
            if k not in rig["animations"] or k in old.get("meta",{}).get("customMotions",[]):
                rig["animations"][k]={**a,"tracks":{n:t for n,t in a["tracks"].items() if n in names}}
        if "manual" in old:rig["manual"]={n:t for n,t in old["manual"].items() if n in names}
        if "clips" in old:rig["clips"]=[c for c in old["clips"] if c["name"] in rig["animations"]]
        if old.get("meta",{}).get("customMotions"):rig["meta"]["customMotions"]=[k for k in old["meta"]["customMotions"] if k in rig["animations"]]
        existing.update(name=p["name"],art=r["art"],chibiRig=rig,layerMode="depth");existing.setdefault("rig",{})["height"]=r["height"]
    else:
        require(len(actors)<8,"Too many characters in this scene.")
        a={"id":p["object"],"name":p["name"],"art":r["art"],"mouth":[.56,.32],"mouthWidth":.13,"voice":"warm","x":.5 if not actors else .68,"depth":1.05,
           "rig":{"height":r["height"],"shoulderWidth":.42,"upperArm":.31,"forearm":.27,"headAngle":0,"left":{"shoulder":[.23,.53],"elbow":[.18,.75],"wrist":[.25,.89]},"right":{"shoulder":[.77,.53],"elbow":[.82,.75],"wrist":[.75,.89]}},"chibiRig":rig,"layerMode":"depth"}
        actors.append(a)
    return d
