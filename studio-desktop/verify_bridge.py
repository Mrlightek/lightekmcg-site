"""Verify the Nerd Gang waiting-room bridge and grade optional Intel Mac acceptance evidence."""

import argparse
import json
import math
import platform
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory

from blender_bridge import RESULT_NAME, run_job, validate_result
from blender_bridge_detector import detect, runtime_environment
from blender_setup import BlenderSetup
from cad_scene import resolve_scene
from cad_worker import atomic_json
from lightek_intelligence.bridge_telemetry import PRESETS, findings, ingest, lab_record, outcomes, reset
from lightek_intelligence.policy import content_id
from lightek_intelligence.store import WorkflowStore, default_workflow_path
from png_sequence import encoding_frames, verify_png
from raster_worker import RasterRenderer, output_png, resolve_properties
from sequence_worker import finish_frame
from studio_benchmark import prepare
from validate_shot_pipeline import load, require

ROOT = Path(__file__).resolve().parent
FIXTURE = ROOT / "schemas" / "fixtures"


def run(command, timeout=120):
    proc = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          env=runtime_environment(), timeout=timeout, check=False)
    require(proc.returncode == 0, "verification", "a local verification process failed")
    return proc.stdout


def media(path, ffprobe, expected=None):
    source = json.loads(run([ffprobe, "-v", "error", "-count_frames", "-show_streams", "-of", "json", str(path)]))
    streams = {stream["codec_type"]: stream for stream in source["streams"]}
    video, audio = streams.get("video", {}), streams.get("audio", {})
    try:
        frames = int(video["nb_read_frames"])
        duration = float(video["duration"])
        return (frames > 0 and duration > 0 and (expected is None or frames == expected)
                and video["codec_name"] == "h264" and audio["codec_name"] == "aac"
                and abs(duration - float(audio["duration"])) <= 1 / 24 + .002)
    except (KeyError, TypeError, ValueError):
        return False


def receipt_metrics(receipt, job, expected):
    validate_result(receipt, job)
    measures = receipt["sme_metrics"].get("measurements", {})
    if receipt["status"] != "completed" or not {
        "camera_error_mm", "camera_aim_error_mdeg", "camera_focal_um", "camera_frame_ppm"
    } <= measures.keys():
        return None
    return {"receipt_sha256": content_id(receipt), "mount_mm": measures["camera_error_mm"],
            "aim_mdeg": measures["camera_aim_error_mdeg"],
            "focal_delta_um": abs(expected["focal_um"] - measures["camera_focal_um"]),
            "framing_delta_ppm": max(abs(x - y) for x, y in zip(expected["frame_ppm"], measures["camera_frame_ppm"])),
            "frames": receipt["frames_rendered"]}


def intel_target():
    return sys.platform == "darwin" and platform.machine() == "x86_64" and platform.mac_ver()[0].split(".")[0] == "11"


def metal_report(path, mode):
    source = load(path)
    gpu = source.get("gpu")
    samples = source.get("samples")
    if (source.get("bridgeMode") != mode or type(gpu) is not str or not ("intel" in gpu.lower() and "iris" in gpu.lower())
            or type(samples) is not list or not 1 <= len(samples) <= 300 or source.get("frameCount") != len(samples)):
        return None
    # Consume per-frame measurements, not the reported aggregate or GPU name.
    raw = [sample.get("sampleMilliseconds") for sample in samples
           if type(sample) is dict and sample.get("gpu") == gpu and sample.get("continuous") is True]
    if not raw or any(type(x) not in (int, float) or not 0 < x <= 10000 for x in raw):
        return None
    values = sorted(math.ceil(x) for x in raw)
    return {"samples": len(values), "p95_ms": values[math.ceil(.95 * len(values)) - 1], "max_ms": values[-1]}


def roundtrip(folder, mode, probe, ffmpeg):
    try:
        saved, reopened = (load(folder / name) for name in ("edited.ltkstudio", "reopened.ltkstudio"))
        project = saved
        marker = f"Signed Bridge QA {mode}"
        take = any(line.get("active") and any(t["id"] == line["active"] and t.get("audio")
                   for t in line.get("takes", [])) for line in project["lines"])
        return (saved == reopened and project["format"] == "lightek.studio" and project["show"] == "Nerd Gang"
                and project["title"] == marker and len(project["shots"]) >= 3
                and project["shots"][0]["focal"] == 24
                and {"nevaeh", "havic"} <= {actor["id"] for actor in project["actors"]}
                and take and (folder / "playback-confirmed.txt").read_text().strip() == mode
                and media(folder / "timeline.mp4", probe)
                and any(run([ffmpeg, "-v", "error", "-i", str(folder / "timeline.mp4"),
                             "-vn", "-t", "60", "-f", "s16le", "-"])))
    except (ValueError, OSError, KeyError, TypeError, AttributeError):
        return False


def finish_png(root, shot, js, paths, quality, ffmpeg, ffprobe):
    pass_size = verify_png(paths[0])
    raster = RasterRenderer(root, shot, (360, 640), pass_size)
    blur = next(spec for spec in shot["gimp"]["filters"] if spec["id"] == "background-blur")
    outputs, changed = [], False
    require(len(paths) == len(js["frames"]), "verification", "PNG and JS frame counts differ")
    for index, (path, state) in enumerate(zip(paths, js["frames"])):
        verify_png(path, pass_size)
        image = finish_frame(path, state, None, quality)
        props = resolve_properties(blur, state["filters"][blur["id"]])
        filtered = raster.gaussian_blur(image, props, None)
        changed |= image.tobytes() != filtered.tobytes()
        name = f"frame-{index:06d}.png"
        output_png(root, "finished", name, filtered)
        outputs.append(root / "finished" / name)
    target = root / "verification-bridge.mp4"
    count = encoding_frames(outputs, target, ffmpeg, run, int(shot["fps"]), audio=[("-i", str(root / "mix.wav"))],
                            size=pass_size)
    pcm = run([ffmpeg, "-v", "error", "-i", str(target), "-vn", "-f", "s16le", "-"])
    return {"frames": count, "filter_applied": changed,
            "av_match": media(target, ffprobe, count) and any(pcm)}


def verify(root, binary, addon, quality, ffmpeg, ffprobe, evidence):
    readiness = detect(root, binary, addon)
    if readiness.state == "ready":
        binary, addon = str(readiness.binary), str(readiness.addon)
    result = {"version": 1, "readiness": readiness.state, "preset_mode": quality,
              "cameras": {}, "png": None, "roundtrip": {}, "metal": {}, "intel_big_sur": intel_target()}
    if evidence:
        for mode in ("bridge", "standalone"):
            folder = evidence / mode
            result["roundtrip"][mode] = roundtrip(folder, mode, ffprobe, ffmpeg)
            if result["intel_big_sur"]:
                try:
                    capture = metal_report(folder / "metal.json", mode)
                    if capture:
                        result["metal"][mode] = capture
                except (OSError, ValueError, TypeError, AttributeError):
                    pass
    if readiness.state != "ready":
        return result
    shot, _ = prepare(root)
    (root / "samples").mkdir()
    atomic_json(root / "scene.json", resolve_scene(shot))
    js = json.loads(run(["node", str(ROOT / "bridge_qa_js.mjs"), str(root / "shot.json"), str(root / "scene.json")]))
    atomic_json(root / "camera.json", js["camera"])
    atomic_json(root / "camera-reference.json", js["projections"])
    (root / "requests").mkdir()
    run([binary, "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
         "--python", str(ROOT / "bridge_qa_scene.py"), "--", str(root)])
    for preset in PRESETS:
        request = load(FIXTURE / "blender-bridge-headless-job.json")
        request.update(job_id=preset.replace("_", "-"), scene_path="stage.blend", camera_preset=preset,
                       preset_mode=quality, frame_range={"start": 1, "end": shot["frame_count"] + 1},
                       output_dir=f"samples/{preset}", continuity_state=shot["continuity"])
        request["action_options"]["camera_frame_anchor_id"] = "room"
        job_path = f"requests/{preset}.json"
        atomic_json(root / job_path, request)
        reply = run_job(root, job_path, binary, addon, timeout=180)
        destination = root / request["output_dir"]
        if reply["status"] != "completed":
            if "camera_anchor_mismatch" in reply["warnings"]:
                result["readiness"] = "camera_anchor_mismatch"
            elif result["readiness"] == "ready":
                result["readiness"] = "bridge_failed"
            continue
        receipt = load(destination / RESULT_NAME)
        row = receipt_metrics(receipt, request, js["projections"][preset])
        if row:
            result["cameras"][preset] = row
        if preset == "standard_35":
            paths = sorted(destination.glob("frame-*.png"))
            result["png"] = finish_png(root, shot, js, paths, quality, ffmpeg, ffprobe)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="new folder for the report and verified artifacts")
    parser.add_argument("--evidence", type=Path, help="on-device evidence folder documented in BLENDER-BRIDGE.md")
    parser.add_argument("--blender")
    parser.add_argument("--addon")
    parser.add_argument("--quality", choices=("draft", "final"), default="draft")
    parser.add_argument("--workflow-store", type=Path, help="opt in to recording findings in the local Intelligence store")
    parser.add_argument("--learner", help="opaque 32-hex University learner reference or engine_li_001")
    parser.add_argument("--reset-branch")
    parser.add_argument("--snapshot")
    args = parser.parse_args(argv)
    if args.reset_branch:
        if not args.workflow_store or not args.snapshot:
            parser.error("reset requires --workflow-store and --snapshot")
        with WorkflowStore(args.workflow_store) as store:
            reset(store, args.reset_branch, args.snapshot)
        return 0
    if not args.output:
        parser.error("--output is required")
    root = args.output.resolve()
    try:
        setup = BlenderSetup(default_workflow_path().parent.parent / "Tools" / "Blender")
        linked_binary, linked_addon = setup.paths()
        binary, addon = args.blender or linked_binary, args.addon or linked_addon
        ffmpeg, probe = shutil.which("ffmpeg"), shutil.which("ffprobe")
        require(ffmpeg and probe and shutil.which("node"), "verification", "install Node, FFmpeg and ffprobe")
        require(not root.exists(), "verification", "choose a new output folder")
        with TemporaryDirectory(prefix="ltk-bridge-qa-", dir=root.parent) as pending:
            work = Path(pending) / "evidence"
            work.mkdir()
            data = verify(work, binary, addon, args.quality, ffmpeg, probe, args.evidence)
            branches = []
            if args.workflow_store:
                with WorkflowStore(args.workflow_store) as store:
                    branches = ingest(store, data)
            atomic_json(work / "acceptance.json", {"telemetry": data, "checks": outcomes(data),
                                                   "findings": findings(data), "workflow_branches": branches})
            if args.learner:
                atomic_json(work / "lab-record.json", lab_record(data, args.learner, branches))
            work.rename(root)
        print(json.dumps(outcomes(data), sort_keys=True))
        return 0 if all(outcomes(data).values()) else 2
    except (OSError, ValueError, TypeError, KeyError, sqlite3.Error, subprocess.TimeoutExpired):
        print("Bridge verification could not evaluate the local inputs or finish a worker operation.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
