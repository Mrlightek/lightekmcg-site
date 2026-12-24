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
STATE={"phase":"blocked","message":"BiRefNet Lite bypassed: CPU memory probe and Mac verification required."}
CAP=5120*1024**2
BLOCKER="BOUNDED_EXECUTOR_UNVERIFIED / UNVERIFIED_ON_MAC"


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
    return dict(model=REPO,revision=REV,license="MIT",bytes=SIZE,ready=False,probeVerified=ready,blocker=BLOCKER,state=STATE.copy())


def invoke(source, dest, root, *, runtime=None, probe=False, diagnostics=None):
    # Raw stderr may include private filenames. Capture it only for an explicitly
    # synthetic/cleared probe; do not expose it through normal image operations.
    if not probe:
        raise ValueError("BiRefNet Lite is bypassed until bounded CPU and Mac probes are verified. Use reviewed manual background removal.")
    if not verified(root):
        raise ValueError("Install and verify the local foreground model first")
    if runtime is None:
        runtime=lii.ROOT/"depth-python"
    managed=lii.ROOT.parent/"film-managed/current/bin/python"
    python=str(managed if managed.is_file() else Path(sys.executable))
    env={"PATH":"/usr/bin:/bin","HOME":str(Path.home()),"PYTHONPATH":str(runtime),"OMP_NUM_THREADS":"2","OPENBLAS_NUM_THREADS":"1","MKL_NUM_THREADS":"1"}
    from film.managed import acquire_production
    lease=acquire_production()
    try:
        reply=subprocess.run([python,str(Path(__file__).resolve()),"--probe-worker" if diagnostics is not None else "--worker",str(_model(root)),str(source),str(dest)],env=env,check=False,timeout=300,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE if diagnostics is not None else subprocess.DEVNULL)
        if diagnostics is not None:
            diagnostics.update(exitCode=reply.returncode,
                               stderr=reply.stderr[-16384:].decode("utf-8",errors="replace"),
                               telemetry=None)
            for line in diagnostics["stderr"].splitlines():
                if line.startswith("LII_PROBE_RESOURCES "):
                    try: diagnostics["telemetry"]=json.loads(line.split(" ",1)[1])
                    except ValueError: pass
        reply.check_returncode()
        result=json.loads(reply.stdout)
        if not probe and result["ortVersion"]!=json.loads((Path(root)/"probe.json").read_text())["ortVersion"]:
            raise ValueError("ONNX runtime changed; reinstall/reverify foreground model")
        return result
    except (OSError,subprocess.SubprocessError,KeyError,ValueError) as exc:
        raise ValueError("Local foreground inference failed; verify the CPU ONNX runtime and available RAM") from exc
    finally:
        lease.close()


def worker(model,source,dest):
    import resource
    soft,hard=resource.getrlimit(resource.RLIMIT_AS)
    cap=min([CAP]+[v for v in (soft,hard) if v>0])
    resource.setrlimit(resource.RLIMIT_AS,(cap,cap))
    import numpy as np
    from PIL import Image
    import onnxruntime as ort
    im=Image.open(source).convert("RGBA")
    options=ort.SessionOptions(); options.intra_op_num_threads=2;options.inter_op_num_threads=1
    options.execution_mode=ort.ExecutionMode.ORT_SEQUENTIAL
    # Avoid permanently retaining arena allocations and cached allocation patterns.
    options.enable_cpu_mem_arena=False
    options.enable_mem_pattern=False
    session=ort.InferenceSession(str(model),options,providers=["CPUExecutionProvider"])
    inp=session.get_inputs()[0]
    shape=inp.shape
    if len(shape)!=4 or shape[1]!=3:
        raise ValueError("Unsupported foreground model input")
    # Fixed-size exports must never be fed a guessed smaller tensor. Dynamic
    # exports may use 512, but require their own memory and visual verification.
    h,w=(v if isinstance(v,int) else 512 for v in shape[2:])
    if not (0<h<=1024 and 0<w<=1024):raise ValueError("Unsupported foreground resolution")
    rgb=np.asarray(im.convert("RGB").resize((w,h),Image.Resampling.BILINEAR),dtype=np.float32)/255
    tensor=((rgb-np.array([.485,.456,.406],np.float32))/np.array([.229,.224,.225],np.float32)).transpose(2,0,1)[None]
    output=session.run(None,{inp.name:tensor})[-1]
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
    print(json.dumps({"alphaRange":list(im.getchannel("A").getextrema()),"ortVersion":ort.__version__,"provider":"CPUExecutionProvider","inputResolution":[w,h]}))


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
        STATE.update(phase="blocked",message="Local diagnostic completed; production matte remains bypassed until verified on Mac.")
        return status(root)
    except Exception as exc:
        STATE.update(phase="failed",message=str(exc)[:350]);raise


def apply(art,*,root=None,runtime=None):
    raise ValueError("BiRefNet Lite is bypassed pending bounded CPU and Mac verification. Use reviewed manual background removal.")


def act(req):
    if req=={"action":"status"}:return status()
    if req=={"action":"install","acceptLicense":True}:
        return status()  # Disabled from live UI; explicit offline probe only.
    if isinstance(req,dict) and set(req)=={"action","art"} and req["action"]=="apply":return apply(req["art"])
    raise ValueError("Invalid foreground operation")


if __name__=="__main__":
    if len(sys.argv)==5 and sys.argv[1] in ("--worker","--probe-worker"):
        if sys.argv[1]=="--worker":
            worker(*map(Path,sys.argv[2:]));sys.exit(0)
        # The child reports its own peak RSS even on a Python exception.
        # A killed worker cannot report; caller retains null, never guesses.
        try:
            worker(*map(Path,sys.argv[2:]))
        finally:
            import resource
            peak=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            if platform.system()!="Darwin":peak*=1024
            soft,hard=resource.getrlimit(resource.RLIMIT_AS)
            print("LII_PROBE_RESOURCES "+json.dumps(dict(
                peakRssBytes=peak, addressSpaceSoftBytes=None if soft==resource.RLIM_INFINITY else soft,
                addressSpaceHardBytes=None if hard==resource.RLIM_INFINITY else hard)),file=sys.stderr,flush=True)
        sys.exit(0)
    p=argparse.ArgumentParser();p.add_argument("--install",action="store_true");p.add_argument("--accept-license",action="store_true")
    p.add_argument("--cache",type=Path);p.add_argument("--runtime",type=Path);p.add_argument("--input",type=Path);p.add_argument("--output",type=Path)
    a=p.parse_args()
    if a.install:print(json.dumps(install(cache=a.cache,runtime=a.runtime,accepted=a.accept_license)))
    elif a.input and a.output:
        result=apply(lii.PREFIX+base64.b64encode(a.input.read_bytes()).decode(),runtime=a.runtime)
        a.output.write_bytes(base64.b64decode(result["art"].split(",",1)[1]));print(json.dumps(result["receipt"]))
    else:print(json.dumps(status()))
