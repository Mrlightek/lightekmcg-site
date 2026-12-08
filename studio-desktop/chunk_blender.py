"""Render a storyboard chunk with UV proxies and sparse animation."""
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chunk_blender_fx import apply_effects
from chunk_physics import bake_physics, physics_in_chunk
from chunk_quality import output_size, quality_for
from chunk_proxy import animate_camera, animate_proxy, animate_visemes, build_proxy


def look_at(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def area(name, location, watts, color, size):
    data = bpy.data.lights.new(name, "AREA")
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    data.energy, data.color, data.shape, data.size = watts, color, "DISK", size
    obj.location = location
    look_at(obj, (0, 0, 1.2))


def color(token, fallback):
    if not isinstance(token, str) or len(token) != 7 or not token.startswith("#"):
        return fallback
    try:
        return tuple((int(token[i:i+2], 16) / 255) ** 2.2 for i in (1, 3, 5))
    except ValueError:
        return fallback


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    job = json.loads(Path(args[0]).read_text())
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    quality = quality_for(job)
    if job.get("engine") == "cycles":
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = quality.cycles_samples
        # An available Cycles CPU engine does not guarantee an available denoiser.
        scene.cycles.use_denoising = False
    else:
        try:
            scene.render.engine = "BLENDER_EEVEE_NEXT"
        except (TypeError, ValueError):
            scene.render.engine = "BLENDER_EEVEE"
        settings = getattr(scene, "eevee", None)
        if settings:
            for key, value in (("taa_render_samples", quality.eevee_samples),
                               ("use_volumetric_shadows", quality.full_effects),
                               ("use_gtao", quality.full_effects), ("use_ssr", quality.full_effects),
                               ("shadow_ray_count", 2 if quality.full_effects else 1),
                               ("shadow_step_count", 6 if quality.full_effects else 2)):
                if hasattr(settings, key):
                    setattr(settings, key, value)
    scene.render.resolution_x, scene.render.resolution_y = output_size(job)
    scene.render.resolution_percentage = 100
    scene.render.threads_mode, scene.render.threads = "FIXED", job.get("renderThreads", 2)
    scene.render.fps = 24
    offset = job.get("startOffset", 0)
    scene.frame_start = round(offset*24)+1
    scene.frame_end = scene.frame_start + job["endFrame"] - job["startFrame"] - 1
    scene.render.filepath = job["frames"]
    scene.render.image_settings.file_format = "PNG"
    compression = job.get("pngCompression", 3)
    if compression != 3:
        scene.render.image_settings.compression = max(0, 15 + (compression - 3) * 10)
    scene.view_settings.view_transform = "Standard"

    style = job["style"]
    lighting = job.get("lighting") or {}
    spoof = job.get("stylePreset") == "spoof"
    stage = job.get("stage") or {}
    floor_tone = (*color(stage.get("floor"), (.14, .10, .20) if spoof else (.12, .135, .16)), 1)
    bpy.ops.mesh.primitive_plane_add(size=200)
    floor = bpy.context.object
    floor.name = "Stage floor"
    surface = bpy.data.materials.new("Stage matte")
    surface.use_nodes = True
    surface.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = floor_tone
    floor.data.materials.append(surface)
    scene.world.color = color(stage.get("sky"), (.11, .11, .11))
    warmth = 1.0 if spoof else .9
    exposure = lighting.get("exposure", 0)
    scene.view_settings.exposure = max(-4, min(4, exposure)) if type(exposure) in (int, float) else 0
    strength = max(.12, min(1.4, stage.get("light", 75) / 75))
    area("Key", (-3, -4, 5), 620 * strength, (1, warmth, .78), 5)
    area("Fill", (4, -3, 3), 290 * strength, (.72, .82, 1), 5)
    if style.get("lighting"):
        scene["Lightek lighting direction"] = style["lighting"]

    cast = job["cast"]
    meta = job["camera"]
    motion = job.get("motion") or {"total": scene.frame_end, "cast": [], "camera": []}
    files = Path(job["files"])
    proxies = []
    for i, entry in enumerate(cast):
        x = entry.get("x", (i+1)/(len(cast)+1))
        entry = {**entry, "motionX": x}
        obj, uv, base = build_proxy(entry, ((x-.5)*3.5, (entry.get("depth", 1)-1)*.8, .01),
                                    entry.get("height") or 2.04, meta, files, spoof)
        keys = motion["cast"][i]["keys"] if i < len(motion["cast"]) else []
        animate_proxy(obj, entry, keys)
        proxies.append(obj)
        if obj["Reference view"] == entry.get("visemeView", "close"):
            animate_visemes(uv, base, entry, job.get("voice") or {}, offset)
    if physics_in_chunk(job):
        bake_physics(job, scene, proxies)
    camera = bpy.data.objects.new("Storyboard Camera", bpy.data.cameras.new("Storyboard Camera"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    lens = max(8, min(600, meta["focal"]))
    camera.data.lens = lens
    target = next((entry for entry in cast if entry.get("actor") == meta["target"]), None) if meta["target"] != "both" else None
    x = (target.get("x", .5)-.5)*3.5 if target else 0
    if meta.get("directed"):
        x += max(-25, min(25, meta.get("frameX", 0))) * .035
    distance = lens / 11
    camera.location = (x, -distance, 1.48)
    look_at(camera, (x, 0, 1.12))
    native = meta.get("rig") or {}
    if native:
        az = math.radians(native.get("azimuth", 0))
        elevation = math.radians(native.get("elevation", 0))
        distance = native.get("distance", distance)
        target = Vector((native.get("targetX", x), native.get("targetZ", 0), native.get("targetY", 1.12)))
        camera.location = target + Vector((math.sin(az)*math.cos(elevation), -math.cos(az)*math.cos(elevation),
                                          math.sin(elevation))) * distance
        look_at(camera, target)
    if native.get("aperture") and quality.full_effects:
        camera.data.dof.use_dof = True
        camera.data.dof.focus_distance = native.get("focusNear", distance)
        camera.data.dof.aperture_fstop = max(.7, min(32, native["aperture"]))
    animate_camera(camera, meta, native, motion)
    apply_effects(scene, camera, job, distance, quality)
    scene["Lightek render quality"] = job.get("quality", "final")
    scene["Lightek chunk engine"] = scene.render.engine
    if len(args) == 3 and args[1] == "--inspect":
        bpy.ops.wm.save_as_mainfile(filepath=args[2])
        return
    scene["Lightek prompt"] = job["prompt"]
    bpy.app.handlers.render_post.append(lambda scene, *_: print(
        "LTK_PROGRESS " + str((scene.frame_current-scene.frame_start+1)/max(1, scene.frame_end-scene.frame_start+1)), flush=True))
    bpy.ops.render.render(animation=True)


main()
