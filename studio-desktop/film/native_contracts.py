"""Pure input preparation shared by the desktop and native operations."""
import math
import base64
from film_scene import req, num, vec
from film.character_contract import design_profile


def blend_source(data):
    a,b,w=data.get("a"),data.get("b"),data.get("weight")
    req(type(a) is list and type(b) is list and 0<len(a)==len(b)<=512 and num(w,0,1),"Invalid pose blend.")
    lines=[]
    for x,y in zip(a,b):
        for pose in (x,y):
            req(type(pose) is list and len(pose)==7 and all(num(v,-1000,1000) for v in pose),"Invalid local joint transform.")
            req(abs(sum(q*q for q in pose[3:])-1)<.01,"Expected normalized quaternion.")
            lines.append(" ".join(map(str,pose)))
    return f"{len(a)} {w}\n"+"\n".join(lines)+"\n"


def physics_source(data):
    o=data.get("object");seconds=data.get("duration");mass=data.get("mass",1)
    req(type(o) is dict and o.get("shape")=="cube" and vec(o.get("size"),.005,100)
        and vec(o.get("position"),-100,100) and vec(o.get("rotation"),-360,360)
        and num(mass,.01,100) and num(seconds,1,15),"Choose a cube with valid dimensions, transform, mass and a 1–15 second shot.")
    return o,seconds,mass


def contact_request(obj,request,duration):
    req(type(request) is dict,"Provide contact targets.")
    req(num(duration,1,60),"Bake up to 60 seconds.")
    nodes=obj['rig']['nodes'];names={n['name'] for n in nodes}
    effectors=request.get('targets');joints=request.get('joints');root=request.get('root')
    req(type(effectors) is list and 1<=len(effectors)<=8 and type(joints) is list and 1<=len(joints)<=32 and len(set(joints))==len(joints) and set(joints)<=names and root in names,'Invalid full-body contact rig.')
    req(all(type(x) is dict and x.get('joint') in names and vec(x.get('offset',[0,0,0]),-.5,.5) and num(x.get('weight',1),.1,10) and type(x.get('keys')) is list and 1<=len(x['keys'])<=80 and all(num(k.get('time'),0,duration) and vec(k.get('position'),-30,30) for k in x['keys']) and all(a['time']<b['time'] for a,b in zip(x['keys'],x['keys'][1:])) for x in effectors),'Invalid world contact targets.')
    req(num(request.get('maxRootShift',.12),0,.3) and num(request.get('maxCorrection',65),1,135),'Invalid contact limits.')
    req(num(duration,1,60),'Bake up to 60 seconds.')
    req(request.get('profile','free') in ('free','anatomical'),'Unknown contact profile.')
    req(type(request.get('balance',False)) is bool,'Invalid balance option.')
    for e in effectors:
        if 'orientation' in e:
            req(type(e['orientation']) is list and len(e['orientation'])==4 and all(num(x,-1,1) for x in e['orientation']) and .9<math.sqrt(sum(x*x for x in e['orientation']))<1.1 and num(e.get('orientationWeight',.35),.01,3),'Invalid world-space contact orientation.')
    return request


def contact_source(data):
    obj=data.get("object")
    nodes=(obj or {}).get("rig",{}).get("nodes",[])
    req(type(nodes) is list and 0<len(nodes)<=256 and all(type(n) is dict and type(n.get("name")) is str for n in nodes),"Choose a rigged character.")
    names={n["name"] for n in nodes}
    req(len(names)==len(nodes),"Use unique joint names for contact.")
    req(all("matrix" not in n for n in nodes),"Contact bake requires a TRS skeleton.")
    duration=data.get("duration")
    req(num(duration,1,60),"Bake up to 60 seconds.")
    if data.get("contact") is None:
        req({"root","foot.L","foot.R"}<=names,"This anatomy needs a named root and both feet.")
    else:
        contact_request(obj,data["contact"],duration)


def preview_source(data):
    op=data["operation"]
    if op=="laiCurves":
        a=data.get("args",{})
        rate=a.get("rate",{})
        req(type(a.get("frames")) is int and 1<=a["frames"]<=1200 and
            type(rate.get("num")) is int and rate["num"]>0 and
            type(rate.get("den")) is int and rate["den"]>0 and
            type(a.get("seed")) is int and a["seed"]>=0,"Invalid facial simulation range.")
        curves=data.get("payload",{}).get("curves")
        req(type(curves) is list and curves,"Choose facial curves.")
        seen=set()
        for curve in curves:
            name=curve.get("control")
            keys=curve.get("keys")
            req(type(name) is str and name not in seen and type(keys) is list and keys and
                all(type(k) is list and len(k)==2 and all(type(v) in (int,float) and math.isfinite(v) for v in k) for k in keys)
                and all(a[0]<b[0] for a,b in zip(keys,keys[1:])),"Invalid facial curve.")
            seen.add(name)
        return
    size=data.get("size")
    req(type(size) is int and 1<=size<=512,"Choose a preview up to 512 pixels.")
    if op=="laiImage":
        raw=base64.b64decode(data["data"],validate=True)
        req(raw.startswith((b"\x89PNG\r\n\x1a\n",b"\xff\xd8")),"Choose PNG or JPEG source bytes.")
    else:
        mesh=data.get("mesh",{})
        pts,idx=mesh.get("points"),mesh.get("indices")
        req(type(pts) is list and 3<=len(pts)<=40000 and all(
            type(p) is list and len(p)==3 and all(type(v) in (int,float) and math.isfinite(v) for v in p) for p in pts)
            and type(idx) is list and 3<=len(idx)<=270000 and len(idx)%3==0 and
            all(type(i) is int and 0<=i<len(pts) for i in idx),"Invalid preview mesh.")


def prepare(data):
    op=data["operation"]
    if op=="photoTemplateIntake":
        from film.photo_template.intake import validate_guide
        validate_guide(data.get("guide"))
        req(type(data.get("photo")) is str and data["photo"].startswith("data:image/png;base64,") and len(data["photo"])<=12000000,"Choose a normalized PNG.")
    elif op=="blend": blend_source(data)
    elif op=="physics": physics_source(data)
    elif op=="contact": contact_source(data)
    elif op=="human":
        req(num(data.get("age",1),0,1),"Invalid anatomy variation.")
        design_profile(data.get("design"))
    elif op in ("laiCurves","laiImage","laiMesh"): preview_source(data)
    return data
