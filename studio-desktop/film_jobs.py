"""Authoritative LOM-backed native production jobs, local-only.

Jobs pin a revision before execution and keep evidence outside project objects.
No renderer may choose arbitrary paths, commands, or network destinations.
"""
import base64
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import threading
import uuid
import film_scene
from film import vm_transport
from film.managed import acquire_runtime, acquire_production

ROOT=Path(__file__).resolve().parent
LOCK=threading.Lock()
VERIFY_LOCK=threading.Lock()
RUNNING={}
ARTIFACTS={"master.tiff":"image/tiff","master.zip":"application/zip","master.wav":"audio/wav","mix.wav":"audio/wav","review.json":"application/json","captions.vtt":"text/vtt","portrait.ltkstudio":"application/json","portrait.png":"image/png","episode.ltkcut":"application/json","take.ltkstudio":"application/json","detail.obj":"model/obj","metrics.json":"application/json","master.mov":"video/quicktime","master.webm":"video/webm","master.mkv":"video/x-matroska","preview.png":"image/png","master.mp4":"video/mp4","master.exr":"image/x-exr",
           "timeline.otio":"application/json","materials.mtlx":"application/xml","receipt.json":"application/json","atmosphere.vdb":"application/octet-stream"}

def command():
    from film.managed import CURRENT, configure
    if (CURRENT/"bin/python").is_file():
        configure(CURRENT)
    binary=os.environ.get("LIGHTEK_FILM_PYTHON")
    if not binary:
        venv=Path.home()/".lightek-studio"/"film-runtime"/"bin"/"python"
        binary=str(venv) if venv.is_file() else sys.executable
    return [binary,str(ROOT/"film"/"native_worker.py")]

def run_native(data):
    from film.native_contracts import prepare
    prepare(data)
    config=vm_transport.configuration()
    if config is not None:
        return vm_transport.call(config,"native",input=data)["result"]
    with acquire_runtime():
        return _run_native(data)

def _run_native(data):
    cmd=command();cmd[-1]=str(ROOT/"film"/"native_ops.py")
    r=subprocess.run(cmd,input=json.dumps(data),capture_output=True,text=True,timeout=120)
    if r.returncode:raise ValueError("Native film operation failed: "+r.stderr[-700:])
    return json.loads(r.stdout)

def base(engine):return engine.path.parent/"film-jobs"

def metadata(folder):
    return json.loads((folder/"job.json").read_text())

def folder_for(engine,request):
    ident=request.get("job")
    if not isinstance(ident,str) or not re.fullmatch(r"[0-9a-f]{32}",ident):raise ValueError("Invalid film job.")
    folder=base(engine)/ident
    if not (folder/"job.json").is_file():raise ValueError("Film job not found.")
    return folder

def state(folder):
    meta=metadata(folder)
    if (folder/"receipt.json").is_file():
        receipt=json.loads((folder/"receipt.json").read_text())
        return {**meta,"status":"completed","receipt":receipt}
    if (folder/"cancelled").exists():return {**meta,"status":"cancelled"}
    if (folder/"failure.json").exists():return {**meta,"status":"failed",**json.loads((folder/"failure.json").read_text())}
    log=folder/"worker.log"
    progress={}
    if log.exists():
        with log.open("rb") as f:
            f.seek(max(0,log.stat().st_size-8192));lines=f.read().decode(errors="replace").splitlines()
        for line in reversed(lines):
            try:
                p=json.loads(line)
                if isinstance(p,dict) and "frame" in p:progress=p;break
            except ValueError:pass
    with LOCK: active=folder.name in RUNNING
    return {**meta,"status":"rendering" if active else "interrupted","progress":progress}

def direct(engine,row,doc,task):
    import lom
    ident=uuid.uuid4().hex
    folder=base(engine)/ident
    folder.mkdir(parents=True,mode=0o700)
    meta=dict(job=ident,project=row["id"],revision=row["revision"],commit=row["head"],
              provider="nevaeh",mode=task["mode"],task=task)
    try:
        config=vm_transport.configuration()
        if config is not None:
            if not vm_transport.direction_supported(task):
                raise ValueError("This Nevaeh job is not yet supported by the Cloud OS provider.")
            meta.update(executionTarget="cloud-os-utm",sourceRevision=config["sourceRevision"],connectionId=vm_transport.connection_id(config))
            if task.get("production3D"):
                from film.vm_dialogue import resolve
                doc,draft=resolve(doc)
                if draft:meta["dialogueDraft"]=draft
        (folder/"input.json").write_text(lom.canonical(doc))
        (folder/"job.json").write_text(json.dumps(meta))
        launch(folder,[],direction=True,engine=engine)
    except Exception:
        import shutil
        shutil.rmtree(folder,ignore_errors=True)
        raise
    return dict(meta,status="rendering")


def launch(folder,args,stage=False,engine=None,direction=False):
    with LOCK:
        if len(RUNNING)>=1:raise ValueError("One production render is already running. Finish or cancel it first.")
        production=acquire_production()
        lease=None
        log=None
        try:
            config=vm_transport.configuration()
            if config is None:lease=acquire_runtime()
            log=(folder/"worker.log").open("wb")
            meta=metadata(folder)
            expected=meta.get("provider")=="cloud-os-utm" or meta.get("executionTarget")=="cloud-os-utm"
            if expected!=(config is not None):
                raise ValueError("Film provider changed before launch; submit again.")
            if config is not None:
                if stage:
                    cmd=[sys.executable,"-m","film.vm_transport","--stage","--input",str(folder/"input.json"),"--out",str(folder)]
                elif direction:
                    cmd=[sys.executable,"-m","film.vm_transport","--direction","--input",str(folder/"input.json"),"--out",str(folder)]
                else:cmd=[sys.executable,"-m","film.vm_transport"]+args
            else:
                worker=command()
                cmd=[worker[0],str(ROOT/"film"/"stage_preview.py"),str(folder)] if stage else worker+args
                if direction:cmd=[worker[0],str(ROOT/"film"/"direction.py"),str(folder)]
            p=subprocess.Popen(cmd,stdout=log,stderr=log,cwd=ROOT,start_new_session=True,
                               pass_fds=tuple(x.fileno() for x in (lease,production) if x is not None))
        except BaseException:
            if lease:lease.close()
            if log:log.close()
            production.close()
            raise
        RUNNING[folder.name]=p
    def finish():
        try:
            task=metadata(folder).get("task",{}) if direction else {}
            rc=p.wait(timeout=86400 if task.get("production3D") or task.get("portrait") or meta.get("executionTarget")=="cloud-os-utm" and direction and vm_transport.guest_ext.direction_kind(task)!="operation" else 3600)
            if rc==0 and direction and engine and (folder/"production.ready").is_file():
                from film.episode import publish_3d
                publish_3d(engine,folder,metadata(folder))
            if rc==0 and stage and engine and (folder/"receipt.json").is_file():
                import lom_delivery
                try:lom_delivery.archive(engine,folder,metadata(folder),ARTIFACTS)
                except Exception as exc:
                    (folder/"archive-error.txt").write_text(str(exc)[:400])
            if rc and not (folder/"cancelled").exists():
                log.flush()
                last=(folder/"worker.log").read_text(errors="replace").strip().splitlines()
                (folder/"failure.json").write_text(json.dumps({"error":(last[-1] if last else "Film worker exited.")[:1000]}))
        except subprocess.TimeoutExpired:
            if p.poll() is None:
                os.killpg(p.pid,signal.SIGKILL)
                p.wait()
            (folder/"failure.json").write_text(json.dumps({"error":"Production worker or validation timed out."}))
        except Exception as exc:
            (folder/"failure.json").write_text(json.dumps({"error":str(exc)[:1000]}))
        finally:
            if lease:lease.close()
            log.close();production.close()
            with LOCK:RUNNING.pop(folder.name,None)
    threading.Thread(target=finish,daemon=True).start()

def action(engine,request):
    if request.get("action") == "filmInventory":
        if vm_transport.configuration() is not None:
            return _action(engine,request)
        with acquire_runtime():
            return _action(engine,request)
    return _action(engine,request)


def _action(engine,request):
    import lom
    name=request["action"]
    if name=="filmVmStatus":
        return vm_transport.selection()
    if name=="filmVmConfigure":
        if set(request)!={"action","config"}:raise ValueError("Invalid provider settings request.")
        with acquire_production():
            if not VERIFY_LOCK.acquire(blocking=False):raise ValueError("Film verification is already running.")
            try:return vm_transport.configure_selection(request["config"])
            finally:VERIFY_LOCK.release()
    if name=="filmPhotoTemplateIntake":
        return run_native({"operation":"photoTemplateIntake","photo":request.get("photo"),"guide":request.get("guide")})
    if name=="filmInventory":
        config=vm_transport.configuration()
        if config is not None:
            verify=request.get("verify") is True
            if not VERIFY_LOCK.acquire(blocking=False):
                raise ValueError("Film verification is already running.")
            try:
                reply=vm_transport.call(config,"verify" if verify else "inventory")
                target=reply["target"]
                if not verify:
                    return {"engines":reply["result"],"executionTarget":target}
                from film.engine_registry import ENGINES
                receipt=reply["result"]
                checks=receipt["engines"]
                if set(checks)!=set(ENGINES):
                    raise ValueError("Cloud OS engine verification set mismatch.")
                repair=None
                if config.get("autoRepair"):
                    operation="checkpoint" if all(c["verified"] is True for c in checks.values()) else "repair"
                    try:
                        repair=vm_transport.call(config,operation)["result"]
                        if operation=="repair" and repair.get("status")=="repaired":
                            receipt=repair["receipt"];checks=receipt["engines"]
                            if set(checks)!=set(ENGINES) or not all(c["verified"] is True for c in checks.values()):
                                raise ValueError("Guest repair receipt failed revalidation")
                    except (ValueError,OSError,subprocess.SubprocessError) as exc:
                        repair={"status":"blocked","detail":str(exc)}
                import lom_lpi
                rows=lom_lpi.evidence(checks,target=target)
                with engine.connect(True) as db:
                    lom_lpi.persist(db,rows)
                return {"engines":checks,"repairPlan":[],"evidence":rows,"executionTarget":target,"guestReceipt":receipt,"guestRepair":repair}
            finally:
                VERIFY_LOCK.release()
        if request.get("verify") is True:
            from film.verify_runtime import verify
            if not VERIFY_LOCK.acquire(blocking=False):
                raise ValueError("Film verification is already running.")
            try:
                from film.engine_registry import plan
                checks = verify(command()[0])
                import lom_lpi
                rows=lom_lpi.evidence(checks)
                with engine.connect(True) as db:
                    lom_lpi.persist(db,rows)
                failed = [n for n,r in checks.items() if not r["verified"]]
                return {"engines":checks,"repairPlan":plan(failed),"evidence":rows}
            finally:
                VERIFY_LOCK.release()
        r=subprocess.run(command()+["--inventory"],capture_output=True,text=True,timeout=30)
        if r.returncode:raise ValueError("Local film runtime is not ready: "+r.stderr[-600:])
        engines=json.loads(r.stdout)
        from film.managed import CURRENT
        report=CURRENT/"verification.json"
        if report.exists() and Path(command()[0]).resolve()==(CURRENT/"bin/python").resolve():
            checks=json.loads(report.read_text())["engines"]
            for key,info in engines.items():
                if key in checks and (info["status"]=="available" or not checks[key]["verified"]):
                    info.update(checks[key])
        return {"engines":engines}
    if name=="filmBuildHuman":
        # Return a genuine editable mesh/skeleton resource; the normal composer inserts it.
        return run_native({"operation":"human","age":request.get("age",1),"design":request.get("design")})
    if name=="filmPreset":
        doc=film_scene.preset()
        imported=engine.action({"action":"import","document":doc})
        return {"project":imported["project"],"document":doc}
    if name in ("filmJob","filmCancel","filmArtifact"):
        folder=folder_for(engine,request)
        if name=="filmJob":
            result=state(folder)
            if result["status"]=="completed" and result.get("provider")=="stage":
                import lom_delivery
                lom_delivery.archive(engine,folder,metadata(folder),ARTIFACTS)
            return result
        if name=="filmCancel":
            with LOCK:
                p=RUNNING.get(folder.name)
                if p is None or p.poll() is not None:raise ValueError("No active film render.")
                (folder/"cancelled").touch();os.killpg(p.pid,signal.SIGTERM)
            return state(folder)
        filename=request.get("file")
        if filename not in ARTIFACTS or state(folder)["status"]!="completed":raise ValueError("Film artifact unavailable.")
        target=folder/filename
        if "offset" in request:
            offset=request["offset"]
            size=target.stat().st_size if target.is_file() else 0
            if type(offset) is not int or not 0<=offset<size:
                raise ValueError("Invalid film artifact offset")
            with target.open("rb") as fp:
                fp.seek(offset)
                block=fp.read(3_000_000)
            return dict(file=filename,mime=ARTIFACTS[filename],data=base64.b64encode(block).decode("ascii"),
                        offset=offset,total=size)
        if not target.is_file() or target.stat().st_size>48_000_000:raise ValueError("Film artifact is missing or exceeds download limit.")
        data=target.read_bytes()
        return {"file":filename,"mime":ARTIFACTS[filename],"data":base64.b64encode(data).decode("ascii")}
    if name in ("filmInspectAnatomy","filmSubdivideAnatomy","filmBlendPose"):
        if name=="filmBlendPose":
            data={"operation":"blend","a":request.get("a"),"b":request.get("b"),"weight":request.get("weight")}
        else:data={"operation":"mesh","level":1 if name=="filmSubdivideAnatomy" else 0}
        result=run_native(data)
        if name=="filmSubdivideAnatomy":
            info=engine.action({"action":"registerBuiltins","document":{"format":"lightek.resource-catalog","version":1,"title":"Studio built-in library","resources":[{"id":"anatomy-detail","name":"Human base · OpenSubdiv detail","kind":"anatomy","data":result["derived"]}]}})
            result["catalog"]=info["project"]
            del result["derived"]
        return result
    if name=="filmAssetCatalog":
        if request.get("atelier") is True:
            from film.lai_v1.library import catalog
            return catalog()
        if "geometryPreview" in request:
            return run_native(dict(operation="atelier",request=request["geometryPreview"]))
        if request.get("surfaces") is True:
            return {"surfaces":run_native(dict(operation="surfaceCatalog"))}
        provenance=json.loads((ROOT/"film/asset-provenance.json").read_text())["assets"]
        # Register assets through the existing immutable library catalog.
        resources=[]
        for filename,p in provenance.items():
            mime={"jpg":"image/jpeg","hdr":"application/x-radiance","obj":"model/obj"}[filename.split(".")[-1]]
            asset=film_scene.embedded(filename.replace(".","-"),ROOT/"assets/film"/filename,mime,p["source"],p["license"])
            resources.append({"id":asset["id"],"name":filename,"kind":"anatomy" if mime=="model/obj" else "material","data":asset})
        return engine.action({"action":"registerBuiltins","document":{"format":"lightek.resource-catalog","version":1,"title":"Studio built-in library","resources":resources}})
    with engine.connect() as db:
        row=engine.project(db,request.get("project"))
        engine.expected(row,request.get("revision"))
        doc=engine.materialize(db,row)
        if doc["format"]!="lightek.studio":raise ValueError("Open an individual production scene.")
        project=engine.info(row)
    if name=="filmContactBake":
        import film_binding
        doc=film_binding.contact(doc,{"object":request.get("object"),"contact":request.get("contact")})
        saved=engine.action({"action":"commit","project":project["id"],"revision":project["revision"],"document":doc})
        return {"project":saved["project"],"document":doc}
    if name=="filmSetLibrary":
        from film.set_library import apply
        doc=apply(doc,request.get("set",{}))
        saved=engine.action({"action":"commit","project":project["id"],"revision":project["revision"],"document":doc})
        return {"project":saved["project"],"document":doc}
    if name=="filmBindStage":
        import film_binding
        doc=film_binding.bind_stage(doc,request.get("shot"))
        saved=engine.action({"action":"commit","project":project["id"],"revision":project["revision"],"document":doc})
        return {"project":saved["project"],"document":doc}
    if name!="filmStart" or request.get("provider")!="stage":
        if "filmScene" not in doc:raise ValueError("This scene has no native film stage yet.")
        film_scene.validate(doc["filmScene"],doc["shots"],doc["duration"])
    if name=="filmAddMaterial":
        if "atelier" in request:
            doc=run_native(dict(operation="atelier",doc=doc,request=request["atelier"]))
            saved=engine.action(dict(action="commit",project=project["id"],revision=project["revision"],document=doc))
            return dict(project=saved["project"],document=doc)
        if "surface" in request or "actor" in request:
            from film.surface_library import RECIPES,add
            if "surface" in request:
                key=request["surface"]
                film_scene.req(isinstance(key,str) and key in RECIPES,"Unknown surface.")
                add(doc["filmScene"],key,run_native(dict(operation="surface",key=key)))
            else:
                doc["filmScene"]=run_native(dict(operation="surface",doc=doc,actor=request["actor"]))
            film_scene.validate(doc["filmScene"],doc["shots"],doc["duration"])
            saved=engine.action(dict(action="commit",project=project["id"],revision=project["revision"],document=doc))
            return dict(project=saved["project"],document=doc)
        provenance=json.loads((ROOT/"film/asset-provenance.json").read_text())["assets"]
        scene=doc["filmScene"];assets=scene["filmAssets"];mats=scene["filmMaterials"]
        if any(x["id"]=="fabric030" for x in mats):raise ValueError("Fabric 030 is already in this scene.")
        for filename,ident in (("fabric-color.jpg","fabric-color"),("fabric-normal.jpg","fabric-normal"),("fabric-rough.jpg","fabric-rough")):
            p=provenance[filename];assets.append(film_scene.embedded(ident,ROOT/"assets/film"/filename,"image/jpeg",p["source"],p["license"]))
        mats.append({"id":"fabric030","name":"Fabric 030 • photographic cloth","color":[1,1,1],"roughness":.8,"metalness":0,"texture":"fabric-color","normalTexture":"fabric-normal","roughTexture":"fabric-rough","repeat":2})
        saved=engine.action({"action":"commit","project":project["id"],"revision":project["revision"],"document":doc})
        return {"project":saved["project"],"document":doc}
    if name=="filmBakePhysics":
        obj=next((o for o in doc["filmScene"]["filmObjects"] if o["id"]==request.get("object")),None)
        if obj is None:raise ValueError("Choose an existing scene object.")
        result=run_native({"operation":"physics","object":obj,"duration":doc["duration"],"mass":request.get("mass",1)})
        obj["filmMotion"]={"id":"physics","engine":result["engine"],"keys":result["keys"]}
        saved=engine.action({"action":"commit","project":project["id"],"revision":project["revision"],"document":doc})
        return {"project":saved["project"],"document":doc,"frames":len(result["keys"])}
    if name=="filmStart":
        mode=request.get("mode","still")
        if mode not in ("still","clip"):raise ValueError("Unknown render mode.")
        quality=request.get("quality","review")
        if quality not in ("draft","review"):raise ValueError("Unknown render quality.")
        width,height,spp=(896,504,64) if mode=="still" else ((480,270,16) if quality=="draft" else (640,360,32))
        if mode=="clip" and doc["duration"]>15:raise ValueError("Render up to 15 seconds per native shot in this build.")
        stage=request.get("provider")=="stage"
        if not stage:
            import film_binding
            film_binding.validate(doc)
        if stage:
            t=request.get("time",doc["duration"]/2)
            if not film_scene.num(t,0,doc["duration"]) or not doc.get("stage3d") or doc.get("use3D")==False:
                raise ValueError("Choose a valid time on a 3D stage.")
        ident=uuid.uuid4().hex;folder=base(engine)/ident;folder.mkdir(parents=True,mode=0o700)
        meta={"job":ident,"project":project["id"],"revision":project["revision"],"commit":project["head"],"mode":mode}
        if stage:meta.update(provider="stage",time=t)
        try:
            config=vm_transport.configuration()
            if config is not None:
                meta.update(executionTarget="cloud-os-utm",sourceRevision=config["sourceRevision"],connectionId=vm_transport.connection_id(config))
                if not stage:meta["provider"]="cloud-os-utm"
            (folder/"input.json").write_text(lom.canonical(doc))
            (folder/"job.json").write_text(json.dumps(meta))
            launch(folder,["--input",str(folder/"input.json"),"--out",str(folder),"--width",str(width),"--height",str(height),"--spp",str(spp),"--mode",mode],stage,engine)
        except Exception:
            import shutil
            shutil.rmtree(folder,ignore_errors=True)
            raise
        return {**meta,"status":"rendering"}
    raise ValueError("Unknown film operation.")

