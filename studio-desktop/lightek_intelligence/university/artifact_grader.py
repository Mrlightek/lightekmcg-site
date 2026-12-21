"""Grade a short Studio PNG handoff offline using the shipped pipeline engines."""

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from cad_scene import resolve_scene
from cad_worker import canonical_bytes
from png_verify import verify_png
from validate_shot_pipeline import load, project_path, validate

from ..contract import SECRET, safe_path
from ..policy import check
from .artifacts import METRICS

STUDIO = Path(__file__).resolve().parents[2]
MAX_FRAMES = 120
MAX_PNG_BYTES = 16 * 1024 * 1024


def contained(root, relative):
    check(safe_path(relative), "Artifact path must be portable and relative.")
    return project_path(root, relative)


def safe_json(path):
    value = load(path)

    def visit(item):
        if isinstance(item, dict):
            return any(visit(key) or visit(value) for key, value in item.items())
        if isinstance(item, list):
            return any(visit(child) for child in item)
        return isinstance(item, str) and SECRET.search(item)

    check(not visit(value), "Artifact JSON contains a credential-like field.")
    return value


def digest(value):
    return hashlib.sha256(canonical_bytes(value)).hexdigest()


def png(root, relative, size=None):
    path = contained(root, relative)
    check(path.is_file() and path.stat().st_size <= MAX_PNG_BYTES, "Missing or oversized lab PNG.")
    dimensions = verify_png(path, size)
    return dimensions, hashlib.sha256(path.read_bytes()).hexdigest()


def raster(root, shot):
    check(contained(root, shot["show"]["path"]).is_file(), "Series Bible is missing.")
    assets = {asset["id"]: png(root, asset["path"]) for asset in shot["gimp"]["assets"]}
    layers = shot["gimp"]["layers"]
    masked = [layer for layer in layers if layer.get("mask_id")]
    check(masked and all(assets[layer["raster_id"]][0] == assets[layer["mask_id"]][0] for layer in masked),
          "Expected a mask aligned with its source layer.")
    return digest(assets)


def cad(shot):
    scene = resolve_scene(shot)
    check(scene["active_camera_id"] in scene["cameras"]
          and any(texture["mask_path"] for part in scene["geometry"].values() for texture in part["textures"]),
          "Expected an active camera and a bound mask.")
    return scene


def frame_states(node, shot, manifest, scene, quality, chunks):
    """Re-evaluate with Studio's JS engine without executing any learner code."""
    with TemporaryDirectory(prefix="lightek-university-") as folder:
        shot_path, manifest_path, scene_path = [Path(folder) / name for name in ("shot.json", "chunks.json", "scene.json")]
        for path, value in zip((shot_path, manifest_path, scene_path), (shot, manifest, scene)):
            path.write_bytes(canonical_bytes(value))
        for chunk in chunks:
            try:
                result = subprocess.run([node, str(STUDIO / "shot-frame-cli.mjs"), str(shot_path), str(manifest_path),
                                         str(scene_path), quality, chunk["id"], "black"],
                                        capture_output=True, timeout=15, check=True)
                frames = json.loads(result.stdout)
            except (OSError, subprocess.SubprocessError, ValueError):
                raise ValueError("Studio JS evaluator could not run this handoff.") from None
            yield chunk, {"scene_hash": digest(scene), "continuity_hash": chunk["continuity_hash"], "frames": frames}


def timing(node, root, shot, manifest, scene, quality, chunks):
    js = shot["js"]
    check(js.get("motion") and js.get("transition_in") and js.get("filter_injections"),
          "Expected motion, a transition, and an injected filter.")
    receipts = []
    for chunk, expected in frame_states(node, shot, manifest, scene, quality, chunks):
        directory = chunk["sequences"][quality]["directory"]
        actual = safe_json(contained(root, f"{directory}/cad/evaluated-frames.json"))
        check(digest(actual) == digest(expected), "Evaluated frame state differs from Studio.")
        receipts.append(digest(expected))
    return digest(receipts)


def frames(root, quality, chunks):
    receipts = []
    for chunk in chunks:
        sequence = chunk["sequences"][quality]
        directory = sequence["directory"]
        size = sequence["resolution"]["width"], sequence["resolution"]["height"]
        names = {sequence["filename_pattern"] % index
                 for index in range(int(chunk["start_frame"]), int(chunk["end_frame_exclusive"]))}
        for output in (directory, f"repeat/{directory}"):
            actual = {path.name for path in contained(root, output).iterdir() if path.suffix.lower() == ".png"}
            check(actual == names, "PNG sequence has missing or unexpected frames.")
        for name in sorted(names):
            first = png(root, f"{directory}/{name}", size)[1]
            repeat = png(root, f"repeat/{directory}/{name}", size)[1]
            check(first == repeat, "Repeated PNG differs from the primary frame.")
            receipts.append(first)
    return digest(receipts)


def inspect(root, quality, node=None):
    """Return portable receipts; failed or blocked stages have no receipt."""
    root = Path(root).resolve()
    check(root.is_dir() and quality in ("draft", "final"), "Select a lab folder and a quality preset.")
    node = node or shutil.which("node")
    check(node, "Install Node to run the packaged Studio JS evaluator.")
    stages = dict.fromkeys(METRICS)
    evidence = {"version": 1, "preset_mode": quality, "stages": stages}

    def measured(key, operation):
        try:
            stages[key] = operation()
        except (ValueError, OSError, RecursionError, TypeError, KeyError, OverflowError):
            # Reports contain fixed check names and digests, never learner paths or subprocess output.
            pass

    def contract():
        shot = safe_json(contained(root, "shot.json"))
        manifest = safe_json(contained(root, "chunks.json"))
        validate(shot, manifest)
        check(shot["frame_count"] <= MAX_FRAMES and len(manifest["chunks"]) >= 2,
              "The sample lab uses 2 or more chunks and no more than 120 frames.")
        documents.extend((shot, manifest))
        return digest(documents)

    documents = []
    measured("contract", contract)
    if stages["contract"] is None:
        return evidence
    shot, manifest = documents
    chunks = sorted(manifest["chunks"], key=lambda chunk: chunk["assembly_order"])
    resolved = []

    def camera():
        scene = cad(shot)
        resolved.append(scene)
        return digest(scene)

    measured("raster", lambda: raster(root, shot))
    measured("cad", camera)
    if resolved:
        measured("timing", lambda: timing(node, root, shot, manifest, resolved[0], quality, chunks))
    measured("png", lambda: frames(root, quality, chunks))
    return evidence


if __name__ == "__main__":
    from .cli import artifact_entrypoint

    sys.exit(artifact_entrypoint())
