"""Persistent local Studio catalog. Stored assets can be read with Python's standard library."""
import argparse
import base64
from contextlib import closing
import json
import os
from pathlib import Path
import re
import shutil
import signal
import sqlite3
import subprocess
import sys
import tempfile
from threading import Lock
from uuid import uuid4

from chibi_cpu import assetlib
from chibi_cpu.paths import asset_root

SCHEMA = "lightek.studio-resource/1"
KINDS = frozenset("component recipe anatomy pigmentation material hairstyle wardrobe pose animation procedure outcome assembly".split())
DIGEST = re.compile(r"[0-9a-f]{64}")
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
SLOT = re.compile(r"[a-z][a-z0-9_-]{0,39}")
OPTIONS = frozenset("outfit hair accessories bg skin eyes expression subject pose style profile width height steps seed cfg threads transparent".split())
COMPONENTS = {"wardrobe": "outfit", "hairstyle": "hair", "pigmentation": "skin", "pose": "pose"}
GENERATION = Lock()
GENERATOR = Path(__file__).parent / "chibi_cpu" / "still.py"
LIMIT = 2_000_000


def encode(data):
    raw = json.dumps(data, sort_keys=True, ensure_ascii=False, allow_nan=False)
    if len(raw.encode("utf-8")) > LIMIT:
        raise ValueError("Studio resource exceeds 2 MB")
    return raw


def open_catalog(library):
    library.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(library / "studio-resources.sqlite3")
    conn.row_factory = sqlite3.Row
    conn.execute("""CREATE TABLE IF NOT EXISTS resources (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
        revision INTEGER NOT NULL, data TEXT NOT NULL
    )""")
    return conn


def resource(row, detail=True):
    item = dict(row)
    item["schema"] = SCHEMA
    if detail:
        item["data"] = json.loads(item["data"])
    else:
        item.pop("data")
    return item


def lookup(conn, ident):
    row = conn.execute("SELECT * FROM resources WHERE id = ?", (ident,)).fetchone()
    if row is None:
        raise ValueError("Studio resource was not found")
    return resource(row)


def saved_stills(library):
    for record in assetlib.iter_assets(library):
        if record.parent.is_symlink() or record.stat().st_size > LIMIT:
            continue
        meta = assetlib.read_asset(record)
        if meta:
            yield record.parent, meta


def find_still(library, ident):
    for directory, meta in saved_stills(library):
        if ident in (meta["uuid"], meta["request_hash"]):
            return directory, meta
    return None


def get(conn, library, ident, include_image=False):
    if not isinstance(ident, str) or not (UUID.fullmatch(ident) or DIGEST.fullmatch(ident)):
        raise ValueError("Choose a resource ID, still UUID or request digest")
    row = conn.execute("SELECT * FROM resources WHERE id = ?", (ident,)).fetchone()
    if row is not None:
        return {"resource": resource(row)}
    found = find_still(library, ident)
    if found is None:
        raise ValueError("Studio resource was not found")
    directory, meta = found
    result = {"still": meta}
    if include_image:
        path = directory / meta["files"]["final"]["path"]
        with path.open("rb") as image:
            data = image.read(12 * 1024 * 1024 + 1)
        if len(data) > 12 * 1024 * 1024 or assetlib.sha256_bytes(data) != meta["files"]["final"]["sha256"]:
            raise ValueError("Still changed or exceeds 12 MiB")
        result["png_base64"] = base64.b64encode(data).decode("ascii")
    return result


def search(conn, library, query, kind):
    if not isinstance(query, str) or len(query) > 200 or (kind is not None and kind not in KINDS | {"still"}):
        raise ValueError("Invalid Studio library search")
    query = query.casefold().strip()
    stills = []
    for _, meta in saved_stills(library) if kind in (None, "still") else ():
        if query in json.dumps(meta, ensure_ascii=False).casefold():
            stills.append({"id": meta["uuid"], "name": meta["studio"].get("suggested_name"), "request_hash": meta["request_hash"]})
            if len(stills) == 50:
                break
    conn.create_function("contains_query", 1, lambda value: query in value.casefold())
    rows = conn.execute("""SELECT * FROM resources
        WHERE (? IS NULL OR kind = ?) AND contains_query(name || ' ' || data)
        ORDER BY name, id LIMIT 50""", (kind, kind))
    return {"stills": stills, "resources": [resource(row, detail=False) for row in rows]}


def save(conn, library, request):
    name = request.get("name")
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 160:
        raise ValueError("Enter a resource name up to 160 characters")
    kind, data = request.get("kind"), request.get("data")
    ident = request.get("id")
    conn.execute("BEGIN IMMEDIATE")
    if request["action"] == "combine":
        slots = request.get("parts")
        if ident is not None or not isinstance(slots, dict) or not 1 <= len(slots) <= 50 or any(not SLOT.fullmatch(key) for key in slots):
            raise ValueError("Choose 1 to 50 named resource slots")
        kind = "assembly"
        data = {"parts": {key: next(iter(get(conn, library, value).values())) for key, value in slots.items()}}
    if not isinstance(kind, str) or kind not in KINDS or not isinstance(data, dict):
        raise ValueError("Choose a Studio resource kind and object payload")
    if kind == "procedure" and not all(isinstance(data.get(key), list) and data[key] for key in ("steps", "evidence")):
        raise ValueError("A reusable procedure needs steps and validation evidence")
    if kind == "outcome" and (data.get("status") not in ("success", "failure") or not str(data.get("approach") or "").strip()):
        raise ValueError("An outcome needs an approach and success or failure status")
    encoded = encode(data)
    if ident is None:
        ident = str(uuid4())
        conn.execute("INSERT INTO resources VALUES (?, ?, ?, 1, ?)", (ident, kind, name.strip(), encoded))
    else:
        revision = request.get("revision")
        if not isinstance(ident, str) or type(revision) is not int:
            raise ValueError("Reload the resource before saving")
        result = conn.execute("""UPDATE resources SET name = ?, data = ?, revision = revision + 1
                              WHERE id = ? AND kind = ? AND revision = ?""",
                              (name.strip(), encoded, ident, kind, revision))
        if result.rowcount != 1:
            raise ValueError("Resource changed. Reload it before saving.")
    item = lookup(conn, ident)
    conn.commit()
    return {"resource": item}


def recipe_options(source, sources=None, depth=0):
    if sources is None:
        sources=[]
    if depth>32 or type(source) is not dict:
        raise ValueError("Choose a saved still recipe or a bounded assembly.")
    if "id" in source:
        sources.append(dict(id=source["id"],revision=source["revision"]))
    if source.get("kind") == "assembly":
        parts=source.get("data",{}).get("parts",{})
        if type(parts) is not dict or "recipe" not in parts:
            raise ValueError("Choose an assembly with a recipe slot")
        options=recipe_options(parts["recipe"],sources,depth+1)
        assigned=set()
        for slot,part in parts.items():
            if slot=="recipe":
                continue
            if type(part) is not dict:
                raise ValueError("Choose a saved component for "+slot)
            key=COMPONENTS.get(part.get("kind"))
            if key:
                if key in assigned:
                    raise ValueError("Choose one component for "+key)
                value=part.get("data",{}).get("key")
                if not isinstance(value,str) or not value.strip():
                    raise ValueError("Provide the "+key+" selection for "+slot)
                assigned.add(key)
                options[key]=value
                if "id" in part:
                    sources.append(dict(id=part["id"],revision=part["revision"]))
        return options
    if source.get("kind") != "recipe" or not isinstance(source.get("data",{}).get("options"), dict):
        raise ValueError("Choose a saved still recipe or an assembly with a recipe slot")
    return dict(source["data"]["options"])


def prepare_still(source):
    sources=[]
    options=recipe_options(source,sources)
    transparent=options.pop("transparent",False)
    if (type(transparent) is not bool or not options.keys() <= OPTIONS or type(options.get("seed")) is not int or
            any(type(value) not in (str, int, float) or len(str(value)) > 300 for value in options.values())):
        raise ValueError("A still recipe needs a fixed integer seed and supported generator options")
    for key, ceiling in {"width": 1024, "height": 1024, "steps": 60, "threads": 32}.items():
        if key in options and (type(options[key]) is not int or not 1 <= options[key] <= ceiling):
            raise ValueError(f"Invalid still {key}")
    if "cfg" in options and (type(options["cfg"]) not in (int, float) or not 1 <= options["cfg"] <= 20):
        raise ValueError("Choose CFG from 1 to 20")
    return dict(options=options,transparent=transparent,sources=sources)


def generate(library, source, force):
    plan=prepare_still(source)
    options,transparent=plan["options"],plan["transparent"]
    command = [os.environ.get("CHIBI_PYTHON") or sys.executable, str(GENERATOR), "gen", "--library",
               str(library.resolve()), "--name=" + source["name"]]
    command.extend("--" + key + "=" + str(value) for key, value in options.items())
    if transparent:
        command.append("--transparent")
    if force:
        command.append("--force")
    if not GENERATION.acquire(blocking=False):
        raise ValueError("Studio is already building a still")
    try:
        with tempfile.TemporaryFile() as log:
            with subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT,
                                  start_new_session=sys.platform != "win32") as child:
                try:
                    status = child.wait(timeout=1800)
                except subprocess.TimeoutExpired:
                    if sys.platform == "win32":
                        child.kill()
                    else:
                        os.killpg(child.pid, signal.SIGKILL)
                    raise ValueError("The local still generator timed out")
            log.seek(max(0, log.tell() - 8192))
            output = log.read().decode(errors="replace")
        if status:
            return {"ok": False, "error": "generation_failed", "message": output[-1200:]}
        for line in output.splitlines():
            if line.startswith("STUDIO_ASSET "):
                receipt = json.loads(line.removeprefix("STUDIO_ASSET "))
                return {"ok": True, "reused": receipt["reused"], **act({"action": "get", "id": receipt["uuid"]}, library)}
        raise ValueError("The local still generator finished without an asset receipt")
    finally:
        GENERATION.release()


def act(request, library=None):
    if not isinstance(request, dict):
        raise ValueError("Expected a Studio library request")
    library = Path(library or asset_root())
    action = request.get("action")
    if action == "failures":
        digest = request.get("request_hash")
        if digest is not None and (not isinstance(digest, str) or not DIGEST.fullmatch(digest)):
            raise ValueError("Choose a request digest")
        items = []
        for path in sorted((library / "_failed").glob("*/run.json"), reverse=True):
            try:
                if path.stat().st_size > LIMIT:
                    continue
                run = json.loads(path.read_text())
                fingerprint = assetlib.request_hash(run["request"])
            except (OSError, ValueError, KeyError):
                continue
            if digest is None or fingerprint == digest:
                items.append({"id": path.parent.name, "request_hash": fingerprint, "run": run})
            if len(items) == 50:
                break
        return {"failures": items}
    with closing(open_catalog(library)) as conn:
        if action == "get":
            return get(conn, library, request.get("id"), request.get("include_image") is True)
        if action == "search":
            return search(conn, library, request.get("query", ""), request.get("kind"))
        if action in ("put", "combine"):
            return save(conn, library, request)
        if action == "generate":
            ident = request.get("id")
            if not isinstance(ident, str) or not UUID.fullmatch(ident):
                raise ValueError("Choose a saved recipe ID")
            source = lookup(conn, ident)
        else:
            raise ValueError("Unknown Studio library action")
    if request.get("inspectInputs") is True:
        return {"plan":prepare_still(source)}
    return generate(library, source, request.get("force") is True)


def import_manifest(manifest, library=None):
    library = Path(library or asset_root())
    manifest = Path(manifest).resolve()
    with manifest.open() as stream:
        records = json.load(stream)["assets"] if manifest.suffix == ".json" else [json.loads(row) for row in stream if row.strip()]
    source = manifest.parent.parent
    imported = []
    for record in records:
        base = record.get("base_dir", "")
        if not re.fullmatch(r"[a-zA-Z0-9_.-]{1,150}", base) or base in (".", ".."):
            raise ValueError("Invalid asset directory in manifest")
        original = source / base
        if original.is_symlink() or original.parent.resolve() != source:
            raise ValueError("Asset directory leaves the exported library")
        meta = assetlib.read_asset(original / "asset.json", all_files=True)
        expected = {key: value for key, value in record.items() if key != "base_dir"}
        if meta is None or meta != expected:
            raise ValueError("Manifest or asset checksum mismatch: " + base)
        library.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=library, prefix=".import-") as folder:
            stage = Path(folder) / "asset"
            stage.mkdir()
            for entry in assetlib.asset_files(meta):
                shutil.copyfile(original / entry["path"], stage / entry["path"])
            (stage / "asset.json").write_text(encode(meta))
            if assetlib.read_asset(stage / "asset.json", all_files=True) is None:
                raise ValueError("Asset changed during import")
            destination = library / base
            try:
                stage.rename(destination)
            except OSError:
                prior = assetlib.read_asset(destination / "asset.json", all_files=True)
                if destination.is_symlink() or prior != meta:
                    raise ValueError("Conflicting asset already exists: " + base) from None
        imported.append(meta["uuid"])
    return imported


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--library", type=Path)
    args = parser.parse_args()
    print(json.dumps(import_manifest(args.manifest, args.library)))
