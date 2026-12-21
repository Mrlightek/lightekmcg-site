"""Bounded editable vector surfaces: no SVG execution, URLs or scripts."""
import math, re
ID=re.compile(r"[A-Za-z][A-Za-z0-9_-]{0,47}\Z")
COLOR=re.compile(r"#[0-9a-fA-F]{6}\Z")
TOKEN=re.compile(r"[MLCQZ]|[-+]?(?:\d*\.\d+|\d+\.?\d*)")
def require(x,msg):
    if not x:raise ValueError(msg)
def num(x,lo,hi):return type(x) in (int,float) and math.isfinite(x) and lo<=x<=hi
def vec(x,n,lo,hi):return type(x) is list and len(x)==n and all(num(v,lo,hi) for v in x)
def path_tokens(d):
    require(type(d) is str and 0<len(d)<=12000,"Invalid authored path.")
    t=TOKEN.findall(d);require(re.sub(r"[\s,]+","",d)=="".join(t),"Unsupported path syntax.")
    out=[];i=0
    while i<len(t):
        c=t[i];i+=1;n={"M":2,"L":2,"C":6,"Q":4,"Z":0}.get(c)
        require(n is not None and i+n<=len(t),"Incomplete path command.")
        try:a=[float(x) for x in t[i:i+n]]
        except ValueError:raise ValueError("Invalid path coordinate.") from None
        require(all(num(x,-3000,4000) for x in a),"Path coordinate out of bounds.")
        out.append((c,a));i+=n
    require(out and out[0][0]=="M" and len(out)<=320,"Path needs a start and bounded commands.")
    return out
def paint(v):
    if type(v) is str:require(COLOR.fullmatch(v),"Invalid paint color.");return
    require(type(v) is dict and set(v)=={"kind","coords","stops"} and v["kind"] in ("linear","radial"),"Invalid paint.")
    require(vec(v["coords"],4,-3000,4000),"Invalid paint placement.")
    if v["kind"]=="radial":require(v["coords"][2]>0 and v["coords"][3]>0,"Invalid paint radius.")
    s=v["stops"];require(type(s) is list and 2<=len(s)<=12 and all(type(x) is list and len(x)==2 and num(x[0],0,1) and type(x[1]) is str and COLOR.fullmatch(x[1]) for x in s),"Invalid paint stops.")
    require(s[0][0]==0 and s[-1][0]==1 and all(a[0]<b[0] for a,b in zip(s,s[1:])),"Order paint stops.")
def shapes(items):
    require(type(items) is list and 0<len(items)<=180,"Invalid surface shapes.")
    for s in items:
        require(type(s) is dict and set(s)<={"id","d","fill","stroke","width","opacity","feather","lift","softness"} and type(s.get("id")) is str and ID.fullmatch(s["id"]),"Invalid shape properties.")
        path_tokens(s.get("d"));require("fill" in s or "stroke" in s,"A path needs paint.")
        for k in ("fill","stroke"):
            if k in s:paint(s[k])
        require(num(s.get("width",1),.1,100) and num(s.get("opacity",1),0,1) and num(s.get("feather",0),0,25),"Invalid brush.")
        require(num(s.get("lift",0),-60,60) and num(s.get("softness",5),.8,60),"Invalid sculpt stroke.")
    require(len({s["id"] for s in items})==len(items),"Duplicate shape identity.")
def validate(doc):
    require(type(doc) is dict and set(doc)=={"format","version","name","canvas","height","surfaces"} and doc["format"]=="lightek.character-artistry" and doc["version"]==1,"Invalid artistry object.")
    require(type(doc["name"]) is str and 0<len(doc["name"])<=100 and vec(doc["canvas"],2,64,1600) and all(type(x) is int for x in doc["canvas"]) and num(doc["height"],.8,2.5),"Invalid character scale.")
    ls=doc["surfaces"];require(type(ls) is list and 1<=len(ls)<=30,"Too many anatomical surfaces.")
    ids={}
    total=0
    for l in ls:
        require(type(l) is dict and set(l)<={"id","name","parent","pivot","depth","z","offset","scale","rotation","shapes","variants","finish","clipBase","loft"} and type(l.get("id")) is str and ID.fullmatch(l["id"]) and type(l.get("name")) is str and 0<len(l["name"])<=100,"Invalid anatomical layer.")
        require(l["id"] not in ids and l["id"]!="root","Duplicate surface.");ids[l["id"]]=l
        require(vec(l.get("pivot"),2,0,max(doc["canvas"])) and vec(l.get("offset"),2,-300,300) and vec(l.get("scale"),2,.3,2.5) and num(l.get("rotation"),-180,180) and num(l.get("depth"),0,1) and num(l.get("z"),-100,100),"Invalid anatomical transform.")
        require(l["pivot"][0]<=doc["canvas"][0] and l["pivot"][1]<=doc["canvas"][1],"Pivot outside character.")
        require(type(l.get("clipBase",False)) is bool,"Invalid base clipping.")
        finish=l.get("finish",{"grain":0,"weave":0});require(type(finish) is dict and set(finish)=={"grain","weave"} and all(num(v,0,1) for v in finish.values()),"Invalid pigment finish.")
        if "loft" in l:
            from .loft import check
            check(l)
        if "loft" not in l or l.get("shapes")!=[]:shapes(l.get("shapes"))
        total+=len(l["shapes"])
        va=l.get("variants",{});allowed={"eye_l":{"closed","half","left","right","down"},"eye_r":{"closed","half","left","right","down"},"mouth":{"smile","frown","open","rounded","teeth","pressed"}}.get(l["id"],set())
        require(type(va) is dict and set(va)<=allowed,"Unsupported expression variants.")
        for ss in va.values():shapes(ss);total+=len(ss)
    require(total<=750,"Character brush budget exceeded.")
    for id,l in ids.items():
        seen=set()
        while id!="root":
            require(id in ids and id not in seen,"Invalid surface hierarchy.")
            seen.add(id);id=ids[id]["parent"];require(type(id) is str,"Missing parent.")
    return doc
