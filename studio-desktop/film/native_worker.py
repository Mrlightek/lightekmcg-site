"""Local CPU production renderer, executing a validated immutable LOM revision.

Mitsuba and both native Cycles execution paths are explicit renderer choices.
MaterialX surface parameters, OIIO textures, OpenEXR archival frames,
OCIO display conversion, OIDN when installed, and OTIO time interchange.
"""
import argparse, json, math, os, sys, time, subprocess
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_scene as fs

def modules():
    import numpy as np
    import OpenImageIO as oiio
    import OpenEXR as exr
    import PyOpenColorIO as ocio
    import MaterialX as mx
    import opentimelineio as otio
    import mitsuba as mi
    return np,oiio,exr,ocio,mx,otio,mi

def inventory():
    import importlib
    from film.engine_registry import TOOLS, COMPONENTS
    out = {}
    for name, entry in TOOLS.items():
        recipe = COMPONENTS[entry["component"]]
        try:
            if "provider" in entry:
                out[name] = importlib.import_module("film."+entry["provider"]).inventory()
            elif recipe["adapter"] == "geometry":
                binary = Path(os.environ.get("LIGHTEK_FILM_GEOMETRY",
                              Path.home()/".lightek-studio/film-runtime/bin/ltk-film-geometry"))
                if not binary.is_file() or not os.access(binary, os.X_OK):
                    raise RuntimeError("Missing native geometry executable")
                out[name] = dict(status="available", version=entry["version"])
            elif "library" in recipe and importlib.import_module("film."+recipe["library"]).LIB.is_file():
                out[name] = dict(status="available", version="2.x CPU")
            else:
                module = importlib.import_module(entry["module"])
                version = next((getattr(module, k) for k in ("__version__","VERSION_STRING","oidn_version")
                                if hasattr(module,k)), "unknown")
                out[name] = dict(status="available", version=str(version))
        except (ImportError,OSError,RuntimeError) as exc:
            out[name] = dict(status="unavailable", reason=str(exc))
    return out

def material_document(scene, asset_paths, out, mx):
    """Compile typed LOM records. Never load project-supplied node definitions."""
    doc=mx.createDocument()
    lib=mx.createDocument()
    mx.loadLibraries(mx.getDefaultDataLibraryFolders(),mx.getDefaultDataSearchPath(),lib)
    doc.setDataLibrary(lib)
    result={}
    for m in scene['filmMaterials']:
        fs.validate_surface(m)
        ident=m['id']
        pbr='openPBR' in m
        category='open_pbr_surface' if pbr else 'standard_surface'
        name=mx.createValidName('surface_'+ident)
        if doc.getChild(name):
            name=doc.createValidChildName(name)
        shader=doc.addNode(category,name,'surfaceshader')
        if not shader.getNodeDef():
            raise ValueError('The installed MaterialX libraries lack '+category+'. Repair MaterialX in Film engines.')
        if pbr:
            nd=shader.getNodeDef()
            # Pin the installed implementation and materialize every declared
            # literal default (OpenPBR thin film values are in micrometres).
            import hashlib
            nodedef_file=Path(nd.getSourceUri())
            if not nodedef_file.is_file():
                nodedef_file=Path(mx.__file__).parent/'libraries/bxdf/open_pbr_surface.mtlx'
            shader.setAttribute('studio_library_sha256',hashlib.sha256(nodedef_file.read_bytes()).hexdigest())
            shader.setAttribute('studio_materialx_version',mx.getVersionString())
            shader.setNodeDefString(nd.getName())
            shader.setVersionString(nd.getVersionString())
            for port in nd.getActiveInputs():
                if port.hasValueString():
                    shader.addInput(port.getName(),port.getType()).setValueString(port.getValueString())
        metal='base_metalness' if pbr else 'metalness'
        shader.setInputValue('base_color',mx.Color3(*m['color']))
        shader.setInputValue('specular_roughness',float(m['roughness']))
        shader.setInputValue(metal,float(m['metalness']))
        values={k:m[k] for k in ('id','name','texture','metalTexture','normalTexture','roughTexture','cutout','repeat') if k in m}
        values.update(color=list(shader.getInputValue('base_color')),roughness=shader.getInputValue('specular_roughness'),metalness=shader.getInputValue(metal))
        if pbr:
            for port,value in m['openPBR'].items():
                shader.setInputValue(port,float(value))
            values['openPBR']={k:shader.getInputValue(k) for k in fs.OPEN_PBR}
        uv=None
        for key,port,kind in [('texture','base_color','color3'),('roughTexture','specular_roughness','float'),('metalTexture',metal,'float'),('normalTexture','geometry_normal' if pbr else 'normal','vector3')]:
            if key not in m: continue
            if uv is None:
                coord=doc.addNode('texcoord','coord_'+name,'vector2')
                uv=doc.addNode('multiply','repeat_'+name,'vector2')
                uv.addInput('in1','vector2').setConnectedNode(coord)
                repeat=float(m.get('repeat',1))
                uv.setInputValue('in2',mx.Vector2(repeat,repeat))
            img=doc.addNode('image','image_'+name+'_'+key,kind)
            img.setInputValue('file',asset_paths[m[key]].name,'filename')
            img.addInput('texcoord','vector2').setConnectedNode(uv)
            if key=='texture':
                img.setColorSpace('srgb_texture')
            if key=='normalTexture':
                normal=doc.addNode('normalmap','normal_'+name,'vector3')
                normal.addInput('in','vector3').setConnectedNode(img)
                img=normal
            inp=shader.getInput(port) or shader.addInput(port,kind)
            inp.removeAttribute('value')
            inp.setConnectedNode(img)
        material=doc.addNode('surfacematerial','material_'+name[8:],'material')
        material.addInput('surfaceshader','surfaceshader').setConnectedNode(shader)
        result[ident]=values
    ok,msg=doc.validate()
    if not ok:raise ValueError('MaterialX: '+msg)
    mx.writeToXmlFile(doc,str(out/'materials.mtlx'))
    return result


def material_receipt(materials, mx):
    return dict(materialX=mx.__version__,openPBR=[k for k,v in materials.items() if 'openPBR' in v],
                translation='Principled approximation. Fuzz uses sheen. Coat response and transmission vary by renderer.')


def denoiser(np):
    from film import oidn_native
    if oidn_native.LIB.is_file():return oidn_native.denoiser(np)
    try:
        import oidn
    except (ImportError,OSError):return None
    device=oidn.NewDevice(oidn.DEVICE_TYPE_CPU);oidn.CommitDevice(device)
    if oidn.GetDeviceError(device):raise RuntimeError("OIDN device failed")
    def apply(rgb):
        arr=np.ascontiguousarray(rgb,dtype=np.float32);h,w,_=arr.shape
        result=np.empty_like(arr)
        filt=oidn.NewFilter(device,"RT")
        try:
            oidn.SetSharedFilterImage(filt,"color",arr,oidn.FORMAT_FLOAT3,w,h)
            oidn.SetSharedFilterImage(filt,"output",result,oidn.FORMAT_FLOAT3,w,h)
            # Official 1.x native filter option, HDR not display-encoded.
            import ctypes
            native=oidn.__lib_oidn.oidnSetFilter1b
            native.argtypes=[ctypes.c_void_p,ctypes.c_char_p,ctypes.c_bool]
            native.restype=None
            native(filt,b"hdr",True)
            oidn.CommitFilter(filt);oidn.ExecuteFilter(filt)
            if oidn.GetDeviceError(device):raise RuntimeError("OIDN filtering failed")
            return result
        finally:oidn.ReleaseFilter(filt)
    return apply,lambda:oidn.ReleaseDevice(device)

def encode_clip(out,duration,score=None):
    # Recoverable encoding boundary: all ray-traced frames are retained on mux failure.
    fps=24
    expected=round(duration*fps)
    if any(not (out/("frame-%04d.png"%i)).is_file() for i in range(expected)):
        raise ValueError("Render frames are incomplete.")
    args=["ffmpeg","-y","-loglevel","error","-framerate",str(fps),"-i",str(out/"frame-%04d.png")]
    if score is not None:
        args+=["-i",str(score),"-map","0:v:0","-map","1:a:0","-af","afade=t=out:st="+str(max(0,duration-.3))+":d=0.3","-c:a","aac","-b:a","192k","-shortest"]
    args+=["-t",str(duration),"-c:v","libx264","-crf","19","-pix_fmt","yuv420p","-movflags","+faststart",str(out/"master.mp4")]
    subprocess.run(args,check=True,timeout=120)

def render(doc,out,width,height,spp,mode,*,publish=True,step=1):
    if step not in (1,2,3,4,6) or (step!=1 and (publish or mode!='clip')):
        raise ValueError('Held frames require an episode clip.')
    if doc.get("filmScene",{}).get("renderer")in ("cycles-host","cycles-core","cycles"):
        from film.cycles_runtime import render as native_cycles
        return native_cycles(doc,out,width,height,spp,mode,publish=publish,step=step)
    np,oiio,exr,ocio,mx,otio,mi=modules()
    import drjit as dr
    mi.set_variant("llvm_ad_rgb")
    dr.set_thread_count(min(6,os.cpu_count() or 1))
    s=fs.validate(doc["filmScene"],doc["shots"],doc["duration"])
    out.mkdir(parents=True,exist_ok=True)
    assets={}
    extensions={"image/png":".png","image/jpeg":".jpg","application/x-radiance":".hdr","model/obj":".obj","audio/mpeg":".mp3"}
    for a in s["filmAssets"]:
        mime,data=fs.decode_asset(a);f=out/(a["id"]+extensions[mime]);f.write_bytes(data);assets[a["id"]]=f
    materials=material_document(s,assets,out,mx)
    T=mi.ScalarTransform4f
    def rgb(v):return {"type":"rgb","value":list(v)}
    def bitmap(asset,repeat=1,raw=False):
        return {"type":"bitmap","filename":str(assets[asset]),"raw":raw,"wrap_mode":"repeat" if repeat!=1 else "clamp",
                "to_uv":mi.ScalarTransform3f().scale([repeat,repeat])}
    def write_pixels(p,data):
        h,w,c=data.shape
        spec=oiio.ImageSpec(w,h,c,oiio.UINT8)
        o=oiio.ImageOutput.create(str(p))
        if not o or not o.open(str(p),spec) or not o.write_image(np.ascontiguousarray(data)):
            raise RuntimeError("OpenImageIO output failed")
        o.close()
    def surface(m):
        if "cutout" in m:
            image=oiio.ImageBuf(str(assets[m["cutout"]]))
            if image.spec().width*image.spec().height>20_000_000:raise ValueError("Oversized cutout")
            rgba=image.get_pixels(oiio.FLOAT).copy() if m["id"].startswith("stage_") else np.flip(image.get_pixels(oiio.FLOAT),axis=0).copy()
            if rgba.shape[2]!=4:raise ValueError("Character cutout needs a real alpha channel")
            # OIIO loads associated alpha; restore original color at partial edges.
            a=np.clip(rgba[:,:,3:4],0,1)
            colors=np.clip(rgba[:,:,:3]/np.maximum(a,1e-5),0,1)
            cp=out/(m["id"]+"-color.png");ap=out/(m["id"]+"-alpha.png")
            write_pixels(cp,(colors*255+.5).astype(np.uint8));write_pixels(ap,(a*255+.5).astype(np.uint8))
            return {"type":"mask","opacity":{"type":"bitmap","filename":str(ap),"raw":True,"wrap_mode":"clamp"},
                    "nested":{"type":"twosided","material":{"type":"diffuse","reflectance":{"type":"bitmap","filename":str(cp),"wrap_mode":"clamp"}}}}
        repeat=m.get("repeat",1)
        tex=None;opacity=None
        if "texture" in m:
            file=out/(m["id"]+"-tinted.png")
            image=oiio.ImageBuf(str(assets[m["texture"]]))
            if image.spec().width*image.spec().height>20_000_000:raise ValueError("Texture too large")
            pixels=image.get_pixels(oiio.FLOAT)
            raw=pixels[:,:,:3]
            if m.get("plateAlpha") and pixels.shape[2]==4:
                alpha=pixels[:,:,3:4]
                raw=raw/np.maximum(alpha,1e-5)
                mask=out/(m["id"]+"-opacity.png")
                write_pixels(mask,np.uint8(np.clip(alpha,0,1)*255+.5))
                opacity={"type":"bitmap","filename":str(mask),"raw":True,"wrap_mode":"clamp",
                         "to_uv":mi.ScalarTransform3f().scale([repeat,repeat])}
            data=raw if "openPBR" in m else np.clip(raw*np.array(m["color"])[None,None,:],0,1)
            write_pixels(file,(data*255+.5).astype(np.uint8))
            tex={"type":"bitmap","filename":str(file),"wrap_mode":"repeat","to_uv":mi.ScalarTransform3f().scale([repeat,repeat])}
        bs={"type":"principled","base_color":tex if tex is not None else rgb(m["color"]),
            "roughness":bitmap(m["roughTexture"],repeat,True) if "roughTexture" in m else m["roughness"],"metallic":bitmap(m["metalTexture"],repeat,True) if "metalTexture" in m else m["metalness"]}
        if m.get("renderFiber"):
            bs.update(eta=m["fiberIOR"],anisotropic=m["fiberAnisotropy"])
        if "openPBR" in m:
            p=m["openPBR"]
            bs.update(eta=p["specular_ior"],clearcoat=p["coat_weight"],clearcoat_gloss=1-p["coat_roughness"],
                      sheen=p["fuzz_weight"],spec_trans=p["transmission_weight"])
        if "normalTexture" in m:
            bs={"type":"normalmap","normalmap":bitmap(m["normalTexture"],repeat,True),"bsdf":bs}
        if opacity is not None:
            bs={"type":"mask","opacity":opacity,"nested":bs}
        return bs
    base={"type":"scene","integrator":{"type":"path","max_depth":6}}
    env=s["filmEnvironment"]
    base["environment"]={"type":"envmap","filename":str(assets[env["asset"]]),"scale":env["strength"],"to_world":T().rotate([0,1,0],env["rotation"])}
    def object_transform(o,t):
        position,rotation=o["position"],o["rotation"]
        if o.get("filmMotion"):
            keys=o["filmMotion"]["keys"];idx=min(len(keys)-1,max(0,round(t*24)))
            position,rotation=keys[idx]["position"],keys[idx]["rotation"]
        sx,sy,sz=o["size"];rx,ry,rz=rotation
        transform=T().translate(position)@T().rotate([0,0,1],rz)@T().rotate([0,1,0],ry)@T().rotate([1,0,0],rx)
        if o["shape"]=="billboard":transform=transform@T().rotate([0,1,0],180)
        return transform@T().scale([sx/2,sy/2,sz/2])
    for o in s["filmObjects"]:
        shape=o["shape"];transform=object_transform(o,0 if mode=="clip" else doc["duration"]*.5)
        part={"type":"rectangle" if shape=="billboard" else shape,"to_world":transform,"bsdf":surface(materials[o["material"]])}
        if shape=="obj":part["filename"]=str(assets[o["asset"]])
        base["obj_"+o["id"]]=part
    from film.frame_links import sample
    from film.rig_runtime import skin,world_poses,placement,Cloth
    dynamic=[];cloths=[];volume_receipt=None
    from film.hair_render import stage_plans,posed_mesh,material as fiber_style
    hair_plans=stage_plans(doc.get("stage3d",{}).get("objects",[]));render_faces={}
    def color_hex(value):
        return [(int(value[i:i+2],16)/255)**2.2 for i in (1,3,5)]
    def normals(verts,indices):
        # Area-weighted smooth normals recalculated from the actual deformed surface.
        v=np.asarray(verts,dtype=np.float32);tri=np.asarray(indices,dtype=np.int32).reshape(-1,3)
        n=np.zeros_like(v);face=np.cross(v[tri[:,1]]-v[tri[:,0]],v[tri[:,2]]-v[tri[:,0]])
        for j in range(3):np.add.at(n,tri[:,j],face)
        length=np.linalg.norm(n,axis=1,keepdims=True)
        return np.where(length>1e-12,n/np.maximum(length,1e-12),[0,1,0]).astype(np.float32)
    def mesh_object(name,verts,indices,material,uv=None):
        props=mi.Properties();props["bsdf"]=mi.load_dict(surface(material))
        mesh=mi.Mesh(name,len(verts),len(indices)//3,props,has_vertex_normals=True,has_vertex_texcoords=uv is not None)
        p=mi.traverse(mesh);p["vertex_positions"]=mi.Float(np.asarray(verts,dtype=np.float32).flatten())
        p["faces"]=mi.UInt(np.asarray(indices,dtype=np.uint32))
        p["vertex_normals"]=mi.Float(normals(verts,indices).flatten())
        if uv is not None:
            coords=np.asarray(uv,dtype=np.float32).copy();coords[:,1]=1-coords[:,1]
            p["vertex_texcoords"]=mi.Float(coords.flatten())
        p.update();return mesh
    # Mitsuba bakes a cube transform into vertices. Keep separate faces for
    # hard normals, and update that actual mesh on each Bullet sample.
    animated_boxes={}
    def box_points(obj,time):
        vertices=np.array([[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
                           [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]])
        corners=vertices[[0,3,2,1,4,5,6,7,0,1,5,4,3,7,6,2,1,2,6,5,0,4,7,3]]
        m=np.asarray(object_transform(obj,time).matrix)
        return corners@m[:3,:3].T+m[:3,3]
    if mode=="clip":
        for obj in s["filmObjects"]:
            if obj.get("filmMotion") and obj["shape"]=="cube":
                key="obj_"+obj["id"]
                faces=[4*i+j for i in range(6) for j in (0,1,2,0,2,3)]
                animated_boxes[key]=faces
                base[key]=mesh_object(key,box_points(obj,0),faces,materials[obj["material"]],[[0,0],[1,0],[1,1],[0,1]]*6)
    if s.get("stageBinding"):
        import film_binding
        film_binding.validate(doc)
        bound=film_binding.material_bindings(s,doc["stage3d"]["objects"])
        for oi,o in enumerate(doc["stage3d"]["objects"]):
            prefix="stage_"+str(oi)
            mat={"id":prefix,"color":color_hex(o["color"]),"roughness":max(.03,o["roughness"]),"metalness":o["metallic"]}
            if o["kind"]=="character":
                worlds=world_poses(o,0);vs=skin(o,0,worlds);cloth=None
                if "filmCloth" in o:
                    cloth=Cloth(o,o["filmCloth"]["part"],worlds,out);cloths.append(cloth)
                names=[]
                for j,(p,v) in enumerate(zip(o["rig"]["parts"],vs)):
                    key=prefix+"_"+str(j);names.append(key);style=dict(mat)
                    override=bound.get((o["id"],p.get("material")))
                    if override:
                        style=dict(materials[override],plateAlpha=o["rig"]["materials"][p["material"]].get("traceUnlit",False))
                    elif "material" in p:
                        m=o["rig"]["materials"][p["material"]];style.update(color=m["base"][:3],roughness=max(.03,m["roughness"]),metalness=m["metallic"])
                        from film.character_materials import export_maps
                        maps=export_maps(m,o,out,key)
                        if maps.get('image'):
                            assets[key+'_base']=Path(maps['image']);style['texture']=key+'_base';style['id']=key+'_base';style['color']=[1,1,1]
                            if maps.get('alpha'):style['cutout']=key+'_base'
                        for source,target in (('normalImage','normalTexture'),('roughImage','roughTexture'),('metalImage','metalTexture')):
                            if source in maps:
                                aid=key+'_'+target;assets[aid]=Path(maps[source]);style[target]=aid
                    uv=p.get("uv")
                    if uv and "material" in p and o["rig"]["materials"][p["material"]].get("traceUnlit"):
                        uv=[[u,1-v] for u,v in uv]
                    plan=hair_plans.get(o["id"],{}).get(j)
                    faces=p["indices"]
                    if plan:
                        dense=posed_mesh(o,0,v,plan);v,faces,uv=dense["vertices"],dense["indices"],dense["uv"]
                        style=fiber_style(style);style.pop("normalTexture",None);style.pop("normalImage",None);style.pop("metalTexture",None);style.pop("metalImage",None)
                    render_faces[key]=faces
                    base[key]=mesh_object(key,v,faces,style,uv)
                dynamic.append((o,names,cloth))
            elif o["kind"]=="mesh":
                v=np.array(o["geometry"]).reshape(-1,3);v[:,1]+=.5;m=placement(o,0)
                base[prefix]=mesh_object(prefix,(m[:3,:3]@v.T).T+m[:3,3],list(range(len(v))),mat)
                dynamic.append((o,[prefix],None))
            else:
                m=placement(o,0);dims=np.array([o["width"],o["height"],o["depth"]]);mid=m[:3,3]+[0,dims[1]/2,0]
                tr=T().translate(mid)@T().rotate([0,1,0],o["rotation"])@T().scale((dims/2).tolist())
                if o["kind"]=="cylinder":tr=tr@T().rotate([1,0,0],-90)@T().translate([0,0,-1])@T().scale([1,1,2])
                base[prefix]={"type":"cube" if o["kind"]=="box" else o["kind"],"to_world":tr,"bsdf":surface(mat)}
        atmosphere=s.get("filmAtmosphere")
        if atmosphere and atmosphere["density"]>0:
            base["integrator"]={"type":"volpath","max_depth":8}
            base["atmosphere"]={"type":"cube","to_world":T().translate(atmosphere["center"])@T().scale([x/2 for x in atmosphere["size"]]),"bsdf":{"type":"null"},
                "interior":{"type":"homogeneous","sigma_t":atmosphere["density"],"albedo":rgb(atmosphere["color"]),"phase":{"type":"hg","g":atmosphere.get("anisotropy",0)}}}
        if atmosphere and atmosphere.get("density",0)>0 and atmosphere.get("field"):
            from film.openvdb_runtime import run
            volume_receipt=run(out,atmosphere["field"])
            density=np.load(out/"atmosphere-density.npy",allow_pickle=False)
            lo=[x-y/2 for x,y in zip(atmosphere["center"],atmosphere["size"])]
            interior=base["atmosphere"]["interior"];interior["type"]="heterogeneous"
            interior["sigma_t"]={"type":"gridvolume","grid":mi.VolumeGrid(density[:,:,:,None]),"to_world":T().translate(lo).scale(atmosphere["size"])}
            interior["scale"]=atmosphere["density"]
    for l in s["filmLights"]:
        base["light_"+l["id"]]={"type":"rectangle","to_world":T().look_at(origin=l["position"],target=l["target"],up=[0,1,0])@T().scale(l["size"]/2),
                                "emitter":{"type":"area","radiance":rgb([x*l["power"] for x in l["color"]])}}
    c=dict(s["filmCamera"])
    shot=next(shot for shot in doc["shots"] if shot["id"]==s["shot"])
    if s.get("stageBinding") and shot.get("camera3d"):
        sc=shot["camera3d"];a,e=map(math.radians,[sc["azimuth"],sc["elevation"]])
        target=np.array([sc["targetX"],sc["targetY"],sc["targetZ"]])
        start=target+sc["distance"]*np.array([math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e)])
        c.update(target=target.tolist(),start=start.tolist(),end=(start+np.array([sc.get("travelX",0),sc.get("travelY",0),sc.get("travelZ",0)])).tolist(),fstop=sc.get("aperture",5.6))
    def camera(t):
        easing=t*t*(3-2*t)
        start,end=np.array(c["start"]),np.array(c["end"]);pos=(start+(end-start)*easing).tolist()
        target=c["target"];distance=float(np.linalg.norm(np.array(target)-pos))
        focal=next(shot["focal"] for shot in doc["shots"] if shot["id"]==s["shot"])
        return {"type":"thinlens","to_world":T().look_at(origin=pos,target=target,up=[0,1,0]),"fov":math.degrees(2*math.atan(36/(2*focal))),"fov_axis":"x",
                "aperture_radius":focal/1000/(2*c["fstop"]),"focus_distance":distance,"near_clip":.05,"far_clip":100,
                "film":{"type":"hdrfilm","width":width,"height":height,"pixel_format":"rgb","rfilter":{"type":"tent"}},
                "sampler":{"type":"independent","sample_count":spp}}
    transform=ocio.ExponentWithLinearTransform(gamma=[2.4,2.4,2.4,1],offset=[.055,.055,.055,0],direction=ocio.TRANSFORM_DIR_INVERSE)
    processor=ocio.Config.CreateRaw().getProcessor(transform).getDefaultCPUProcessor()
    dn=denoiser(np)
    started=time.monotonic()
    fps=24//step; frames=math.ceil(round(doc["duration"]*24)/step) if mode=="clip" else 1
    try:
        base["sensor"]=camera(0 if mode=="clip" else .5)
        rendered=mi.load_dict(base)
        parameters=mi.traverse(rendered)
        for i in range(frames):
            t=i/max(1,frames-1) if mode=="clip" else .5
            if dynamic:
                seconds=i/fps if mode=="clip" else doc["duration"]*.5
                poses=sample(doc["stage3d"],seconds)
                for o,names,cloth in dynamic:
                    o=poses[o["id"]]
                    if o["kind"]=="character":
                        worlds=world_poses(o,seconds);vs=skin(o,seconds,worlds)
                        if cloth:
                            j=o["filmCloth"]["part"]
                            if mode=="still":
                                for step in range(1,round(seconds*24)+1):
                                    ct=step/24;co=sample(doc["stage3d"],ct)[o["id"]];cw=world_poses(co,ct);cloth.step(co,ct,cw,skin(co,ct,cw)[j])
                            vs[j]=cloth.step(o,seconds,worlds,vs[j])
                    else:
                        v=np.array(o["geometry"]).reshape(-1,3);v[:,1]+=.5;m=placement(o,seconds);vs=[(m[:3,:3]@v.T).T+m[:3,3]]
                    for j,(name,v) in enumerate(zip(names,vs)):
                        plan=hair_plans.get(o["id"],{}).get(j)
                        if plan:v=posed_mesh(o,seconds,v,plan)["vertices"]
                        parameters[name+".vertex_positions"]=mi.Float(np.asarray(v,dtype=np.float32).flatten())
                        faces=render_faces[name] if o["kind"]=="character" else list(range(len(v)))
                        parameters[name+".vertex_normals"]=mi.Float(normals(v,faces).flatten())
                parameters.update()
            if mode=="clip":
                cam=camera(t)
                parameters["sensor.to_world"]=mi.Transform4f(cam["to_world"])
                parameters["sensor.focus_distance"]=cam["focus_distance"]
                for o in s["filmObjects"]:
                    if o.get("filmMotion"):
                        name="obj_"+o["id"]
                        if name in animated_boxes:
                            v=box_points(o,i/fps)
                            parameters[name+".vertex_positions"]=mi.Float(v.astype(np.float32).flatten())
                            parameters[name+".vertex_normals"]=mi.Float(normals(v,animated_boxes[name]).flatten())
                            continue
                        key=name+".to_world"
                        if key not in parameters:raise RuntimeError("This physical geometry cannot be animated by the renderer.")
                        parameters[key]=mi.Transform4f(object_transform(o,i/fps))
                parameters.update()
            linear=np.array(mi.render(rendered,spp=spp,seed=37),dtype=np.float32)
            if not np.isfinite(linear).all():raise RuntimeError("Renderer produced invalid radiance")
            if dn:linear=dn[0](linear)
            if i==frames//2:
                with exr.File({"compression":exr.ZIP_COMPRESSION,"type":exr.scanlineimage},{"RGB":np.ascontiguousarray(linear)}) as f:f.write(str(out/"master.exr"))
            work=np.maximum(linear,0)*2**s["filmGrade"]["exposure"]
            # Shoulder compression preserves the actual linear render in EXR.
            work=work/(1+work)
            work=np.ascontiguousarray(work,dtype=np.float32)
            processor.applyRGB(work)
            encoded=np.clip(work*255+.5,0,255).astype(np.uint8)
            write_pixels(out/("frame-%04d.png"%i),encoded)
            if i==frames//2:write_pixels(out/"preview.png",encoded)
            if i%12==0:print(json.dumps({"frame":i+1,"frames":frames,"seconds":round(time.monotonic()-started,2)}),file=sys.stderr,flush=True)
    finally:
        if dn:dn[1]()
        for cloth in cloths:cloth.close()
    timeline=otio.schema.Timeline(name=doc["title"])
    track=otio.schema.Track(name="Picture",kind=otio.schema.TrackKind.Video)
    clip=otio.schema.Clip(name=next(shot["name"] for shot in doc["shots"] if shot["id"]==s["shot"]),source_range=otio.opentime.TimeRange(otio.opentime.RationalTime(0,fps),otio.opentime.RationalTime(frames,fps)))
    clip.media_reference=otio.schema.ExternalReference(target_url="master.mp4" if mode=="clip" else "preview.png")
    track.append(clip);timeline.tracks.append(track);otio.adapters.write_to_file(timeline,str(out/"timeline.otio"))
    if mode=="clip" and step==1:encode_clip(out,doc["duration"],assets[s["score"]] if "score" in s else None)
    receipt={"renderer":"Mitsuba "+mi.__version__+" (CPU/LLVM)","width":width,"height":height,"fps":fps,"frames":frames,"samples":spp,"seconds":round(time.monotonic()-started,2),"denoiser":"OIDN" if dn else None,"stageBinding":bool(s.get("stageBinding")),"skinnedCharacters":sum(o["kind"]=="character" for o,_,_ in dynamic),"clothBodies":len(cloths),"clothSolvers":[type(c).__name__ for c in cloths],"volume":bool(s.get("filmAtmosphere",{}).get("density")),"engines":inventory() if publish else {},"openvdb":volume_receipt}
    receipt["materials"]=material_receipt(materials,mx)
    if publish:
        (out/"receipt.pending").write_text(json.dumps(receipt,indent=2));(out/"receipt.pending").replace(out/"receipt.json")
    return receipt

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--inventory",action="store_true");parser.add_argument("--input",type=Path);parser.add_argument("--out",type=Path);parser.add_argument("--width",type=int,default=768);parser.add_argument("--height",type=int,default=432);parser.add_argument("--spp",type=int,default=32);parser.add_argument("--mode",choices=("still","clip"),default="still")
    a=parser.parse_args()
    if a.inventory: print(json.dumps(inventory()))
    else:print(json.dumps(render(json.loads(a.input.read_text()),a.out,a.width,a.height,a.spp,a.mode)))
