"""Illustration-first components in the existing, versioned LOM resource catalog.

No second asset store. A baseline and all its named part records are committed
together. Import is idempotent; compatible variants never overwrite originals.
"""
import base64
import hashlib
import json
import math
from pathlib import Path
import re
import struct
import uuid

import lom
import lom_resource_library as resources
import studio_asset_library as legacy

BASE = "lightek.illustrated-baseline/1"
PART = "lightek.illustrated-part/1"
MANIFEST = "lightek.illustrated-baseline-manifest/1"
KINDS = {"body":"anatomy","face":"component","hair":"hairstyle","clothes":"wardrobe",
         "shoes":"wardrobe","jewelry":"component","context":"component"}
TOKEN = re.compile(r"^[A-Za-z0-9_-]{1,48}$")
PNG_PREFIX = "data:image/png;base64,"

def require(condition,message):
    if not condition:raise ValueError(message)

def token(value):
    return isinstance(value,str) and TOKEN.fullmatch(value) and value not in ("constructor","prototype","__proto__")

def number(value,low,high):
    return type(value) in (int,float) and math.isfinite(value) and low<=value<=high

def stable(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()).hexdigest()

def png(value):
    require(isinstance(value,str) and value.startswith(PNG_PREFIX) and len(value)<=16_000_000,"Choose bounded local PNG art.")
    try:raw=base64.b64decode(value[len(PNG_PREFIX):],validate=True)
    except ValueError:raise ValueError("Invalid PNG encoding.")
    require(len(raw)>=33 and raw.startswith(b"\x89PNG\r\n\x1a\n") and raw[12:16]==b"IHDR","Invalid PNG header.")
    w,h=struct.unpack(">II",raw[16:24])
    require(1<=w<=1700 and 1<=h<=1700,"PNG exceeds the 1700px layer ceiling.")
    return len(value)

def shape(value,width,height):
    require(isinstance(value,dict),"Invalid illustration layer.")
    for key,low,high in (("x",-width,width),("y",-height,height),("w",1,width),("h",1,height)):
        require(number(value.get(key),low,high),"Layer placement outside canvas bounds.")
    return png(value.get("art"))

def validate_part(asset,family,rig):
    require(isinstance(asset,dict) and asset.get("schema")==PART and asset.get("family")==family and token(asset.get("slot")) and asset.get("category") in KINDS,"Invalid illustration asset.")
    require(isinstance(asset.get("name"),str) and 1<=len(asset["name"])<=100 and isinstance(asset.get("coverage"),str) and 1<=len(asset["coverage"])<=180,"Invalid component description.")
    words=asset.get("keywords")
    require(isinstance(words,list) and len(words)<=20 and all(isinstance(v,str) and len(v)<=60 for v in words),"Invalid component keywords.")
    p=asset.get("part");bones={b["name"] for b in rig["bones"]};w,h=rig["canvas"]["w"],rig["canvas"]["h"]
    require(isinstance(p,dict) and p.get("name")==asset["slot"] and p.get("bone") in bones and number(p.get("z"),-100,100) and number(p.get("depth"),0,1),"Invalid attachment or layer order.")
    total=shape(p,w,h)
    for k in ("expressionBase","motionSupport"):
        if k in p:total+=shape(p[k],w,h)
    variants=p.get("variants",{})
    allowed={"eye_l":{"closed","half","left","right","down"},"eye_r":{"closed","half","left","right","down"},"mouth":{"smile","frown","pressed","open","rounded","teeth"},"head":{"lift","tension"}}.get(p["name"],set())
    require(isinstance(variants,dict) and set(variants)<=allowed,"Invalid expression alternatives.")
    for v in variants.values():total+=shape(v,w,h)
    # Performance sequences are not part of an interchangeable rest plate.
    require("performance" not in p,"Save animated performance separately from reusable rest artwork.")
    legacy.encode(asset)
    return total

def validate_pack(pack):
    require(isinstance(pack,dict) and pack.get("schema")==BASE and token(pack.get("family")) and isinstance(pack.get("name"),str) and 1<=len(pack["name"])<=100 and pack.get("coverage") in ("portrait","full-body"),"Invalid illustration baseline.")
    rig=pack.get("rig");parts=pack.get("parts")
    require(isinstance(rig,dict) and rig.get("format")=="chibirig" and rig.get("version")==1 and rig.get("mode") in ("authored","image") and "parts" not in rig and isinstance(parts,list) and 1<=len(parts)<=48,"Invalid reusable rig.")
    c=rig.get("canvas",{});w,h=c.get("w"),c.get("h")
    require(type(w) is int and type(h) is int and 64<=w<=1700 and 64<=h<=1700,"Invalid rig dimensions.")
    bones=rig.get("bones")
    require(isinstance(bones,list) and 1<=len(bones)<=48 and all(isinstance(b,dict) and token(b.get("name")) for b in bones),"Invalid bones.")
    by={b["name"]:b for b in bones}
    require(len(by)==len(bones) and sum(b.get("parent") is None for b in bones)==1,"Rig must have one root and unique joints.")
    for b in bones:
        pivot=b.get("pivot");require(isinstance(pivot,list) and len(pivot)==2 and number(pivot[0],0,w) and number(pivot[1],0,h),"Invalid bone pivot.")
        seen=set();n=b["name"]
        while n is not None:
            require(n in by and n not in seen,"Invalid bone dependency.");seen.add(n);n=by[n].get("parent")
    animations=rig.get("animations",{});clips=rig.get("clips")
    require(isinstance(animations,dict) and len(animations)<=64 and isinstance(clips,list) and len(clips)<=128,"Invalid animation collection.")
    for name,anim in animations.items():
        require(token(name) and isinstance(anim,dict) and number(anim.get("duration"),.01,120) and type(anim.get("loop")) is bool and isinstance(anim.get("tracks"),dict),"Invalid motion clip.")
        require(all(n in by and isinstance(track,dict) for n,track in anim["tracks"].items()),"Motion references an unavailable bone.")
    require(all(isinstance(clip,dict) and clip.get("name") in animations and number(clip.get("start"),0,600) and number(clip.get("duration"),.01,600) for clip in clips),"Invalid placed motion.")
    keys=set();size=0
    for asset in parts:
        size+=validate_part(asset,pack["family"],rig)
        require(asset["slot"] not in keys,"Duplicate illustration slot.");keys.add(asset["slot"])
    require(size<=32_000_000,"Rig artwork exceeds the embedded asset budget.")
    require(pack["coverage"]!="full-body" or all(n in by for n in ("foot_l","foot_r","leg_l","leg_r")),"Portrait art cannot be declared as a full-body baseline.")
    require(rig.get("meta",{}).get("illustratedBaseline",{}).get("family")==pack["family"],"Missing baseline lineage.")
    return pack

def resource(ident,kind,name,data):
    legacy.encode(data)
    return {"id":ident,"kind":kind,"name":name,"revision":1,"schema":legacy.SCHEMA,"data":data}

def item_id(fingerprint,slot):
    return str(uuid.uuid5(uuid.NAMESPACE_URL,"lightek:illustrated:"+fingerprint+":"+slot))

# Pinned, reviewed derived artwork. Only reusable illustration plates are
# shipped; the original photographs, source paths and private projects are not.
BUNDLED_FAMILY = "female-benchmark-v1"
BUNDLED_SHA256 = "d615189490d5eaa7806f2cbdc79c084eabbf96e4ab659cf9b103eb8900f87e16"
BUNDLED_BYTES = 4040956
BUNDLED_DIRECTORY = Path(__file__).resolve().parent / "web/assets/production/illustrated-female-v1"

def bundled_pack(directory=None):
    """Read and verify the exact approved baseline from the installed app."""
    directory=Path(directory or BUNDLED_DIRECTORY)
    manifest=json.loads((directory/"manifest.json").read_bytes())
    require(manifest.get("schema")=="lightek.bundled-illustration/1"
            and manifest.get("family")==BUNDLED_FAMILY
            and manifest.get("sha256")==BUNDLED_SHA256
            and manifest.get("bytes")==BUNDLED_BYTES,
            "The bundled illustration manifest does not match the approved baseline.")
    chunks=manifest.get("chunks")
    require(isinstance(chunks,list) and len(chunks)==9,"Bundled artwork is incomplete.")
    data=bytearray()
    for i,entry in enumerate(chunks):
        filename=f"pack-{i:02d}.part"
        require(isinstance(entry,dict) and entry.get("file")==filename
                and entry.get("bytes")==min(450_000,BUNDLED_BYTES-len(data)),
                "Invalid bundled artwork chunk.")
        path=directory/filename
        require(path.stat().st_size==entry["bytes"],"Bundled artwork chunk is incomplete.")
        raw=path.read_bytes()
        require(hashlib.sha256(raw).hexdigest()==entry.get("sha256"),
                "Bundled artwork chunk failed integrity verification.")
        data.extend(raw)
    require(len(data)==BUNDLED_BYTES and hashlib.sha256(data).hexdigest()==BUNDLED_SHA256,
            "Bundled artwork does not match the approved illustration.")
    pack=validate_pack(json.loads(data))
    require(pack["family"]==BUNDLED_FAMILY and len(pack["parts"])==33,
            "Bundled artwork does not satisfy the approved component contract.")
    return pack

def install_bundled_baseline(library=None,path=None):
    """Idempotently populate the ordinary LOM catalog, preserving local variants."""
    return act({"action":"import","pack":bundled_pack()},library,path)

def act(request,library=None,path=None):
    require(isinstance(request,dict),"Expected illustration parts operation.")
    engine=lom.Engine(path);library=Path(library or legacy.asset_root());action=request.get("action")
    with engine.connect(True) as db:
        # catalog initialization can require a write even on an empty library.
        row=resources.catalog(engine,db,library);doc=engine.materialize(db,row)
        entries=doc["resources"];byid={r["id"]:r for r in entries}
        manifests=[r for r in entries if r.get("data",{}).get("schema")==MANIFEST]
        def summary(r):
            d=r["data"]
            return {"id":r["id"],"name":r["name"],"family":d["family"],"coverage":d["coverage"],"parts":len(d["slots"])}
        if action=="list":return {"baselines":[summary(r) for r in manifests]}
        if action=="import":
            pack=validate_pack(request.get("pack"));fingerprint=stable(pack);ident=item_id(fingerprint,"manifest")
            if ident in byid:return {"baseline":summary(byid[ident]),"alreadyInstalled":True}
            require(not any(r["data"]["family"]==pack["family"] for r in manifests),"This attachment family already exists. Import a new family or save a compatible part variant.")
            slots={};new=[]
            for a in pack["parts"]:
                rid=item_id(fingerprint,a["slot"]);slots[a["slot"]]=rid
                new.append(resource(rid,KINDS[a["category"]],pack["name"]+" · "+a["name"],a))
            manifest=resource(ident,"assembly",pack["name"],{"schema":MANIFEST,"family":pack["family"],"coverage":pack["coverage"],"rig":pack["rig"],"slots":slots,"order":[a["slot"] for a in pack["parts"]],"fingerprint":fingerprint})
            doc["resources"]=entries+new+[manifest]
            engine.save(db,row,doc,"Install approved illustration and reusable parts")
            return {"baseline":summary(manifest),"alreadyInstalled":False}
        ident=request.get("id");m=byid.get(ident)
        require(m is not None and m["data"].get("schema")==MANIFEST,"Choose an installed illustration baseline.")
        d=m["data"]
        if action=="get":
            base=[byid[d["slots"][slot]]["data"] for slot in d["order"]]
            variants=[{"id":r["id"],"asset":r["data"]} for r in entries if r.get("data",{}).get("schema")==PART and r["data"].get("baselineId")==ident and r["id"] not in d["slots"].values()]
            return {"baseline":summary(m),"pack":{"schema":BASE,"family":d["family"],"name":m["name"],"coverage":d["coverage"],"rig":d["rig"],"parts":base},"variants":variants}
        if action=="savePart":
            part=request.get("asset");validate_part(part,d["family"],d["rig"]);prior=byid.get(d["slots"].get(part["slot"]))
            require(prior is not None,"Unknown source slot.");original=prior["data"]
            require(part["category"]==original["category"] and part["part"]["bone"]==original["part"]["bone"] and part["part"]["z"]==original["part"]["z"] and set(part["part"].get("variants",{}))==set(original["part"].get("variants",{})),"Variant does not satisfy the original attachment contract.")
            old=original["part"];new=part["part"]
            def plates(p):
                return {"art":p,**{k:p[k] for k in ("expressionBase","motionSupport") if k in p},**{"variant:"+k:v for k,v in p.get("variants",{}).items()}}
            a,b=plates(old),plates(new)
            require(set(a)==set(b),"Preserve expression and support coverage.")
            for k,x in a.items():
                y=b[k]
                require(x["w"]*.95-.001<=y["w"]<=x["w"]*1.05+.001 and x["h"]*.95-.001<=y["h"]<=x["h"]*1.05+.001 and abs(y["x"]+y["w"]/2-x["x"]-x["w"]/2)<=20+x["w"]*.025+.001 and abs(y["y"]+y["h"]/2-x["y"]-x["h"]/2)<=20+x["h"]*.025+.001,"Variant exceeds source footprint.")
            item={**part,"baselineId":ident,"variantOf":prior["id"]};rid=item_id(stable(item),"variant")
            if rid in byid:return {"id":rid,"alreadyInstalled":True}
            doc["resources"]=entries+[resource(rid,KINDS[part["category"]],m["name"]+" · "+part["name"],item)]
            engine.save(db,row,doc,"Save reusable illustration component variant")
            return {"id":rid,"alreadyInstalled":False}
        raise ValueError("Unknown illustration-parts operation.")
