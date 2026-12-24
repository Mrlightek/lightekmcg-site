"""Local ONNX foreground separation; retains RGB pixels, generates alpha only.

Foreground is not semantic part segmentation or reconstruction of occlusions.
"""
import argparse
import base64
import hashlib
import json
import os
import platform
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import struct
import zlib
import threading
import urllib.request

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from film import lii
from png_verify import verify_png

ROOT = lii.ROOT.parent / "cinematic-matte-v1"
REPO = "onnx-community/BiRefNet_lite-ONNX"
REV = "de15b22ba131738a16dff04aab8bdf8dc32e3ac1"
SHA = "5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333"
SIZE = 224005088
LOCK=threading.Lock()
STATE={"phase":"idle","message":""}


def _model(root):
    return Path(root)/"model.onnx"


def verified(root):
    p=_model(root)
    return p.is_file() and p.stat().st_size==SIZE and lii.digest(p)==SHA


def status(root=None):
    root=Path(root or ROOT)
    ready=False
    try:
        r=json.loads((root/"probe.json").read_text())
        ready=(r["sha256"]==SHA and r["adapter"]==lii.digest(Path(__file__)) and r["platform"]==platform.platform()
               and _model(root).is_file() and _model(root).stat().st_size==SIZE)
    except (OSError,KeyError,ValueError):pass
    return dict(model=REPO,revision=REV,license="MIT",bytes=SIZE,ready=ready,state=STATE.copy())


def invoke(source, dest, root, *, runtime=None, probe=False):
    if not verified(root) or (not probe and not status(root)["ready"]):
        raise ValueError("Install and verify the local foreground model first")
    if runtime is None:
        runtime=lii.ROOT/"depth-python"
    managed=lii.ROOT.parent/"film-managed/current/bin/python"
    python=str(managed if managed.is_file() else Path(sys.executable))
    env={"PATH":"/usr/bin:/bin","HOME":str(Path.home()),"PYTHONPATH":str(runtime),"OMP_NUM_THREADS":"2"}
    try:
        reply=subprocess.run([python,str(Path(__file__).resolve()),"--worker",str(_model(root)),str(source),str(dest)],env=env,check=True,timeout=300,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        result=json.loads(reply.stdout)
        if not probe and result["ortVersion"]!=json.loads((Path(root)/"probe.json").read_text())["ortVersion"]:
            raise ValueError("ONNX runtime changed; reinstall/reverify foreground model")
        return result
    except (OSError,subprocess.SubprocessError,KeyError,ValueError) as exc:
        raise ValueError("Local foreground inference failed; verify the CPU ONNX runtime and available RAM") from exc


def worker(model,source,dest):
    import numpy as np
    from PIL import Image
    import onnxruntime as ort
    im=Image.open(source).convert("RGBA")
    rgb=np.asarray(im.convert("RGB").resize((1024,1024),Image.Resampling.BILINEAR),dtype=np.float32)/255
    tensor=((rgb-np.array([.485,.456,.406],np.float32))/np.array([.229,.224,.225],np.float32)).transpose(2,0,1)[None]
    options=ort.SessionOptions(); options.intra_op_num_threads=2;options.inter_op_num_threads=1
    session=ort.InferenceSession(str(model),options,providers=["CPUExecutionProvider"])
    output=session.run(None,{session.get_inputs()[0].name:tensor})[-1]
    a=np.squeeze(output)
    if a.ndim!=2 or not np.isfinite(a).all():
        raise ValueError("Invalid foreground output")
    # BiRefNet output is logits. Do not normalize image min/max artificially.
    alpha=1/(1+np.exp(-np.clip(a,-40,40)))
    matte=Image.fromarray(np.round(alpha*255).astype("uint8")).resize(im.size,Image.Resampling.LANCZOS)
    # Do not fill pixels that were already transparent.
    from PIL import ImageChops
    im.putalpha(ImageChops.multiply(im.getchannel("A"),matte))
    im.save(dest,"PNG")
    print(json.dumps({"alphaRange":list(im.getchannel("A").getextrema()),"ortVersion":ort.__version__,"provider":"CPUExecutionProvider"}))


def install(*,root=None,cache=None,runtime=None,accepted=False):
    if accepted is not True:raise ValueError("Confirm MIT model installation")
    root=Path(root or ROOT);root.mkdir(parents=True,exist_ok=True,mode=0o700)
    try:
        if runtime is None and not (lii.ROOT/"depth-python").is_dir():
            STATE.update(phase="prerequisite",message="Installing the existing pinned CPU ONNX Runtime")
            subprocess.run(["bash",str(Path(__file__).with_name("install-depth.sh"))],check=True,timeout=1200)
        target=_model(root)
        if not verified(root):
            STATE.update(phase="downloading",message="Downloading the pinned 224 MB BiRefNet lite model")
            part=root/"model.part"
            if cache:
                shutil.copyfile(cache,part)
            else:
                with urllib.request.urlopen(f"https://huggingface.co/{REPO}/resolve/{REV}/onnx/model.onnx",timeout=90) as src,part.open("wb") as dst:
                    n=0
                    while True:
                        b=src.read(1024*1024)
                        if not b:break
                        n+=len(b)
                        if n>SIZE:raise ValueError("Foreground model exceeds pinned size")
                        dst.write(b)
            if part.stat().st_size!=SIZE or lii.digest(part)!=SHA:
                part.unlink(missing_ok=True);raise ValueError("Foreground model digest mismatch")
            os.replace(part,target)
        STATE.update(phase="probing",message="Testing foreground extraction on CPU")
        # Synthetic foreground on a contrasting background; no user data.
        with tempfile.TemporaryDirectory(prefix="ls-matte-probe-") as d:
            src=Path(d)/"src.png";dst=Path(d)/"mask.png"
            def chunk(kind,data):
                return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
            rows=bytearray()
            for y in range(320):
                rows.append(0)
                for x in range(256):
                    face=((x-130)/65)**2+((y-90)/65)**2<=1
                    body=53<=x<=203 and 140<=y<=290
                    rows.extend((144,81,58) if face else (37,40,55) if body else (235,235,239))
            src.write_bytes(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",256,320,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(rows))+chunk(b"IEND",b""))
            result=invoke(src,dst,root,runtime=runtime,probe=True)
            verify_png(dst,(256,320))
            lo,hi=result["alphaRange"]
            if hi-lo<60:raise ValueError("Foreground probe returned an effectively uniform mask")
            receipt=dict(sha256=SHA,adapter=lii.digest(Path(__file__)),result=lii.digest(dst),alphaRange=[lo,hi],platform=platform.platform(),ortVersion=result["ortVersion"],provider=result["provider"])
            (root/"probe.json").write_text(json.dumps(receipt))
        STATE.update(phase="ready",message="Actual CPU matte probe ran; inspect boundaries before casting")
        return status(root)
    except Exception as exc:
        STATE.update(phase="failed",message=str(exc)[:350]);raise


def apply(art,*,root=None,runtime=None):
    if not isinstance(art,str) or not art.startswith(lii.PREFIX) or len(art)>5500000:
        raise ValueError("Choose a local PNG preview")
    root=Path(root or ROOT)
    if not lii.LOCK.acquire(False):raise ValueError("Wait for the current heavy image operation")
    try:
        with tempfile.TemporaryDirectory(prefix="ls-matte-") as d:
            src=Path(d)/"source.png";dst=Path(d)/"cutout.png"
            src.write_bytes(base64.b64decode(art[len(lii.PREFIX):],validate=True))
            w,h=verify_png(src)
            if w*h>4_194_304 or max(w,h)>2048:raise ValueError("Foreground preview exceeds pixel budget")
            invoke(src,dst,root,runtime=runtime)
            data=lii.clean_png(dst,(w,h))
            return dict(art=lii.PREFIX+base64.b64encode(data).decode(),receipt=dict(model=SHA,revision=REV,sha256=hashlib.sha256(data).hexdigest(),review="pending"))
    finally:lii.LOCK.release()


def _worker():
    try:
        # Do not overlap segmentation probe and diffusion inference.
        if not lii.LOCK.acquire(False):raise ValueError("Wait for the current image operation")
        try:install(accepted=True)
        finally:lii.LOCK.release()
    except Exception as exc:STATE.update(phase="failed",message=str(exc)[:350])
    finally:LOCK.release()


def act(req):
    if req=={"action":"status"}:return status()
    if req=={"action":"install","acceptLicense":True}:
        if LOCK.acquire(False):
            STATE.update(phase="starting",message="Preparing local matte model")
            threading.Thread(target=_worker,daemon=True).start()
        return status()
    if isinstance(req,dict) and set(req)=={"action","art"} and req["action"]=="apply":return apply(req["art"])
    raise ValueError("Invalid foreground operation")


if __name__=="__main__":
    if len(sys.argv)==5 and sys.argv[1]=="--worker":
        worker(*map(Path,sys.argv[2:]));sys.exit(0)
    p=argparse.ArgumentParser();p.add_argument("--install",action="store_true");p.add_argument("--accept-license",action="store_true")
    p.add_argument("--cache",type=Path);p.add_argument("--runtime",type=Path);p.add_argument("--input",type=Path);p.add_argument("--output",type=Path)
    a=p.parse_args()
    if a.install:print(json.dumps(install(cache=a.cache,runtime=a.runtime,accepted=a.accept_license)))
    elif a.input and a.output:
        result=apply(lii.PREFIX+base64.b64encode(a.input.read_bytes()).decode(),runtime=a.runtime)
        a.output.write_bytes(base64.b64decode(result["art"].split(",",1)[1]));print(json.dumps(result["receipt"]))
    else:print(json.dumps(status()))
