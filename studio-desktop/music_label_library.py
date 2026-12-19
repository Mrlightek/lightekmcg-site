"""Local label audio storage and founder-authorized bundled masters."""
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


def _bundled():
    folder = Path(os.environ.get("LIGHTEK_BUNDLED_LABEL", Path(__file__).resolve().parent / "web" / "assets" / "label"))
    manifest = folder / "catalog.json"
    if not manifest.is_file():
        return folder, {}
    document = json.loads(manifest.read_text())
    if document.get("version") != 1:
        raise ValueError("Unsupported bundled label catalog.")
    entries = {}
    for m in document["masters"]:
        if not re.fullmatch(r"[a-z0-9-]{1,40}", m["id"]) or not re.fullmatch(r"[0-9a-f]{64}", m["sha256"]):
            raise ValueError("Invalid bundled master metadata.")
        if not all(re.fullmatch(r"[a-z0-9-]+\.part", n) for n in m["parts"]) or not 0 < m["bytes"] <= 25_000_000:
            raise ValueError("Invalid master parts.")
        entries[m["id"]] = m
    return folder, entries


def act(request):
    if not isinstance(request, dict):
        raise ValueError("Invalid label request.")
    folder = root()
    action = request.get("action")
    with _LOCK:
        bundled_folder, bundled = _bundled()
        if action == "list":
            items = [json.loads(p.read_text()) for p in folder.glob("*.json") if re.fullmatch(r"[0-9a-f]{64}", p.stem)]
            items.extend({**m, "id": "bundled-" + m["id"], "bundled": True} for m in bundled.values())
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
            origin = request.get("origin")
            if origin is not None:
                if not isinstance(origin, dict) or any(not isinstance(origin.get(k), str) or not 1 <= len(origin[k]) <= 160 for k in ("title", "method")):
                    raise ValueError("Invalid sample provenance.")
                meta["origin"] = {k: origin[k] for k in ("title", "method")}
            root_note = request.get("root")
            if root_note is not None:
                if type(root_note) is not int or not 0 <= root_note <= 127:
                    raise ValueError("Invalid sample root note.")
                meta["root"] = root_note
            _write(folder / (key + ".audio"), raw)
            _write(folder / (key + ".json"), json.dumps(meta, ensure_ascii=False).encode())
            return {"master": meta}
        if action == "get":
            requested = request.get("id")
            if isinstance(requested, str) and requested.startswith("bundled-"):
                master = bundled.get(requested[len("bundled-"):])
                if master is None:
                    raise ValueError("Unknown bundled master.")
                raw = b"".join((bundled_folder / name).read_bytes() for name in master["parts"])
                if len(raw) != master["bytes"] or hashlib.sha256(raw).hexdigest() != master["sha256"]:
                    raise ValueError("Bundled label master integrity check failed.")
                return {"master": {**master, "id": requested, "bundled": True}, "data": "data:" + master["mime"] + ";base64," + base64.b64encode(raw).decode()}
            key = _id(requested)
            meta = json.loads((folder / (key + ".json")).read_text())
            raw = (folder / (key + ".audio")).read_bytes()
            if hashlib.sha256(raw).hexdigest() != key:
                raise ValueError("Local label recording failed its integrity check.")
            return {"master": meta, "data": "data:" + meta["mime"] + ";base64," + base64.b64encode(raw).decode()}
        raise ValueError("Unknown music label operation.")
