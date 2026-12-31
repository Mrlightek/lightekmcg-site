"""Nevaeh's local Film & Television commands. All outputs are revision-pinned derivatives."""
import json
import math
import tempfile
from pathlib import Path
import sys

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from film.engine_registry import TOOLS
from film_scene import req, decode_asset, validate

# Contract keys come from the same registry used for installation and verification.
TASKS = {
    "image_io": ("prepareImage", "Decode a scene image and export RGB."),
    "exr": ("linearMaster", "Write a linear EXR from a scene image."),
    "color": ("displayGrade", "Apply scene exposure and display conversion to an image."),
    "material": ("exportMaterials", "Validate and export the scene surface graph."),
    "timeline": ("exportTimeline", "Export the selected shot duration at 24 fps."),
    "lighting": ("lightFrame", "Render the saved lighting on CPU."),
    "denoise": ("denoise", "Filter a scene image in linear space."),
    "physics": ("bakeGravity", "Bake a set cube into an editable take."),
    "topology": ("inspectMesh", "Inspect a set object's OBJ topology."),
    "subdivision": ("subdivide", "Refine a set object's OBJ into a separate mesh."),
    "blend": ("blendPose", "Evaluate a character's authored clip blend at the shot midpoint."),
    "volume": ("buildVolume", "Build and read back the authored atmosphere field."),
    "core": ("hostedFrame", "Render a bound character stage with the native Cycles Session API."),
    "standalone": ("standaloneFrame", "Render a bound character stage with standalone Cycles."),
}
TARGETS = {"image_io","exr","color","denoise","physics","topology","subdivision","blend"}
PROVIDERS = {"lighting":"mitsuba","core":"cycles-core","standalone":"cycles"}
LOOKS = {"intimate": (1.22, -.25, [1,.83,.67]), "establishing": (.76,.2,[.8,.9,1])}


def resolve_source(doc, probe, target="auto"):
    """Use the same typed target selection during planning and execution."""
    import film_binding
    req(doc.get("format") == "lightek.studio" and doc.get("filmScene"),
        "Save a Native cinema scene first.")
    req(isinstance(target, str) and 0 < len(target) <= 100, "Choose a scene target.")
    scene = validate(doc["filmScene"], doc["shots"], doc["duration"])
    film_binding.validate(doc)
    if probe in ("image_io", "exr", "color", "denoise"):
        return choose((a for a in scene["filmAssets"] if a["data"].startswith("data:image/")),
                      target, "an image asset")["id"]
    if probe == "physics":
        from film.native_contracts import physics_source
        obj = choose((o for o in scene["filmObjects"] if o["shape"] == "cube"), target, "a cube")
        physics_source(dict(object=obj,duration=doc["duration"]))
        return obj["id"]
    if probe in ("topology", "subdivision"):
        obj = choose((o for o in scene["filmObjects"] if o["shape"] == "obj"),
                     target, "an OBJ set object")
        asset = next(a for a in scene["filmAssets"] if a["id"] == obj["asset"])
        req(decode_asset(asset)[0] == "model/obj", "Expected OBJ geometry.")
        return obj["id"]
    if probe == "blend":
        req(scene.get("stageBinding"), "Bind the character stage first.")
        return choose((o for o in doc["stage3d"]["objects"] if o.get("filmBlend")),
                      target, "a character with a blend")["id"]
    if probe == "volume":
        req(scene.get("stageBinding") and scene.get("filmAtmosphere", {}).get("field"),
            "Author a bound atmosphere field first.")
    if probe in ("core", "standalone"):
        req(scene.get("stageBinding"), "Bind the character stage first.")
    req(probe in TASKS or probe == "direct", "Unknown film operation.")
    return target


def register(capability, definitions):
    import film_jobs

    def bind(name, probe):
        method, description = TASKS[probe]
        selector = "film."+method
        examples = {"target":"auto"} if probe in TARGETS else {}
        @capability(selector, name+" · "+description, examples=examples)
        def invoke(ctx, target="auto"):
            return submit(ctx, name, target)
        definitions[selector].update(scope="savedOperation", engine=name, operation=probe)

    def submit(ctx, name, target="auto", look=None, mode="still"):
        row = ctx["row"]
        doc = ctx.get("doc") or ctx["engine"].materialize(ctx["db"], row)
        target = resolve_source(doc, TOOLS[name]["probe"] if name else "direct", target)
        req(0 < len(target) <= 100, "Choose a scene target.")
        req(mode in ("still","clip") and (mode=="still" or doc["duration"]<=15), "Choose a still or a clip up to 15 seconds.")
        task = dict(engine=name, target=target, look=look, mode=mode)
        if ctx.get('lpiCache'):
            task.update(lpiCache=ctx['lpiCache'],lpi=True)
        return film_jobs.direct(ctx["engine"], row, doc, task)

    for name, entry in TOOLS.items():
        bind(name, entry["probe"])

    @capability("lbi.buildContextPack","Resolve the fictional portrait brief for local LMMI direction.")
    def context_pack(ctx):
        import lom_lbi
        return lom_lbi.context(ctx)

    @capability("nevaeh.createHuman","Create a 4K portrait and speaking take from a saved portrait brief.",requires=("lbi.buildContextPack",))
    def portrait(ctx):
        import lom_lbi,lom_lpi
        from film.lpi_inputs import portrait_renderer
        doc=ctx["doc"]
        lom_lbi.context_for_document(doc)
        renderer=portrait_renderer(doc)
        lom_lpi.check_recipe_runtime(doc,{"render.cycles_host","render.denoise","voice.synthesize"},{"container":"mp4"},master=True,portrait=True,selected_renderer=renderer)
        source=lom_lbi.direct(ctx);source["renderer"]=renderer
        from film.production_admission import admit,portrait_frames,portrait_scratch
        source["admission"]=admit(ctx["engine"].path.parent,portrait_scratch(portrait_frames(source["performanceTake"]),renderer))
        return film_jobs.direct(ctx["engine"],ctx["row"],source,dict(mode="clip",portrait=True))

    @capability("nevaeh.produce3D","Direct a 1080p episode with anatomical characters, facial acting, dialogue and editable LOM shots.")
    def production(ctx):
        from film.episode import plan
        from film.production_admission import check_episode_runtime
        source=plan(ctx,production3D=True)
        check_episode_runtime(source["renderer"])
        return film_jobs.direct(ctx["engine"],ctx["row"],source,dict(mode="clip",production3D=True))

    @capability("nevaeh.directFilm","Direct an automatic, intimate or establishing take with the scene renderer.",
                examples=dict(look="auto",mode="still"))
    def direct(ctx, look, mode):
        req(look=="auto" or look in LOOKS, "Choose auto, intimate or establishing.")
        return submit(ctx, None, look=look, mode=mode)

    @capability("nevaeh.filmResult","Read a Nevaeh job and artifact list for this revision.",examples=dict(job="JOB_ID"))
    def result(ctx, job):
        folder = film_jobs.folder_for(ctx["engine"],dict(job=job))
        meta = film_jobs.metadata(folder)
        row = ctx["row"]
        req(meta.get("provider")=="nevaeh" and (meta["project"],meta["revision"],meta["commit"]) ==
            (row["id"],row["revision"],row["head"]), "Unrelated film job.")
        return film_jobs.state(folder)

    @capability("nevaeh.refinePortrait","Recover interrupted portrait frames or refine a completed portrait on this revision.",examples=dict(job="JOB_ID"))
    def refine(ctx,job):
        state=result(ctx,job)
        req(state['status'] in ('completed','failed','interrupted') and state['task'].get('portrait'),
            "Choose a completed or interrupted portrait.")
        if state.get("executionTarget")=="cloud-os-utm":
            from film import vm_transport
            config=vm_transport.job_config(state)
            checkpoint=vm_transport.call(config,"portraitCheckpoint",job=vm_transport.job_pin(state))["result"]
            req(checkpoint["mode"] in ("resumePrepared","refine"),"Invalid VM checkpoint.")
            return film_jobs.direct(ctx["engine"],ctx["row"],dict(job=checkpoint["job"]),
                dict(mode="clip",portrait=True,lpi=state["task"].get("lpi",False),**{checkpoint["mode"]:True}))
        directory=film_jobs.folder_for(ctx["engine"],dict(job=job))
        req((directory/'portrait.ltkstudio').is_file() and (directory/'mix.wav').is_file(),
            "This earlier portrait must first construct its editable actor and recorded mix.")
        if not (directory/'take.ltkstudio').is_file() or not (directory/'cycles-poses.npz').is_file():
            return film_jobs.direct(ctx["engine"],ctx["row"],dict(job=job),dict(mode="clip",portrait=True,resumePrepared=True,lpi=state['task'].get('lpi',False)))
        return film_jobs.direct(ctx["engine"],ctx["row"],dict(job=job),dict(mode="clip",portrait=True,refine=True,lpi=state['task'].get('lpi',False)))

    for key in ("nevaeh.refinePortrait","nevaeh.directFilm","nevaeh.filmResult","nevaeh.produce3D","nevaeh.createHuman"):
        definitions[key]["scope"]="savedOperation"


def choose(items, target, label):
    match = next((item for item in items if target=="auto" or item["id"]==target), None)
    req(match is not None, "Choose "+label+" in this scene.")
    return match


def image_pass(scene, probe, target, out):
    import numpy as np
    import OpenImageIO as oiio
    from film.native_worker import denoiser
    asset = choose((a for a in scene["filmAssets"] if a["data"].startswith("data:image/")), target, "an image asset")
    mime, raw = decode_asset(asset)
    path = out/("source"+suffix(mime))
    path.write_bytes(raw)
    buf = oiio.ImageBuf(str(path))
    spec = buf.spec()
    req(0 < spec.width*spec.height <= 20000000 and 3 <= spec.nchannels <= 4, "Choose an RGB image up to 20 MP.")
    rgb = np.ascontiguousarray(buf.get_pixels(oiio.FLOAT)[:,:,:3])
    req(np.isfinite(rgb).all(), "Invalid pixels.")
    if mime!="image/x-radiance":
        rgb = np.where(rgb<=.04045,rgb/12.92,((np.maximum(rgb,0)+.055)/1.055)**2.4)
    if probe=="denoise":
        dn=denoiser(np)
        req(dn is not None, "OIDN unavailable.")
        try:
            rgb=dn[0](rgb)
        finally:
            dn[1]()
    if probe=="exr":
        import OpenEXR as exr
        with exr.File({"type":exr.scanlineimage},{"RGB":np.ascontiguousarray(rgb,dtype=np.float32)}) as f:
            f.write(str(out/"master.exr"))
    if probe=="color":
        import PyOpenColorIO as ocio
        rgb *= 2**scene["filmGrade"]["exposure"]
        rgb = np.ascontiguousarray(np.maximum(rgb,0)/(1+np.maximum(rgb,0)),dtype=np.float32)
        transform=ocio.ExponentWithLinearTransform(gamma=[2.4,2.4,2.4,1],offset=[.055,.055,.055,0],direction=ocio.TRANSFORM_DIR_INVERSE)
        ocio.Config.CreateRaw().getProcessor(transform).getDefaultCPUProcessor().applyRGB(rgb)
    else:
        rgb=np.where(rgb<=.0031308,12.92*rgb,1.055*np.maximum(rgb,0)**(1/2.4)-.055)
    req(np.isfinite(rgb).all(), "Nonfinite output.")
    from film.character_materials import write
    write(oiio,out/"preview.png",np.clip(rgb*255+.5,0,255))
    return dict(asset=asset["id"],width=spec.width,height=spec.height)


def suffix(mime):
    return {"image/png":".png","image/jpeg":".jpg","image/x-radiance":".hdr","audio/mpeg":".mp3","model/obj":".obj"}[mime]


def process(doc, task, out):
    from film import native_ops, native_worker
    import film_binding
    s=validate(doc["filmScene"],doc["shots"],doc["duration"])
    film_binding.validate(doc)
    shot=next(x for x in doc["shots"] if x["id"]==s["shot"])
    shot.setdefault("name",shot["id"])
    target=task["target"]
    name=task["engine"]
    if task["look"]:
        look=task["look"]
        if look=="auto":
            cast=[o for o in doc.get("stage3d",{}).get("objects",[]) if o.get("kind")=="character"] if s.get("stageBinding") else []
            look="intimate" if shot.get("target")!="both" or len(cast)==1 else "establishing"
        scale,ev,tint=LOOKS[look]
        shot["focal"]=round(min(150,max(12,shot["focal"]*scale)),2)
        grade=s["filmGrade"]
        grade["exposure"]=min(4,max(-4,grade["exposure"]+ev))
        key=max(s["filmLights"],key=lambda l:l["power"]*l["size"]**2)
        key["color"]=[x*y for x,y in zip(key["color"],tint)]
        name=next(n for n,t in TOOLS.items() if PROVIDERS.get(t["probe"])==s.get("renderer","mitsuba"))
        doc["title"]=doc["title"][:80]+" · "+look
        # Measure the actual renderer's display output, then make one bounded adjustment.
        import OpenImageIO as oiio
        import numpy as np
        with tempfile.TemporaryDirectory(dir=out) as scratch:
            native_worker.render(doc,Path(scratch),160,90,2,"still",publish=False)
            pixels=oiio.ImageBuf(str(Path(scratch)/"preview.png")).get_pixels(oiio.FLOAT)
            luminance=float(np.median(pixels[:,:,:3] @ [.2126,.7152,.0722]))
            req(math.isfinite(luminance),"Invalid exposure preview.")
            desired=.38 if look=="intimate" else .48
            correction=min(1,max(-1,2*math.log2(desired/max(.01,luminance))))
            grade["exposure"]=round(min(4,max(-4,grade["exposure"]+correction)),3)
        (out/"take.ltkstudio").write_text(json.dumps(doc,allow_nan=False))
    probe=TOOLS[name]["probe"]
    if probe in PROVIDERS:
        s["renderer"]=PROVIDERS[probe]
        receipt=native_worker.render(doc,out,480,270,8,task["mode"],publish=False)
        receipt.pop("engines",None)
        if task["look"]:
            receipt.update(look=look,previewLuminance=luminance,focal=shot["focal"],exposure=grade["exposure"],keyLight=key["id"])
    elif probe in ("image_io","exr","color","denoise"):
        receipt=image_pass(s,probe,target,out)
    elif probe=="material":
        import MaterialX as mx
        assets={a["id"]:out/(a["id"]+suffix(decode_asset(a)[0])) for a in s["filmAssets"]}
        receipt=dict(materials=list(native_worker.material_document(s,assets,out,mx)))
    elif probe=="timeline":
        import opentimelineio as otio
        timeline=otio.schema.Timeline(name=doc["title"])
        track=otio.schema.Track(name="Picture")
        frames=round(doc["duration"]*24)
        track.append(otio.schema.Clip(name=shot["name"],source_range=otio.opentime.TimeRange(
            otio.opentime.RationalTime(0,24),otio.opentime.RationalTime(frames,24))))
        timeline.tracks.append(track)
        otio.adapters.write_to_file(timeline,str(out/"timeline.otio"))
        receipt=dict(frames=frames,shot=shot["id"])
    elif probe=="volume":
        from film.openvdb_runtime import run
        field=s.get("filmAtmosphere",{}).get("field")
        req(s.get("stageBinding") and field,"Author a bound atmosphere field first.")
        receipt=run(out,field)
    elif probe=="blend":
        from film.rig_runtime import world_poses
        req(s.get("stageBinding"),"Bind the character stage first.")
        obj=choose((o for o in doc["stage3d"]["objects"] if o.get("filmBlend")),target,"a character with a blend")
        matrices=[m.tolist() for m in world_poses(obj,doc["duration"]/2)]
        receipt=dict(object=obj["id"],worldTransforms=matrices)
    elif probe=="physics":
        obj=choose((o for o in s["filmObjects"] if o["shape"]=="cube"),target,"a cube")
        result=native_ops.physics(dict(object=obj,duration=doc["duration"]))
        obj["filmMotion"]=dict(id="physics",**result)
        validate(s,doc["shots"],doc["duration"])
        (out/"take.ltkstudio").write_text(json.dumps(doc,allow_nan=False))
        receipt=dict(object=obj["id"],frames=len(result["keys"]))
    elif probe in ("topology","subdivision"):
        obj=choose((o for o in s["filmObjects"] if o["shape"]=="obj"),target,"an OBJ set object")
        mime,data=decode_asset(next(a for a in s["filmAssets"] if a["id"]==obj["asset"]))
        req(mime=="model/obj","Expected OBJ geometry.")
        receipt=native_ops.mesh(data,int(probe=="subdivision"))
        if "derived" in receipt:
            (out/"detail.obj").write_bytes(decode_asset(receipt.pop("derived"))[1])
        receipt["object"]=obj["id"]
    else:
        raise ValueError("Unimplemented film operation.")
    return dict(receipt,engine=name,operation=TASKS[probe][0])


if __name__=="__main__":
    from film_jobs import ARTIFACTS
    folder=Path(sys.argv[1])
    meta=json.loads((folder/"job.json").read_text())
    source=json.loads((folder/"input.json").read_text())
    production=meta["task"].get("production3D")
    if meta['task'].get('resumePrepared'):
        import re
        from film.portrait_human import resume_prepared
        req(re.fullmatch('[0-9a-f]{32}',source['job']),"Invalid portrait job.")
        result=resume_prepared(folder.parent/source['job'],folder)
        production=True
    elif meta['task'].get('refine'):
        import re
        from film.portrait_finish import finish
        req(re.fullmatch('[0-9a-f]{32}',source['job']),"Invalid portrait job.")
        original=folder.parent/source['job']
        if not (original/'receipt.json').is_file():
            from film.portrait_finish import recover
            result=recover(original,folder)
        else:
            receipt=json.loads((original/'receipt.json').read_text())
            receipt.pop('project',None)
            receipt['sourceJob']=source['job']
            result=finish(original,folder,receipt)
        if meta['task'].get('portrait') and (folder/'take.ltkstudio').exists():
            plan=json.loads((folder/'take.ltkstudio').read_text()).get('lpi')
            if plan:
                from lom_lpi import review
                result['lpi']=review(folder,plan)
        production=True
    elif meta["task"].get("lpiRecipe"):
        from film.lpi_review import execute
        result=execute(source,folder,meta["task"])
    elif meta["task"].get("portrait") or meta["task"].get("identityReview"):
        from film.portrait_human import produce
        result=produce(source,folder)
        production=not meta['task'].get('identityReview')
    elif meta['task'].get('uhdReview'):
        from lom_lpi import render_uhd
        result=render_uhd(source,folder)
    elif production:
        from film.production3d import produce
        result=produce(source,folder)
    else:
        result=process(source,meta["task"],folder)
    result["artifacts"]=[f for f in ARTIFACTS if f!="receipt.json" and (folder/f).is_file() and (folder/f).stat().st_size]
    pending=folder/"receipt.pending"
    pending.write_text(json.dumps(result,allow_nan=False))
    pending.replace(folder/("production.ready" if production else "receipt.json"))

