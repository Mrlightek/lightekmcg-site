"""Compatibility facade for existing Studio resource tools over the LOM catalog."""
from contextlib import closing
import json
from pathlib import Path
import uuid
import lom
import studio_asset_library as legacy

CATALOG = str(uuid.uuid5(uuid.NAMESPACE_URL,"lightek:studio:resource-library:1"))

def catalog(engine,db,library):
    found=db.execute("SELECT id FROM projects WHERE id=?",(CATALOG,)).fetchone()
    if found:return engine.project(db,CATALOG)
    entries=[]
    if (library/"studio-resources.sqlite3").is_file():
        with closing(legacy.open_catalog(library)) as old:
            entries=[legacy.resource(row) for row in old.execute("SELECT * FROM resources ORDER BY id")]
    return engine.create(db,{"format":"lightek.resource-catalog","version":1,
        "title":"Studio production library","resources":entries},"Migrate existing local resource catalog",ident=CATALOG)

def still_get(library,ident,include_image):
    # Generated-still filesystem storage is deliberately retained; these
    # records are not duplicate editable resource recipes.
    if not isinstance(ident,str) or not (legacy.UUID.fullmatch(ident) or legacy.DIGEST.fullmatch(ident)):
        raise ValueError("Choose a resource ID, still UUID or request digest")
    found=legacy.find_still(library,ident)
    if found is None:raise ValueError("Studio resource was not found")
    directory,meta=found;result={"still":meta}
    if include_image:
        import base64
        path=directory/meta["files"]["final"]["path"]
        with path.open("rb") as image:data=image.read(12*1024*1024+1)
        if len(data)>12*1024*1024 or legacy.assetlib.sha256_bytes(data)!=meta["files"]["final"]["sha256"]:
            raise ValueError("Still changed or exceeds 12 MiB")
        result["png_base64"]=base64.b64encode(data).decode("ascii")
    return result

def act(request,library=None,path=None):
    if not isinstance(request,dict):raise ValueError("Expected a Studio library request")
    library=Path(library or legacy.asset_root());action=request.get("action");engine=lom.Engine(path)
    if action=="failures":return legacy.act(request,library)
    if action in ("characterCatalog","characterRigTemplate"):
        from lom_character_library import catalog as character_catalog
        return character_catalog(engine,request.get("id") if action=="characterRigTemplate" else None)
    # Using one transaction across migration and each library mutation avoids
    # diverging resource and object revisions.
    with engine.connect(True) as db:
        row=catalog(engine,db,library);doc=engine.materialize(db,row)
        entries=doc["resources"];byid={r["id"]:r for r in entries}
        def get(ident,include=False):
            return {"resource":byid[ident]} if ident in byid else still_get(library,ident,include)
        if action=="get":return get(request.get("id"),request.get("include_image") is True)
        if action=="search":
            kind=request.get("kind");query=request.get("query","")
            if not isinstance(query,str) or len(query)>200 or (kind is not None and kind not in legacy.KINDS|{"still"}):
                raise ValueError("Invalid Studio library search")
            query=query.casefold().strip()
            stills=[]
            for _,meta in legacy.saved_stills(library) if kind in (None,"still") else ():
                if query in json.dumps(meta,ensure_ascii=False).casefold():
                    stills.append({"id":meta["uuid"],"name":meta["studio"].get("suggested_name"),"request_hash":meta["request_hash"]})
                    if len(stills)==50:break
            matches=[{k:v for k,v in r.items() if k!="data"} for r in sorted(entries,key=lambda r:(r["name"],r["id"]))
                     if (kind is None or kind==r["kind"]) and query in (r["name"]+" "+json.dumps(r["data"],ensure_ascii=False)).casefold()]
            return {"stills":stills,"resources":matches[:50]}
        if action=="generate":
            source=get(request.get("id")).get("resource")
            if not source:raise ValueError("Choose a reusable still recipe")
        elif action in ("put","combine"):
            name=request.get("name");kind=request.get("kind");data=request.get("data");ident=request.get("id")
            if not isinstance(name,str) or not 1<=len(name.strip())<=160:raise ValueError("Enter a resource name up to 160 characters")
            if action=="combine":
                slots=request.get("parts")
                if ident is not None or not isinstance(slots,dict) or not 1<=len(slots)<=50 or any(not legacy.SLOT.fullmatch(k) for k in slots):
                    raise ValueError("Choose 1 to 50 named resource slots")
                kind="assembly";data={"parts":{key:next(iter(get(value).values())) for key,value in slots.items()}}
            if not isinstance(kind,str) or kind not in legacy.KINDS or not isinstance(data,dict):
                raise ValueError("Choose a Studio resource kind and object payload")
            if kind=="procedure" and not all(isinstance(data.get(k),list) and data[k] for k in ("steps","evidence")):
                raise ValueError("A reusable procedure needs steps and validation evidence")
            if kind=="outcome" and (data.get("status") not in ("success","failure") or not str(data.get("approach") or "").strip()):
                raise ValueError("An outcome needs an approach and success or failure status")
            legacy.encode(data)
            if ident is None:ident=lom.uid();revision=1
            else:
                prior=byid.get(ident);revision=request.get("revision")
                if not prior or type(revision) is not int or prior["revision"]!=revision or prior["kind"]!=kind:
                    raise ValueError("Resource changed. Reload it before saving.")
                revision+=1
            item={"id":ident,"kind":kind,"name":name.strip(),"revision":revision,"schema":legacy.SCHEMA,"data":data}
            doc["resources"]=[r for r in entries if r["id"]!=ident]+[item]
            engine.save(db,row,doc,"Save reusable "+kind)
            return {"resource":item}
        else:raise ValueError("Unknown Studio library operation")
    # Generation can take minutes: release the SQL transaction first.
    if request.get("inspectInputs") is True:
        return {"plan":legacy.prepare_still(source)}
    return legacy.generate(library,source,request.get("force") is True)
