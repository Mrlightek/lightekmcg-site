"""Run raster preparation, CAD chunks, verified PNG assembly, and audio muxing."""

import argparse
from contextlib import nullcontext
from fractions import Fraction
import importlib
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory

from cad_worker import CadChunkAdapter, atomic_json, output_path
from png_sequence import encoding_frames, verify_png
from raster_worker import RasterRenderer, output_png
from validate_shot_pipeline import check_files, load, portable, project_path, require


HERE = Path(__file__).resolve().parent


def run(command, timeout=1800):
    result = subprocess.run(command, capture_output=True, timeout=timeout, check=False)
    if result.returncode:
        raise ValueError(result.stderr.decode("utf-8", "replace")[-4000:].strip() or f"Worker exited {result.returncode}")
    return result.stdout


def dimensions(size):
    return int(size["width"]), int(size["height"])


def frame_paths(root, sequence, start, end):
    for frame in range(start, end):
        name = sequence["filename_pattern"] % frame
        yield project_path(root, f'{sequence["directory"]}/{name}')


def finish_frame(path, state, previous, quality):
    """Apply delivery overlays in shot time. Raster and lens effects are handled upstream."""
    from PIL import Image, ImageDraw, ImageFilter

    with Image.open(path) as source:
        image = source.convert("RGBA")
    width, height = image.size
    for cue in state["fx"]:
        name, elapsed = cue["name"], cue["progress"]
        strength = max(0, 1 - elapsed)
        if name in {"flash_hit", "grade_warm", "grade_cool"}:
            color = {"flash_hit": (255, 255, 255), "grade_warm": (252, 144, 66), "grade_cool": (84, 144, 240)}[name]
            image = Image.blend(image, Image.new("RGBA", image.size, (*color, 255)),
                                strength * (.65 if name == "flash_hit" else .18))
        elif name == "bloom_dramatic" and quality == "final":
            bright = image.convert("L").point([max(0, value - 128) for value in range(256)])
            halo = Image.new("RGBA", image.size, (255, 244, 216, 0))
            halo.putalpha(bright.filter(ImageFilter.GaussianBlur(max(1, height / 100))))
            image = Image.alpha_composite(image, halo)
        elif name in {"speed_lines", "particles_sparks", "particles_dust"}:
            overlay = Image.new("RGBA", image.size)
            draw = ImageDraw.Draw(overlay)
            count = 9 if quality == "final" else 3
            for index in range(count):
                t = ((index * .618 + cue["noise"] * .05) % 1)
                x, y = int(t * width), int(((t + elapsed * .3) % 1) * height)
                alpha = round(strength * 110)
                if name == "speed_lines":
                    draw.line((x, y, x - width // 8, y + height // 25), fill=(240, 245, 255, alpha),
                              width=max(1, height // 400))
                else:
                    radius = max(1, height // (300 if name == "particles_sparks" else 200))
                    color = (255, 175, 72, alpha) if name == "particles_sparks" else (226, 216, 196, alpha)
                    draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=color)
            image = Image.alpha_composite(image, overlay)
    transition = state["transition"]
    if transition["incoming"] < 1:
        base = previous if transition["previous"] else Image.new("RGBA", image.size, (0, 0, 0, 255))
        image = Image.blend(base, image, transition["incoming"])
    return image


def execute(project_root, shot_path, manifest_path, *, quality=None, blender=None, ffmpeg=None,
            node=None, discover=None, audio=(), previous_path=None, mux_only=False, png_only=False,
            render_threads=2, png_compression=3):
    require(type(render_threads) is int and 1 <= render_threads <= 4, "sequence", "invalid render thread count")
    require(type(png_compression) is int and 1 <= png_compression <= 6, "sequence", "invalid PNG compression")
    root = Path(project_root).resolve()
    shot, manifest = load(shot_path), load(manifest_path)
    adapter = CadChunkAdapter(root, shot, manifest)
    quality = quality or manifest["mux"]["quality"]
    require(quality in ("draft", "final"), "sequence", "unknown quality")
    chunks = sorted(manifest["chunks"], key=lambda chunk: chunk["assembly_order"])

    def asset_path(relative):
        require(isinstance(relative, str) and relative and all(
            part and part[0].isascii() and part[0].isalnum() and
            all(c.isascii() and (c.isalnum() or c in "._-") for c in part) for part in relative.split("/")
        ), "sequence asset", "expected a portable project-relative path")
        portable(relative, "sequence asset")
        return project_path(root, relative)

    tracks = [("-i", str(asset_path(path))) for path in audio]
    final_size = dimensions(manifest["target_resolution"])
    pass_size = dimensions(chunks[0]["sequences"][quality]["resolution"])
    if not mux_only:
        check_files(root, shot, manifest, None)
        node = node or shutil.which("node")
        require(node, "sequence", "install Node to evaluate JavaScript in the standalone smoke runner")
        renderer = RasterRenderer(root, shot, final_size, pass_size)
        previous = None
        if previous_path:
            source_path = asset_path(previous_path)
            verify_png(source_path, pass_size)
            with renderer.image.open(source_path) as source:
                previous = source.convert("RGBA")
        used_layers = {binding["layer_id"] for part in adapter.scene["geometry"].values()
                       for binding in part["textures"] if binding["prepared_eligible"]}
        # Snapshot validated inputs once. Chunk artifacts carry the evaluated state for workers.
        with TemporaryDirectory(prefix="lightek-shot-input-") as snapshot:
            shot_snapshot = Path(snapshot) / "shot-input.json"
            manifest_snapshot = Path(snapshot) / "chunks-input.json"
            atomic_json(shot_snapshot, shot)
            atomic_json(manifest_snapshot, manifest)
            for chunk in chunks:
                name = chunk["id"]
                sequence = chunk["sequences"][quality]
                directory = sequence["directory"]
                first, end = int(chunk["start_frame"]), int(chunk["end_frame_exclusive"])
                artifact = adapter.export(name, quality)
                frames = json.loads(run([node, str(HERE / "shot-frame-cli.mjs"), str(shot_snapshot),
                                         str(manifest_snapshot), str(root / artifact), quality, name,
                                         "previous" if previous is not None else "black"]))
                require([state["frame"] for state in frames] == list(range(first, end)), name, "incomplete evaluator output")
                state_path = f"{directory}/cad/evaluated-frames.json"
                atomic_json(output_path(root, state_path), {"continuity_hash": chunk["continuity_hash"],
                            "scene_hash": adapter.scene_hash, "frames": frames})
                for state in frames:
                    frame = state["frame"]
                    filename = sequence["filename_pattern"] % frame

                    def write_pass(layer_id, image):
                        output_png(root, f"{directory}/raster/layers/{layer_id}", filename, image, compression=png_compression)

                    renderer.render(frame, state["filters"], used_layers, write_pass, state["layers"])
                # Only this run's Blender or peer outputs can satisfy verification.
                for frame in range(first, end):
                    filename = sequence["filename_pattern"] % frame
                    output_path(root, f"{directory}/{filename}").unlink(missing_ok=True)
                adapter.execute(name, action="render", quality=quality, blender=blender,
                                discover=discover, frame_states=state_path, render_threads=render_threads)
                for path, state in zip(frame_paths(root, sequence, first, end), frames):
                    verify_png(path, pass_size)
                    image = finish_frame(path, state, previous, quality)
                    output_png(root, directory, path.name, image, compression=png_compression)

    def ordered_frames():
        for chunk in chunks:
            yield from frame_paths(root, chunk["sequences"][quality],
                                   int(chunk["start_frame"]), int(chunk["end_frame_exclusive"]))

    if png_only:
        for path in ordered_frames():
            verify_png(path, pass_size)
        return None
    ffmpeg = ffmpeg or shutil.which("ffmpeg")
    require(ffmpeg, "sequence", "install FFmpeg for H.264/AAC encoding")
    relative = manifest["mux"]["output"]
    if quality != manifest["mux"]["quality"]:
        relative = relative[:-4] + f"-{quality}.mp4"
    target = output_path(root, relative)
    encoding_frames(ordered_frames(), target, ffmpeg, run, int(shot["fps"]), audio=tracks,
                    size=pass_size, audio_offset=Fraction(int(shot["timeline_start_frame"]), int(shot["fps"])))
    return target


def main():
    if sys.argv[1:] == ["--university-smoke"]:
        try:
            from lightek_intelligence.university.smoke import main as university_smoke
        except ImportError:
            print("University smoke failed: The Studio Intelligence engine is missing.", file=sys.stderr)
            return 1
        return university_smoke()
    parser = argparse.ArgumentParser(description=__doc__, epilog="Run --university-smoke by itself for the offline lab check.")
    parser.add_argument("--project-root", required=True, type=Path)
    parser.add_argument("--shot", required=True, type=Path)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--quality", choices=("draft", "final"))
    parser.add_argument("--audio", action="append", default=[], help="project-relative audio on the project timeline")
    parser.add_argument("--previous-frame", help="project-relative PNG for a crossfade")
    parser.add_argument("--blender", help="local Blender executable")
    parser.add_argument("--ffmpeg", help="local FFmpeg executable")
    parser.add_argument("--node", help="local Node executable")
    parser.add_argument("--workflow-store", type=Path, help="local trusted Lightek Intelligence store")
    parser.add_argument("--peer-provider", help="trusted installed module:function implementing discover(index_id)")
    stage = parser.add_mutually_exclusive_group()
    stage.add_argument("--png-only", action="store_true")
    stage.add_argument("--mux-only", action="store_true")
    args = parser.parse_args()
    try:
        discover = None
        if args.peer_provider:
            module, method = args.peer_provider.split(":", 1)
            discover = getattr(importlib.import_module(module), method)
        if args.workflow_store:
            from lightek_intelligence import trusted_config
            from lightek_intelligence.activity import render_lease
        with render_lease(args.workflow_store) if args.workflow_store else nullcontext():
            config = trusted_config(args.workflow_store) if args.workflow_store else {}
            path = execute(args.project_root, args.shot, args.manifest, quality=args.quality, audio=args.audio,
                           blender=args.blender, ffmpeg=args.ffmpeg, node=args.node,
                           previous_path=args.previous_frame, discover=discover, mux_only=args.mux_only,
                           png_only=args.png_only, **config)
        print(path or "Verified PNG sequence")
    except (ValueError, OSError, RuntimeError, ImportError, AttributeError, sqlite3.Error, subprocess.SubprocessError) as exc:
        print(f"PNG sequence: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
