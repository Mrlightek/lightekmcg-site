"""Lightek's shared cel bands, applied to packed portrait artwork."""
import math

import bpy
import numpy as np

from cel_look import cel_bands


def cutout_bounds(image):
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    alpha = pixels.reshape(height, width, 4)[:, :, 3]
    if np.any(alpha[[0, -1], :] > 0.05) or np.any(alpha[:, [0, -1]] > 0.05):
        raise ValueError("Use a transparent head cutout with a clear border to mount a face or add an outline.")
    rows, columns = np.where(alpha >= 0.5)
    if not rows.size or rows.max() - rows.min() < 7 or columns.max() - columns.min() < 7:
        raise ValueError("The transparent head cutout does not contain a visible face.")
    return (columns.min() / width, (columns.max() + 1) / width,
            rows.min() / height, (rows.max() + 1) / height)


def shade_face(scene, materials, character_material, strength):
    scene.render.engine = "BLENDER_EEVEE_NEXT" if bpy.app.version >= (4, 2, 0) else "BLENDER_EEVEE"
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16
    if strength:
        bands = cel_bands(strength / 100, character_material)
        for material in materials:
            tree = material.node_tree
            emission = next(node for node in tree.nodes if node.type == "EMISSION")
            artwork = emission.inputs["Color"].links[0].from_socket
            group = tree.nodes.new("ShaderNodeGroup")
            group.node_tree = bands
            group.location = (-455, -240)
            mix = tree.nodes.new("ShaderNodeMixRGB")
            mix.label = "Preserve original artwork colors"
            mix.blend_type = "MULTIPLY"
            mix.inputs[0].default_value = 1
            mix.location = (-245, -240)
            tree.links.new(artwork, mix.inputs[1])
            tree.links.new(group.outputs[0], mix.inputs[2])
            tree.links.new(mix.outputs[0], emission.inputs["Color"])

    light = bpy.data.lights.new("Portrait key", "SUN")
    light.energy = 1.35
    obj = bpy.data.objects.new(light.name, light)
    scene.collection.objects.link(obj)
    obj.rotation_euler = (math.radians(70), 0, math.radians(-16))


def finish_render(scene, ink_width, video, body_collection=None):
    if not ink_width and not video:
        return
    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    layer = tree.nodes.new("CompositorNodeRLayers")
    layer.layer = scene.view_layers[0].name
    image = layer.outputs["Image"]

    def over(foreground, background):
        node = tree.nodes.new("CompositorNodeAlphaOver")
        if isinstance(background, tuple):
            node.inputs[1].default_value = background
        else:
            tree.links.new(background, node.inputs[1])
        tree.links.new(foreground, node.inputs[2])
        return node.outputs[0]

    if ink_width:
        mask_layer = layer
        if body_collection:
            silhouette = scene.view_layers.new("Face silhouette")
            silhouette.layer_collection.children[body_collection.name].exclude = True
            mask_layer = tree.nodes.new("CompositorNodeRLayers")
            mask_layer.layer = silhouette.name
        expand = tree.nodes.new("CompositorNodeDilateErode")
        expand.mode = "DISTANCE"
        expand.distance = ink_width
        tree.links.new(mask_layer.outputs["Alpha"], expand.inputs[0])
        ink = tree.nodes.new("CompositorNodeSetAlpha")
        ink.mode = "APPLY"
        ink.inputs["Image"].default_value = (.007, .005, .011, 1)
        tree.links.new(expand.outputs[0], ink.inputs["Alpha"])
        image = over(image, ink.outputs[0])
    if video:
        image = over(image, (.20, .23, .29, 1))
    tree.links.new(image, tree.nodes.new("CompositorNodeComposite").inputs["Image"])
