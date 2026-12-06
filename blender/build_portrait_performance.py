"""Run the verified Lightek add-on portrait engine on a Studio photo."""
import json
import math
import sys
from pathlib import Path
from zipfile import ZipFile

import bpy
from mathutils import Matrix, Vector


def extents(points):
    return tuple((min(point[i] for point in points), max(point[i] for point in points)) for i in range(3))


def mount_face(scene, face, surface, profile, path, alpha_bounds):
    names = profile["objects"]
    with bpy.data.libraries.load(str(path), link=False) as (source, target):
        if any(name not in source.objects for name in names):
            raise ValueError("The Cast body changed. Register its current rig and try again.")
        target.objects = list(names)
    objects = dict(zip(names, target.objects))
    binding = profile["head"]
    body = objects.get(binding["object"])
    bone = binding["bone"]
    if not body or body.type != "ARMATURE" or bone not in body.pose.bones:
        raise ValueError("The registered head bone is unavailable in this Cast body.")

    collection = bpy.data.collections.new("Mounted Cast body")
    scene.collection.children.link(collection)
    for obj in objects.values():
        collection.objects.link(obj)
    scene.frame_set(1)
    head_meshes = [obj for obj in objects.values() if obj.type == "MESH" and
                   obj.parent == body and obj.parent_type == "BONE" and obj.parent_bone == bone]
    visible_head = [obj for obj in head_meshes if not obj.hide_render]
    if not visible_head:
        raise ValueError("Use a Cast body with separate head meshes parented to its registered head bone.")
    body_inverse = body.matrix_world.inverted()
    head_points = [body_inverse @ obj.matrix_world @ Vector(point)
                   for obj in visible_head for point in obj.bound_box]
    (left, right), (front, _), (bottom, top) = extents(head_points)

    (x_min, x_max), _, (z_min, z_max) = extents([surface.matrix_world @ v.co for v in surface.data.vertices])
    u0, u1, v0, v1 = alpha_bounds
    x0, x1 = (x_min + u * (x_max - x_min) for u in (u0, u1))
    z0, z1 = (z_min + v * (z_max - z_min) for v in (v0, v1))
    scale = min((right - left) / (x1 - x0), (top - bottom) / (z1 - z0))
    if not math.isfinite(scale) or scale <= 0:
        raise ValueError("The target head has no usable width or height.")
    center_x = (left + right) / 2
    offset = (center_x - (x0 + x1) * scale / 2, front - .015, bottom - z0 * scale)
    # Blender's bone-parent matrix carries the pose while this world transform sets the initial fit.
    face.parent = body
    face.parent_type = "BONE"
    face.parent_bone = bone
    bpy.context.view_layer.update()
    face.matrix_world = body.matrix_world @ Matrix.Translation(offset) @ Matrix.Scale(scale, 4)
    for obj in head_meshes:
        obj.hide_render = True
        obj.hide_viewport = True
    face["lightek_face_body"] = profile["asset_id"]
    center = body.matrix_world @ Vector((center_x, front, bottom + (z1 - z0) * scale * .27))
    camera_offset = body.matrix_world.to_3x3() @ Vector((0, -5, 0))
    display_height = ((z1 - z0) * scale * (body.matrix_world.to_3x3() @ Vector((0, 0, 1))).length)
    return center, camera_offset, display_height, collection


def main():
    manifest, output, addon = map(Path, sys.argv[sys.argv.index("--") + 1:])
    sys.path.insert(0, str(Path(__file__).parent))
    import portrait_look

    if addon.is_file():
        with ZipFile(addon) as archive:
            archive.extractall(manifest.parent / "addon")  # Rails verifies the exact archive hash.
        addon = manifest.parent / "addon" / "lightek_blender_tools"
    sys.path.insert(0, str(addon.parent))
    from lightek_blender_tools import portrait_rig

    settings = json.loads(manifest.read_text())
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.name = settings["name"]
    scene.view_settings.view_transform = "Standard"
    scene.cursor.location = (0, 0, 0)
    image = bpy.data.images.load(str(manifest.parent / "layer_0.png"))
    image.pack()
    image.filepath = "//portrait.png"
    body = settings.get("face_body")
    toon = settings.get("portrait_toon")
    ink_width = toon["ink_width"] if toon else 0
    alpha_bounds = portrait_look.cutout_bounds(image) if body or ink_width else None
    rig = portrait_rig.make(bpy.context, image, settings["name"], settings["mouth_marks"], 2.0)
    surface = next(obj for obj in rig.children if obj.type == "MESH")
    width, height = image.size
    camera_data = bpy.data.cameras.new("Portrait camera")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 2.1 * max(1, width / height)
    camera = bpy.data.objects.new(camera_data.name, camera_data)
    scene.collection.objects.link(camera)
    bpy.context.view_layer.update()
    vertices = [surface.matrix_world @ vertex.co for vertex in surface.data.vertices]
    center_x = (min(vertex.x for vertex in vertices) + max(vertex.x for vertex in vertices)) / 2
    center_z = (min(vertex.z for vertex in vertices) + max(vertex.z for vertex in vertices)) / 2
    camera.location = (center_x, -5, center_z)
    camera.rotation_euler.x = 1.5707963268
    body_collection = None
    if body:
        center, offset, display_height, body_collection = mount_face(
            scene, rig, surface, body, manifest.parent / "body.blend", alpha_bounds)
        camera.location = center + offset
        camera.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
        camera_data.ortho_scale = 1.75 * display_height * max(1, width / height)
    scene.camera = camera
    scene.render.resolution_x = max(32, round(1000 * width / max(width, height)))
    scene.render.resolution_y = max(32, round(1000 * height / max(width, height)))
    scene.render.film_transparent = True

    # A short controls check, saved as editable keyframes with the working rig.
    control = next(obj for obj in rig.children if "Jaw Open" in obj)
    head = rig.pose.bones["head"]
    head.rotation_mode = "XYZ"
    preview_turn = -0.18 if body or toon else -0.05
    for frame, jaw, tilt in ((1, 0.0, 0.0), (12, 0.65, preview_turn), (24, 0.0, 0.0)):
        control["Jaw Open"] = jaw
        control.keyframe_insert(data_path='["Jaw Open"]', frame=frame)
        head.rotation_euler.y = tilt
        head.keyframe_insert(data_path="rotation_euler", frame=frame)
    scene.frame_start = 1
    scene.frame_end = 24
    if "speech" in settings:
        speech = settings["speech"]
        control.animation_data_clear()
        control["Jaw Open"] = 0.0
        control["Mouth Shape"] = 0
        control.keyframe_insert(data_path='["Mouth Shape"]', frame=1)
        shapes = "XABCDEFGH"
        for cue in speech["cues"]:
            frame = 13 + round(cue["start"] * 24)
            control["Mouth Shape"] = shapes.index(cue["value"])
            control.keyframe_insert(data_path='["Mouth Shape"]', frame=frame)
        control["Mouth Shape"] = 0
        control.keyframe_insert(data_path='["Mouth Shape"]', frame=13 + math.ceil(speech["duration"] * 24))
        for curve in control.animation_data.action.fcurves:
            for point in curve.keyframe_points:
                point.interpolation = "CONSTANT"
        scene.frame_end = 21 + math.ceil(speech["duration"] * 24)
        scene.render.fps = 24
        scene.render.fps_base = 1.0
        scale = 600 / max(scene.render.resolution_x, scene.render.resolution_y)
        scene.render.resolution_x = max(32, round(scene.render.resolution_x * scale / 2) * 2)
        scene.render.resolution_y = max(32, round(scene.render.resolution_y * scale / 2) * 2)
        if not toon:
            scene.render.engine = "CYCLES"
            scene.cycles.device = "CPU"
            scene.cycles.samples = 4
            scene.cycles.use_denoising = False
            scene.render.film_transparent = False
        scene.world.color = (0.02, 0.02, 0.02)
        scene.render.filepath = "//portrait-preview/"
        sound = scene.sequence_editor_create().sequences.new_sound("Portrait dialogue", str(manifest.parent / "dialogue.wav"), 1, 13)
        sound.sound.pack()
        sound.sound.filepath = "//dialogue.wav"
        scene.render.use_sequencer = False
    if toon:
        from lightek_blender_tools.character_mesh import character_material
        portrait_look.shade_face(scene, surface.data.materials, character_material, toon["strength"])
        portrait_look.finish_render(scene, ink_width, "speech" in settings, body_collection)
    scene.frame_set(1)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D" and area.spaces.active.region_3d:
                area.spaces.active.region_3d.view_perspective = "CAMERA"
                area.spaces.active.shading.color_type = "TEXTURE"
    bpy.ops.wm.save_as_mainfile(filepath=str(output))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, ImportError) as error:
        print(str(error), file=sys.stderr)
        raise
