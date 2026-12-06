"""Run the verified Lightek add-on portrait engine on a Studio photo."""
import json
import math
import sys
from pathlib import Path
from zipfile import ZipFile

import bpy


def main():
    manifest, output, addon = map(Path, sys.argv[sys.argv.index("--") + 1:])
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
    scene.camera = camera
    scene.render.resolution_x = max(32, round(1000 * width / max(width, height)))
    scene.render.resolution_y = max(32, round(1000 * height / max(width, height)))
    scene.render.film_transparent = True

    # A short controls check, saved as editable keyframes with the working rig.
    control = next(obj for obj in rig.children if "Jaw Open" in obj)
    head = rig.pose.bones["head"]
    head.rotation_mode = "XYZ"
    for frame, jaw, tilt in ((1, 0.0, 0.0), (12, 0.65, -0.05), (24, 0.0, 0.0)):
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
