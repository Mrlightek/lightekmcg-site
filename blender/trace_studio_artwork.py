"""Build photo or Grease Pencil artwork from staged Studio image layers."""
import json
import sys
from pathlib import Path

import bpy


def empty(name, collection):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    return obj


def edge_trace_input(image, path):
    """Keep local transitions and discard flat light or dark regions."""
    width, height = image.size
    pixels = list(image.pixels)
    luminance = []
    for i in range(0, len(pixels), 4):
        red, green, blue, alpha = pixels[i:i + 4]
        lightness = max(0.0, 0.2126 * red + 0.7152 * green + 0.0722 * blue) ** 0.5
        luminance.append(lightness * alpha + 1.0 - alpha)

    # Blur once before measuring edges so JPEG noise does not become editable ink.
    smoothed = luminance[:]
    for row in range(1, height - 1):
        for col in range(1, width - 1):
            i = row * width + col
            smoothed[i] = (4 * luminance[i] + luminance[i - 1] + luminance[i + 1] +
                           luminance[i - width] + luminance[i + width]) / 8

    strength = [0.0] * (width * height)
    for row in range(2, height - 2):
        for col in range(2, width - 2):
            i = row * width + col
            dx = smoothed[i + 1] - smoothed[i - 1]
            dy = smoothed[i + width] - smoothed[i - width]
            strength[i] = abs(dx) + abs(dy)
    threshold = max(0.035, sorted(strength)[int(len(strength) * 0.87)])
    if max(strength) <= threshold:
        raise ValueError("No usable edges were found. Try a sharper image or keep the uploaded photo.")

    mask = bpy.data.images.new("Trace input", width=width, height=height)
    mask.pixels.foreach_set([channel for edge in strength
                            for channel in ((0.0, 0.0, 0.0, 1.0) if edge > threshold else (1.0, 1.0, 1.0, 1.0))])
    mask.filepath_raw = str(path)
    mask.file_format = "PNG"
    mask.save()
    bpy.data.images.remove(mask)
    return bpy.data.images.load(str(path), check_existing=False)


def trace(source, reference_collection, artwork_collection, depth):
    image = bpy.data.images.load(str(source["file"]), check_existing=False)
    image.name = source["name"]
    image.pack()
    image.filepath = "//" + source["file"].name

    mask = edge_trace_input(image, source["file"].with_suffix(".trace.png"))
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


def photo_layer(source, collection, depth):
    image = bpy.data.images.load(str(source["file"]), check_existing=False)
    image.name = source["name"]
    image.pack()
    image.filepath = "//" + source["file"].name

    width, height = image.size
    longest = max(width, height)
    x, y = width / longest / 2, height / longest / 2
    mesh = bpy.data.meshes.new(source["name"] + " · photo surface")
    mesh.from_pydata([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new()
    for loop, point in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop.uv = point

    material = bpy.data.materials.new(source["name"] + " · original color")
    material.use_nodes = True
    if hasattr(material, "surface_render_method"):
        material.surface_render_method = "BLENDED"
    else:
        material.blend_method = "BLEND"
    nodes = material.node_tree.nodes
    nodes.clear()
    links = material.node_tree.links
    image_node = nodes.new("ShaderNodeTexImage")
    image_node.image = image
    nodes.active = image_node
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(image_node.outputs["Color"], emission.inputs["Color"])
    links.new(image_node.outputs["Alpha"], mix.inputs[0])
    links.new(transparent.outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs["Surface"])
    mesh.materials.append(material)
    obj = bpy.data.objects.new(source["name"], mesh)
    collection.objects.link(obj)
    obj.location.z = depth
    return obj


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
    photo = manifest.get("look") == "photo"
    artwork = bpy.data.collections.new("Photo artwork" if photo else "Editable Grease Pencil")
    scene.collection.children.link(artwork)
    scene.view_settings.view_transform = "Standard"
    if not photo:
        references = bpy.data.collections.new("Photo references · unhide to compare")
        scene.collection.children.link(references)
        references.hide_render = True
    drawings = []
    for index, source in enumerate(manifest["layers"]):
        source["file"] = input_file.parent / ("layer_%d.png" % index)
        # Inputs are ordered front to back. A true 2D scene uses a tighter drawing order.
        distance = 0.2 if manifest["mode"] == "2_5d" else 0.001
        depth = -index * distance
        drawing = photo_layer(source, artwork, depth) if photo else trace(source, references, artwork, depth)
        drawings.append(drawing)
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
    if not photo:
        scene.world.color = (0.65, 0.65, 0.65)
    bpy.ops.object.select_all(action="DESELECT")
    drawings[0].select_set(True)
    bpy.context.view_layer.objects.active = drawings[0]
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            space = area.spaces.active
            if space.region_3d:
                space.region_3d.view_perspective = "CAMERA"
                space.region_3d.view_camera_zoom = 12
            if photo:
                space.shading.color_type = "TEXTURE"
                space.shading.light = "FLAT"
            else:
                space.shading.type = "SOLID"
                space.shading.background_type = "WORLD"
    bpy.ops.wm.save_as_mainfile(filepath=str(output))


if __name__ == "__main__":
    main()
