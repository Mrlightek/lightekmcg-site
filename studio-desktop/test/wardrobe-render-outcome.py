"""Actual LS viewport CPU rendering, contact sheets and UV draft acceptance."""
import hashlib,json,os,sys
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from film.stage_preview import render
from film.wardrobe_uv import draft
out=Path(sys.argv[1]).resolve()
os.environ["LIBGL_ALWAYS_SOFTWARE"]="1"
views=[]
for name in ["LS-Wardrobe-Fitting","LS-Wardrobe-Variant"]:
    doc=json.loads((out/(name+".ltkstudio")).read_text());folder=out/name;folder.mkdir(exist_ok=True)
    frames=render(doc,folder,[0,2,4,6],440,580)
    paths=sorted(folder.glob("*.png"));assert len(paths)==4,paths
    sheet=Image.new("RGB",(440*4,620),"#18212a");draw=ImageDraw.Draw(sheet)
    for i,(path,angle) in enumerate(zip(paths,[0,45,90,180])):
        with Image.open(path) as im:
            pixels=np.asarray(im.convert("RGB"))
            assert pixels.shape==(580,440,3) and pixels.std()>10
            sheet.paste(im.convert("RGB"),(i*440,40))
        draw.text((i*440+16,14),f"{angle} degrees",fill="white")
        views.append({"study":name,"angle":angle,"sha256":hashlib.sha256(path.read_bytes()).hexdigest()})
    assert len(set(x["sha256"] for x in views[-4:]))==4
    sheet.save(out/(name+"-contact.png"))
# Source here is the generated local albedo map, not any private photograph.
review=draft(out/"cloth-baseMap.png",out/"UV-Draft",[0,0,1,1],256)
assert review["review"].startswith("pending") and review["maps"]["metalness"] is None
with Image.open(out/"UV-Draft/draft-albedo.png") as im:
    a=np.asarray(im);assert np.array_equal(a[:,:256],a[:,256:][:,::-1])
receipt={"provider":"LS stage renderer via local software EGL","views":views,"actualUVdraft":True,
         "rearInferred":True,"standaloneCyclesExecuted":False,"OIIO_OCIO_MaterialX_EXRExecuted":False,"artisticApproval":"pending founder review"}
(out/"render-receipt.json").write_text(json.dumps(receipt,indent=2));print(json.dumps({k:v for k,v in receipt.items() if k!="views"}))
