"""Trusted script executed inside an isolated headless Blender process."""

import argparse
from pathlib import Path
import sys
import time
from tempfile import TemporaryDirectory

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_bridge import (JOB, RESULT_NAME, manifest_job, output_contract, project_file,
                            read_contract, response, verify_outputs)
from blender_bridge_actions import (ActionFailure, assemble_sign, camera_metrics, extract_photo,
                                     isolate_lookdev, retarget, save_scene, subject_bounds)
from blender_bridge_detector import PACKAGE, addon_metadata, supports_version
from cad_worker import atomic_json
from validate_shot_pipeline import continuity_hash

PRESETS = {"wide_24": (24, 5.6), "standard_35": (35, 4.0), "portrait_85": (85, 2.8)}


def configure(scene, job):
    state = job["continuity_state"]
    target = state["active_camera_id"]
    selected = [camera for camera in scene.objects if camera.type == "CAMERA"
                and (camera.name == target or camera.get("lightek_anchor_id") == target)]
    assert len(selected) == 1, "Bridge requires a unique continuity camera"
    scene.camera = selected[0]
    for key, value in (("lightek_continuity_hash", continuity_hash(state)),
                       ("lightek_character_bible_ref", job["character_bible_ref"])):
        if scene.get(key, value) != value:
            raise ValueError("Conflicting Studio scene metadata")
        scene[key] = value
    optics = PRESETS.get(job["camera_preset"])
    if optics:
        scene.camera.data.lens, scene.camera.data.dof.aperture_fstop = optics
    bounds = job["frame_range"]
    scene.frame_start, scene.frame_end = int(bounds["start"]), int(bounds["end"]) - 1


def strip_png_metadata(path):
    """Remove timestamps and textual Blender metadata while keeping pixels and color profiles."""
    source = path.read_bytes()
    clean = bytearray(source[:8])
    offset = 8
    while offset < len(source):
        length = int.from_bytes(source[offset:offset + 4], "big")
        end = offset + length + 12
        if source[offset + 4:offset + 8] not in (b"tEXt", b"zTXt", b"iTXt", b"tIME", b"eXIf"):
            clean.extend(source[offset:end])
        offset = end
    path.write_bytes(clean)


def render_pngs(scene, output, preset):
    render = scene.render
    render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4 if preset == "draft" else 32
    scene.cycles.seed = 0
    scene.cycles.use_animated_seed = False
    scene.cycles.use_denoising = False
    render.threads_mode = "FIXED"
    render.threads = 2
    render.resolution_percentage = 50 if preset == "draft" else 100
    render.image_settings.file_format = "PNG"
    render.image_settings.color_depth = "8"
    render.image_settings.color_mode = "RGBA"
    frames = 0
    for index in range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(index)
        path = output / f"frame-{index:06d}.png"
        render.filepath = str(path)
        if bpy.ops.render.render(write_still=True) != {"FINISHED"}:
            raise RuntimeError("Frame render failed")
        strip_png_metadata(path)
        frames += 1
    return frames


def bake_lookdev(scene, output, job):
    target = job["character_bible_ref"]
    matches = [obj for obj in scene.objects if obj.type == "MESH"
               and obj.get("lightek_character_bible_ref") == target]
    if len(matches) != 1 or not matches[0].data.uv_layers or not matches[0].material_slots:
        raise ValueError("Look-dev bake needs one tagged, UV-mapped mesh with materials")
    mesh = matches[0]
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    size = 256 if job["preset_mode"] == "draft" else 1024
    image = bpy.data.images.new("Studio diffuse color", size, size, alpha=True)
    for slot in mesh.material_slots:
        material = slot.material
        if material is None or not material.use_nodes:
            raise ValueError("Look-dev bake requires node materials")
        nodes = material.node_tree.nodes
        texture = nodes.new("ShaderNodeTexImage")
        texture.image = image
        nodes.active = texture
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4 if job["preset_mode"] == "draft" else 32
    scene.cycles.seed = 0
    scene.cycles.use_animated_seed = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.frame_set(scene.frame_start)
    if bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, margin=4, use_clear=True) != {"FINISHED"}:
        raise RuntimeError("Diffuse color bake failed")
    path = output / "lookdev.png"
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    strip_png_metadata(path)
    return subject_bounds(scene, mesh)


def render_preview(scene, output, preset):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    with TemporaryDirectory(prefix="preview-", dir=output.parent) as folder:
        scene.lightek.preview_dir = folder
        scene.lightek.preview_scale = "50" if preset == "draft" else "100"
        scene.lightek.preview_seconds = max(1, min(2, round((scene.frame_end - scene.frame_start + 1) /
                                                           max(1, scene.render.fps))))
        scene.frame_set(scene.frame_start)
        if not bpy.ops.lightek.render_preview.poll() or bpy.ops.lightek.render_preview() != {"FINISHED"}:
            raise RuntimeError("Add-on preview failed")
        movie, = Path(folder).glob("preview-*/*.mp4")
        movie.replace(output / "preview.mp4")


ACTION_ERRORS = {
    "apply_camera_preset": "invalid_scene",
    "assemble_sign_recipe": "invalid_sign",
    "bake_lookdev_pass": "invalid_lookdev",
    "extract_photo_layers": "invalid_photo",
    "mesh_retarget_pass": "invalid_rig",
    "render_addon_preview": "worker_failed",
    "render_chunk": "worker_failed",
}


def execute(root, job, addon, output):
    started = time.monotonic()
    action = job["action"]

    def elapsed():
        return min(round((time.monotonic() - started) * 1000), 86400000)

    try:
        metadata = addon_metadata(addon)
        if metadata is None:
            raise ActionFailure("addon_missing")
        minimum, _ = metadata
        if not supports_version(bpy.app.version, minimum):
            raise ActionFailure("incompatible_version")
        if bpy.ops.wm.open_mainfile(filepath=str(project_file(root, job["scene_path"])),
                                    use_scripts=False) != {"FINISHED"}:
            raise ActionFailure("invalid_scene")
        sys.path.insert(0, str(addon.parent))
        module = __import__(PACKAGE)
        if Path(module.__file__).resolve() != (addon / "__init__.py").resolve():
            raise ActionFailure("addon_missing")
        module.register()
        scene = bpy.context.scene
        configure(scene, job)
        scene.frame_set(scene.frame_start)
    except ActionFailure as exc:
        return response(job, "failed", elapsed(), str(exc))
    except Exception:
        return response(job, "failed", elapsed(), "invalid_scene")

    try:
        metrics = camera_metrics(scene, job)
        if action == "apply_camera_preset":
            save_scene(output / "camera-preset.blend")
        elif action == "bake_lookdev_pass":
            mode = job.get("action_options", {}).get("lookdev_pass", "diffuse")
            if mode == "diffuse":
                metrics.update(bake_lookdev(scene, output, job))
            else:
                metrics.update(isolate_lookdev(scene, job, mode))
        elif action == "render_addon_preview":
            render_preview(scene, output, job["preset_mode"])
        elif action == "mesh_retarget_pass":
            metrics.update(retarget(scene, job, output))
        elif action == "extract_photo_layers":
            metrics.update(extract_photo(scene, job, root, output, strip_png_metadata))
        elif action == "assemble_sign_recipe":
            metrics.update(assemble_sign(scene, job, output))
        elif action == "render_chunk":
            subjects = [obj for obj in scene.objects if obj.type == "MESH"
                        and obj.get("lightek_character_bible_ref") == job["character_bible_ref"]]
            if len(subjects) == 1:
                metrics.update(subject_bounds(scene, subjects[0]))
        frames = 0
        if output_contract(job)[0]:
            render_started = time.monotonic()
            frames = render_pngs(scene, output, job["preset_mode"])
            metrics["render_ms"] = min(round((time.monotonic() - render_started) * 1000), 86400000)
        return response(job, "completed", elapsed(), registered=True, frames=frames, measurements=metrics)
    except ActionFailure as exc:
        return response(job, "failed", elapsed(), str(exc))
    except Exception:
        return response(job, "failed", elapsed(), ACTION_ERRORS[action])


def main():
    root, manifest, addon, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
    job = read_contract(manifest, JOB)
    result = execute(root, job, addon, output)
    atomic_json(output / RESULT_NAME, result)
    if result["exit_code"]:
        raise SystemExit(result["exit_code"])


def direct_entry(args, default_addon):
    parser = argparse.ArgumentParser(prog="lightek-headless")
    parser.add_argument("--lightek-job", required=True)
    parser.add_argument("--project-root", type=Path, default=Path.cwd())
    parser.add_argument("--addon", type=Path, default=default_addon)
    options = parser.parse_args(args)
    root = options.project_root.resolve()
    try:
        job = manifest_job(root, options.lightek_job)
        destination = project_file(root, job["output_dir"])
        if destination.exists():
            return 1
        destination.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(prefix=".lightek-add-on-", dir=destination.parent) as temp:
            staging = Path(temp)
            output = staging / "output"
            output.mkdir()
            addon = options.addon if options.addon.is_absolute() else root / options.addon
            result = execute(root, job, addon.resolve(), output)
            atomic_json(output / RESULT_NAME, result)
            if not result["exit_code"]:
                try:
                    verify_outputs(output, job, result)
                except (OSError, ValueError):
                    result = response(job, "failed", result["elapsed_ms"], "invalid_artifacts")
            if result["exit_code"]:
                # Publish only the receipt when an operation leaves incomplete outputs.
                output = staging / "failure"
                output.mkdir()
                atomic_json(output / RESULT_NAME, result)
            project_file(root, job["output_dir"])
            if destination.exists():
                return 1
            output.rename(destination)
            return result["exit_code"]
    except (OSError, ValueError):
        return 1


if __name__ == "__main__":
    main()
