"""Furniture finish shaders and reusable packed PBR materials."""
import bpy
from bpy.props import FloatProperty, PointerProperty, StringProperty

from . import reference_assets, reference_materials

FINISHES = {
    "OAK": ("Natural oak · directional grain", (.34, .185, .080), (.114, .049, .017), .40),
    "WALNUT_FINE": ("Dark walnut · directional grain", (.152, .072, .035), (.048, .016, .007), .35),
    "WEAVE": ("Oat upholstery · linen weave", (.54, .44, .32), (.30, .23, .16), .78),
    "LEATHER": ("Cognac leather · pebble grain", (.39, .154, .064), (.19, .058, .019), .40),
    "VELVET": ("Burgundy velvet · soft pile", (.26, .023, .050), (.077, .006, .015), .71),
    "RATTAN": ("Honey rattan · basket weave", (.53, .34, .16), (.23, .128, .046), .64),
    "TRAVERTINE": ("Ivory travertine · strata and pores", (.69, .60, .46), (.32, .25, .17), .57),
    "BRASS_FINE": ("Satin brass · brushed metal", (.62, .40, .18), (.32, .18, .057), .31),
    "STITCH": ("Warm thread · piping and trim", (.21, .12, .064), (.21, .12, .064), .80),
}


def set_first_input(shader, names, value):
    for name in names:
        if name in shader.inputs:
            shader.inputs[name].default_value = value
            return


def noise(nodes, links, vector, scale, detail=2.0):
    node = nodes.new("ShaderNodeTexNoise")
    node.inputs["Scale"].default_value = scale
    node.inputs["Detail"].default_value = detail
    links.new(vector, node.inputs["Vector"])
    return node


def scaled(nodes, links, vector, scale):
    node = nodes.new("ShaderNodeVectorMath")
    node.operation = "MULTIPLY"
    node.inputs[1].default_value = scale
    links.new(vector, node.inputs[0])
    return node.outputs["Vector"]


def multiply(nodes, links, a, b):
    node = nodes.new("ShaderNodeMath")
    node.operation = "MULTIPLY"
    links.new(a, node.inputs[0])
    links.new(b, node.inputs[1])
    return node.outputs[0]


def weave(nodes, links, vector, frequency):
    threads = []
    for axis in ("X", "Y"):
        node = nodes.new("ShaderNodeTexWave")
        node.wave_type = "BANDS"
        node.bands_direction = axis
        node.inputs["Scale"].default_value = frequency
        links.new(vector, node.inputs["Vector"])
        threads.append(node.outputs["Color"])
    return multiply(nodes, links, *threads)


def finish_shader(surface, shader, key, high, low, roughness):
    nodes, links = surface.node_tree.nodes, surface.node_tree.links
    coords = nodes.new("ShaderNodeTexCoord")
    coords.location = (-980, 130)
    uv = coords.outputs["UV"]
    if key in {"OAK","WALNUT_FINE","BRASS_FINE"}:
        uv = scaled(nodes, links, uv, (.65, 45, 1))
        uv.node.location = (-760, 130)
        grain = noise(nodes, links, uv, 9, 3)
        grain.location = (-540, 140)
        depth = .0011 if key == "BRASS_FINE" else .0035
        detail = grain.outputs["Fac"]
    elif key in {"WEAVE","RATTAN"}:
        detail = weave(nodes, links, uv, 63 if key == "WEAVE" else 10)
        for i, wave in enumerate(node for node in nodes if node.type=="TEX_WAVE"):
            wave.location = (-750, 170-340*i)
        detail.node.location = (-490, 140)
        depth = .0014 if key == "WEAVE" else .006
        set_first_input(shader, ("Sheen Weight", "Sheen"), .29 if key=="WEAVE" else .12)
    elif key == "LEATHER":
        pebble = nodes.new("ShaderNodeTexVoronoi")
        pebble.feature = "DISTANCE_TO_EDGE"
        pebble.inputs["Scale"].default_value = 480
        pebble.location = (-650, 130)
        links.new(uv, pebble.inputs["Vector"])
        detail, depth = pebble.outputs["Distance"], .0022
        set_first_input(shader, ("Coat Weight", "Clearcoat"), .12)
    elif key == "TRAVERTINE":
        uv = scaled(nodes, links, uv, (.42, 7.6, 1))
        uv.node.location = (-760, 140)
        strata = noise(nodes, links, uv, 14, 4)
        strata.location = (-530, 150)
        detail, depth = strata.outputs["Fac"], .005
    else:
        pile = noise(nodes, links, uv, 320, 2)
        pile.location = (-540, 150)
        detail, depth = pile.outputs["Fac"], .001
        set_first_input(shader, ("Sheen Weight", "Sheen"), .54)
    color = nodes.new("ShaderNodeValToRGB")
    color.label = "Finish colors"
    color.location = (-225, 300)
    color.color_ramp.elements[0].position = .12
    color.color_ramp.elements[0].color = (*low, 1)
    color.color_ramp.elements[1].position = .83
    color.color_ramp.elements[1].color = (*high, 1)
    bump = nodes.new("ShaderNodeBump")
    bump.label = "Surface microrelief"
    bump.location = (33, -40)
    bump.inputs["Strength"].default_value = .31
    bump.inputs["Distance"].default_value = depth
    variation = nodes.new("ShaderNodeMapRange")
    variation.label = "Roughness variation"
    variation.location = (-230, -120)
    variation.inputs["To Min"].default_value = max(.15,roughness-.12)
    variation.inputs["To Max"].default_value = min(.98,roughness+.14)
    links.new(detail,color.inputs["Fac"])
    links.new(detail,bump.inputs["Height"])
    links.new(detail,variation.inputs["Value"])
    links.new(color.outputs["Color"],shader.inputs["Base Color"])
    links.new(bump.outputs["Normal"],shader.inputs["Normal"])
    links.new(variation.outputs["Result"],shader.inputs["Roughness"])
    if key == "BRASS_FINE":
        shader.inputs["Metallic"].default_value = 1


def material(key):
    saved = next((item for item in bpy.data.materials if item.get("lightek_furniture_finish") == key
                  and not item.library),None)
    if saved:
        return saved
    name, high, low, roughness = FINISHES[key]
    surface,shader = reference_materials.base_material(name)
    surface["lightek_furniture_finish"] = key
    # This tag tells recipe rebuilds that the slot is generator-managed.
    surface["lightek_library_material"] = f"FURNITURE_{key}"
    surface.diffuse_color = (*high,1)
    shader.inputs["Base Color"].default_value = (*high,1)
    shader.inputs["Roughness"].default_value = roughness
    if key != "STITCH":
        finish_shader(surface,shader,key,high,low,roughness)
    reference_materials.mark(surface,"Furniture Finishes")
    return surface


class LTK_SurfaceMaps(bpy.types.PropertyGroup):
    name: StringProperty(name="Material Name", default="My PBR Surface", maxlen=80)
    base_color: PointerProperty(name="Base Color", type=bpy.types.Image)
    roughness: PointerProperty(name="Roughness", type=bpy.types.Image)
    normal: PointerProperty(name="Tangent Normal", type=bpy.types.Image)
    height: PointerProperty(name="Height / Bump", type=bpy.types.Image)
    metallic: PointerProperty(name="Metallic", type=bpy.types.Image)
    scale: FloatProperty(name="UV Repeat", default=1, min=.05, max=100)
    bump: FloatProperty(name="Bump Distance (m)", default=.005, min=0, max=.2, precision=4)


def packed_map(image, color_space):
    if image.source not in {"FILE","GENERATED"} or not all(image.size):
        raise ValueError(f"{image.name} needs to be a loaded still image.")
    if image.colorspace_settings.name != color_space or image.library:
        image = image.copy()
        image.name = f"{image.name} · {color_space}"
        image.colorspace_settings.name = color_space
    if image.source == "FILE" and not image.packed_file:
        image.pack()
    return image


def material_from_maps(recipe):
    name = recipe.name.strip()
    if not name or not recipe.base_color:
        raise ValueError("Enter a material name and choose a Base Color image.")
    maps = (("base_color","sRGB","Base Color"),("roughness","Non-Color","Roughness"),
            ("normal","Non-Color","Tangent Normal"),("height","Non-Color","Height / Bump"),
            ("metallic","Non-Color","Metallic"))
    images, packed = {}, {}
    for key, space, label in maps:
        image = getattr(recipe,key)
        if not image:
            continue
        identity = (image.as_pointer(),space)
        if identity not in packed:
            packed[identity] = packed_map(image,space)
        images[key] = packed[identity], label
    surface,shader = reference_materials.base_material(name)
    nodes,links = surface.node_tree.nodes,surface.node_tree.links
    uv = nodes.new("ShaderNodeTexCoord")
    uv.location = (-980, 180)
    vector = scaled(nodes,links,uv.outputs["UV"],(recipe.scale,recipe.scale,1))
    vector.node.location = (-750, 180)
    textures = {}
    for index,(key,(image,label)) in enumerate(images.items()):
        node = nodes.new("ShaderNodeTexImage")
        node.image, node.label = image, label
        node.location = (-485, 280-index*265)
        links.new(vector,node.inputs["Vector"])
        textures[key] = node
    for source,destination in (("base_color","Base Color"),("roughness","Roughness"),("metallic","Metallic")):
        if source in textures:
            links.new(textures[source].outputs["Color"],shader.inputs[destination])
    normal = None
    if "normal" in textures:
        node = nodes.new("ShaderNodeNormalMap")
        node.location = (-215,-210)
        links.new(textures["normal"].outputs["Color"],node.inputs["Color"])
        normal = node.outputs["Normal"]
    if "height" in textures:
        node = nodes.new("ShaderNodeBump")
        node.inputs["Distance"].default_value = recipe.bump
        node.location = (38,-250)
        links.new(textures["height"].outputs["Color"],node.inputs["Height"])
        if normal:
            links.new(normal,node.inputs["Normal"])
        normal = node.outputs["Normal"]
    if normal:
        links.new(normal,shader.inputs["Normal"])
    reference_materials.mark(surface,"PBR Surface Maps")
    return surface


class LTK_OT_furniture_finishes(bpy.types.Operator):
    bl_idname = "lightek.furniture_finishes"
    bl_label = "Load Furniture Finishes"
    bl_options = {"UNDO"}

    def execute(self,_context):
        for key in FINISHES:
            material(key)
        self.report({"INFO"},f"Loaded {len(FINISHES)} furniture material assets.")
        return {"FINISHED"}


class LTK_OT_furniture_pbr(bpy.types.Operator):
    bl_idname = "lightek.furniture_pbr"
    bl_label = "Build PBR Material"
    bl_options = {"UNDO"}

    def execute(self,context):
        try:
            surface = material_from_maps(context.scene.lightek_surface_maps)
        except (ValueError,RuntimeError) as error:
            self.report({"ERROR"},str(error))
            return {"CANCELLED"}
        reference_assets.recipe_target(context.scene).finish = surface
        self.report({"INFO"},"Material saved and selected as the recipe's surface finish.")
        return {"FINISHED"}


class LTK_PT_furniture_finishes(bpy.types.Panel):
    bl_label = "Furniture Finishes"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, context):
        panel = self.layout
        panel.operator("lightek.furniture_finishes")
        recipe = context.scene.lightek_surface_maps
        for key in ("name", "base_color", "roughness", "normal", "height", "metallic", "scale"):
            panel.prop(recipe,key)
        if recipe.height:
            panel.prop(recipe,"bump")
        panel.operator("lightek.furniture_pbr")


CLASSES = (LTK_SurfaceMaps, LTK_OT_furniture_finishes, LTK_OT_furniture_pbr, LTK_PT_furniture_finishes)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Scene.lightek_surface_maps = PointerProperty(type=LTK_SurfaceMaps)


def unregister():
    del bpy.types.Scene.lightek_surface_maps
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
