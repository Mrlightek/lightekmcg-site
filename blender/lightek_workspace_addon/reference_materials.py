"""Reusable Blender material assets for interiors and landscapes."""
import bpy

PALETTE = {
    "WOOD": ("Walnut wood", (.17, .077, .032), (.068, .025, .009), .41),
    "PLASTER": ("Warm plaster", (.63, .58, .50), (.53, .49, .43), .88),
    "METAL": ("Graphite frame", (.065, .081, .092), (.048, .055, .067), .34),
    "FABRIC": ("Oat linen", (.47, .37, .26), (.28, .22, .16), .87),
    "STONE": ("Garden stone", (.29, .30, .28), (.12, .14, .13), .82),
    "TILE": ("Pool tile", (.10, .42, .49), (.06, .20, .26), .34),
    "PAVING": ("Sandstone paving", (.51, .40, .29), (.35, .26, .19), .76),
    "GRASS": ("Lawn grass", (.082, .23, .037), (.025, .088, .012), .92),
    "FOLIAGE": ("Leaf green", (.075, .22, .041), (.026, .093, .018), .78),
    "SOIL": ("Garden soil", (.083, .041, .019), (.034, .017, .009), .96),
    "COURT": ("Court surfacing", (.055, .16, .22), (.043, .13, .17), .73),
    "GLASS": ("Clear glass", (.88, .96, .98), (.88, .96, .98), .08),
    "WATER": ("Pool water", (.47, .83, .91), (.47, .83, .91), .11),
    "LINES": ("Court line paint", (.83, .87, .83), (.83, .87, .83), .71),
}
TEXTURED = {"WOOD": 6, "PLASTER": 78, "FABRIC": 140, "STONE": 18, "PAVING": 26,
            "GRASS": 17, "FOLIAGE": 21, "SOIL": 35, "COURT": 105}


def mark(surface, category):
    surface.asset_mark()
    surface.use_fake_user = True
    surface.asset_data.author = "Lightek Studio"
    surface.asset_data.tags.new(category, skip_if_exists=True)


def base_material(name):
    surface = bpy.data.materials.new(name)
    surface.use_nodes = True
    shader = surface.node_tree.nodes.get("Principled BSDF")
    shader.location = (320, 120)
    surface.node_tree.nodes.get("Material Output").location = (650, 120)
    return surface, shader


def material(key):
    saved = next((item for item in bpy.data.materials if item.get("lightek_library_material") == key
                  and not item.library), None)
    if saved:
        return saved
    name, light, dark, roughness = PALETTE[key]
    surface, shader = base_material(name)
    surface["lightek_library_material"] = key
    surface.diffuse_color = (*light, 1)
    shader.inputs["Base Color"].default_value = (*light, 1)
    shader.inputs["Roughness"].default_value = roughness
    nodes, links = surface.node_tree.nodes, surface.node_tree.links
    if key == "METAL":
        shader.inputs["Metallic"].default_value = .72
    if key in {"WATER", "GLASS"}:
        transmission = shader.inputs.get("Transmission Weight") or shader.inputs.get("Transmission")
        transmission.default_value = .93
        shader.inputs["IOR"].default_value = 1.333 if key == "WATER" else 1.45
        if hasattr(surface, "shadow_method"):
            surface.use_screen_refraction = True
            surface.blend_method = "BLEND"
            surface.shadow_method = "NONE"
            shader.inputs["Alpha"].default_value = .68 if key == "WATER" else .25
        elif hasattr(surface, "use_raytrace_refraction"):
            surface.use_raytrace_refraction = True
    if key in TEXTURED or key == "WATER":
        coords = nodes.new("ShaderNodeTexCoord")
        coords.location = (-850, 130)
        vector = coords.outputs["UV"]
        if key == "WOOD":
            stretch = nodes.new("ShaderNodeVectorMath")
            stretch.operation = "MULTIPLY"
            stretch.inputs[1].default_value = .18, 18, 1
            stretch.location = (-640, 130)
            links.new(vector, stretch.inputs[0])
            vector = stretch.outputs["Vector"]
        noise = nodes.new("ShaderNodeTexNoise")
        noise.location = (-420, 140)
        noise.inputs["Scale"].default_value = TEXTURED.get(key, 7)
        links.new(vector, noise.inputs["Vector"])
        if key in TEXTURED:
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.location = (-160, 240)
            ramp.color_ramp.elements[0].color = (*dark, 1)
            ramp.color_ramp.elements[1].color = (*light, 1)
            links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
            links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
        bump = nodes.new("ShaderNodeBump")
        bump.location = (70, -60)
        bump.inputs["Strength"].default_value = .12 if key in {"FABRIC", "PLASTER", "WATER"} else .25
        bump.inputs["Distance"].default_value = .005 if key in {"WOOD", "FABRIC", "WATER"} else .02
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    if key == "TILE":
        brick = nodes.new("ShaderNodeTexBrick")
        brick.location = (-260, 180)
        coords = nodes.new("ShaderNodeTexCoord")
        coords.location = (-550, 180)
        brick.inputs["Scale"].default_value = 1
        brick.inputs["Brick Width"].default_value = .19
        brick.inputs["Row Height"].default_value = .19
        brick.inputs["Mortar Size"].default_value = .009
        brick.inputs["Color1"].default_value = (*light, 1)
        brick.inputs["Color2"].default_value = (*dark, 1)
        brick.inputs["Mortar"].default_value = (.042, .065, .072, 1)
        links.new(coords.outputs["UV"], brick.inputs["Vector"])
        links.new(brick.outputs["Color"], shader.inputs["Base Color"])
    mark(surface, "Starter Materials")
    return surface


def photo_material(image):
    surface = next((item for item in bpy.data.materials if item.get("lightek_photo_reference") == image
                    and not item.library), None)
    if surface:
        return surface
    surface, shader = base_material(f"Photo · {image.name}")
    surface["lightek_photo_reference"] = image
    node = surface.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    node.location = (-250, 160)
    coords = surface.node_tree.nodes.new("ShaderNodeTexCoord")
    coords.location = (-550, 150)
    surface.node_tree.links.new(coords.outputs["UV"], node.inputs["Vector"])
    surface.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    mark(surface, "Photo Textures")
    return surface
