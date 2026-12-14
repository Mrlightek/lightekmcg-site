"""assetlib.py - persistence for generated stills. Plain files only: one directory per asset, no database.

library/<request_hash16>_<slug>/
    asset.json        schema "lightek.still-asset/1" (written last, directory is renamed into place atomically)
    final.png         what Studio should import (RGBA when transparent)
    raw.png           uncut render (only when final is a cut-out)
    plain.png         optional flattened cut-out
    reference_1.png   the identity reference actually fed to IP-Adapter (when one was used)
    generation.log    sd-cli output
library/_failed/<ts>_<request_hash16>/   run.json + generation.log for failed runs (not importable)

Identity of an asset: uuid5(namespace, sha256(final.png)) - content-addressed, so importing twice is idempotent.
Reuse key: request_hash = sha256(canonical JSON of everything that determines the pixels) - an identical request
returns the stored asset instead of rendering again. This module does NOT manage characters; Studio owns that.
Python >= 3.9, stdlib only.
"""
from __future__ import annotations
import tempfile
import glob, hashlib, json, os, re, shutil, time, uuid
from datetime import datetime, timezone
from pathlib import Path

MATTE_VERSION = "grabcut-gradient-1"
SCHEMA = "lightek.still-asset/1"
NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "urn:lightek:chibi_cpu:still-asset")


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def slug(s, n=40):
    return (re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")[:n]) or "still"


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str)


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha256_file(path, chunk=8 << 20):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(chunk), b""):
            h.update(b)
    return h.hexdigest()


class HashCache:
    """sha256 of big model files, cached by (size, mtime_ns) so a 1 GB GGUF is hashed once, not per render."""
    def __init__(self, path):
        self.path = Path(path)
        try:
            self.d = json.loads(self.path.read_text())
        except Exception:
            self.d = {}

    def get(self, p):
        p = Path(p); st = p.stat(); k = str(p.resolve())
        e = self.d.get(k)
        if e and e["size"] == st.st_size and e["mtime_ns"] == st.st_mtime_ns:
            return e["sha256"]
        if st.st_size > (256 << 20):
            print("hashing %s (%.1f GiB, one-time) ..." % (p.name, st.st_size / 2**30), flush=True)
        h = sha256_file(p)
        self.d[k] = {"size": st.st_size, "mtime_ns": st.st_mtime_ns, "sha256": h}
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text(json.dumps(self.d, indent=1))
        except OSError:
            pass
        return h


def request_hash(req):
    return sha256_bytes(canonical(req).encode())


def asset_uuid(final_sha256):
    return str(uuid.uuid5(NAMESPACE, "sha256:" + final_sha256))


def asset_files(meta):
    entries = list(meta["files"].values())
    for ref in meta["references"]:
        entries.append(ref)
        if ref.get("source_stored"):
            entries.append({"path": ref["source_stored"], "sha256": ref["origin"]["source_sha256"]})
    return entries


def read_asset(record, all_files=False):
    try:
        if record.is_symlink() or record.stat().st_size > 2_000_000:
            return None
        meta = json.loads(record.read_text())
        if validate(meta) or not re.fullmatch(r"[0-9a-f]{64}", meta["request_hash"]):
            return None
        entries = asset_files(meta) if all_files else [meta["files"]["final"]]
        for entry in entries:
            name = entry["path"]
            if not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,149}", name):
                return None
            path = record.parent / name
            if (path.is_symlink() or not path.is_file() or
                    ("bytes" in entry and path.stat().st_size != entry["bytes"]) or
                    sha256_file(path) != entry["sha256"]):
                return None
        return meta
    except (OSError, ValueError, AttributeError, KeyError, TypeError):
        return None


def find_existing(library, req_hash):
    """Find a complete asset with the full request digest and an intact primary image."""
    for record in sorted(Path(library).glob(req_hash[:16] + "_*/asset.json")):
        meta = read_asset(record)
        if meta and meta["request_hash"] == req_hash:
            return record.parent
    return None


def find_failed(library, digest):
    for record in (Path(library) / "_failed").glob("*/run.json"):
        try:
            if request_hash(json.loads(record.read_text())["request"]) == digest:
                return record.parent
        except (OSError, ValueError, KeyError):
            continue
    return None


def png_info(path):
    from PIL import Image
    with Image.open(path) as im:
        return {"width": im.width, "height": im.height, "mode": im.mode, "has_alpha": im.mode in ("RGBA", "LA")}


def file_entry(path, rel):
    info = png_info(path) if str(path).lower().endswith(".png") else {}
    d = {"path": rel, "sha256": sha256_file(path), "bytes": Path(path).stat().st_size}
    d.update(info)
    return d


# --------------------------------------------------------------------------------------------- validation
REQUIRED_TOP = ["schema", "uuid", "request_hash", "created_at", "generator", "files", "models", "prompt",
                "parameters", "references", "execution", "machine", "studio"]


def validate(meta):
    """Return a list of problems (empty = ok). Mirrors schema/still-asset.schema.json without needing jsonschema."""
    p = []
    for k in REQUIRED_TOP:
        if k not in meta: p.append("missing top-level key: " + k)
    if p: return p
    if meta["schema"] != SCHEMA: p.append("schema must be " + SCHEMA)
    if "final" not in meta["files"]: p.append("files.final missing")
    else:
        for k in ("path", "sha256", "bytes", "width", "height"):
            if k not in meta["files"]["final"]: p.append("files.final.%s missing" % k)
    if not meta["models"]: p.append("models empty")
    for m in meta["models"]:
        for k in ("role", "path", "sha256", "size"):
            if k not in m: p.append("model %s missing %s" % (m.get("role"), k))
    for k in ("positive", "components"):
        if k not in meta["prompt"]: p.append("prompt.%s missing" % k)
    for k in ("script", "seed", "width", "height", "steps"):
        if k not in meta["parameters"]: p.append("parameters.%s missing" % k)
    for k in ("returncode", "wall_seconds", "cpu_seconds", "peak_rss_mib", "command"):
        if k not in meta["execution"]: p.append("execution.%s missing" % k)
    if meta["uuid"] != asset_uuid(meta["files"]["final"]["sha256"]): p.append("uuid does not match files.final.sha256")
    for r in meta["references"]:
        for k in ("role", "path", "sha256", "origin"):
            if k not in r: p.append("reference missing " + k)
    return p


# --------------------------------------------------------------------------------------------- commit
def commit_asset(library, name, req_hash, staged_dir, rerun=False):
    """Atomically move a fully written staging dir into the library. Never overwrites."""
    library = Path(library); library.mkdir(parents=True, exist_ok=True)
    base = "%s_%s" % (req_hash[:16], slug(name))
    dest = library / (base + (".rerun-" + time.strftime("%Y%m%dT%H%M%S") if rerun else ""))
    n = 1
    while dest.exists():
        n += 1; dest = library / ("%s.rerun-%s-%d" % (base, time.strftime("%Y%m%dT%H%M%S"), n))
    os.rename(str(staged_dir), str(dest))
    return dest


def preserve_failure(library, req_hash, run_json, log_path):
    root = Path(library) / "_failed"
    root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".failure-", dir=root) as folder:
        stage = Path(folder) / "receipt"
        stage.mkdir()
        (stage / "run.json").write_text(json.dumps(run_json, indent=2, default=str))
        if log_path and Path(log_path).exists():
            shutil.copy2(log_path, stage / "generation.log")
        dest = root / (time.strftime("%Y%m%dT%H%M%S") + "_" + req_hash[:16] + "_" + uuid.uuid4().hex)
        stage.rename(dest)
        return dest


def iter_assets(library):
    for d in sorted(glob.glob(str(Path(library) / "*" / "asset.json"))):
        yield Path(d)
