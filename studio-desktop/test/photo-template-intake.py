"""Execute the actual LOM-managed native intake with a public local fixture."""
import base64,io,json,os,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from PIL import Image,ImageDraw
import lom
from film.photo_template.intake import run,SLOTS
import numpy as np
import OpenImageIO as oiio
import MaterialX as mx

root=Path(__file__).resolve().parents[1]
# The uploaded Draft 2020-12 contract is checked when jsonschema is installed.
try:
    import jsonschema
except ImportError:
    jsonschema=None
if jsonschema:
    schema=json.loads((root/"film/photo_template/character-preset.schema.json").read_text())
    preset=json.loads((root/"web/assets/production/photo-template-preset.json").read_text())
    jsonschema.Draft202012Validator(schema).validate(preset)
with tempfile.TemporaryDirectory() as d:
    folder=Path(d)
    image=Image.new("RGB",(320,480),"#445575");draw=ImageDraw.Draw(image)
    colors=["#b66d4a","#a7753e","#27242a","#bb965c","#c7a258","#a65457"]
    guide={"silhouette":[[.10,.1],[.9,.1],[.9,.9],[.1,.9]],"samples":{}}
    for i,(slot,color) in enumerate(zip(SLOTS,colors)):
        x=64+(i%3)*96;y=150+i//3*170
        draw.rectangle((x-20,y-20,x+20,y+20),fill=color);guide["samples"][slot]=[[x/319,y/479]]
    photo=folder/"photo.png";image.save(photo)
    direct=run(photo,guide,folder/"out")
    assert direct["roundtripMaxError"]<.003 and direct["materialLibrary"]["validated"]
    for slot,color in zip(SLOTS,colors):
        assert direct["swatches"][slot]["display"].lower()==color
        patch=oiio.ImageBuf(str(folder/"out/swatches"/(slot+".exr")))
        assert patch.spec().width==16 and np.isfinite(patch.get_pixels(oiio.FLOAT)).all()
    mat=mx.createDocument();mx.readFromXmlFile(mat,str(folder/"out/photo-materials.mtlx"))
    assert len(mat.getNodes("surfacematerial"))==6
    # The actual desktop action calls the managed native subprocess. No
    # project data and no unchecked user-selected filesystem path is sent.
    src="data:image/png;base64,"+base64.b64encode(photo.read_bytes()).decode()
    engine=lom.Engine(folder/"objects.sqlite3")
    r=engine.action({"action":"filmPhotoTemplateIntake","photo":src,"guide":guide})
    assert r["swatches"]==direct["swatches"] and "OpenColorIO" in r["colorProvider"]
    try:engine.action({"action":"filmPhotoTemplateIntake","photo":src,"guide":{"silhouette":[]}})
    except ValueError:pass
    else:raise AssertionError("Malformed outline passed native admission.")
print(json.dumps({"nativeLOMAction":"pass","OpenImageIO":"executed","OpenColorIO":"executed","MaterialX":"validated","EXR":"reopened","sourceColorRoundtrip":"pass","schemaValidated":jsonschema is not None}))
