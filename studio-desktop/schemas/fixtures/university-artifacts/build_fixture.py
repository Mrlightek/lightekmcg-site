"""Create a tiny synthetic two-chunk PNG handoff and prerequisite recipes."""

import argparse
from pathlib import Path
import shutil
import struct
import sys
import zlib

FIXTURES = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(FIXTURES.parent.parent))

from cad_worker import canonical_bytes
from lightek_intelligence.university.artifact_grader import cad, frame_states
from png_verify import SIGNATURE
from validate_shot_pipeline import continuity_hash, load, validate


def png_bytes(width, height, seed):
    def chunk(kind, content):
        return (struct.pack(">I", len(content)) + kind + content
                + struct.pack(">I", zlib.crc32(kind + content)))
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    rows = b"".join(b"\x00" + bytes([seed, 100 + y, (seed + y) % 256, 255]) * width for y in range(height))
    return SIGNATURE + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def put(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def build(root):
    node = shutil.which("node")
    if not node:
        raise ValueError("Install Node to generate the Studio evaluator fixture.")
    root.mkdir()
    shot = load(FIXTURES / "waiting-room.shot-pipeline.json")
    manifest = load(FIXTURES / "waiting-room.png-chunk-manifest.json")
    shot["frame_count"] = manifest["frame_count"] = 4
    shot["timeline_start_frame"] = 0
    shot["js"]["motion"][0]["keyframes"][-1]["frame"] = 3
    shot["js"]["filter_injections"][0]["keyframes"][-1]["frame"] = 2
    shot["js"]["transition_in"]["frames"] = 2
    shot["js"]["beat_grid"]["triggers"] = []
    shot["js"]["fx"][0].update(frame=1, frames=2)
    shot["js"]["physics"][0].update(frame=1, preroll=1)
    manifest["target_resolution"] = {"width": 36, "height": 64}
    for index, chunk in enumerate(manifest["chunks"]):
        chunk.update(start_frame=index * 2, end_frame_exclusive=(index + 1) * 2,
                     continuity_hash=continuity_hash(shot["continuity"]))
        for quality, sequence in chunk["sequences"].items():
            sequence["resolution"] = ({"width": 18, "height": 32} if quality == "draft"
                                      else manifest["target_resolution"])
    validate(shot, manifest)
    put(root / "shot.json", canonical_bytes(shot))
    put(root / "chunks.json", canonical_bytes(manifest))
    put(root / shot["show"]["path"], canonical_bytes({"profile_id": shot["show"]["profile_id"]}))
    for i, asset in enumerate(shot["gimp"]["assets"]):
        put(root / asset["path"], png_bytes(36, 64, 30 + i))
    scene = cad(shot)
    for quality in ("draft", "final"):
        for chunk, states in frame_states(node, shot, manifest, scene, quality, manifest["chunks"]):
            sequence = chunk["sequences"][quality]
            directory = Path(sequence["directory"])
            put(root / directory / "cad/evaluated-frames.json", canonical_bytes(states))
            for frame in states["frames"]:
                data = png_bytes(sequence["resolution"]["width"], sequence["resolution"]["height"],
                                 seed=40 * frame["frame"])
                relative = directory / (sequence["filename_pattern"] % frame["frame"])
                put(root / relative, data)
                put(root / "repeat" / relative, data)
    steps = [{"op": "ceil_div", "a": {"ref": 1}, "b": {"ref": 2}}]
    put(root / "recipes/chunks.json", canonical_bytes({"steps": steps, "outputs": [{"ref": 5}]}))
    steps.append({"op": "mul", "a": {"ref": 1}, "b": {"ref": 3}})
    put(root / "recipes/budget.json", canonical_bytes({"steps": steps, "outputs": [{"ref": 5}, {"ref": 6}]}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="New lab folder")
    args = parser.parse_args()
    build(args.destination)
