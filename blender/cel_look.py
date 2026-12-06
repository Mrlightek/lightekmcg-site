"""Shared non-photorealistic lighting for portrait and scenery materials."""
import bpy


def cel_bands(strength, character_material=None):
    diffuse_color = (.70, .70, .70, 1)
    bands = ((0, .27), (.47, .86), (.74, 1.16))
    if character_material:
        # The bundled portrait rig can read Character Creator's exact ramp.
        template = character_material("Cel band template", (.5, .5, .5, 1))
        try:
            nodes = template.node_tree.nodes
            diffuse_color = tuple(next(node for node in nodes if node.type == "BSDF_DIFFUSE").inputs["Color"].default_value)
            elements = next(node for node in nodes if node.type == "VALTORGB").color_ramp.elements
            bands = tuple((element.position, element.color[0] / .5) for element in elements)
        finally:
            bpy.data.materials.remove(template)

    tree = bpy.data.node_groups.new("Lightek · Cel bands", "ShaderNodeTree")
    if bpy.app.version >= (4, 0, 0):
        tree.interface.new_socket(name="Light multiplier", in_out="OUTPUT", socket_type="NodeSocketColor")
    else:
        tree.outputs.new("NodeSocketColor", "Light multiplier")
    diffuse = tree.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = diffuse_color
    convert = tree.nodes.new("ShaderNodeShaderToRGB")
    convert.location.x = 210
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.location.x = 410
    ramp.color_ramp.interpolation = "CONSTANT"
    for index, (position, light) in enumerate(bands):
        band = ramp.color_ramp.elements[index] if index < 2 else ramp.color_ramp.elements.new(position)
        band.position = position
        multiplier = 1 + (light - 1) * strength
        band.color = (multiplier, multiplier, multiplier, 1)
    output = tree.nodes.new("NodeGroupOutput")
    output.location.x = 730
    tree.links.new(diffuse.outputs[0], convert.inputs[0])
    tree.links.new(convert.outputs["Color"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], output.inputs[0])
    return tree


def scenery_material(tree, bsdf, strength):
    source_output = tree.get_output_node("EEVEE")
    if not source_output:
        return
    if source_output.target == "ALL":
        source_output.target = "CYCLES"
        output = tree.nodes.new("ShaderNodeOutputMaterial")
        output.target = "EEVEE"
        for name in ("Volume", "Displacement"):
            if source_output.inputs[name].is_linked:
                tree.links.new(source_output.inputs[name].links[0].from_socket, output.inputs[name])
    else:
        output = source_output
    output.is_active_output = True
    group = tree.nodes.new("ShaderNodeGroup")
    group.node_tree = cel_bands(strength)
    color = tree.nodes.new("ShaderNodeMixRGB")
    color.blend_type = "MULTIPLY"
    color.inputs[0].default_value = 1
    base = bsdf.inputs["Base Color"]
    color.inputs[1].default_value = base.default_value
    if base.is_linked:
        tree.links.new(base.links[0].from_socket, color.inputs[1])
    tree.links.new(group.outputs[0], color.inputs[2])
    paint = tree.nodes.new("ShaderNodeEmission")
    tree.links.new(color.outputs[0], paint.inputs["Color"])
    alpha = bsdf.inputs["Alpha"]
    shaded = paint.outputs[0]
    if alpha.is_linked or alpha.default_value < 1:
        transparent = tree.nodes.new("ShaderNodeBsdfTransparent")
        blend = tree.nodes.new("ShaderNodeMixShader")
        blend.inputs[0].default_value = alpha.default_value
        if alpha.is_linked:
            tree.links.new(alpha.links[0].from_socket, blend.inputs[0])
        tree.links.new(transparent.outputs[0], blend.inputs[1])
        tree.links.new(shaded, blend.inputs[2])
        shaded = blend.outputs[0]
    tree.links.new(shaded, output.inputs["Surface"])
