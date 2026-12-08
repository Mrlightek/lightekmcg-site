"""Build a reference-card shot in a clean Blender scene and render its PNG frames."""
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def look_at(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def panel(name, image_path, position, height):
    image = bpy.data.images.load(str(image_path), check_existing=True)
    aspect = image.size[0] / max(1, image.size[1])
    width = height * aspect
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(-width/2, 0, 0), (width/2, 0, 0), (width/2, 0, height), (-width/2, 0, height)],
                     [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new()
    for i, coord in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = coord
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    material = bpy.data.materials.new(name + " reference")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    emission = nodes.new("ShaderNodeEmission")
    links.new(texture.outputs["Color"], emission.inputs[0])
    mix = nodes.new("ShaderNodeMixShader")
    links.new(texture.outputs["Alpha"], mix.inputs[0])
    links.new(nodes.new("ShaderNodeBsdfTransparent").outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes.get("Material Output").inputs["Surface"])
    obj.data.materials.append(material)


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
    job = json.loads(Path(sys.argv[sys.argv.index("--") + 1]).read_text())
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = job["width"], job["height"]
    scene.render.resolution_percentage = 100
    scene.render.threads_mode, scene.render.threads = "FIXED", 2
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 1, job["endFrame"] - job["startFrame"]
    scene.render.filepath = job["frames"]
    scene.render.image_settings.file_format = "PNG"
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
    for i, entry in enumerate(cast):
        if entry.get("image"):
            x = entry.get("x", (i+1)/(len(cast)+1))
            panel(entry["name"][:64], Path(job["files"]) / entry["image"],
                  ((x-.5)*3.5, (entry.get("depth", 1)-1)*.8, .01), entry.get("height") or 2.04)
    camera = bpy.data.objects.new("Storyboard Camera", bpy.data.cameras.new("Storyboard Camera"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    meta = job["camera"]
    lens = max(16, min(135, meta["focal"]))
    camera.data.lens = lens
    target = next((entry for entry in cast if entry.get("actor") == meta["target"]), None) if meta["target"] != "both" else None
    x = (target.get("x", .5)-.5)*3.5 if target else 0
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
    if native.get("aperture"):
        camera.data.dof.use_dof = True
        camera.data.dof.focus_distance = native.get("focusNear", distance)
        camera.data.dof.aperture_fstop = max(.7, min(32, native["aperture"]))
    move = meta.get("move")
    if move in ("push", "pull", "left", "right"):
        camera.keyframe_insert("location", frame=1)
        if native:
            camera.location += Vector((native.get("travelX", 0), native.get("travelZ", 0), native.get("travelY", 0)))
        elif move in ("push", "pull"):
            camera.location.y *= .92 if move == "push" else 1.08
        else:
            camera.location.x += -.24 if move == "left" else .24
        camera.keyframe_insert("location", frame=scene.frame_end)
    scene["Lightek prompt"] = job["prompt"]
    bpy.app.handlers.render_post.append(lambda scene, *_: print(
        "LTK_PROGRESS " + str(scene.frame_current/max(1, scene.frame_end)), flush=True))
    bpy.ops.render.render(animation=True)


main()
