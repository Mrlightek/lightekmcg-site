"""Build editable Grease Pencil artwork from staged Studio image layers."""
import json
import sys
from pathlib import Path

import bpy


def empty(name, collection):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    return obj


def trace(source, reference_collection, artwork_collection, depth):
    image = bpy.data.images.load(str(source["file"]), check_existing=False)
    image.name = source["name"]
    image.pack()
    image.filepath = "//" + source["file"].name

    # Composite transparency over white for tracing while keeping the packed color reference.
    mask = bpy.data.images.new("Trace input", width=image.size[0], height=image.size[1])
    values = list(image.pixels)
    for i in range(0, len(values), 4):
        r, g, b, alpha = values[i:i + 4]
        gray = (0.2126 * r + 0.7152 * g + 0.0722 * b) * alpha + (1.0 - alpha)
        values[i:i + 4] = (gray, gray, gray, 1.0)
    mask.pixels.foreach_set(values)
    mask.update()
    mask_path = source["file"].with_suffix(".trace.png")
    mask.filepath_raw = str(mask_path)
    mask.file_format = "PNG"
    mask.save()
    bpy.data.images.remove(mask)
    mask = bpy.data.images.load(str(mask_path), check_existing=False)
    reference = empty(source["name"] + " · photo reference", reference_collection)
    reference.empty_display_type = "IMAGE"
    reference.empty_display_size = 1.0
    reference.data = mask
    bpy.ops.object.select_all(action="DESELECT")
    reference.select_set(True)
    bpy.context.view_layer.objects.active = reference
    bpy.context.view_layer.update()
    existing = set(bpy.data.objects)
    legacy = bpy.app.version < (4, 3, 0)
    operation = bpy.ops.gpencil.trace_image if legacy else bpy.ops.grease_pencil.trace_image
    result = operation(threshold=0.55)
    drawing = next((obj for obj in bpy.data.objects if obj not in existing and
                    obj.type in {"GPENCIL", "GREASEPENCIL"}), None)
    if "FINISHED" not in result or drawing is None:
        raise ValueError("Blender could not trace " + source["name"])
    if legacy:
        strokes = sum(len(frame.strokes) for layer in drawing.data.layers for frame in layer.frames)
    else:
        strokes = sum(len(frame.drawing.strokes) for layer in drawing.data.layers for frame in layer.frames)
    if not strokes:
        raise ValueError("Use artwork with more contrast for " + source["name"])
    drawing.name = source["name"]
    drawing.data.name = source["name"] + " · drawing"
    for layer in drawing.data.layers:
        if hasattr(layer, "use_lights"):
            layer.use_lights = False
    for parent in list(drawing.users_collection):
        parent.objects.unlink(drawing)
    artwork_collection.objects.link(drawing)
    drawing.location.z = depth
    reference.location.z = depth
    reference.data = image
    bpy.data.images.remove(mask)
    reference.hide_set(True)
    return drawing


def rig_drawings(drawings, collection):
    armature = bpy.data.armatures.new("Artwork pose controls")
    rig = bpy.data.objects.new("Artwork pose rig", armature)
    collection.objects.link(rig)
    rig.show_in_front = True
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.context.view_layer.update()
    transforms = [obj.matrix_world.copy() for obj in drawings]
    bpy.ops.object.mode_set(mode="EDIT")
    for index, drawing in enumerate(drawings):
        bone = armature.edit_bones.new("Layer %02d" % (index + 1))
        bone.head = (0, 0, drawing.location.z)
        bone.tail = (0, 0.13, drawing.location.z)
        bone.use_deform = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for obj, transform, bone in zip(drawings, transforms, armature.bones):
        obj.parent = rig
        obj.parent_type = "BONE"
        obj.parent_bone = bone.name
        bpy.context.view_layer.update()
        obj.matrix_world = transform


def main():
    input_file, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
    manifest = json.loads(input_file.read_text())
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.name = manifest["name"]
    references = bpy.data.collections.new("Photo references · unhide to compare")
    artwork = bpy.data.collections.new("Editable Grease Pencil")
    scene.collection.children.link(references)
    scene.collection.children.link(artwork)
    references.hide_render = True
    drawings = []
    for index, source in enumerate(manifest["layers"]):
        source["file"] = input_file.parent / ("layer_%d.png" % index)
        # Inputs are ordered front to back. A true 2D scene uses a tighter drawing order.
        distance = 0.2 if manifest["mode"] == "2_5d" else 0.001
        drawings.append(trace(source, references, artwork, -index * distance))
    if manifest["rig"]:
        rig_drawings(drawings, artwork)
    camera_data = bpy.data.cameras.new("Artwork camera")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 1.25
    camera = bpy.data.objects.new(camera_data.name, camera_data)
    scene.collection.objects.link(camera)
    camera.location = (0, 0, 5)
    scene.camera = camera
    scene.render.resolution_x = 1080
    scene.render.resolution_y = 1080
    scene.render.film_transparent = True
    bpy.ops.wm.save_as_mainfile(filepath=str(output))


if __name__ == "__main__":
    main()
