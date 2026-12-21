"""Versioned local handoff between Studio and the headless Blender worker."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import time

from blender_bridge_detector import detect, runtime_environment
from cad_scene import resolve_anchors
from cad_worker import atomic_json, canonical_bytes
from lightek_intelligence.contract import SECRET
from png_verify import verify_png
from validate_shot_pipeline import COMMON, SCHEMAS, Invalid, continuity_hash, load, portable, require, structural
from worker_process import stop_process

JOB = "blender-bridge-job.v1.schema.json"
RESULT = "blender-bridge-result.v1.schema.json"
ACTION_ARTIFACTS = {
    "render_chunk": (),
    "apply_camera_preset": ("camera-preset.blend",),
    "render_addon_preview": ("preview.mp4",),
    "extract_photo_layers": ("photo-layer.png", "photo-mask.png"),
    "mesh_retarget_pass": ("retarget.blend",),
    "assemble_sign_recipe": ("sign-assembly.blend",),
    "bake_lookdev_pass": ("lookdev.png",),
}
RESULT_NAME = "bridge_result.json"
WORKER = Path(__file__).resolve().with_name("blender_bridge_worker.py")


def validate_contract(document, name):
    documents = {key: load(SCHEMAS / key) for key in (name, COMMON)}
    try:
        structural(document, documents[name], documents, "bridge")

        def scan(value):
            if type(value) is dict:
                return any(SECRET.search(key) or scan(item) for key, item in value.items())
            if type(value) is list:
                return any(scan(item) for item in value)
            return type(value) is str and SECRET.search(value)

        require(not scan(document), "bridge", "invalid value")
    except (Invalid, RecursionError, OverflowError, TypeError, ValueError):
        # Worker inputs and parsers can contain private values in exceptions.
        raise Invalid("Bridge JSON does not match the contract.") from None


def validate_manifest(job):
    validate_contract(job, JOB)
    for key in ("scene_path", "character_bible_ref", "output_dir"):
        try:
            portable(job[key], key)
        except Invalid:
            raise Invalid("Bridge paths must use portable relative names.") from None
    require(job["scene_path"].endswith(".blend"), "bridge", "expected a Blender scene")
    first, last = (int(job["frame_range"][key]) for key in ("start", "end"))
    require(0 < last - first <= 240, "bridge", "use a non-empty half-open range of at most 240 frames")
    require(job["action"] != "render_addon_preview" or last - first <= 48,
            "bridge", "add-on previews support up to 48 frames")
    options = job.get("action_options", {})
    per_action = {
        "mesh_retarget_pass": {"source_armature", "target_armature", "bone_map"},
        "extract_photo_layers": {"photo_path"},
        "assemble_sign_recipe": {"sign_anchor_id", "sign_recipe", "sign_label"},
    }
    required = per_action.get(job["action"], set())
    allowed = required | {"camera_anchor_id", "camera_target_anchor_id", "camera_frame_anchor_id"}
    if job["action"] == "bake_lookdev_pass":
        allowed |= {"lookdev_pass", "lookdev_subject"}
        require((options.get("lookdev_pass", "diffuse") != "diffuse") == ("lookdev_subject" in options),
                "bridge", "camera-space look development requires a named subject")
    require(required <= options.keys() <= allowed, "bridge", "invalid action options")
    require(not ({"camera_target_anchor_id", "camera_frame_anchor_id"} & options.keys()) or "camera_anchor_id" in options,
            "bridge", "camera aim lock requires a position anchor")
    if "photo_path" in options:
        portable(options["photo_path"], "bridge")
        require(options["photo_path"].lower().endswith(".png"), "bridge", "expected an RGBA PNG")
    if "bone_map" in options:
        for key in ("source", "target"):
            require(len({item[key] for item in options["bone_map"]}) == len(options["bone_map"]),
                    "bridge", "bone map must be one-to-one")
    try:
        anchors = resolve_anchors(job["continuity_state"]["anchors"])
        for key in ("camera_anchor_id", "camera_target_anchor_id", "camera_frame_anchor_id", "sign_anchor_id"):
            require(key not in options or options[key] in anchors, "bridge", "unknown action anchor")
    except Invalid:
        raise Invalid("Bridge continuity anchors are invalid.") from None
    return job


def project_file(root, relative):
    candidate = root / relative
    require(candidate.resolve() == candidate and root in candidate.parents,
            "bridge", "project paths must remain inside the root and cannot use links")
    return candidate


def manifest_job(root, manifest):
    common = load(SCHEMAS / COMMON)
    structural(manifest, common["$defs"]["path"], {COMMON: common}, "bridge")
    portable(manifest, "bridge")
    require(not SECRET.search(manifest), "bridge", "invalid manifest path")
    return read_contract(project_file(root, manifest), JOB)


def output_contract(job):
    action = job["action"]
    options = job.get("action_options", {})
    camera_pass = action == "bake_lookdev_pass" and options.get("lookdev_pass", "diffuse") != "diffuse"
    renders = camera_pass or action in {"render_chunk", "mesh_retarget_pass", "assemble_sign_recipe"}
    bounds = job["frame_range"]
    frames = {f"frame-{index:06d}.png" for index in range(int(bounds["start"]), int(bounds["end"]))} if renders else set()
    return frames, set() if camera_pass else set(ACTION_ARTIFACTS[action])


def metric_fields(job, registered):
    frames, _ = output_contract(job)
    return {"manifest_sha256": hashlib.sha256(canonical_bytes(job)).hexdigest(),
            "continuity_hash": continuity_hash(job["continuity_state"]),
            "expected_frames": len(frames),
            "addon_registered": "yes" if registered else "no"}


def response(job, status, elapsed_ms, warning=None, registered=False, frames=0, measurements=None):
    metrics = metric_fields(job, registered)
    if measurements:
        metrics["measurements"] = measurements
    return {"schema_version": "1.0", "job_id": job["job_id"], "status": status,
            "exit_code": {"completed": 0, "fallback": 2, "failed": 1}[status], "frames_rendered": frames,
            "elapsed_ms": elapsed_ms, "warnings": [warning] if warning else [],
            "sme_metrics": metrics}


def validate_result(result, job):
    validate_contract(result, RESULT)
    status = result["status"]
    complete = status == "completed"
    measurements = result["sme_metrics"].get("measurements")
    require(result == response(job, status, result["elapsed_ms"],
                              result["warnings"][0] if result["warnings"] else None,
                              complete, metric_fields(job, complete)["expected_frames"] if complete else 0,
                              measurements if complete else None)
            and (not result["warnings"]) == complete
            and (status != "fallback" or result["warnings"][0] in ("blender_missing", "addon_missing", "incompatible_version")),
            "bridge", "result does not match the job and status")
    return result


def read_contract(path, schema):
    try:
        doc = load(path)
    except (OSError, ValueError, RecursionError):
        raise Invalid("Could not read bridge JSON.") from None
    return validate_manifest(doc) if schema == JOB else doc


def verify_outputs(folder, job, payload):
    require(validate_result(payload, job)["status"] == "completed", "bridge", "worker did not complete")
    frames, artifacts = output_contract(job)
    require({path.name for path in folder.iterdir()} == frames | artifacts | {RESULT_NAME},
            "bridge", "worker artifact inventory does not match")
    size = None
    for name in sorted(frames):
        size = verify_png(project_file(folder, name), size)
    for name in artifacts:
        path = project_file(folder, name)
        require(path.is_file() and path.stat().st_size > 0, "bridge", "worker artifact is missing")
        if path.suffix == ".png":
            verify_png(path)


def run_job(root, manifest, blender=None, addon=None, timeout=1800):
    root = Path(root).resolve()
    require(root.is_dir(), "bridge", "project root is missing")
    job = manifest_job(root, manifest)
    started = time.monotonic()

    def failed(status, warning):
        return response(job, status, min(round((time.monotonic() - started) * 1000), 86400000), warning)

    scene = project_file(root, job["scene_path"])
    output = project_file(root, job["output_dir"])
    require(scene.is_file() and not output.exists(), "bridge", "scene must exist and output directory must be new")
    readiness = detect(root, blender, addon)
    if readiness.state != "ready":
        return failed("fallback", readiness.state)

    with TemporaryDirectory(prefix=".lightek-blender-", dir=root) as folder:
        scratch = Path(folder)
        worker_output = scratch / "output"
        worker_output.mkdir()
        manifest_path = scratch / "job.json"
        atomic_json(manifest_path, job)
        env = runtime_environment()
        env.update(HOME=str(scratch), USERPROFILE=str(scratch), XDG_CONFIG_HOME=str(scratch / "config"),
                   BLENDER_USER_CONFIG=str(scratch / "blender-config"))
        command = [str(readiness.binary), "--background", "--factory-startup", "--disable-autoexec", "--threads", "2",
                   "--python-exit-code", "1", "--python", str(WORKER), "--", str(root), str(manifest_path),
                   str(readiness.addon), str(worker_output)]
        try:
            with subprocess.Popen(command, cwd=scratch, env=env, stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL, start_new_session=sys.platform != "win32") as process:
                try:
                    code = process.wait(timeout=timeout)
                except subprocess.TimeoutExpired:
                    stop_process(process)
                    return failed("failed", "worker_timeout")
        except OSError:
            return failed("failed", "worker_failed")
        try:
            payload = read_contract(project_file(worker_output, RESULT_NAME), RESULT)
            if code != 0:
                if validate_result(payload, job)["status"] == "failed" and code == payload["exit_code"]:
                    return payload
                return failed("failed", "worker_failed")
            verify_outputs(worker_output, job, payload)
        except (OSError, ValueError, KeyError, TypeError):
            return failed("failed", "worker_failed" if code else "invalid_worker_result")
        atomic_json(worker_output / "result.json", payload)
        output.parent.mkdir(parents=True, exist_ok=True)
        require(not output.exists(), "bridge", "output directory already exists")
        project_file(root, job["output_dir"])
        worker_output.rename(output)
        return payload


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    choices = parser.add_subparsers(dest="command", required=True)
    for command in ("detect", "run"):
        child = choices.add_parser(command)
        child.add_argument("--project-root", type=Path, default=Path.cwd())
        child.add_argument("--blender")
        child.add_argument("--addon")
        if command == "run":
            child.add_argument("manifest", help="portable project-relative job JSON")
    args = parser.parse_args(argv)
    try:
        if args.command == "detect":
            result = detect(args.project_root.resolve(), args.blender, args.addon).public()
        else:
            result = run_job(args.project_root, args.manifest, args.blender, args.addon)
    except (ValueError, OSError, RecursionError):
        print("Studio Blender bridge: invalid input or local filesystem operation failed.", file=sys.stderr)
        return 1
    print(json.dumps(result, sort_keys=True))
    return result.get("exit_code", 0)


if __name__ == "__main__":
    sys.exit(main())
