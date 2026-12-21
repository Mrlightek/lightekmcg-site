"""Reproducible local Studio benchmark using synthetic media and real render engines."""

import hashlib
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import wave

from benchmark_process import BenchmarkInterrupted, measure
from lightek_intelligence.policy import SETTING_LIMITS, configuration, content_id
from lightek_intelligence.store import platform_id
from sequence_worker import execute
from validate_shot_pipeline import load

HERE = Path(__file__).resolve().parent
FRAMES = 8
SAMPLES = 3


def prepare(root):
    from PIL import Image, ImageDraw

    fixtures = HERE / "schemas" / "fixtures"
    shot = load(fixtures / "waiting-room.shot-pipeline.json")
    manifest = load(fixtures / "waiting-room.png-chunk-manifest.json")
    shot["timeline_start_frame"] = 0
    shot["frame_count"] = manifest["frame_count"] = FRAMES
    manifest["target_resolution"] = {"width": 360, "height": 640}
    manifest["chunks"] = manifest["chunks"][:1]
    manifest["chunks"][0]["end_frame_exclusive"] = FRAMES
    manifest["chunks"][0]["sequences"]["draft"]["resolution"] = {"width": 180, "height": 320}
    manifest["chunks"][0]["sequences"]["final"]["resolution"] = manifest["target_resolution"]
    manifest["routing"] = {"mode": "local", "local_fallback": ["local-mac", "local-win", "local-linux"]}
    manifest["mux"]["quality"] = "draft"
    shot["js"]["motion"][0]["keyframes"][1]["frame"] = FRAMES - 1
    shot["js"]["filter_injections"][0]["keyframes"][1]["frame"] = FRAMES - 1
    shot["js"]["beat_grid"]["triggers"] = []
    shot["js"]["fx"] = [{"id": "warm", "name": "grade_warm", "frame": 2, "frames": 3, "layer": "overlay"}]
    shot["js"]["physics"] = []
    shot["js"]["transition_in"]["frames"] = 2
    for i, asset in enumerate(shot["gimp"]["assets"]):
        path = root / asset["path"]
        path.parent.mkdir(exist_ok=True)
        if asset["role"] == "layer":
            image = Image.new("RGBA", (256, 256), (35 + 20 * i, 80, 175, 255))
            draw = ImageDraw.Draw(image)
            for n in range(16):
                pos = n * 16
                draw.line((0, pos, 255, 255-pos), fill=(105, 170-i*20, 220-n*8, 255), width=5)
        else:
            image = Image.new("L", (256, 256), 0)
            ImageDraw.Draw(image).ellipse((16, 16, 239, 239), fill=230)
        image.save(path)
    bible = root / shot["show"]["path"]
    bible.parent.mkdir()
    bible.write_text("{}", encoding="utf-8")
    (root / "shot.json").write_text(json.dumps(shot), encoding="utf-8")
    (root / "chunks.json").write_text(json.dumps(manifest), encoding="utf-8")
    with wave.open(str(root / "mix.wav"), "wb") as sound:
        sound.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
        sound.writeframes(b"".join(int(2800 * math.sin(math.tau * 440 * i / 48000)).to_bytes(
            2, "little", signed=True) for i in range(FRAMES * 2000)))
    return shot, manifest


def signature(root, shot, manifest, probe, tools):
    from PIL import Image

    chunk = manifest["chunks"][0]
    directory = root / chunk["sequences"]["draft"]["directory"]
    picture = hashlib.sha256()
    for index in range(FRAMES):
        with Image.open(directory / f"frame-{index:06d}.png") as frame:
            picture.update(frame.convert("RGBA").tobytes())
    cad = load(directory / "cad" / "scene.json")
    continuity = cad["continuity_hash"] == chunk["continuity_hash"] and cad["chunk"]["id"] == chunk["id"]
    output = root / manifest["mux"]["output"]
    meta = json.loads(subprocess.check_output([probe, "-v", "error", "-count_frames", "-show_streams",
                                               "-of", "json", str(output)], timeout=20))
    streams = {stream["codec_type"]: stream for stream in meta["streams"]}
    video, voice = streams["video"], streams["audio"]
    pcm = subprocess.check_output([tools["ffmpeg"], "-nostdin", "-v", "error", "-i", str(output),
                                   "-vn", "-f", "s16le", "-"], timeout=20)
    valid_av = (int(video["nb_read_frames"]) == FRAMES and video["codec_name"] == "h264"
                and voice["codec_name"] == "aac" and abs(float(voice["duration"]) - FRAMES / shot["fps"]) <= 1 / shot["fps"]
                and bool(pcm) and any(pcm))
    return picture.hexdigest(), hashlib.sha256(pcm).hexdigest(), valid_av, continuity


def candidate_for(config, field):
    lo, hi = SETTING_LIMITS[field]
    value = config[field]
    direction = -1 if field == "png_compression" or config[field] > 2 else 1
    if not lo <= value + direction <= hi:
        direction = -direction
    return {**config, field: value + direction}


def collect(config, field, engine_set, should_stop, progress, *, blender=None):
    configuration(config)
    tools = {name: shutil.which(name) for name in ("node", "ffmpeg", "ffprobe")}
    tools["blender"] = blender or shutil.which("blender")
    if not all(tools.values()):
        raise ValueError("Benchmarks need Node, Pillow, Blender, FFmpeg and FFprobe.")
    from PIL import __version__ as pillow_version

    def version(executable, flag):
        return hashlib.sha256(subprocess.check_output([executable, flag], stderr=subprocess.DEVNULL,
                                                      timeout=10)).hexdigest()

    toolset = {key: version(path, "-version" if key in ("ffmpeg", "ffprobe") else "--version")
               for key, path in tools.items()}
    reference = None
    groups = {}
    with TemporaryDirectory(prefix="lightek-benchmark-") as temporary:
        root = Path(temporary)
        shot, manifest = prepare(root)
        media = {item["id"]: hashlib.sha256((root / item["path"]).read_bytes()).hexdigest()
                 for item in shot["gimp"]["assets"]}
        media["audio"] = hashlib.sha256((root / "mix.wav").read_bytes()).hexdigest()
        workload = content_id({"shot": shot, "manifest": manifest, "tools": toolset, "media": media,
                               "pillow": pillow_version, "collector": 1})
        groups = {"baseline": {"config": config, "samples": []},
                  "candidate": {"config": candidate_for(config, field), "samples": []}}
        completed = 0
        for pair in range(SAMPLES + 1):  # Pair zero warms both paths and is excluded.
            order = ("baseline", "candidate") if pair % 2 == 0 else ("candidate", "baseline")
            for label in order:
                if should_stop():
                    raise BenchmarkInterrupted()
                progress(completed, 2 * (SAMPLES + 1))
                settings = groups[label]["config"]
                cmd = [sys.executable, str(HERE / "studio_benchmark.py"), str(root),
                       str(settings["render_threads"]), str(settings["png_compression"]),
                       tools["blender"], tools["ffmpeg"], tools["node"]]
                metrics = measure(cmd, root, should_stop)
                completed += 1
                if should_stop():
                    raise BenchmarkInterrupted()
                pixels, sound, av_ok, continuity = signature(root, shot, manifest, tools["ffprobe"], tools)
                if reference is None:
                    reference = pixels, sound
                if pair:
                    groups[label]["samples"].append({**metrics, "frames": FRAMES, "failed_frames": 0,
                                                    "pixel_match": reference[0] == pixels,
                                                    "av_match": av_ok and reference[1] == sound,
                                                    "continuity_match": continuity})
    return {"version": 1, "platform": platform_id(), "engine_set_sha256": engine_set,
            "workload_sha256": workload, **groups}


if __name__ == "__main__":
    folder, threads, compression, blender, ffmpeg, node = sys.argv[1:]
    root = Path(folder)
    execute(root, root / "shot.json", root / "chunks.json", blender=blender, ffmpeg=ffmpeg,
            node=node, render_threads=int(threads), png_compression=int(compression), audio=["mix.wav"])
