"""Token-protected Studio worker adapter for the user-supplied ChibiRig 1.0.0 core."""
import base64
import binascii
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
from threading import Lock

ROOT = Path(__file__).resolve().parent / "chibirig"
LOCK = Lock()

def runtime_path():
    root = os.environ.get("LIGHTEK_STUDIO_TOOLS")
    base = Path(root).expanduser() if root else (
        Path.home() / "Library/Application Support/Lightek Studio/Local Tools" if sys.platform == "darwin"
        else Path.home() / ".local/share/lightek-studio/tools")
    return base / "chibirig" / "runtime"

def interpreter():
    venv = runtime_path() / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    for candidate in (str(venv),sys.executable):
        if not Path(candidate).is_file(): continue
        try:
            probe = subprocess.run([candidate,"-c","import cv2,numpy,PIL"],capture_output=True,timeout=12)
            if probe.returncode == 0: return candidate
        except (OSError,subprocess.TimeoutExpired): pass
    return None

def setup():
    if interpreter(): return {"ready":True}
    if not LOCK.acquire(blocking=False): raise ValueError("The local rigging worker is busy.")
    try:
        if not (3,9) <= sys.version_info[:2] <= (3,12):
            raise ValueError("Install Python 3.9–3.12 for the local ChibiRig image worker, then relaunch Studio.")
        path = runtime_path()
        path.parent.mkdir(parents=True,exist_ok=True)
        subprocess.run([sys.executable,"-m","venv",str(path)],check=True,timeout=90,capture_output=True)
        python=path / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        proc=subprocess.run([str(python),"-m","pip","--disable-pip-version-check","install","--only-binary=:all:","-r",str(ROOT/"requirements.txt")],capture_output=True,timeout=300)
        if proc.returncode or not interpreter():
            raise ValueError("ChibiRig image setup failed. Check Python and internet access; the original character builder still works offline.")
        return {"ready":True}
    except (subprocess.SubprocessError,OSError) as e:
        raise ValueError("ChibiRig could not install its local image dependencies.") from e
    finally: LOCK.release()

def image_data(path):
    return "data:image/png;base64,"+base64.b64encode(path.read_bytes()).decode("ascii")

def build(request):
    if not isinstance(request,dict): raise ValueError("Choose a local character image.")
    art=request.get("art","")
    if not isinstance(art,str) or not art.startswith("data:image/png;base64,") or len(art)>12_000_000:
        raise ValueError("Choose a PNG character under 9 MB.")
    try: raw=base64.b64decode(art.split(",",1)[1],validate=True)
    except (binascii.Error,ValueError) as e: raise ValueError("Invalid PNG data.") from e
    if len(raw)<33 or raw[:8]!=b"\x89PNG\r\n\x1a\n" or raw[12:16]!=b"IHDR":
        raise ValueError("Choose a valid PNG character.")
    w,h=struct.unpack(">II",raw[16:24])
    if not (64<=w<=1600 and 64<=h<=1600): raise ValueError("Character artwork must be 64–1600 pixels on each side.")
    matte=request.get("matte","none")
    if matte not in ("none","grabcut","border"): raise ValueError("Choose input alpha, flat background or offline matte.")
    python=interpreter()
    if not python: raise ValueError("Set up local image rigging first. The original character builder needs no dependencies.")
    if not LOCK.acquire(blocking=False): raise ValueError("The local rigging worker is busy.")
    try:
        with tempfile.TemporaryDirectory(prefix="lightek-chibirig-") as tmp:
            folder=Path(tmp); src=folder/"source.png"; out=folder/"rig"; src.write_bytes(raw)
            # No shell, no model downloads, no remote services.
            proc=subprocess.run([python,str(ROOT/"python/chibirig.py"),"build",str(src),"--out",str(out),"--profile",str(ROOT/"profiles/chibi_standing_v1.json"),"--matte",matte],capture_output=True,timeout=150)
            if proc.returncode: raise ValueError("Rigging failed: "+proc.stderr.decode("utf8","replace")[-700:])
            rig=json.loads((out/"rig.json").read_text())
            for part in rig["parts"]:
                name=part["file"]
                if not name.startswith("layers/") or Path(name).name!=name.split("/")[-1] or len(name.split("/"))!=2: raise ValueError("Invalid rig layer.")
                part["art"]=image_data(out/name)
                del part["file"]
            rig["depthArt"]=image_data(out/"depth.png")
            rig["sourceArt"]=image_data(out/"source_matted.png")
            rig["mode"]="image"
            rig["clips"]=[{"name":"idle","start":0,"duration":60}]+([{"name":"blink","start":1,"duration":0.22}] if "blink" in rig["animations"] else [])
            result={"rig":rig,"art":image_data(out/"composite.png"),"report":json.loads(proc.stdout)}
            if len(json.dumps(result))>35_000_000: raise ValueError("Rig is too large for this build.")
            return result
    except subprocess.TimeoutExpired as e: raise ValueError("Local rigging timed out. Use a smaller image.") from e
    finally: LOCK.release()
