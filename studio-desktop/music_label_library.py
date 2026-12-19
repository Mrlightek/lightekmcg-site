"""Private local label audio storage. Never uploads masters or model inputs."""
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile
from threading import Lock

_LOCK = Lock()


def root():
    configured = os.environ.get("LIGHTEK_MUSIC_LIBRARY")
    if configured:
        p = Path(configured)
    elif sys.platform == "darwin":
        p = Path.home() / "Library" / "Application Support" / "Lightek Studio" / "Music Label"
    else:
        p = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "lightek-studio" / "music-label"
    p.mkdir(parents=True, exist_ok=True, mode=0o700)
    return p


def _write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(data)
            out.close()
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


def _id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{64}", value):
        raise ValueError("Invalid label master ID.")
    return value


def act(request):
    if not isinstance(request, dict):
        raise ValueError("Invalid label request.")
    folder = root()
    action = request.get("action")
    with _LOCK:
        if action == "list":
            items = [json.loads(p.read_text()) for p in folder.glob("*.json") if re.fullmatch(r"[0-9a-f]{64}", p.stem)]
            return {"masters": sorted(items, key=lambda x: x["title"].casefold())}
        if action == "save":
            title, data, duration = request.get("title"), request.get("data"), request.get("duration")
            peaks = request.get("peaks", [])
            kind = request.get("kind", "master")
            if kind not in ("master", "sample", "stem"):
                raise ValueError("Choose Master, Sample or Stem.")
            if not isinstance(title, str) or not 0 < len(title) <= 100 or not isinstance(duration, (int, float)) or not .01 <= duration <= 300:
                raise ValueError("Choose a named recording up to five minutes.")
            if not isinstance(peaks, list) or len(peaks) > 160 or any(not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= 1 for v in peaks):
                raise ValueError("Invalid source waveform.")
            if not isinstance(data, str) or len(data) > 34_000_000 or not re.match(r"^data:audio/[a-zA-Z0-9.+-]+;base64,", data):
                raise ValueError("Choose a local audio recording up to 25 MB.")
            prefix, encoded = data.split(",", 1)
            raw = base64.b64decode(encoded, validate=True)
            if not 0 < len(raw) <= 25_000_000:
                raise ValueError("Audio recording exceeds the local library limit.")
            key = hashlib.sha256(raw).hexdigest()
            meta = dict(id=key, title=title, duration=duration, mime=prefix[5:-7], peaks=peaks, bytes=len(raw), kind=kind)
            _write(folder / (key + ".audio"), raw)
            _write(folder / (key + ".json"), json.dumps(meta, ensure_ascii=False).encode())
            return {"master": meta}
        if action == "get":
            key = _id(request.get("id"))
            meta = json.loads((folder / (key + ".json")).read_text())
            raw = (folder / (key + ".audio")).read_bytes()
            if hashlib.sha256(raw).hexdigest() != key:
                raise ValueError("Local label recording failed its integrity check.")
            return {"master": meta, "data": "data:" + meta["mime"] + ";base64," + base64.b64encode(raw).decode()}
        raise ValueError("Unknown music label operation.")
