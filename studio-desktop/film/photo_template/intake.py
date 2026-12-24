"""Local, scene-linear photo-template intake. No model or external service."""
import argparse
import base64
import json
import tempfile
from pathlib import Path

SLOTS = ("skin_tone", "hair_base", "dress_primary", "dress_accent", "metal_gold", "lip_tone")
CONFIG = "studio-config-v1.0.0_aces-v1.3_ocio-v2.1"
ROOT = Path(__file__).resolve().parents[2]

def validate_guide(guide):
    import math
    def point(p):
        return isinstance(p, list) and len(p)==2 and all(type(v) in (float,int) and math.isfinite(v) and 0<=v<=1 for v in p)
    if not isinstance(guide, dict) or not isinstance(guide.get("silhouette"),list) or not 3<=len(guide["silhouette"])<=160 or not all(point(p) for p in guide["silhouette"]):
        raise ValueError("Review the normalized subject outline.")
    for slot in SLOTS:
        points=guide.get("samples",{}).get(slot)
        if not isinstance(points,list) or not 1<=len(points)<=20 or not all(point(p) for p in points):
            raise ValueError("Sample "+slot+" inside the subject.")
    return guide

def write_image(path, arr, oiio, *, linear=False):
    import numpy as np
    arr=np.ascontiguousarray(arr)
    h,w,c=arr.shape
    spec=oiio.ImageSpec(w,h,c,oiio.FLOAT if linear else oiio.UINT8)
    spec.attribute("oiio:ColorSpace","ACEScg" if linear else "sRGB")
    out=oiio.ImageOutput.create(str(path))
    if not out or not out.open(str(path),spec):
        raise RuntimeError("OpenImageIO could not open "+path.name)
    try:
        if not out.write_image(arr):raise RuntimeError("OpenImageIO write failed.")
    finally:out.close()

def material_library(chips, out, oiio):
    import MaterialX as mx
    import numpy as np
    lib=mx.createDocument();mx.loadLibraries(mx.getDefaultDataLibraryFolders(),mx.getDefaultDataSearchPath(),lib)
    doc=mx.createDocument();doc.setDataLibrary(lib);doc.setColorSpace("acescg")
    (out/"swatches").mkdir(exist_ok=True)
    for slot,chip in chips.items():
        # Palette tiles are constant measured pigments, not reconstructed UV
        # detail. They remain separately editable and sampleable by UV.
        tile=np.broadcast_to(np.asarray(chip["acescg"],dtype="float32"),(16,16,3)).copy()
        write_image(out/"swatches"/(slot+".exr"),tile,oiio,linear=True)
        shader=doc.addNode("standard_surface","SR_"+slot,"surfaceshader")
        if not shader.getNodeDef():raise RuntimeError("MaterialX Standard Surface is missing.")
        shader.setInputValue("base_color",mx.Color3(*chip["acescg"]))
        shader.setInputValue("metalness",1.0 if slot=="metal_gold" else 0.0)
        shader.setInputValue("specular_roughness",.18 if slot=="metal_gold" else .45)
        if slot=="skin_tone":shader.setInputValue("subsurface",.12)
        tex=doc.addNode("image","UV_"+slot,"color3")
        tex.setInputValue("file","swatches/"+slot+".exr","filename");tex.setColorSpace("acescg")
        shader.getInput("base_color").removeAttribute("value");shader.getInput("base_color").setConnectedNode(tex)
        material=doc.addNode("surfacematerial","MAT_"+slot,"material")
        material.addInput("surfaceshader","surfaceshader").setConnectedNode(shader)
    ok,msg=doc.validate()
    if not ok:raise RuntimeError("MaterialX validation failed: "+msg)
    mx.writeToXmlFile(doc,str(out/"photo-materials.mtlx"))
    return {"provider":"MaterialX "+mx.getVersionString(),"slots":list(chips),"validated":True,"texelsPerTile":256}

def run(path, guide, out, *, config=None, source_space="sRGB - Texture"):
    import numpy as np
    import OpenImageIO as oiio
    import PyOpenColorIO as ocio
    from PIL import Image, ImageDraw
    validate_guide(guide)
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    p=Path(path)
    if not p.is_file() or p.stat().st_size>8_000_000:raise ValueError("Choose a local photo under 8 MB.")
    buf=oiio.ImageBuf(str(p));s=buf.spec()
    if not 64<=s.width<=1700 or not 64<=s.height<=1700 or s.nchannels not in (3,4):
        raise ValueError("Use a normalized 64–1700 px RGB portrait.")
    if s.get_int_attribute("Orientation",1)!=1:
        buf=oiio.ImageBufAlgo.reorient(buf)
    raw=buf.get_pixels(oiio.FLOAT)
    h,w=raw.shape[:2]
    rgb=np.ascontiguousarray(raw[:,:,:3],dtype=np.float32)
    mask_image=Image.new("L",(w,h))
    ImageDraw.Draw(mask_image).polygon([(round(x*(w-1)),round(y*(h-1))) for x,y in guide["silhouette"]],fill=255)
    mask=np.asarray(mask_image)>0
    if raw.shape[2]==4:
        alpha=np.clip(raw[:,:,3],0,1)
        rgb/=np.maximum(alpha[:,:,None],1e-6)
        mask &= alpha>.99
    if mask.sum()<64:raise ValueError("The reviewed outline is empty.")
    # Do NOT apply sRGB gamma independently: OCIO performs the transfer and
    # chromatic adaptation directly from the declared encoded source space.
    cfg=ocio.Config.CreateFromFile(str(config)) if config else ocio.Config.CreateFromBuiltinConfig(CONFIG)
    cfg.validate()
    to_aces=cfg.getProcessor(source_space,"ACEScg").getDefaultCPUProcessor()
    to_709=cfg.getProcessor("ACEScg","Linear Rec.709 (sRGB)").getDefaultCPUProcessor()
    to_display=cfg.getProcessor("ACEScg",source_space).getDefaultCPUProcessor()
    aces=rgb.copy();to_aces.applyRGB(aces.reshape(-1,3))
    if not np.isfinite(aces).all():raise RuntimeError("OCIO produced nonfinite values.")
    y,x=np.nonzero(mask);left,top,right,bottom=int(x.min()),int(y.min()),int(x.max())+1,int(y.max())+1
    alpha=mask[top:bottom,left:right,None].astype("float32")
    linear=np.concatenate([aces[top:bottom,left:right]*alpha,alpha],axis=2)
    write_image(out/"normalized.exr",linear,oiio,linear=True)
    # The preview is independently converted from ACEScg exactly once.
    display=aces.copy();to_display.applyRGB(display.reshape(-1,3))
    preview=np.concatenate([np.clip(display[top:bottom,left:right],0,1)*alpha,alpha],axis=2)
    write_image(out/"normalized.png",np.rint(preview*255).astype("uint8"),oiio)
    chips={}
    radius=max(2,round(min(w,h)*.004))
    for slot in SLOTS:
        values=[]
        for u,v in guide["samples"][slot]:
            xx,yy=round(u*(w-1)),round(v*(h-1))
            a,b,c,d=max(0,xx-radius),max(0,yy-radius),min(w,xx+radius+1),min(h,yy+radius+1)
            vals=aces[b:d,a:c][mask[b:d,a:c]]
            if len(vals):values.append(vals)
        if not values or sum(len(v) for v in values)<9:raise ValueError("Sample "+slot+" inside the reviewed outline.")
        values=np.concatenate(values)
        value=np.ascontiguousarray(np.median(values,axis=0),dtype="float32")
        rec=value.copy();to_709.applyRGB(rec)
        disp=value.copy();to_display.applyRGB(disp)
        chips[slot]={"acescg":value.tolist(),"rec709":rec.tolist(),"display":"#"+''.join(f"{v:02x}" for v in np.rint(np.clip(disp,0,1)*255).astype(int)),"sampleCount":len(values)}
    material=material_library(chips,out,oiio)
    # Verify output is readable and no accidental gamma was introduced.
    saved=oiio.ImageBuf(str(out/"normalized.exr"))
    if saved.spec().nchannels!=4 or not np.isfinite(saved.get_pixels(oiio.FLOAT)).all():raise RuntimeError("EXR verification failed.")
    error=float(np.max(np.abs(display[mask]-rgb[mask])))
    if error>.003:raise RuntimeError("Unexpected color roundtrip error.")
    result={"normalized":"data:image/png;base64,"+base64.b64encode((out/"normalized.png").read_bytes()).decode("ascii"),"crop":[left,top,right-left,bottom-top],"swatches":chips,"colorProvider":f"OpenImageIO {oiio.VERSION_STRING} + OpenColorIO {ocio.__version__}","ocioConfig":str(config) if config else CONFIG,"sourceSpace":source_space,"workingSpace":"ACEScg","roundtripMaxError":error,"materialLibrary":material}
    (out/"intake.json").write_text(json.dumps({k:v for k,v in result.items() if k!="normalized"},indent=2))
    return result

def request(data):
    value=data.get("photo")
    if not isinstance(value,str) or not value.startswith("data:image/png;base64,") or len(value)>12_000_000:raise ValueError("Choose a normalized PNG under 8 MB.")
    blob=base64.b64decode(value.split(",",1)[1],validate=True)
    if not blob.startswith(b"\x89PNG\r\n\x1a\n"):raise ValueError("Invalid portrait PNG.")
    with tempfile.TemporaryDirectory(prefix="ltk-template-") as folder:
        f=Path(folder)/"portrait.png";f.write_bytes(blob)
        return run(f,data["guide"],Path(folder)/"out")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photo",type=Path);parser.add_argument("guide",type=Path);parser.add_argument("out",type=Path)
    parser.add_argument("--ocio-config",type=Path);parser.add_argument("--source-space",default="sRGB - Texture")
    a=parser.parse_args();print(json.dumps({k:v for k,v in run(a.photo,json.loads(a.guide.read_text()),a.out,config=a.ocio_config,source_space=a.source_space).items() if k!="normalized"}))
