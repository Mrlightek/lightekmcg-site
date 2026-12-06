"""Reusable sign recipes for the Lightek Studio asset and set workflow."""
from math import isfinite, pi
from pathlib import Path

import bpy
from bpy.props import EnumProperty, FloatProperty, FloatVectorProperty, PointerProperty, StringProperty
from bpy_extras.io_utils import ImportHelper

from .set_asset_library import mark_asset
from .set_workflow import is_set

TAG = "lightek_procedural_sign"
ROLE = "lightek_sign_part"
CORNERS = ("Top left", "Top right", "Bottom right", "Bottom left")
GRID = 16


class LTK_SignRecipe(bpy.types.PropertyGroup):
    title: StringProperty(name="Venue Name", default="THE JOHNSON’S", maxlen=80)
    subtitle: StringProperty(name="Main Lettering", default="BILLIARDS", maxlen=80)
    width: FloatProperty(name="Width", default=3.62, min=.2, max=50, subtype="DISTANCE", unit="LENGTH")
    height: FloatProperty(name="Height", default=1.20, min=.15, max=25, subtype="DISTANCE", unit="LENGTH")
    depth: FloatProperty(name="Depth", default=.12, min=.01, max=1, subtype="DISTANCE", unit="LENGTH")
    image: PointerProperty(name="Reference Photo", type=bpy.types.Image)
    face: EnumProperty(name="Sign Face", items=[
        ("EDITABLE", "Editable Brick and Text", "Generate a brick face with separate venue and headline text"),
        ("PHOTO", "Photo Artwork", "Use the marked pixels as the sign face, including any photographed lettering"),
    ], default="EDITABLE")
    corners: FloatVectorProperty(name="Photo Corners", size=8, min=0, max=1, precision=4,
                                 default=(0, 1, 1, 1, 1, 0, 0, 0))


def is_sign(collection):
    return collection is not None and collection.library is None and collection.get(TAG) == 1


def uv_projector(values):
    """Map a rectangle in sign space to a convex quadrilateral in image space."""
    a, b, c, d = [tuple(values[i:i + 2]) for i in range(0, 8, 2)]
    corners = (a, b, c, d)
    for i, point in enumerate(corners):
        following = corners[(i + 1) % 4]
        last = corners[(i + 2) % 4]
        turn = ((following[0] - point[0]) * (last[1] - following[1])
                - (following[1] - point[1]) * (last[0] - following[0]))
        if turn >= -1e-7:
            raise ValueError("Mark four distinct corners clockwise, starting at the top left.")

    # The texture's first row is the top of the face.
    dx1, dx2 = b[0] - c[0], d[0] - c[0]
    dy1, dy2 = b[1] - c[1], d[1] - c[1]
    dx3, dy3 = a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]
    denominator = dx1 * dy2 - dx2 * dy1
    g = (dx3 * dy2 - dx2 * dy3) / denominator
    h = (dx1 * dy3 - dx3 * dy1) / denominator
    if min(1 + g, 1 + h, 1 + g + h) < .01:
        raise ValueError("The reference corners are too distorted. Choose a clearer view of the sign.")

    def project(s, t):
        w = 1 + g * s + h * t
        return tuple(((b[i] * (1 + g) - a[i]) * s
                      + (d[i] * (1 + h) - a[i]) * t + a[i]) / w for i in range(2))

    return project


def project_face():
    vertices = [(i / GRID - .5, 0, .5 - j / GRID)
                for j in range(GRID + 1) for i in range(GRID + 1)]
    loops = []
    for j in range(GRID):
        for i in range(GRID):
            k = j * (GRID + 1) + i
            loops.append((k, k + GRID + 1, k + GRID + 2, k + 1))
    mesh = bpy.data.meshes.new("Sign artwork")
    mesh.from_pydata(vertices, [], loops)
    mesh.update()
    mesh.uv_layers.new(name="Sign UV")
    return mesh


def unit_box(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(
        [(x, y, z) for z in (-.5, .5) for x, y in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))],
        [], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    mesh.update()
    return mesh


def material(name, color, emission=0):
    surface = bpy.data.materials.new(name)
    surface.diffuse_color = (*color, 1)
    surface.use_nodes = True
    shader = surface.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = .55
    if emission:
        socket = shader.inputs.get("Emission Color") or shader.inputs.get("Emission")
        socket.default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = emission
    return surface, shader


def brick_material():
    surface, shader = material("Sign brick", (.05, .04, .04))
    nodes, links = surface.node_tree.nodes, surface.node_tree.links
    coordinates = nodes.new("ShaderNodeTexCoord")
    coordinates.location = (-700, 40)
    brick = nodes.new("ShaderNodeTexBrick")
    brick.location = (-460, 40)
    for name, value in {"Scale": 1, "Brick Width": .105, "Row Height": .093, "Mortar Size": .004,
                        "Color1": (.025, .026, .029, 1), "Color2": (.06, .055, .05, 1),
                        "Mortar": (.012, .013, .016, 1)}.items():
        brick.inputs[name].default_value = value
    bump = nodes.new("ShaderNodeBump")
    bump.location = (-190, -160)
    bump.inputs["Strength"].default_value = .24
    bump.inputs["Distance"].default_value = .024
    links.new(coordinates.outputs["UV"], brick.inputs["Vector"])
    links.new(brick.outputs["Color"], shader.inputs["Base Color"])
    links.new(brick.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return surface


def photo_material():
    surface, shader = material("Sign photo", (.05, .04, .04))
    image = surface.node_tree.nodes.new("ShaderNodeTexImage")
    image.name = "Sign reference image"
    image.location = (-370, 100)
    image.extension = "CLIP"
    surface.node_tree.nodes.active = image
    surface.node_tree.links.new(image.outputs["Color"], shader.inputs["Base Color"])
    return surface


def text_part(name):
    curve = bpy.data.curves.new(name, "FONT")
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    return curve


def part(collection, role, name, data, surface=None):
    obj = bpy.data.objects.new(name, data)
    obj[ROLE] = role
    collection.objects.link(obj)
    if surface:
        data.materials.append(surface)
    return obj


def sign_parts(collection):
    result = {obj.get(ROLE): obj for obj in collection.objects if obj.get(ROLE)}
    expected = {"frame": "MESH", "artwork": "MESH", "title": "FONT", "subtitle": "FONT",
                "top": "MESH", "bottom": "MESH", "left": "MESH", "right": "MESH"}
    if any(result.get(role) is None or result[role].type != kind for role, kind in expected.items()):
        raise ValueError("This sign is missing a generated part. Restore that part before updating its recipe.")
    return result


def validate(recipe):
    if not recipe.title.strip():
        raise ValueError("Enter a venue name.")
    if not all(isfinite(value) and value > 0 for value in (recipe.width, recipe.height, recipe.depth)):
        raise ValueError("Use positive dimensions for the sign.")
    if recipe.face == "PHOTO":
        if not recipe.image or not all(recipe.image.size):
            raise ValueError("Load a reference photo before choosing Photo Artwork.")
        return uv_projector(recipe.corners)
    return lambda s, t: (s, 1 - t)


def pack_reference(recipe):
    if recipe.image and recipe.image.source == "FILE" and not recipe.image.packed_file:
        recipe.image.pack()


def copy_recipe(source, target):
    for key in ("title", "subtitle", "width", "height", "depth", "image", "face", "corners"):
        setattr(target, key, getattr(source, key))


def update_letters(parts, recipe, width, height):
    for role, fraction in (("title", .20), ("subtitle", .38)):
        curve = parts[role].data
        body = getattr(recipe, role).strip()
        curve.body = body
        # A font-independent bound keeps long names inside the frame.
        curve.size = min(height * fraction, width * .84 / max(1, len(body)))
        curve.extrude = height * .009
        curve.bevel_depth = height * .002


def reshape(parts, recipe, origin, units):
    width, height, depth = (value / units for value in (recipe.width, recipe.height, recipe.depth))
    frame, artwork = parts["frame"], parts["artwork"]
    frame.location = origin
    frame.scale = (width, depth, height)
    artwork.location = (origin.x, origin.y - depth * .51, origin.z)
    artwork.scale = (width * .96, 1, height * .93)
    margin = min(width, height) * .018
    line = margin * .58
    for role, (x, z, dx, dz) in {
        "top": (0, height * .45, width * .92, line),
        "bottom": (0, -height * .45, width * .92, line),
        "left": (-width * .46, 0, line, height * .9),
        "right": (width * .46, 0, line, height * .9),
    }.items():
        parts[role].location = (origin.x + x, origin.y - depth * .53, origin.z + z)
        parts[role].scale = (dx, line, dz)
    for role, z in (("title", .233), ("subtitle", -.066)):
        obj = parts[role]
        obj.location = (origin.x, origin.y - depth * .56, origin.z + height * z)
        obj.rotation_euler.x = pi / 2
    update_letters(parts, recipe, width, height)


def map_face(artwork, project):
    uv = artwork.data.uv_layers["Sign UV"].data
    for loop in artwork.data.loops:
        position = artwork.data.vertices[loop.vertex_index].co
        uv[loop.index].uv = project(position.x + .5, .5 - position.z)


def update_surface(parts, recipe):
    artwork = parts["artwork"]
    photo = artwork.data.materials[1]
    photo.node_tree.nodes["Sign reference image"].image = recipe.image
    artwork.data.polygons.foreach_set("material_index", [int(recipe.face == "PHOTO")] * len(artwork.data.polygons))
    for role in ("title", "subtitle", "top", "bottom", "left", "right"):
        obj = parts[role]
        obj.hide_viewport = obj.hide_render = recipe.face == "PHOTO"


def create_sign(context, recipe, project):
    scene = context.scene
    origin = scene.cursor.location.copy()
    units = scene.unit_settings.scale_length or 1
    asset = bpy.data.collections.new(f"{recipe.title.strip()} · Sign")
    asset[TAG] = 1
    asset["lightek_sign_units"] = units
    asset.instance_offset = origin
    asset.use_fake_user = True
    copy_recipe(recipe, asset.lightek_sign_recipe)
    frame, _ = material("Sign frame", (.045, .029, .023))
    amber, _ = material("Sign amber", (.82, .38, .08), .5)
    glow, _ = material("Sign warm white", (.92, .66, .32), 2.2)
    part(asset, "frame", "Sign frame", unit_box("Sign frame"), frame)
    artwork = part(asset, "artwork", "Sign face", project_face(), brick_material())
    artwork.data.materials.append(photo_material())
    for role in ("top", "bottom", "left", "right"):
        part(asset, role, f"Sign border {role}", unit_box("Sign border"), glow)
    part(asset, "title", "Venue name", text_part("Venue name"), glow)
    part(asset, "subtitle", "Main lettering", text_part("Main lettering"), amber)
    parts = sign_parts(asset)
    reshape(parts, recipe, origin, units)
    map_face(parts["artwork"], project)
    update_surface(parts, recipe)
    remember_shape(asset, recipe)
    mark_asset(asset)
    asset.asset_data.description = "Editable Lightek Studio sign recipe."
    if not is_set(scene.lightek_set_workflow.assembly):
        scene.collection.children.link(asset)
    scene.lightek_sign_asset = asset
    scene.lightek_set_workflow.asset = asset
    scene.lightek_set_assets.source = asset
    return asset


def shape_values(recipe):
    return (recipe.width, recipe.height, recipe.depth)


def remember_shape(asset, recipe):
    asset["lightek_sign_shape"] = list(shape_values(recipe))
    asset["lightek_sign_corner_values"] = list(recipe.corners) if recipe.face == "PHOTO" else []


def apply_recipe(asset):
    recipe = asset.lightek_sign_recipe
    project = validate(recipe)
    parts = sign_parts(asset)
    pack_reference(recipe)
    units = asset["lightek_sign_units"]
    shape = shape_values(recipe)
    corner_values = tuple(recipe.corners) if recipe.face == "PHOTO" else ()
    if tuple(asset.get("lightek_sign_shape", ())) != shape:
        reshape(parts, recipe, asset.instance_offset, units)
    else:
        update_letters(parts, recipe, shape[0] / units, shape[1] / units)
    if tuple(asset.get("lightek_sign_corner_values", ())) != corner_values:
        map_face(parts["artwork"], project)
    remember_shape(asset, recipe)
    update_surface(parts, recipe)


def active_recipe(scene):
    asset = scene.lightek_sign_asset
    return asset.lightek_sign_recipe if is_sign(asset) else scene.lightek_sign_draft


class LTK_OT_sign_load_photo(bpy.types.Operator, ImportHelper):
    bl_idname = "lightek.sign_load_photo"
    bl_label = "Load Sign Reference"
    bl_description = "Load a local JPEG or PNG for the current sign recipe"

    def execute(self, context):
        path = Path(self.filepath)
        if path.suffix.lower() not in (".jpg", ".jpeg", ".png"):
            self.report({"ERROR"}, "Choose a JPEG or PNG.")
            return {"CANCELLED"}
        try:
            image = bpy.data.images.load(str(path), check_existing=True)
            image.pack()
        except RuntimeError as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        active_recipe(context.scene).image = image
        self.report({"INFO"}, "Reference loaded. Use Mark Photo Corners in an Image Editor.")
        return {"FINISHED"}


class LTK_OT_sign_reference_view(bpy.types.Operator):
    bl_idname = "lightek.sign_reference_view"
    bl_label = "Open Sign Reference"

    @classmethod
    def poll(cls, context):
        return bool(context.area and context.area.type in {"VIEW_3D", "IMAGE_EDITOR"})

    def execute(self, context):
        area = context.area
        if area.type == "IMAGE_EDITOR":
            area.type = "VIEW_3D"
        else:
            image = active_recipe(context.scene).image
            if not image:
                self.report({"ERROR"}, "Load a reference photo first.")
                return {"CANCELLED"}
            area.ui_type = "IMAGE_EDITOR"
            area.spaces.active.image = image
            area.spaces.active.show_region_ui = True
        return {"FINISHED"}


class LTK_OT_sign_mark_photo(bpy.types.Operator):
    bl_idname = "lightek.sign_mark_photo"
    bl_label = "Mark Photo Corners"
    bl_description = "Click the four sign corners in an Image Editor, starting at the top left"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return context.area is not None and context.area.type == "IMAGE_EDITOR"

    def invoke(self, context, _event):
        image = active_recipe(context.scene).image
        if not image:
            self.report({"ERROR"}, "Load a reference photo in Sign Recipes first.")
            return {"CANCELLED"}
        self.scene = context.scene
        self.asset = context.scene.lightek_sign_asset
        self.image = image
        context.space_data.image = image
        self.points = []
        context.area.header_text_set(f"Click {CORNERS[0]} • Esc cancels")
        context.window_manager.modal_handler_add(self)
        return {"RUNNING_MODAL"}

    def finish(self, context, result):
        if context.area:
            context.area.header_text_set(None)
        return {result}

    def modal(self, context, event):
        if event.type in {"ESC", "RIGHTMOUSE"}:
            return self.finish(context, "CANCELLED")
        if event.type != "LEFTMOUSE" or event.value != "PRESS":
            return {"PASS_THROUGH"}
        if (context.scene != self.scene or context.scene.lightek_sign_asset != self.asset
                or context.space_data.image != self.image):
            return self.finish(context, "CANCELLED")
        region = next((region for region in context.area.regions if region.type == "WINDOW"), None)
        if region is None:
            return self.finish(context, "CANCELLED")
        px, py = event.mouse_x - region.x, event.mouse_y - region.y
        if not (0 <= px < region.width and 0 <= py < region.height):
            return {"RUNNING_MODAL"}
        x, y = region.view2d.region_to_view(px, py)
        if not (0 <= x <= 1 and 0 <= y <= 1):
            self.report({"WARNING"}, "Click inside the image.")
            return {"RUNNING_MODAL"}
        self.points.extend((x, y))
        count = len(self.points) // 2
        if count < 4:
            context.area.header_text_set(f"Click {CORNERS[count]} • Esc cancels")
            return {"RUNNING_MODAL"}
        try:
            uv_projector(self.points)
        except ValueError as error:
            self.report({"ERROR"}, str(error))
            return self.finish(context, "CANCELLED")
        active_recipe(self.scene).corners = self.points
        self.report({"INFO"}, "Sign corners saved to the recipe.")
        return self.finish(context, "FINISHED")


class LTK_OT_sign_build(bpy.types.Operator):
    bl_idname = "lightek.sign_build"
    bl_label = "Build Sign from Recipe"
    bl_options = {"UNDO"}

    def execute(self, context):
        recipe = active_recipe(context.scene)
        try:
            project = validate(recipe)
            pack_reference(recipe)
            asset = create_sign(context, recipe, project)
        except (ValueError, RuntimeError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        self.report({"INFO"}, f"Built {asset.name}. Ready to place as a set asset.")
        return {"FINISHED"}


class LTK_OT_sign_update(bpy.types.Operator):
    bl_idname = "lightek.sign_update"
    bl_label = "Apply Sign Recipe"
    bl_description = "Update the shared sign in all locations using this asset"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return is_sign(context.scene.lightek_sign_asset)

    def execute(self, context):
        try:
            apply_recipe(context.scene.lightek_sign_asset)
        except (ValueError, RuntimeError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        self.report({"INFO"}, "Updated the sign used by every placement of this asset.")
        return {"FINISHED"}


class LTK_PT_sign_recipes(bpy.types.Panel):
    bl_label = "Sign Recipes"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, context):
        scene, layout = context.scene, self.layout
        recipe = active_recipe(scene)
        layout.prop(scene, "lightek_sign_asset")
        layout.prop(recipe, "face")
        for field in ("title", "subtitle", "width", "height", "depth"):
            layout.prop(recipe, field)
        layout.prop(recipe, "image")
        layout.operator("lightek.sign_load_photo")
        if recipe.face == "PHOTO":
            layout.operator("lightek.sign_reference_view")
        if is_sign(scene.lightek_sign_asset):
            layout.operator("lightek.sign_update")
            layout.operator("lightek.sign_build", text="Build as New Sign")
        else:
            layout.operator("lightek.sign_build")


class LTK_PT_sign_reference(bpy.types.Panel):
    bl_label = "Sign Reference"
    bl_space_type = "IMAGE_EDITOR"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, context):
        self.layout.label(text="Top left, top right, bottom right, bottom left")
        self.layout.operator("lightek.sign_mark_photo")
        self.layout.operator("lightek.sign_reference_view", text="Return to 3D View")


CLASSES = (LTK_SignRecipe, LTK_OT_sign_load_photo, LTK_OT_sign_reference_view, LTK_OT_sign_mark_photo,
           LTK_OT_sign_build, LTK_OT_sign_update, LTK_PT_sign_recipes, LTK_PT_sign_reference)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Collection.lightek_sign_recipe = PointerProperty(type=LTK_SignRecipe)
    bpy.types.Scene.lightek_sign_draft = PointerProperty(type=LTK_SignRecipe)
    bpy.types.Scene.lightek_sign_asset = PointerProperty(
        name="Sign to Edit", type=bpy.types.Collection, poll=lambda _owner, collection: is_sign(collection))


def unregister():
    del bpy.types.Scene.lightek_sign_asset
    del bpy.types.Scene.lightek_sign_draft
    del bpy.types.Collection.lightek_sign_recipe
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
