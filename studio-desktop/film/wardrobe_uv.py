"""Local editable wardrobe texture intake and scene-linear material handoff.

Draft front/back is explicitly inferred and is never marked production-clean.
The existing Stage consumes the PNG UV material maps; optional OIIO/OCIO/MX
exports are real operations, not substitute JSON pretending to be EXR.
"""
import argparse
import hashlib
import json
from pathlib import Path

def draft(source, out, crop, size=512):
    from PIL import Image, ImageOps, ImageDraw
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    if not 128<=size<=1024 or len(crop)!=4 or not all(0<=v<=1 for v in crop) or not crop[0]<crop[2] or not crop[1]<crop[3]:
        raise ValueError("Choose a reviewed normalized garment rectangle.")
    with Image.open(source) as photo:
        if photo.width*photo.height>30_000_000:raise ValueError("Image exceeds local intake budget.")
        photo=ImageOps.exif_transpose(photo).convert("RGB")
        w,h=photo.size
        front=photo.crop(tuple(round(v*d) for v,d in zip(crop,(w,h,w,h)))).resize((size,size),Image.Resampling.LANCZOS)
    back=ImageOps.mirror(front)
    sheet=Image.new("RGB",(2*size,size));sheet.paste(front,(0,0));sheet.paste(back,(size,0))
    sheet.save(out/"draft-albedo.png")
    guide=sheet.copy();draw=ImageDraw.Draw(guide)
    step=size//8
    for x in range(0,2*size,step):draw.line((x,0,x,size),fill="#65c8c4",width=1)
    for y in range(0,size,step):draw.line((0,y,2*size,y),fill="#65c8c4",width=1)
    draw.line((size,0,size,size),fill="#ffbf55",width=3);guide.save(out/"uv-review-grid.png")
    receipt={"schema":"lightek.wardrobe-draft/1","front":"reviewed crop","rear":"mirrored inference, not a verified back view","review":"pending manual GIMP cleanup","maps":{"albedo":"draft-albedo.png","metalness":None,"roughness":None},"crop":crop}
    (out/"draft-manifest.json").write_text(json.dumps(receipt,indent=2));return receipt

def export_exr(albedo,metal,rough,out,config):
    # Explicitly require the supplied color-managed runtime. No silent fallback.
    import numpy as np
    import OpenImageIO as oiio
    import PyOpenColorIO as ocio
    import MaterialX as mx
    from PIL import Image
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    cfg=ocio.Config.CreateFromFile(str(config));cfg.validate()
    processor=cfg.getProcessor("sRGB - Texture","ACEScg").getDefaultCPUProcessor()
    def image(path,mode):
        with Image.open(path) as im:
            if max(im.size)>2048:raise ValueError("Texture exceeds 2048px.")
            return np.asarray(im.convert(mode),dtype=np.float32)/255
    rgb=image(albedo,"RGB");m=image(metal,"L");r=image(rough,"L")
    if rgb.shape[:2]!=m.shape or m.shape!=r.shape:raise ValueError("Albedo, metalness, and roughness UV dimensions must match.")
    rgb=np.ascontiguousarray(rgb);processor.applyRGB(rgb.reshape(-1,3))
    if not np.isfinite(rgb).all():raise RuntimeError("OCIO returned nonfinite albedo.")
    def write(name,a,space):
        if a.ndim==2:a=a[:,:,None]
        a=np.ascontiguousarray(a);h,w,c=a.shape;spec=oiio.ImageSpec(w,h,c,oiio.FLOAT);spec.attribute("oiio:ColorSpace",space)
        target=out/(name+".exr");writer=oiio.ImageOutput.create(str(target))
        if not writer or not writer.open(str(target),spec):raise RuntimeError("Cannot write "+name)
        try:
            if not writer.write_image(a):raise RuntimeError("EXR write failed")
        finally:writer.close()
        return target
    names=[write("albedo",rgb,"ACEScg"),write("metal_mask",m,"raw"),write("roughness",r,"raw")]
    doc=mx.createDocument();lib=mx.createDocument();mx.loadLibraries(mx.getDefaultDataLibraryFolders(),mx.getDefaultDataSearchPath(),lib);doc.setDataLibrary(lib);doc.setColorSpace("acescg")
    shade=doc.addNode("standard_surface","wardrobe_surface","surfaceshader")
    for filename,kind,slot in zip(names,["color3","float","float"],["base_color","metalness","specular_roughness"]):
        tex=doc.addNode("image",filename.stem,kind);tex.setInputValue("file",filename.name,"filename");tex.setColorSpace("acescg" if kind=="color3" else "raw")
        shade.addInput(slot,kind).setConnectedNode(tex)
    material=doc.addNode("surfacematerial","wardrobe_material","material");material.addInput("surfaceshader","surfaceshader").setConnectedNode(shade)
    valid,message=doc.validate()
    if not valid:raise ValueError(message)
    mx.writeToXmlFile(doc,str(out/"wardrobe.mtlx"))
    result={"schema":"lightek.wardrobe-native-maps/1","providers":["OpenImageIO","OpenColorIO","MaterialX"],"workingSpace":"ACEScg","maps":[{"name":p.name,"sha256":hashlib.sha256(p.read_bytes()).hexdigest()} for p in names]}
    (out/"native-map-receipt.json").write_text(json.dumps(result,indent=2));return result

def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="action",required=True)
    a=sub.add_parser("draft");a.add_argument("source",type=Path);a.add_argument("out",type=Path);a.add_argument("--crop",type=float,nargs=4,required=True);a.add_argument("--size",type=int,default=512)
    a=sub.add_parser("exr");a.add_argument("albedo",type=Path);a.add_argument("metal",type=Path);a.add_argument("rough",type=Path);a.add_argument("out",type=Path);a.add_argument("--config",type=Path,required=True)
    a=p.parse_args();r=draft(a.source,a.out,a.crop,a.size) if a.action=="draft" else export_exr(a.albedo,a.metal,a.rough,a.out,a.config);print(json.dumps(r))
if __name__=="__main__":main()
