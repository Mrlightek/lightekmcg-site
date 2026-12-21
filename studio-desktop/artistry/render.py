"""Deterministic CPU rasterizer; every baked plate comes from editable curves."""
import base64,io,math,hashlib
import numpy as np
from PIL import Image,ImageDraw,ImageColor,ImageFilter,ImageChops
from .contract import path_tokens,validate
from .relief import illuminate
from .light import for_document
S=2
def contours(d):
    result=[];pts=[];p=np.array([0.,0.]);start=p
    for c,a in path_tokens(d):
        if c=="M":
            if pts:result.append((pts,False))
            p=np.array(a);start=p;pts=[tuple(p)]
        elif c=="L":p=np.array(a);pts.append(tuple(p))
        elif c in ("C","Q"):
            q=np.array(a).reshape(-1,2);distance=sum(np.linalg.norm(b-a) for a,b in zip([p,*q[:-1]],q))
            for t in np.linspace(0,1,max(8,min(90,int(distance/3))))[1:]:
                u=1-t
                v=u*u*p+2*u*t*q[0]+t*t*q[1] if c=="Q" else u**3*p+3*u*u*t*q[0]+3*u*t*t*q[1]+t**3*q[2]
                pts.append(tuple(v))
            p=q[-1]
        else:
            if pts:result.append((pts,True))
            pts=[];p=start
    if pts:result.append((pts,False))
    return result
def color(x):return np.array(ImageColor.getrgb(x),dtype=np.float32)
def draw_shape(target,item,canvas):
    paths=contours(item["d"])
    p=np.array([p for contour,_ in paths for p in contour])
    if not len(p):return
    feather=item.get("feather",0);border=(item.get("width",1) if "stroke" in item else 0)+2+feather*3
    x0,y0=np.maximum(0,np.floor((p.min(0)-border)*S).astype(int));x1,y1=np.minimum(np.array(canvas)*S,np.ceil((p.max(0)+border)*S).astype(int))
    w,h=int(x1-x0),int(y1-y0)
    if w<=0 or h<=0:return
    local=[([(x*S-x0,y*S-y0) for x,y in points],close) for points,close in paths];op=item.get("opacity",1)
    for k in ("fill","stroke"):
        if k not in item:continue
        mask=Image.new("L",(w,h));d=ImageDraw.Draw(mask)
        for points,closed in local:
            if k=="fill":
                if len(points)>2:d.polygon(points,fill=round(255*op))
            else:
                width=max(1,round(item.get("width",1)*S));d.line(points+([points[0]] if closed else []),fill=round(255*op),width=width,joint="curve")
                r=width/2
                if points and not closed:
                    for x,y in (points[0],points[-1]):d.ellipse((x-r,y-r,x+r,y+r),fill=round(255*op))
        if feather:mask=mask.filter(ImageFilter.GaussianBlur(feather*S))
        paint=item[k]
        if isinstance(paint,str):im=Image.new("RGBA",(w,h),paint)
        else:
            a,b,c,e=paint["coords"];xx=(np.arange(w,dtype=np.float32)+x0+.5)/S;yy=(np.arange(h,dtype=np.float32)+y0+.5)/S
            if paint["kind"]=="linear":t=((xx[None,:]-a)*(c-a)+(yy[:,None]-b)*(e-b))/max((c-a)**2+(e-b)**2,1e-4)
            else:t=np.sqrt(((xx[None,:]-a)/c)**2+((yy[:,None]-b)/e)**2)
            stop=[q[0] for q in paint["stops"]];colors=np.array([color(q[1]) for q in paint["stops"]])
            rgb=np.empty((h,w,3),dtype=np.uint8)
            for i in range(3):rgb[:,:,i]=np.interp(t,stop,colors[:,i])
            im=Image.fromarray(rgb,"RGB").convert("RGBA")
        im.putalpha(mask);target.alpha_composite(im,(int(x0),int(y0)))
def png(im):
    b=io.BytesIO();im.save(b,format="PNG",compress_level=5);return "data:image/png;base64,"+base64.b64encode(b.getvalue()).decode()
def affine(layer):
    x,y=layer["pivot"];tx,ty=layer["offset"];sx,sy=layer["scale"];a=math.radians(layer["rotation"]);c,s=math.cos(a),math.sin(a)
    return np.array([[c*sx,-s*sy,x+tx-c*sx*x+s*sy*y],[s*sx,c*sy,y+ty-s*sx*x-c*sy*y],[0,0,1.]])
def pigment_finish(img,layer):
    finish=layer.get("finish",{"grain":0,"weave":0});g=finish["grain"];w=finish["weave"]
    if g==0 and w==0:return img
    box=img.getbbox()
    if not box:return img
    crop=img.crop(box);a=np.array(crop);h,x=a.shape[:2]
    seed=int.from_bytes(hashlib.sha256(layer["id"].encode()).digest()[:4],"big");rng=np.random.default_rng(seed)
    # Low frequency mottling plus localized fine pigment grain on opaque surfaces.
    def field(scale):
        sh=(max(2,round(h/scale)),max(2,round(x/scale)))
        im=Image.fromarray(np.uint8(np.clip(rng.normal(127,39,sh),0,255)))
        return (np.asarray(im.resize((x,h),Image.Resampling.BICUBIC),dtype=np.float32)-127)/39
    y,xx=np.mgrid[:h,:x];grain=(3.9*field(54)+2.6*field(14)+1.7*rng.normal(0,1,(h,x)))*g
    weave=w*(1.6*np.sin(xx*1.65+np.sin(y*.033)*.6)+1.4*np.sin(y*2.10)+1.1*field(3))
    n=grain+weave
    a[:,:,:3]=np.clip(a[:,:,:3].astype(np.float32)+n[:,:,None]*np.array([1.15,.93,.79]),0,255).astype(np.uint8)
    out=img.copy();out.paste(Image.fromarray(a),box[:2]);return out

def face_overlay(layer,canvas):
    if not layer['shapes']:return None
    overlay=Image.new('RGBA',tuple(n*S for n in canvas))
    for shape in layer['shapes']:draw_shape(overlay,shape,canvas)
    px,py=layer['pivot']
    return overlay.crop(tuple(round(n*S) for n in (px-110,py-267,px+110,py+19)))

def base_layer(img,l):
    if "loft" in l:
        from .portrait import head
        px,py=l["pivot"]
        img.alpha_composite(head(l["loft"],S),(round((px-110)*S),round((py-267)*S)))

def compile_character(doc,preview_only=False):
    validate(doc);w,h=doc["canvas"];size=(w*S,h*S);preview=Image.new("RGBA",(w,h));plates=[];bones=[{"name":"root","parent":None,"pivot":[w/2,h-20]}]
    by={l["id"]:l for l in doc["surfaces"]};cache={"root":np.eye(3)}
    def transform(k):
        if k not in cache:
            l=by[k];cache[k]=transform(l["parent"])@affine(l)
        return cache[k]
    def bake(l,shapes):
        img=Image.new("RGBA",size)
        base_layer(img,l)
        for i,s in enumerate(shapes):
            draw_shape(img,s,(w,h))
            if i==0 and l.get("clipBase"):coverage=img.getchannel("A")
        if l.get("clipBase"):img.putalpha(ImageChops.multiply(img.getchannel("A"),coverage))
        img=illuminate(img,shapes,draw_shape,S,for_document(doc) if "loft" not in l else None,l)
        m=transform(l["id"]);m=m.copy();m[:2,2]*=S
        if not np.allclose(m,np.eye(3)):
            inv=np.linalg.inv(m);img=img.transform(size,Image.Transform.AFFINE,tuple(inv[:2].flatten()),Image.Resampling.BICUBIC)
        img=img.resize((w,h),Image.Resampling.LANCZOS)
        img=pigment_finish(img,l)
        box=img.getbbox()
        if not box:raise ValueError("Empty surface: "+l["name"])
        crop=img.crop(box)
        return crop,{"x":box[0],"y":box[1],"w":crop.width,"h":crop.height,"art":png(crop)}
    for l in sorted(doc["surfaces"],key=lambda l:l["z"]):
        im,p=bake(l,l["shapes"]);preview.alpha_composite(im,(p["x"],p["y"]))
        if preview_only:continue
        pivot=transform(l["id"])@[*l["pivot"],1]
        bones.append({"name":l["id"],"parent":l["parent"],"pivot":[float(pivot[0]),float(pivot[1])]})
        p.update(name=l["id"],bone=l["id"],depth=l["depth"],z=l["z"])
        if "variants" in l:p["variants"]={k:bake(l,v)[1] for k,v in l["variants"].items()}
        if l.get('loft',{}).get('keys'):
            from .loft import sample
            from .portrait import projected
            keys=l['loft']['keys']
            overlay=face_overlay(l,(w,h))
            if overlay is not None:overlay=overlay.resize((220,286),Image.Resampling.LANCZOS)
            frames=[]
            for j in range(math.ceil(keys[-1][0]*12)+1):
                time=min(j/12,keys[-1][0])
                params=sample(l['loft'],time)
                x,y,frame=projected(l,transform(l['id']),params,1,overlay)
                frames.append(dict(time=time,x=x,y=y,w=frame.width,h=frame.height,art=png(frame)))
            p['performance']=frames
        plates.append(p)
    art=png(preview)
    if preview_only:return {"art":art}
    # Named local motion tracks, compatible with the existing Studio 2.5D and IK evaluator.
    names={b["name"] for b in bones}
    def anim(duration,tracks,loop=False):return {"duration":duration,"loop":loop,"tracks":{k:v for k,v in tracks.items() if k in names}}
    animations={
      "idle":anim(4,{"body":{"scale":[[0,1,1],[2,1.005,1.008],[4,1,1]]},"head":{"rotate":[[0,0],[2,-.7],[4,0]]}},True),
      "blink":anim(.18,{"eye_l":{"scale":[[0,1,1],[.07,1,.08],[.18,1,1]]},"eye_r":{"scale":[[0,1,1],[.07,1,.08],[.18,1,1]]}}),
      "recognition":anim(2.4,{"head":{"rotate":[[0,0],[.85,-4],[2.4,-1]]},"eye_l":{"scale":[[0,1,1],[.1,1,.08],[.2,1,1]]},"eye_r":{"scale":[[0,1,1],[.1,1,.08],[.2,1,1]]},"mouth":{"shape":[[0,0],[.8,1],[2.4,0]]}}),
      "greet":anim(2.5,{"arm_r":{"rotate":[[0,0],[.65,-22],[1.7,-19],[2.5,0]]},"forearm_r":{"rotate":[[0,0],[.7,-45],[1.05,-36],[1.4,-48],[1.8,-37],[2.5,0]]}})}
    animations["walk"]=anim(1.6,{"thigh_l":{"rotate":[[0,-7],[.8,8],[1.6,-7]]},"thigh_r":{"rotate":[[0,8],[.8,-7],[1.6,8]]},"shin_l":{"rotate":[[0,0],[.4,-11],[.8,0],[1.6,0]]},"shin_r":{"rotate":[[0,0],[.8,0],[1.2,-11],[1.6,0]]},"arm_l":{"rotate":[[0,5],[.8,-7],[1.6,5]]},"arm_r":{"rotate":[[0,-5],[.8,7],[1.6,-5]]},"skirt":{"rotate":[[0,-1.2],[.8,1.2],[1.6,-1.2]]}},True)
    animations["tenderness"]=anim(3.5,{"head":{"rotate":[[0,0],[.8,-2.5],[2.7,-2],[3.5,0]]},"brow_l":{"translate":[[0,0,0],[.7,0,-2],[2.7,0,-2],[3.5,0,0]]},"mouth":{"shape":[[0,0],[.5,1],[2.8,1],[3.5,0]]},"eye_l":{"gaze":[[0,0],[.5,3],[2.8,3],[3.5,0]]},"eye_r":{"gaze":[[0,0],[.5,3],[2.8,3],[3.5,0]]}})
    animations["unease"]=anim(4,{"head":{"rotate":[[0,0],[.8,2.1],[2.6,-1.1],[4,0]]},"brow_l":{"translate":[[0,0,0],[.7,0,-4],[3.2,0,-3],[4,0,0]]},"brow_r":{"translate":[[0,0,0],[1,0,-2],[3.2,0,-2],[4,0,0]]},"mouth":{"shape":[[0,0],[.9,6],[2.8,6],[4,0]]},"eye_l":{"gaze":[[0,0],[.45,3],[1.5,3],[1.8,1],[4,0]]},"eye_r":{"gaze":[[0,0],[.45,3],[1.5,3],[1.8,1],[4,0]]}})
    # Custom blank artwork may omit feature variants; don't install invalid
    # face tracks on a surface simply because it shares the conventional name.
    partsBy={p["name"]:p for p in plates}
    for animation in animations.values():
        for key,track in animation["tracks"].items():
            if "shape" in track and not partsBy.get(key,{}).get("variants"):track.pop("shape")
            if "gaze" in track and not partsBy.get(key,{}).get("variants",{}).get("left"):track.pop("gaze")
    rig={"format":"chibirig","version":1,"mode":"authored","canvas":{"w":w,"h":h},"bones":bones,"parts":plates,"animations":animations,"clips":[{"name":"idle","start":0,"duration":60},{"name":"blink","start":1.9,"duration":.18},{"name":"blink","start":5.6,"duration":.18}],"meta":{"tool":"Lightek authored character artistry","artistry":doc}}
    performance=partsBy.get("head",{}).get("performance")
    if performance:
        duration=max(.01,performance[-1]["time"])
        animations["facePerformance"]=anim(duration,{"head":{"rotate":[[0,0],[duration*.35,-2],[duration*.7,1.6],[duration,0]]}})
        rig["clips"]=[rig["clips"][0],dict(name="facePerformance",start=0,duration=duration)]
    return {"rig":rig,"art":art,"height":doc["height"]}

def render_review(doc,crop,transparent=False,omit=()):
    """A high-resolution camera crop of the same authored plates, with a
    neutral cinematic backdrop. Re-rasterizes curves at 2x; no enlarged PNG."""
    validate(doc);w,h=doc["canvas"]
    if not isinstance(crop,list) or len(crop)!=4 or not all(type(n) is int for n in crop):raise ValueError("Choose a review frame.")
    x,y,cw,ch=crop
    if not (0<=x<w and 0<=y<h and 100<=cw<=w-x and 100<=ch<=h-y and cw*ch<=1_500_000):raise ValueError("Review frame is outside the artwork.")
    width,height=cw*S,ch*S;full=(w*S,h*S);composite=Image.new("RGBA",(width,height))
    by={l["id"]:l for l in doc["surfaces"]};cache={"root":np.eye(3)}
    def transform(k):
        if k not in cache:
            l=by[k];cache[k]=transform(l["parent"])@affine(l)
        return cache[k]
    for l in sorted(doc["surfaces"],key=lambda l:l["z"]):
        if l["id"] in omit:continue
        img=Image.new("RGBA",full)
        base_layer(img,l)
        for i,shape in enumerate(l["shapes"]):
            draw_shape(img,shape,(w,h))
            if i==0 and l.get("clipBase"):coverage=img.getchannel("A")
        if l.get("clipBase"):img.putalpha(ImageChops.multiply(img.getchannel("A"),coverage))
        img=illuminate(img,l["shapes"],draw_shape,S,for_document(doc) if "loft" not in l else None,l)
        m=transform(l["id"]).copy();m[:2,2]*=S
        if not np.allclose(m,np.eye(3)):img=img.transform(full,Image.Transform.AFFINE,tuple(np.linalg.inv(m)[:2].flatten()),Image.Resampling.BICUBIC)
        im=img.crop((x*S,y*S,(x+cw)*S,(y+ch)*S))
        if im.getbbox():composite.alpha_composite(pigment_finish(im,l))
    if transparent:return composite
    # Original studio look-development stage: slate indigo, dawn bounce,
    # subdued falloff and film grain. The character remains an independent plate.
    yy,xx=np.mgrid[0:height,0:width];u=xx/width;v=yy/height
    light=np.exp(-((u-.28)/.56)**2-((v-.31)/.62)**2);edge=np.clip(((u-.5)/.85)**2+((v-.46)/.95)**2,0,1)
    shadow=np.array([11,20,30]);key=np.array([55,76,77]);rgb=shadow+(key-shadow)[None,None,:]*light[:,:,None]
    rgb-=edge[:,:,None]*np.array([5,8,11]);rng=np.random.default_rng(170);rgb+=rng.normal(0,.8,(height,width,1))
    bg=Image.fromarray(np.uint8(np.clip(rgb,0,255)),"RGB").convert("RGBA")
    bg.alpha_composite(composite)
    return {"art":png(bg),"frame":{"crop":crop,"width":width,"height":height}}
