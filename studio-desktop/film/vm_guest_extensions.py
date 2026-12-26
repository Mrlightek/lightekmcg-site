"""Fixed guest-side dispatch extensions; no user-provided executable code."""
import hashlib
import json
import os
from pathlib import Path
import re

ID=r"[0-9a-f]{32}"
MODULES={"numpy","cv2","skia","PyOpenColorIO","OpenImageIO","opentimelineio",
         "MaterialX","pybullet","mitsuba","OpenEXR","PIL","scipy","openmesh"}
TYPED={"engine","target","look","mode"}


def direction_kind(task):
    if not isinstance(task,dict):raise ValueError("Expected a typed direction task")
    if task=={"mode":"clip","production3D":True}:return "episode"
    if task.get("mode") not in ("still","clip"):raise ValueError("Invalid direction mode")
    keys=set(task)
    if keys==TYPED or keys==TYPED|{"lpi","lpiCache"} and task.get("lpi") is True:
        return "operation"
    if keys=={"mode","lpi","lpiRecipe","registry","master"} and task.get("lpi") is True:
        if not isinstance(task["lpiRecipe"],str) or not re.fullmatch(r"lpi\.recipe\.[a-z0-9_]+",task["lpiRecipe"]):
            raise ValueError("Invalid recipe identifier")
        if not isinstance(task["registry"],str) or not re.fullmatch(r"[0-9a-f]{64}",task["registry"]) or type(task["master"]) is not bool:
            raise ValueError("Invalid recipe revision")
        return "recipe"
    if task.get("lpi") is not None and type(task["lpi"]) is not bool:raise ValueError("Invalid LPI marker")
    flags=keys-{"mode","lpi"}
    if flags=={"portrait"} and task["portrait"] is True and task["mode"]=="clip":return "portrait"
    if flags=={"identityReview"} and task["identityReview"] is True and task["mode"]=="still":return "identity"
    if flags=={"uhdReview"} and task["uhdReview"] is True and task["mode"]=="clip":return "uhd"
    if flags in ({"portrait","refine"},{"portrait","resumePrepared"}) and task.get("portrait") is True and all(task[k] is True for k in flags) and task["mode"]=="clip":
        return "refine"
    raise ValueError("Unsupported Cloud OS direction task")


def validate_recipe_options(options):
    if not isinstance(options,dict) or set(options)!={"modules","renderer","volume","portrait","denoise","sparse_stage"}:
        raise ValueError("Invalid recipe runtime options")
    if not isinstance(options["modules"],list) or not all(isinstance(m,str) and m in MODULES for m in options["modules"]):
        raise ValueError("Unknown recipe provider")
    if options["renderer"] not in (None,"cycles","cycles-core","cycles-host") or any(type(options[k]) is not bool for k in ("volume","portrait","denoise","sparse_stage")):
        raise ValueError("Invalid recipe runtime flags")
    return options


def pin(meta):
    if (not isinstance(meta,dict) or set(meta)!={"job","project","revision","commit","sourceRevision"}
            or not isinstance(meta["job"],str) or not re.fullmatch(ID,meta["job"])
            or type(meta["revision"]) is not int or meta["revision"]<1
            or not all(isinstance(meta[k],str) and 0<len(meta[k])<=128 and re.fullmatch(r"[0-9A-Za-z_-]+",meta[k]) for k in ("project","commit"))
            or not isinstance(meta["sourceRevision"],str) or not re.fullmatch("[0-9a-f]{40}",meta["sourceRevision"])):
        raise ValueError("Invalid revision-pinned VM job")
    return meta


def store_root(home=None):
    store=Path(home or Path.home())/".lightek-vm-jobs"
    store.mkdir(mode=0o700,exist_ok=True)
    if store.is_symlink() or store.stat().st_uid!=os.getuid() or store.stat().st_mode&0o077:
        raise ValueError("Unsafe guest job store")
    return store


def read_job(store, reference, expected):
    if not isinstance(reference,str) or not re.fullmatch(ID,reference):raise ValueError("Invalid guest job identifier")
    folder=store/reference
    if not folder.is_dir() or folder.is_symlink():raise ValueError("Guest checkpoint unavailable")
    marker=folder/"vm-pin.json"
    if marker.is_symlink() or not marker.is_file():raise ValueError("Untrusted guest checkpoint")
    original=pin(json.loads(marker.read_text()))
    if original["job"]!=reference or any(original[k]!=expected[k] for k in ("project","revision","commit","sourceRevision")):
        raise ValueError("Guest checkpoint belongs to a different source revision")
    return folder


def create_job(store, meta, source, task):
    folder=store/pin(meta)["job"]
    folder.mkdir(mode=0o700)
    (folder/"vm-pin.json").write_text(json.dumps(meta))
    (folder/"input.json").write_text(json.dumps(source))
    (folder/"job.json").write_text(json.dumps(dict(task=task)))
    return folder


def regular(path):
    return path.is_file() and not path.is_symlink() and path.stat().st_size>0


def portrait_checkpoint(store, reference, expected):
    seen=set()
    for _ in range(32):
        if reference in seen:raise ValueError("Cyclic portrait checkpoint lineage")
        seen.add(reference)
        folder=read_job(store,reference,expected)
        task=json.loads((folder/"job.json").read_text())["task"]
        if direction_kind(task) not in ("portrait","refine"):raise ValueError("Choose a portrait job")
        raw=all(regular(folder/n) for n in ("portrait.ltkstudio","mix.wav","take.ltkstudio","cycles-poses.npz","still/frame-0000.png","still/cycles-poses.npz"))
        if raw:
            if regular(folder/"production.ready") and not (folder/"receipt.json").exists():
                # Guest worker's private completion marker, not a public or host approval.
                data=(folder/"production.ready").read_bytes()
                with (folder/"receipt.json").open("xb") as f:f.write(data)
            return {"job":folder.name,"mode":"refine"}
        source=json.loads((folder/"input.json").read_text())
        if regular(folder/"portrait.ltkstudio") and regular(folder/"mix.wav") and ("portraitBrief" in source or regular(folder/"prepared-source.json")):
            return {"job":folder.name,"mode":"resumePrepared"}
        reference=source.get("job")
    raise ValueError("No usable original portrait checkpoint")


def frame_check(store, reference, expected, hashes):
    folder=read_job(store,reference,expected)
    if not isinstance(hashes,list) or not 1<=len(hashes)<=360 or not all(isinstance(h,str) and re.fullmatch("[0-9a-f]{64}",h) for h in hashes):
        raise ValueError("Invalid frame hash list")
    receipt_path=folder/"production.ready"
    if not regular(receipt_path):receipt_path=folder/"receipt.json"
    receipt=json.loads(receipt_path.read_text())
    if receipt.get("lpi",{}).get("frameHashes")!=hashes:
        raise ValueError("Remote portrait receipt differs from host checkpoint")
    failures=[]
    for i,h in enumerate(hashes):
        path=folder/"resolved"/("frame-%04d.png"%i)
        if not regular(path):failures.append(i);continue
        with path.open("rb") as f:
            if hashlib.file_digest(f,"sha256").hexdigest()!=h:failures.append(i)
    return {"corruptFrames":failures,"frames":len(hashes)}

