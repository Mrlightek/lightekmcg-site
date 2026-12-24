"""Native, local LOM storage for authored illustration templates.

One versioned catalog document per template; PNGs use LOM's content-addressed
media storage. No photo intake or user reference photographs are persisted.
"""
import base64
import binascii
import math
import re
import struct
import lom

PREFIX = "Photo template · "
SCHEMA = "lightek.photo-template-package/1"
LIMIT = 16_000_000
SLOTS = {"skin_tone","hair_base","dress_primary","dress_accent","metal_gold","lip_tone"}
BUILTINS = {"shelly","nia","carter"}


def png(value, limit, maxdim):
    lom.require(isinstance(value,str) and len(value)<=limit and value.startswith("data:image/png;base64,"), "Choose embedded PNG artwork.")
    try:
        raw=base64.b64decode(value.split(",",1)[1],validate=True)
    except (ValueError,binascii.Error) as error:
        raise ValueError("Invalid embedded PNG.") from error
    lom.require(len(raw)>33 and raw[:16]==b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "Invalid PNG header.")
    w,h=struct.unpack(">II",raw[16:24])
    lom.require(1<=w<=maxdim and 1<=h<=maxdim,"PNG exceeds the template canvas budget.")
    return w,h


def string(value, limit, empty=False):
    return isinstance(value,str) and (empty or bool(value.strip())) and len(value)<=limit

def number(value,a,b):
    return type(value) in (float,int) and math.isfinite(value) and a<=value<=b

def validate(package):
    lom.require(isinstance(package,dict) and package.get("schema")==SCHEMA,"Choose a native illustration template package.")
    lom.require(set(package)-{"adaptation"}=={"schema","name","category","keywords","wardrobe","description","art","thumbnail","profile","preset","faceMorphs","variantOf"}, "Unexpected template package fields.")
    lom.require(string(package["name"],90) and package["category"] in ("full-body","portrait") and string(package["wardrobe"],120) and string(package["description"],600,True), "Complete template metadata.")
    words=package["keywords"]
    lom.require(isinstance(words,list) and len(words)<=20 and all(string(v,40) for v in words) and len(set(v.casefold() for v in words))==len(words),"Choose up to 20 distinct keywords.")
    w,h=png(package["art"],LIMIT,1700);png(package["thumbnail"],200_000,256)
    profile=package["profile"];lom.require(isinstance(profile,dict) and profile.get("schema")=="lightek.photo-template/1","Invalid template profile.")
    d=profile.get("design")
    lom.require(isinstance(d,list) and len(d)==2 and all(type(v) is int and 64<=v<=1700 for v in d) and abs(w/h-d[0]/d[1])<=.025,"Art and profile aspect ratios must match.")
    def point(v):return isinstance(v,list) and len(v)==2 and all(number(x,0,k) for x,k in zip(v,d))
    def polygon(v,limit=160):return isinstance(v,list) and 3<=len(v)<=limit and all(point(x) for x in v)
    lom.require(polygon(profile.get("silhouette")),"Invalid silhouette.")
    holes=profile.get("holes",[])
    lom.require(isinstance(holes,list) and len(holes)<=24 and all(polygon(v) for v in holes),"Invalid matte holes.")
    materials=profile.get("materials")
    lom.require(isinstance(materials,list) and len(materials)<=64 and all(isinstance(m,dict) and m.get("slot") in SLOTS and polygon(m.get("polygon")) and point(m.get("reference")) and number(m.get("strength"),0,1) and m.get("select") in (None,"bright") for m in materials),"Invalid material regions.")
    trace=profile.get("trace");lom.require(isinstance(trace,dict) and isinstance(trace.get("parts"),list) and 1<=len(trace["parts"])<=31,"Invalid trace parts.")
    parts=[*trace["parts"],{"name":trace.get("root"),"parent":None,"pivot":trace.get("root_pivot"),"z":trace.get("root_z")}]
    lom.require(all(isinstance(v,dict) and isinstance(v.get("name"),str) and re.fullmatch(r"[A-Za-z0-9_-]{1,48}",v["name"]) and v["name"] not in ("constructor","prototype","__proto__") and point(v.get("pivot")) and number(v.get("z"),-100,100) for v in parts),"Invalid trace joint.")
    names={p["name"]:p.get("parent") for p in parts}
    lom.require(len(names)==len(parts) and {"head","eye_l","eye_r","mouth"}<=names.keys() and sum(v is None for v in names.values())==1 and all(polygon(p.get("polygon"),128) for p in parts[:-1]),"Incomplete trace hierarchy.")
    coverage="portrait" if profile.get("coverage")=="portrait" or not {"leg_l","leg_r","shin_l","shin_r"}<=names.keys() else "full-body"
    lom.require(profile.get("coverage") in (None,coverage) and package["category"]==coverage,"Template coverage does not match its joints.")
    for n in names:
        seen=set()
        while n is not None:
            lom.require(n in names and n not in seen,"Invalid trace dependency.")
            seen.add(n);n=names[n]
    bounds={"head_scale":(.5,2.5),"eye_scale":(.5,2),"jaw_width":(0,1),"torso_length":(.5,1.5),"leg_length":(.4,1.5),"hair_volume":(0,2),"heel_height_cm":(0,20)}
    preset=package["preset"];lom.require(isinstance(preset,dict) and preset.get("schema_version")=="1.0.0" and preset.get("template_rig_id")=="stylized_chibi_v1" and preset.get("color_management",{}).get("working_space")=="ACEScg","Invalid native preset.")
    for values in (profile.get("baseline"),preset.get("proportion_sliders")):
        lom.require(isinstance(values,dict) and set(values)==set(bounds) and all(number(v,*bounds[k]) for k,v in values.items()),"Invalid proportion controls.")
    adaptation=package.get("adaptation",{});lom.require(isinstance(adaptation,dict) and set(adaptation)<= {"geometry","palette"} and all(type(v) is bool for v in adaptation.values()), "Invalid adaptation settings.")
    face=package["faceMorphs"];lom.require(isinstance(face,dict) and set(face)=={"mouth_size","nose_size"} and all(number(v,.75,1.25) for v in face.values()),"Invalid face morphs.")
    rel=package["variantOf"];lom.require(rel is None or (isinstance(rel,dict) and set(rel)=={"id","commit"} and string(rel["id"],100) and string(rel["commit"],100)),"Invalid variant relationship.")
    # Limit metadata separately from the two embedded images.
    lom.require(len(lom.canonical({k:v for k,v in package.items() if k not in ("art","thumbnail")}))<=250_000,"Template metadata exceeds 250 KB.")
    return package


def checked_row(engine,db,ident):
    row=engine.project(db,ident)
    lom.require(row["kind"]=="Library.Catalog" and row["title"].startswith(PREFIX),"Choose a photo template library item.")
    return row

def load(engine,db,row,commit=None):
    doc=engine.materialize(db,row,commit)
    lom.require(doc.get("format")=="lightek.resource-catalog" and len(doc.get("resources",[]))==1 and doc["resources"][0].get("kind")=="photo-template","Not an illustration template.")
    return validate(doc["resources"][0]["data"])

def index_item(row,p):
    return dict(id=row["id"],commit=row["head"],revision=row["revision"],**{k:p[k] for k in ("name","category","keywords","wardrobe","description","thumbnail","variantOf")})

def action(engine,request):
    op=request.get("operation")
    with engine.connect(op=="save") as db:
        if op=="list":
            query=request.get("query","");category=request.get("category","");offset=request.get("offset",0)
            lom.require(string(query,200,True) and category in ("","portrait","full-body") and type(offset) is int and 0<=offset<=100000,"Invalid template search.")
            items=[]
            # Metadata filtering is deterministic. Each template has its own
            # history; the indexed LOM title limits this to the correct catalog.
            for row in db.execute("SELECT * FROM projects WHERE kind='Library.Catalog' AND title LIKE ? ORDER BY updated DESC,id",(PREFIX+"%",)):
                p=load(engine,db,row)
                if (not category or p["category"]==category) and all(word in (" ".join([p["name"],p["wardrobe"],p["description"],*p["keywords"]])).casefold() for word in query.casefold().split()):
                    if offset:offset-=1;continue
                    items.append(index_item(row,p))
                    if len(items)==31:break
            return {"items":items[:30],"more":len(items)>30}
        if op=="get":
            row=checked_row(engine,db,request.get("id"));p=load(engine,db,row);return {"item":index_item(row,p),"package":p}
        lom.require(op=="save","Unknown photo template library operation.")
        p=validate(request.get("package"))
        rel=p["variantOf"];origin=None
        if rel:
            if rel["id"] in BUILTINS:
                lom.require(rel["commit"]=="builtin-v1","Unknown built-in template version.")
                lom.require(p["category"]==("full-body" if rel["id"]=="shelly" else "portrait"),"Variant coverage must match the parent.")
            else:
                origin=checked_row(engine,db,rel["id"])
                # Verify historical parent commit belongs to the chosen asset.
                lom.require(db.execute("SELECT 1 FROM commits WHERE id=? AND project=?",(rel["commit"],origin["id"])).fetchone() is not None,"Variant parent revision is unavailable.")
                parent=load(engine,db,origin,rel["commit"])
                lom.require(parent["category"]==p["category"],"Variant coverage must match the parent; create a new template instead.")
        ident=request.get("id")
        doc={"format":"lightek.resource-catalog","version":1,"title":PREFIX+p["name"],"resources":[{"id":"template","name":p["name"],"kind":"photo-template","data":p}]}
        if ident:
            row=checked_row(engine,db,ident)
            lom.require(row["head"]==request.get("expectedCommit"),"Template changed; reload before saving.")
            old=load(engine,db,row)
            lom.require(old["variantOf"]==p["variantOf"],"A saved template's parent is immutable. Create a new variant.")
            row=engine.save(db,row,doc,"Update authored photo template")
        else:
            row=engine.create(db,doc,"Save authored photo template")
        return {"item":index_item(row,p)}
