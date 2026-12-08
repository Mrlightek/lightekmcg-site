"""Export and execute a Studio CAD chunk without a desktop graphics dependency."""

import argparse
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
from tempfile import NamedTemporaryFile
from threading import Event

from cad_scene import resolve_scene
from worker_process import run_process
from validate_shot_pipeline import Invalid, load, project_path, require, validate


class WorkerUnavailable(ValueError):
    """A registered worker is offline or lacks the optional Blender executable."""


@dataclass(frozen=True)
class CadChunkRequest:
    artifact: str
    chunk_id: str
    continuity_hash: str
    scene_hash: str
    action: str
    frame_states: str = ""
    render_threads: int = 2


def local_node(platform):
    if platform == "darwin":
        return "local-mac"
    if platform == "win32":
        return "local-win"
    if platform.startswith("linux"):
        return "local-linux"
    return None


def dispatch(request, routing, local_run, *, discover=None, platform=sys.platform):
    """Discover indexed peers at runtime. Worker callbacks accept a portable request."""
    if routing["mode"] == "indexed_peers" and discover is not None:
        try:
            peers = tuple(discover(routing["central_index_id"]))
        except (OSError, WorkerUnavailable):
            peers = ()
        for run in peers:
            try:
                return run(request)
            except (ConnectionError, TimeoutError, WorkerUnavailable):
                continue
    host = local_node(platform)
    if host not in routing["local_fallback"]:
        raise WorkerUnavailable("No compatible local CAD worker is registered for this platform.")
    return local_run(request)


def output_path(root, relative):
    target = root / relative
    require(project_path(root, relative) == target, relative, "CAD outputs cannot use symlinks")
    return target


def canonical_bytes(value):
    def normalize(item):
        if isinstance(item, dict):
            return {key: normalize(child) for key, child in item.items()}
        if isinstance(item, (list, tuple)):
            return [normalize(child) for child in item]
        if isinstance(item, float) and item.is_integer():
            return int(item)
        return item

    canonical = json.dumps(normalize(value), ensure_ascii=True, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return (canonical + "\n").encode("utf-8")


def atomic_json(target, value):
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = canonical_bytes(value)
    with NamedTemporaryFile(dir=target.parent, prefix=".cad-", delete=False) as handle:
        temporary = Path(handle.name)
    try:
        temporary.write_bytes(payload)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)


def blender_binary(explicit=None):
    if explicit:
        path = Path(explicit).expanduser().resolve()
        return str(path) if path.is_file() and os.access(path, os.X_OK) else None
    found = shutil.which("blender")
    if found:
        return found
    default = Path("/Applications/Blender.app/Contents/MacOS/Blender")
    if sys.platform == "darwin" and default.is_file() and os.access(default, os.X_OK):
        return str(default)
    return None


class CadChunkAdapter:
    def __init__(self, project_root, shot, manifest):
        self.root = Path(project_root).resolve()
        require(self.root.is_dir(), "CAD project", "project root must be a directory")
        validate(shot, manifest)
        self.scene = resolve_scene(shot)
        self.scene_hash = hashlib.sha256(canonical_bytes(self.scene)).hexdigest()
        self.manifest = manifest
        self.chunks = {chunk["id"]: chunk for chunk in manifest["chunks"]}

    def export(self, chunk_id, quality=None):
        """Write a deterministic geometry artifact. Optional workers/tools are not needed."""
        require(chunk_id in self.chunks, "CAD chunk", "unknown chunk")
        quality = quality or self.manifest["default_quality"]
        require(quality in ("draft", "final"), "CAD chunk", "unknown quality")
        chunk = self.chunks[chunk_id]
        sequence = chunk["sequences"][quality]
        directory = sequence["directory"]
        relative = f"{directory}/cad/scene.json"
        artifact = {
            **self.scene, "scene_hash": self.scene_hash,
            "chunk": {
                "id": chunk_id, "start_frame": int(chunk["start_frame"]), "end_frame_exclusive": int(chunk["end_frame_exclusive"]),
                "assembly_order": int(chunk["assembly_order"]), "quality": quality, "sequence": sequence,
            },
            "final_resolution": self.manifest["target_resolution"],
        }
        atomic_json(output_path(self.root, relative), artifact)
        return relative

    def execute(self, chunk_id, *, action, quality=None, blender=None, discover=None, cancelled=None, on_line=None, frame_states="",
                render_threads=2):
        require(action in ("build", "render"), "CAD chunk", "choose build or render")
        require(type(render_threads) is int and 1 <= render_threads <= 4, "CAD chunk", "invalid render thread count")
        artifact = self.export(chunk_id, quality)
        request = CadChunkRequest(artifact, chunk_id, self.scene["continuity_hash"], self.scene_hash, action, frame_states, render_threads)
        cancellation = cancelled if cancelled is not None else Event()

        def local_run(work):
            binary = blender_binary(blender)
            if not binary:
                raise WorkerUnavailable(f"Blender is unavailable. The CAD scene is ready at {work.artifact}.")
            script = Path(__file__).resolve().with_name("cad_blender.py")
            command = [binary, "-b", "--factory-startup", "--threads", str(work.render_threads), "--python-exit-code", "2",
                       "--python", str(script), "--", str(self.root), work.artifact, work.action,
                       work.continuity_hash, work.scene_hash, work.frame_states or "-", str(work.render_threads)]
            try:
                run_process(command, self.root, cancellation, on_line or (lambda line: None), timeout=900)
            except FileNotFoundError as exc:
                raise WorkerUnavailable(f"Blender is unavailable. The CAD scene is ready at {work.artifact}.") from exc
            return work.artifact

        return dispatch(request, self.manifest["routing"], local_run, discover=discover)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", type=Path, required=True)
    parser.add_argument("--shot", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--chunk", required=True)
    parser.add_argument("--quality", choices=("draft", "final"))
    parser.add_argument("--action", choices=("export", "build", "render"), default="export")
    parser.add_argument("--blender")
    args = parser.parse_args()
    try:
        adapter = CadChunkAdapter(args.project_root, load(args.shot), load(args.manifest))
        if args.action == "export":
            result = adapter.export(args.chunk, args.quality)
        else:
            result = adapter.execute(args.chunk, action=args.action, quality=args.quality, blender=args.blender,
                                     on_line=lambda line: print(line, file=sys.stderr, flush=True))
        print(result)
    except (ValueError, OSError, RuntimeError) as exc:
        print(f"CAD worker: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
