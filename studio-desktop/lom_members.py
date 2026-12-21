"""Read-only, revision-scoped Kaiso member index and bounded scene edits."""
from copy import deepcopy
import re
import lom_lci as lci
from lom import require
from lom_realism import GROUP,SELECTORS,OBJECTS

STAGE={"x":(-12,12),"y":(-6,12),"z":(-12,12),"rotation":(-180,180),
       "width":(.05,12),"height":(.05,12),"depth":(.05,12),
       "roughness":(0,1),"metallic":(0,1),"emission":(0,4)}
SURFACE={k:STAGE[k] for k in ("roughness","metallic")}
RANGES={"stage":STAGE,"actor":{"x":(0,1),"depth":(.65,1.8)},"shot":{"focal":(8,800)}}
BULK={"indices","normals","points","uv","weights","joints","pixels","values","times"}

def symbol(value):
    parts=re.findall('[A-Za-z0-9_]+',str(value))
    key=''.join(p[:1].upper()+p[1:] for p in parts) or 'Item'
    return ('Item'+key if key[0].isdigit() else key)[:58]

def unique(base,items):
    name=base
    i=1
    while name in items or name=="LOM":
        i+=1
        name=base[:58]+str(i)
    return name

def entries(doc):
    return {"stage":(doc.get("stage3d") or {}).get("objects",[]),
            "actor":doc.get("actors",[]),"shot":doc.get("shots",[])}

def index(doc):
    from lom_multimedia import TYPES as multimedia
    result={}
    def specs_for(obj):
        key=obj.get("component")
        return OBJECTS.get(key,{}).get("props") if isinstance(key,str) else None

    def describe(obj,depth=0,limits=None,specs=None):
        fields={}
        for field,v in obj.items():
            if len(fields)>=512:break
            name=unique(field if re.fullmatch('[A-Za-z_][A-Za-z0-9_]{0,63}',field) else symbol(field),fields)
            spec=(specs or {}).get(field,{})
            entry=fields[name]={"label":field,"type":spec.get("type",type(v).__name__)}
            for k in ("note","unit","min","max","enum"):
                if k in spec:entry[k]=spec[k]
            if field in (limits or {}):
                entry.update(min=limits[field][0],max=limits[field][1],editable=True)
                if limits is STAGE and field in ('x','y','z','width','height','depth','rotation'):
                    entry["unit"]="degrees" if field=="rotation" else "m"
                if field=="focal":entry["unit"]="mm"
            if isinstance(v,(list,dict)):
                entry.update(type="component",count=len(v))
                if depth>=7:continue
                if isinstance(v,dict):
                    entry["members"]=describe(v,depth+1,specs=specs_for(v))
                elif field not in BULK and v and isinstance(v[0],dict):
                    members=entry["members"]={}
                    for i,item in enumerate(v[:512]):
                        if not isinstance(item,dict):continue
                        label=item.get("name") or item.get("id") or item.get("component") or 'Item'+str(i)
                        alias=unique(symbol(label),members)
                        material=field=="materials" and depth==1 and isinstance(item.get("name"),str)
                        child=describe(item,depth+1,SURFACE if material else None,
                                       specs_for(item))
                        members[alias]=dict(label=label,type="component",members=child)
                        if material:
                            members[alias].update(methods={"set":"stageEdit","link":"link","unlink":"unlink"},slot=i)
                elif len(v)<=4 and all(type(x) in (float,int) for x in v):
                    entry.update(type="vector",value=v)
            elif type(v) in (float,int,bool) or (isinstance(v,str) and len(v)<=160 and not v.startswith('data:')):
                entry["value"]=v
            else:entry["type"]="asset or long value"
        return fields
    # Expose named project collections without copying the same rig twice.
    project={k:v for k,v in doc.items() if k not in {"actors","shots","stage3d","lomComposition","filmAssets"}}
    if isinstance(doc.get("stage3d"),dict):
        project["stage3d"]={k:v for k,v in doc["stage3d"].items() if k!="objects"}
    result["Project"]=dict(label=doc.get("title","Project"),kind="project",members=describe(project),methods={})
    for kind,items in entries(doc).items():
        for obj in items:
            if not isinstance(obj.get('id'),str):continue
            alias=unique(symbol(obj.get("name") or obj["id"]),result)
            fields=describe(obj,limits=RANGES[kind])
            if kind=="stage":
                from film.frame_links import channels,ref,bounds
                ports={}
                for channel in channels(obj):
                    family,key,slot=channel
                    prefix={"jointYaws":"yaw","jointRolls":"roll","expression":"face","blend":"blend"}
                    name=unique(key if family=="placement" else prefix.get(family,family)+symbol(key),ports)
                    lo,hi=bounds(family,key)
                    ports[name]=dict(label=key,type="float",min=lo,max=hi,editable=True,
                        frame=ref(obj,channel),writable=obj.get("kind") in ("character","mesh") and not family.startswith("clip"),
                        note="Sampled each frame before skinning · "+family)
                fields["frames"]=dict(label="Frame channels",type="component",members=ports,
                    methods={"link":"link","unlink":"unlink"} if obj.get("kind") in ("character","mesh") else {})
                fields.setdefault("emission",dict(label="emission",type="float",min=0,max=4,editable=True,value=0))
            methods={"set":"stageEdit","link":"link","unlink":"unlink"}
            if kind=="actor" or obj.get("kind")=="character":
                methods["style"]="style"
                if kind=="stage" and obj.get("rig",{}).get("nodes"):
                    from importlib.util import find_spec
                    if find_spec("film_binding") and find_spec("film_scene"):
                        methods.update(perform="perform",retarget="retarget")
                        if find_spec("film.contact_ik"):methods["contact"]="contact"
                methods.update({SELECTORS[t]:SELECTORS[t] for t in GROUP if SELECTORS[t] not in fields})
            elif kind=="shot":methods["cameraStyle"]="cameraStyle"
            else:methods["propStyle"]="propStyle"
            for spec in multimedia.values():
                if (spec['adapter']=='lens' and kind=='shot') or (spec['adapter']=='rig' and kind=='stage' and obj.get('rig')):
                    methods[spec['selector']]=spec['selector']
            result[alias]=dict(id=obj["id"],kind=kind,label=obj.get("name",obj["id"]),
                               members=fields,methods=methods)
    for row in doc.get('lci',{}).get('records',[]):
        kind=row['type']
        spec=lci.describe(kind)
        fields={k:dict(v,label=k,**({'value':row[k]} if k in row else {})) for k,v in spec['fields'].items()}
        for member in spec['functions']+spec['relations']:
            fields.setdefault(member['name'],dict(label=member['name'],type='descriptor',note=member['description']))
        selector=lci.CONCRETE[kind]
        result[unique(symbol(row['id']),result)]=dict(id=row['id'],kind=kind,label=row['name'],
            methods={selector:selector},members=fields)
    for row in doc.get('lmmi',{}).get('specifications',[]):
        spec=multimedia[row['kind']]
        alias=unique(symbol(row['id']),result)
        fields={key:dict(spec['props'][key],value=value,label=key) for key,value in row['values'].items()}
        result[alias]=dict(id=row['id'],kind=row['kind'],label=row['id'],members=fields,
                           methods={spec['selector']:spec['selector']})
    return result

def read(objects,root,path):
    entry=objects[root]
    for key in path:
        require(key in entry.get("members",{}),"Unknown member "+root+"."+key)
        entry=entry["members"][key]
    require("value" in entry,"Choose a readable property of "+root)
    return entry["value"]

def locate(result,params):
    kind=params["category"]
    require(isinstance(kind,str) and kind in RANGES,"Select a stage object, actor or shot.")
    matches=[obj for obj in entries(result)[kind] if obj["id"]==params["bind"]]
    require(len(matches)==1,"Missing or ambiguous object binding.")
    obj=matches[0]
    limits=RANGES[kind]
    slot=params.get("slot")
    if "slot" in params or "material" in params:
        materials=obj.get("rig",{}).get("materials",[])
        require(kind=="stage" and type(slot) is int and 0<=slot<len(materials)
                and isinstance(params.get("material"),str) and materials[slot].get("name")==params["material"],
                "Material binding changed. Select the current slot.")
        obj=materials[slot]
        limits=SURFACE
    return obj,limits

def edit(doc,params):
    result=deepcopy(doc)
    obj,limits=locate(result,params)
    for link in doc.get("propertyLinks",[]):
        t=link["target"]
        require(t["field"] not in params or any(params.get(k)!=v for k,v in t.items() if k!="field"),
                "Unlink "+t["field"]+" before setting it.")
    require(set(params)-{"category","bind","slot","material"},"Choose at least one editable property.")
    for field,value in params.items():
        if field in ("category","bind","slot","material"):continue
        require(field in limits,"Unsupported property "+field)
        low,high=limits[field]
        require(type(value) in (float,int) and low<=value<=high,
                field+" must be between "+str(low)+" and "+str(high))
        obj[field]=value
    return result

def endpoint(root,path):
    scope=root
    for part in path[:-1]:
        require(part in scope.get("members",{}),"Unknown component "+part)
        scope=scope["members"][part]
    if len(path)==2 and path[0]=="frames" and path[1] in scope["members"]:
        return scope["members"][path[1]]["frame"]
    require(path and scope.get("members",{}).get(path[-1],{}).get("editable")
            and "link" in scope.get("methods",{}),"Choose an editable numeric property.")
    ref=dict(category=root["kind"],bind=root["id"],field=path[-1])
    if "slot" in scope:
        require(path[:2]==["rig","materials"],"Choose a rig material.")
        ref.update(slot=scope["slot"],material=scope["label"])
    return ref

def resolve(doc):
    """Validate the whole graph before publishing any derived value."""
    links=doc.get("propertyLinks",[])
    require(type(links) is list and len(links)<=512,"Expected up to 512 property links.")
    pending={}
    points={}
    def point(ref):
        require(type(ref) is dict and set(ref) in ({"category","bind","field"},
                {"category","bind","field","slot","material"}) and
                all(type(ref[k]) is str for k in ("category","bind","field")),"Invalid property reference.")
        obj,limits=locate(doc,ref)
        field=ref["field"]
        require(field in limits and (field in obj or field=="emission"),"Missing property "+field)
        key=(ref["category"],ref["bind"],ref.get("slot"),field)
        points[key]=(obj,limits[field])
        return key
    for link in links:
        require(type(link) is dict and {"source","target"}<=link.keys()<=
                {"source","target","scale","offset"},"Invalid property link.")
        src,dst=point(link["source"]),point(link["target"])
        require(dst not in pending,"Multiple links drive "+dst[-1])
        scale,offset=link.get("scale",1),link.get("offset",0)
        require(all(type(x) in (float,int) and abs(x)<=1e12 for x in (scale,offset)),
                "Invalid link scale or offset.")
        pending[dst]=(src,scale,offset)
    values={}
    while pending:
        ready=[key for key,(src,_,_) in pending.items() if src not in pending]
        require(ready,"Cyclic property link at "+next(iter(pending))[-1])
        for dst in ready:
            src,scale,offset=pending.pop(dst)
            obj,(lo,hi)=points[src]
            value=values.get(src,obj.get(src[-1],0))
            require(type(value) in (float,int) and lo<=value<=hi,"Invalid source "+src[-1])
            value=value*scale+offset
            lo,hi=points[dst][1]
            require(lo<=value<=hi,f"Linked {dst[-1]} must be between {lo} and {hi}")
            values[dst]=value
    for dst,value in values.items():
        points[dst][0][dst[-1]]=value

def relationship(doc,params,remove):
    result=deepcopy(doc)
    frame=isinstance(params["target"],dict) and "channel" in params["target"]
    owner=result.get("stage3d") if frame else result
    require(isinstance(owner,dict),"Choose a stage for frame links.")
    collection="frameLinks" if frame else "propertyLinks"
    links=owner.setdefault(collection,[])
    existing=next((item for item in links if item["target"]==params["target"]),None)
    if remove:
        require(existing is not None,"No link on that property.")
        links.remove(existing)
        if not links:del owner[collection]
    else:
        require(existing is None,"Unlink the existing driver first.")
        links.append(deepcopy(params))
    if frame:
        from film.frame_links import compile_links
        compile_links(owner)
    else:resolve(result)
    return result
