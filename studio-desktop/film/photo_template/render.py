"""Render a canonical LS template project at low samples with actual providers."""
import argparse
import json
from pathlib import Path

def contact(project, out, *, provider="mitsuba", width=320, height=480, spp=6):
    from film_binding import bind_stage, validate as validate_binding
    from film_scene import embedded, SCHEMA
    import OpenImageIO as oiio
    from film.native_worker import render
    import numpy as np
    import math
    from PIL import Image, ImageDraw
    if provider not in ("mitsuba","cycles"):raise ValueError("Use a native local renderer, Mitsuba or Cycles standalone.")
    if not 64<=width<=1024 or not 64<=height<=1536 or not 1<=spp<=64:raise ValueError("Invalid contact preview resolution or samples.")
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    doc=json.loads(Path(project).read_text())
    meta=doc.get("reconstruction",{})
    wardrobe=meta.get("wardrobe",{}).get("schema")=="lightek.wardrobe-template/1"
    if not wardrobe and meta.get("photoTemplate",{}).get("schema")!="photo-template-volume/1":raise ValueError("Choose a compiled photo-template or wardrobe volume project.")
    # A neutral contact set must not depend on the Gatekeeper scene's
    # unrelated floor, score, or sky files. Generate a constant studio HDRI.
    env=out/"neutral-studio.hdr"
    if not oiio.ImageBuf(np.full((16,32,3),.16,dtype=np.float32)).write(str(env)):
        raise RuntimeError("OpenImageIO failed to write studio environment.")
    doc["filmScene"]={"schema":SCHEMA,"shot":doc["shots"][0]["id"],"stageBinding":True,"renderer":provider,
        "filmAssets":[embedded("studio-sky",env,"application/x-radiance","Native uniform studio light","Lightek-owned")],
        "filmMaterials":[{"id":"ground","name":"Neutral floor","color":[.16,.17,.19],"roughness":.65,"metalness":0}],
        "filmObjects":[{"id":"floor","name":"Neutral floor","shape":"rectangle","material":"ground","position":[0,0,0],"size":[12,12,1],"rotation":[-90,0,0]}],
        "filmLights":[{"id":"key","name":"Soft golden key","position":[-2.5,3,3],"target":[0,1,0],"color":[1,.86,.72],"power":10,"size":2.5},
                      {"id":"fill","name":"Neutral fill","position":[2.8,2.3,2.8],"target":[0,1,0],"color":[.86,.92,1],"power":5,"size":2},
                      {"id":"rim","name":"Warm rim","position":[3.3,3.2,-2.5],"target":[0,1,0],"color":[1,.78,.55],"power":8,"size":1.8}],
        "filmCamera":{"id":"camera","start":[0,1,-3.8],"end":[0,1,-3.8],"target":[0,1,0],"fstop":8},
        "filmEnvironment":{"id":"sky","asset":"studio-sky","strength":.75,"rotation":0},"filmGrade":{"id":"grade","exposure":0}}
    for sh in doc["shots"]:sh["camera3d"]["distance"]=3.55 if wardrobe else 2.1
    validate_binding(doc)
    (out/"contact-project.ltkstudio").write_text(json.dumps(doc,separators=(",",":")))
    views=[]
    for i,shot in enumerate(doc["shots"]):
        d=bind_stage(doc,shot["id"]);d["filmScene"]["renderer"]=provider
        sh=next(s for s in d["shots"] if s["id"]==shot["id"])
        sh["camera3d"]["distance"]=3.55 if wardrobe else 2.1
        # Rotate the lighting rig with the camera. Emitters remain outside
        # the camera frustum and each angle has comparable studio lighting.
        a=math.radians(sh["camera3d"]["azimuth"])
        for lamp in d["filmScene"]["filmLights"]:
            x,y,z=lamp["position"]
            lamp["position"]=[x*math.cos(a)+z*math.sin(a),y,-x*math.sin(a)+z*math.cos(a)]
        validate_binding(d)
        folder=out/f"view-{i}";folder.mkdir(exist_ok=True)
        receipt=render(d,folder,width,height,spp,"still",publish=False)
        (folder/"receipt.json").write_text(json.dumps(receipt,indent=2))
        p=folder/"frame-0000.png"
        if not p.is_file():raise RuntimeError("Native renderer returned no image.")
        with Image.open(p) as img:
            pixels=np.asarray(img.convert("RGB"))
            if pixels.shape!=(height,width,3) or np.std(pixels)<2:raise RuntimeError("Native image is empty or incorrectly sized.")
        views.append({"angle":shot["camera3d"]["azimuth"],"image":str(p.relative_to(out)),"receipt":receipt})
    sheet=Image.new("RGB",(width*len(views),height+36),"#19222b")
    pen=ImageDraw.Draw(sheet)
    for i,v in enumerate(views):
        with Image.open(out/v["image"]) as img:sheet.paste(img.convert("RGB"),(i*width,36))
        pen.text((i*width+12,12),str(v["angle"])+" deg",fill="white")
    sheet.save(out/"contact.png")
    # An unverified denoiser is not a successful OIDN gate.
    denoise=all(v["receipt"].get("denoiser") in ("OIDN","OpenImageDenoise") for v in views)
    result={"provider":provider,"views":views,"denoiserExecuted":denoise,"technical":"pass" if denoise else "rendered; OIDN gate open","artistic":"requires human review"}
    (out/"receipt.json").write_text(json.dumps(result,indent=2))
    return result

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("project",type=Path);p.add_argument("out",type=Path)
    p.add_argument("--provider",choices=("mitsuba","cycles"),default="mitsuba");p.add_argument("--width",type=int,default=320);p.add_argument("--height",type=int,default=480);p.add_argument("--spp",type=int,default=6)
    a=p.parse_args();r=contact(a.project,a.out,provider=a.provider,width=a.width,height=a.height,spp=a.spp);print(json.dumps({k:v for k,v in r.items() if k!="views"}))
