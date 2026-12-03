"""Run the pinned desktop add-on preview operator on a disposable scene copy."""

from pathlib import Path
import shutil
import sys
from zipfile import ZipFile

import bpy
from mathutils import Vector


def material(name, color, metallic=0.0):
    surface = bpy.data.materials.new(name)
    surface.use_nodes = True
    shader = surface.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = 0.32
    return surface


def studio_camera_demo(scene):
    # A self-contained product shot with clear foreground, subject, and background.
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    scene.name = "Studio Camera Demo"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 288
    scene.render.fps = 12
    scene.render.fps_base = 1
    scene.frame_start = 1
    scene.frame_end = 36
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.35

    slate = material("Slate", (0.018, 0.032, 0.065))
    porcelain = material("Blue ceramic", (0.038, 0.28, 0.46), 0.24)
    brass = material("Brass", (0.83, 0.43, 0.11), 0.72)
    mint = material("Mint", (0.24, 0.62, 0.48))

    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.data.materials.append(slate)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1.23, depth=0.46, location=(0, 0, 0.23))
    pedestal = bpy.context.object
    pedestal.data.materials.append(slate)
    bevel = pedestal.modifiers.new("Rounded rim", "BEVEL")
    bevel.width = 0.07
    bevel.segments = 4
    pedestal.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")

    bpy.ops.mesh.primitive_torus_add(location=(0, 0, 1.47), major_radius=0.79, minor_radius=0.19,
                                    rotation=(1.26, 0.28, -0.32))
    ring = bpy.context.object
    ring.data.materials.append(porcelain)
    for polygon in ring.data.polygons:
        polygon.use_smooth = True

    for position, radius, surface in (
        ((0, 0, 1.54), 0.36, brass),
        ((-1.48, -1.12, 0.25), 0.25, mint),
        ((1.44, 1.35, 0.43), 0.43, mint),
    ):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=position)
        sphere = bpy.context.object
        sphere.data.materials.append(surface)
        for polygon in sphere.data.polygons:
            polygon.use_smooth = True

    subject = Vector((0, 0, 1.05))
    for position, power, size, color in (
        ((-3, -4, 5), 650, 4, (0.78, 0.88, 1)),
        ((3, 2, 4), 830, 3, (1, 0.72, 0.44)),
        ((3, -2, 2.5), 140, 3, (0.64, 0.85, 1)),
    ):
        bpy.ops.object.light_add(type="AREA", location=position)
        light = bpy.context.object
        light.rotation_euler = (subject - light.location).to_track_quat("-Z", "Y").to_euler()
        light.data.energy = power
        light.data.size = size
        light.data.color = color

    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.lens = 43
    scene.camera = camera
    for frame, position in ((1, (3.0, -7.0, 2.9)), (36, (-0.9, -6.7, 2.65))):
        camera.location = position
        camera.rotation_euler = (subject - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.keyframe_insert(data_path="location", frame=frame)
        camera.keyframe_insert(data_path="rotation_euler", frame=frame)
    scene.frame_set(scene.frame_start)


def main():
    addon_path, source, work_path = sys.argv[sys.argv.index("--") + 1:]
    addon, work = Path(addon_path), Path(work_path)
    if addon.is_file():
        with ZipFile(addon) as package:
            package.extractall(work / "addon")  # Rails verifies the exact archive hash.
        addon = work / "addon" / "lightek_blender_tools"
    sys.path.insert(0, str(addon.parent))

    if source:
        bpy.ops.wm.open_mainfile(filepath=source, use_scripts=False)

    import lightek_blender_tools

    lightek_blender_tools.register()
    scene = bpy.context.scene
    if not source:
        studio_camera_demo(scene)
        scene.lightek.preview_scale = "100"
        scene.cycles.max_bounces = 2
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4 if source else 8
    scene.cycles.use_denoising = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    if source:
        frame = min(max(scene.frame_current, scene.frame_start), scene.frame_end)
        scene.frame_set(frame)
        scene.frame_end = min(scene.frame_end, frame + 47)
        scale = min(1, 640 / max(scene.render.resolution_x, scene.render.resolution_y))
        scene.render.resolution_x = max(16, round(scene.render.resolution_x * scale))
        scene.render.resolution_y = max(16, round(scene.render.resolution_y * scale))
    scene.lightek.preview_dir = str(work / "renders")
    scene.lightek.preview_seconds = 2 if source else 3

    if not bpy.ops.lightek.render_preview.poll():
        raise ValueError("The Blender scene needs a camera or a picture track.")
    if bpy.ops.lightek.render_preview() != {"FINISHED"}:
        raise RuntimeError("The Lightek add-on did not finish the preview.")
    movie, = (work / "renders").glob("preview-*/*.mp4")
    shutil.move(movie, work / "preview.mp4")


if __name__ == "__main__":
    main()
