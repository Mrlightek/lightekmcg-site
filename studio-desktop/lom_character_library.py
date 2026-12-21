"""Immutable source-shipped Chibi assets, exposed through the existing LOM catalog.

A recipe is not a mesh or a texture. Native adaptations are explicit,
and source tags are preserved verbatim for the optional local CPU worker.
"""
import base64
import hashlib
import binascii
import io
from zipfile import ZipFile, BadZipFile
import json
from pathlib import Path
import uuid
import lom

ROOT = Path(__file__).resolve().parent
SOURCE = "chibi_cpu/wardrobe.json"
KINDS = dict(hair="hairstyle", outfits="wardrobe", accessories="component",
             backgrounds="recipe", expressions="animation", skin="pigmentation",
             eyes="pigmentation", motions="animation", poses="pose")
# These are reviewed translations into existing native component controls,
# not promises of identical geometry to the original descriptive prompt.
NATIVE = {
    "hair": {
        "chestnut_curls": ("hair", {"style":"curls","hair":"#75452c"}),
        "natural_afro": ("hair", {"style":"curls","hair":"#231b19"}),
        "hijab_silk": ("hair", {"style":"wrap","wrapPattern":"solid","wrap":"#b9a38b"}),
    },
    "outfits": {
        "painterly_blouse": ("wardrobe", {"outfit":"trousers","pattern":"botanical","dress":"#875068","accent":"#cfac76"}),
        "satin_pajamas_purple": ("wardrobe", {"outfit":"trousers","pattern":"solid","dress":"#8e78af","accent":"#f1e6dc"}),
        "satin_pajamas_green": ("wardrobe", {"outfit":"trousers","pattern":"solid","dress":"#236a58","accent":"#f1e6dc"}),
        "power_suit": ("wardrobe", {"outfit":"trousers","pattern":"solid","dress":"#c8bca7","accent":"#e7e1d8"}),
        "denim_casual": ("wardrobe", {"outfit":"trousers","pattern":"solid","dress":"#466582","accent":"#bba486"}),
        "evening_gown": ("wardrobe", {"outfit":"dress","pattern":"solid","dress":"#581f37","accent":"#c7a16a"}),
        "abaya_modest": ("wardrobe", {"outfit":"dress","pattern":"solid","dress":"#aa9373","accent":"#e8d5b8"}),
        "sundress": ("wardrobe", {"outfit":"dress","pattern":"botanical","dress":"#397b72","accent":"#edcd8c"}),
    },
    "accessories": {"gold_hoops": ("wardrobe", {"jewellery":"gold"}), "none": ("wardrobe", {"jewellery":"none"})},
    "skin": {k:("skin",{"tone":v}) for k,v in zip(
        ("light","tan","medium_brown","brown","deep_brown"),
        ("#dba887","#be865c","#9a603f","#78472f","#50301f"))},
    "eyes": {k:("face",{"iris":v}) for k,v in zip(
        ("brown","hazel","green","blue"),("#51382b","#777044","#437269","#477a9e"))},
}
def read(relative):
    raw=(ROOT/relative).read_bytes()
    return json.loads(raw), hashlib.sha256(raw).hexdigest()

TEMPLATE_ID=str(uuid.uuid5(uuid.NAMESPACE_URL,"lightek:chibi-original-sample:1"))
MANIFEST=ROOT/"chibirig/original-source-manifest.json"
def original_template(zip_bytes):
    # Read only the expected source entries, never extract or execute archive files.
    manifest=json.loads(MANIFEST.read_text())
    lom.require(isinstance(zip_bytes,bytes) and len(zip_bytes)<=12_000_000,"Choose the original ChibiRig ZIP under 12 MB.")
    try:archive=ZipFile(io.BytesIO(zip_bytes))
    except BadZipFile as error:raise ValueError("Choose a valid ChibiRig ZIP.") from error
    prefix="lightek-chibirig/examples/sample_out/rig/"
    names=archive.namelist()
    lom.require(len(names)<=100 and len(names)==len(set(names)),"Invalid original rig bundle.")
    def read_file(name):
        path=prefix+name
        check=manifest["files"][name]
        lom.require(path in names and archive.getinfo(path).file_size==check["bytes"],"Original ChibiRig file is missing or changed: "+name)
        raw=archive.read(path)
        lom.require(len(raw)==check["bytes"] and hashlib.sha256(raw).hexdigest()==check["sha256"],
                    "Original ChibiRig bundle failed content verification.")
        return raw
    def asset(name,mime="image/png"):
        return "data:"+mime+";base64,"+base64.b64encode(read_file(name)).decode("ascii")
    rig=json.loads(read_file("rig.json"))
    for part in rig["parts"]:
        part["art"]=asset(part.pop("file"))
    rig.update(mode="image",depthArt=asset("depth.png"),sourceArt=asset("source_matted.png"),
               clips=[{"name":"idle","start":0,"duration":60}])
    result={"id":"chibi:character:original-sample","kind":"character","name":"Original Chibi character",
            "revision":1,"data":{"category":"rig-template","manifest":manifest,
            "chibiRig":rig,"art":asset("composite.png"),
            "reliefMesh":asset("mesh.obj","application/octet-stream"),
            "reliefMaterial":asset("mesh.mtl","application/octet-stream")}}
    archive.close();return result

def document():
    wardrobe,sha=read(SOURCE)
    entries=[]
    for category,kind in KINDS.items():
        for key,prompt in wardrobe[category].items():
            native=NATIVE.get(category,{}).get(key)
            item={"id":"chibi:"+category+":"+key,"kind":kind,
                "name":key.replace("_"," ").title(),"revision":1,
                "data":{"category":category,"key":key,"prompt":prompt,
                        "source":{"path":SOURCE,"version":"1.0.0","sha256":sha},
                        "native":{"node":native[0],"parameters":native[1],"fidelity":"adaptation"} if native else None,
                        "backend":"optional-local-chibi-cpu"}}
            entries.append(item)
    for relative,name,kind in (
        ("chibirig/profiles/chibi_standing_v1.json","Chibi standing segmentation profile","anatomy"),
        ("chibi_cpu/models.json","Optional local CPU model manifest","recipe")):
        value,sha=read(relative)
        entries.append({"id":"chibi:"+kind+":"+Path(relative).stem,"kind":kind,"name":name,"revision":1,
                        "data":{"category":"engine","source":{"path":relative,"version":"1.0.0","sha256":sha},"definition":value}})
    return {"format":"lightek.resource-catalog","version":1,"title":"Chibi character source library","resources":entries}

def pin_resource(engine,db,row,entry):
    oid=str(uuid.uuid5(uuid.UUID(row["id"]),lom.canonical([["field","resources"],["item",["id",entry["id"]]]])))
    version=db.execute("SELECT version FROM members WHERE commit_id=? AND object_id=?",(row["head"],oid)).fetchone()[0]
    entry["lomSource"]={"project":row["id"],"commit":row["head"],"object":oid,"version":version}
    return entry

def import_original(engine,request):
    encoded=request.get("archive")
    lom.require(isinstance(encoded,str) and len(encoded)<=16_000_000,"Choose the original ChibiRig ZIP.")
    try:raw=base64.b64decode(encoded,validate=True)
    except (ValueError,binascii.Error) as error:raise ValueError("Invalid ChibiRig archive bytes.") from error
    entry=original_template(raw)
    doc={"format":"lightek.resource-catalog","version":1,"title":"Original ChibiRig character","resources":[entry]}
    with engine.connect(True) as db:
        row=engine.project(db,TEMPLATE_ID) if db.execute("SELECT 1 FROM projects WHERE id=?",(TEMPLATE_ID,)).fetchone() else engine.create(db,doc,"Import verified original layered ChibiRig archive",ident=TEMPLATE_ID)
        original=engine.materialize(db,row)["resources"][0]
        lom.require(original==entry,"The original rig template is already pinned to different bytes.")
        return {"project":engine.info(row),"resource":pin_resource(engine,db,row,original)}

def catalog(engine,template_id=None):
    doc=document()
    ident=str(uuid.uuid5(uuid.NAMESPACE_URL,"lightek:chibi-catalog:"+lom.digest(doc)))
    with engine.connect(True) as db:
        if template_id is not None:
            lom.require(template_id=="chibi:character:original-sample","Choose an original rig template.")
            lom.require(db.execute("SELECT 1 FROM projects WHERE id=?",(TEMPLATE_ID,)).fetchone() is not None,"Import the original ChibiRig ZIP once.")
            row=engine.project(db,TEMPLATE_ID)
            return {"resource":pin_resource(engine,db,row,engine.materialize(db,row)["resources"][0])}
        row=engine.project(db,ident) if db.execute("SELECT 1 FROM projects WHERE id=?",(ident,)).fetchone() else engine.create(db,doc,"Register original Chibi source recipes",ident=ident)
        material=engine.materialize(db,row)
        entries=[pin_resource(engine,db,row,entry) for entry in material["resources"]]
        if db.execute("SELECT 1 FROM projects WHERE id=?",(TEMPLATE_ID,)).fetchone():
            template=engine.project(db,TEMPLATE_ID)
            # Only small metadata is listed. Image bytes are returned on explicit use.
            item=pin_resource(engine,db,template,{"id":"chibi:character:original-sample","kind":"character","name":"Original Chibi character","revision":1,"data":{"category":"rig-template"}})
            entries.append(item)
        return {"project":engine.info(row),"resources":entries}
