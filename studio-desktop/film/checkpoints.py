"""Verified, private runtime checkpoints. Never follow project-provided paths."""
import csv
import json
import os
from pathlib import Path
import shutil
import tempfile
import subprocess

from film.engine_registry import COMPONENTS, TOOLS


def clone(source, dest):
    # On APFS use copy-on-write. Never hardlink files back into a live package.
    try:
        subprocess.run(["/bin/cp","-cR",source,dest],check=True,stderr=subprocess.PIPE)
    except subprocess.CalledProcessError:
        if dest.exists():
            shutil.rmtree(dest)
        shutil.copytree(source,dest,symlinks=True)


def save(prefix, replace=False):
    target = prefix.parent/"runtime.verified"
    if target.exists() and not replace:
        return
    print("Saving verified local checkpoint…",flush=True)
    with tempfile.TemporaryDirectory(dir=prefix.parent) as tmp:
        new = Path(tmp)/"new"
        previous = Path(tmp)/"old"
        clone(prefix,new)
        # Keep a private restore source even if the verified host lives in Applications.
        outside = Path("/Applications/Blender.app")
        if (not (new/"Blender.app").exists() and outside.is_dir() and
                os.environ.get("LIGHTEK_CYCLES_HOST") == str(outside/"Contents/MacOS/Blender")):
            subprocess.run(["/usr/bin/ditto",outside,new/"Blender.app"],check=True)
        if target.exists():
            target.rename(previous)
        try:
            new.rename(target)
        except BaseException:
            if previous.exists():
                previous.rename(target)
            raise


def paths(root, recipe):
    # Resolve package ownership from the installed package manifests, including
    # platform-specific extension names. Only regular files and symlinks are copied.
    found = set()
    for item in recipe.get("artifacts", []):
        path = root/item
        if path.is_dir() and not path.is_symlink():
            found.update(p for p in path.rglob("*") if p.is_symlink() or p.is_file())
        elif path.is_file() or path.is_symlink():
            found.add(path)
    for meta in (root/"conda-meta").glob("*.json"):
        data = json.loads(meta.read_text())
        if data["name"] in recipe.get("conda",[]):
            found.add(meta)
            found.update(root/name for name in data["files"])
    wheels = {n.lower() for n in recipe.get("wheels",[])}
    for record in (root/"lib").glob("python*/site-packages/*.dist-info/RECORD"):
        if record.parent.name.split("-")[0].lower() in wheels:
            with record.open(newline="") as f:
                for row in csv.reader(f):
                    if row and not row[0].endswith(".pyc"):
                        found.add(record.parent.parent/row[0])
    result = set()
    for path in found:
        relative = Path(os.path.abspath(path)).relative_to(root)
        if not relative.parts or (root/relative).parent.resolve() != (root/relative).parent:
            raise ValueError("Invalid package path in checkpoint")
        result.add(relative)
    return result


def apply(prefix, engine, key):
    source = prefix.parent/"runtime.verified"
    if source.is_symlink() or not source.is_dir():
        raise ValueError("No verified checkpoint. Run Repair first.")
    report = json.loads((source/"verification.json").read_text())
    if report["recipe"] != key or not all(report["engines"][n]["verified"] is True for n in TOOLS):
        raise ValueError("Incompatible film checkpoint")
    if not engine:
        with tempfile.TemporaryDirectory(dir=prefix.parent) as tmp:
            copy = Path(tmp)/"copy"
            clone(source,copy)
            prefix.rename(Path(tmp)/"old")
            copy.rename(prefix)
        return
    recipe = COMPONENTS[TOOLS[engine]["component"]]
    for item in recipe.get("artifacts", []):
        artifact = source/item
        if artifact.is_dir() and not artifact.is_symlink():
            target = prefix/item
            if target.is_symlink():
                raise ValueError("Unsafe runtime artifact")
            with tempfile.TemporaryDirectory(dir=prefix.parent) as tmp:
                restored = Path(tmp)/"copy"
                clone(artifact,restored)
                if target.exists():
                    target.rename(Path(tmp)/"previous")
                restored.rename(target)
            return
    saved = paths(source,recipe)
    if not saved:
        raise ValueError("No private copy of this engine in the checkpoint. Use Repair.")
    live = paths(prefix,recipe)
    for relative in live | saved:
        target = prefix/relative
        if target.parent.resolve() != target.parent:
            raise ValueError("Unsafe runtime directory")
        if target.is_symlink() or target.is_file():
            target.unlink()
    for relative in sorted(saved):
        target = prefix/relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source/relative,target,follow_symlinks=False)
