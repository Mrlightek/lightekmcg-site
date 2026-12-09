"""Compose editable production rooms into one shared Blender set."""
from pathlib import Path

import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, PointerProperty, StringProperty
from bpy_extras.io_utils import ImportHelper
from mathutils import Vector

from . import cad_geometry, reference_materials
from .set_asset_library import mark_asset
from .set_builder import meters_per_unit
from .set_workflow import collection_instance, contains_collection, fresh_scene, is_asset, is_set

HOUSE = "lightek_multi_room_set"
ROOM = "lightek_production_room"
ROOT = "lightek_room_origin"
SHELL = "lightek_room_shell"
CEILING = "lightek_room_ceiling"
SHOT_ISOLATED = "lightek_shot_isolated"
SHOT_CEILINGS = "lightek_shot_ceilings"
STYLE = {
    "NEUTRAL": ("Studio Neutral", (.52, .45, .37, 1), "WOOD", (1, .86, .7)),
    "POOL": ("Pool Hall", (.067, .078, .10, 1), "WOOD", (1, .75, .46)),
    "ARENA": ("Tournament Arena", (.16, .13, .11, 1), "STONE", (1, .64, .34)),
    "DINNER": ("Late Dinner", (.21, .071, .055, 1), "WOOD", (1, .72, .46)),
    "CINEMA": ("Cinema", (.038, .035, .066, 1), "FABRIC", (.70, .76, 1)),
    "TROPICAL": ("Tropical Dining", (.23, .40, .31, 1), "WOOD", (1, .85, .63)),
    "HALL": ("Connecting Hall", (.44, .38, .32, 1), "PAVING", (1, .85, .65)),
}


def is_house(group):
    return is_set(group) and not group.library and group.get(HOUSE) == 1


def house_for(scene):
    chosen = scene.lightek_set_workflow.source_set
    return chosen if is_house(chosen) else None


def room_for(scene):
    room = scene.lightek_production_room
    house = house_for(scene)
    if house and room and room.get(ROOM) == 1 and house.children.get(room.name) == room:
        return room
    return None


def pick_room(_scene, collection):
    return collection.get(ROOM) == 1 and not collection.library


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


class LTK_RoomRecipe(bpy.types.PropertyGroup):
    title: StringProperty(name="Room Name", default="New Room", maxlen=80)
    width: FloatProperty(name="Width (m)", min=1, max=60, default=6.4)
    depth: FloatProperty(name="Depth (m)", min=1, max=60, default=5.2)
    height: FloatProperty(name="Height (m)", min=1, max=25, default=3.4)
    open_side: EnumProperty(name="Removable Wall", items=[
        ("NONE", "All Walls", ""), ("FRONT", "Open Front", ""), ("BACK", "Open Back", ""),
        ("LEFT", "Open Left", ""), ("RIGHT", "Open Right", "")], default="NONE")
    doorway: EnumProperty(name="Doorway Wall", items=[
        ("NONE", "No Doorway", ""), ("FRONT", "Front", ""), ("BACK", "Back", ""),
        ("LEFT", "Left", ""), ("RIGHT", "Right", "")], default="FRONT")
    doorway_width: FloatProperty(name="Opening Width (m)", min=.5, max=12, default=1.45)
    doorway_height: FloatProperty(name="Opening Height (m)", min=1, max=9, default=2.45)
    style: EnumProperty(name="Look", items=[(key, value[0], "") for key, value in STYLE.items()])
    wall_material: PointerProperty(name="Wall Material", type=bpy.types.Material)
    floor_material: PointerProperty(name="Floor Material", type=bpy.types.Material)


FIELDS = ("title", "width", "depth", "height", "open_side", "doorway", "doorway_width",
          "doorway_height", "style", "wall_material", "floor_material")


def room_mesh(recipe):
    if not recipe.title.strip():
        raise ValueError("Enter a room name.")
    kind = "ROOM"
    values = cad_geometry.dimensions(kind)
    values.update(width=recipe.width, depth=recipe.depth, height=recipe.height,
                  thickness=.15, door_wall=recipe.doorway if recipe.doorway != recipe.open_side else "NONE",
                  door_width=recipe.doorway_width, door_height=recipe.doorway_height, door_offset=0)
    for wall in ("FRONT", "BACK", "LEFT", "RIGHT"):
        values["wall_" + wall.lower()] = recipe.open_side != wall
    geometry = cad_geometry.mesh_geometry(kind, cad_geometry.validate(kind, values))
    mesh = bpy.data.meshes.new(f"{recipe.title.strip()} · shell")
    mesh.from_pydata(geometry.vertices, [], geometry.faces)
    mesh.update()
    _, color, floor, _ = STYLE[recipe.style]
    mesh.materials.append(recipe.wall_material or color_material(f"Room wall · {recipe.style}", color))
    mesh.materials.append(recipe.floor_material or reference_materials.material(floor))
    mesh.polygons.foreach_set("material_index", geometry.slots)
    uv = mesh.uv_layers.new(name="Room Surface").data
    for face in mesh.polygons:
        coords = [mesh.vertices[index].co for index in face.vertices]
        axes = sorted(range(3), key=lambda i: max(p[i] for p in coords) - min(p[i] for p in coords))[-2:]
        for index, vertex in zip(face.loop_indices, coords):
            uv[index].uv = vertex[axes[1]], vertex[axes[0]]
    return mesh


def color_material(name, color, glow=0, metal=0):
    saved = bpy.data.materials.get(name)
    if saved and not saved.library and saved.get("lightek_room_material"):
        return saved
    surface, shader = reference_materials.base_material(name)
    surface["lightek_room_material"] = True
    surface.diffuse_color = color
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Roughness"].default_value = .68 if not metal else .35
    shader.inputs["Metallic"].default_value = metal
    if glow:
        (shader.inputs.get("Emission Color") or shader.inputs["Emission"]).default_value = color
        shader.inputs["Emission Strength"].default_value = glow
    return surface


def room_origin(room):
    return next((obj for obj in room.objects if obj.get(ROOT) == 1 and obj.type == "EMPTY"), None)


def set_ceiling_dimensions(roof, recipe):
    roof.location = (0, 0, recipe.height + .065)
    roof.scale = (recipe.width + .30, recipe.depth + .30, .13)


def ceiling_layer(room_layer):
    return next((child for child in room_layer.children if child.collection.get(CEILING) == 1), None)


def set_new_room_visibility(house, room, assembly_view):
    ceiling_layer(assembly_view.layer_collection.children[house.name].children[room.name]).exclude = True
    for scene in bpy.data.scenes:
        if house_for(scene) != house:
            continue
        assembly = scene.lightek_set_workflow.assembly == house
        shot_room = room_for(scene)
        if not assembly and not shot_room:
            continue
        for view in scene.view_layers:
            house_layer = view.layer_collection.children.get(house.name)
            if not house_layer:
                continue
            new_layer = house_layer.children[room.name]
            if assembly:
                ceiling_layer(new_layer).exclude = True
                continue
            # For older shot scenes, read the settings from their existing layer exclusions.
            shot_layer = house_layer.children.get(shot_room.name)
            if not shot_layer:
                continue
            old_ceiling = ceiling_layer(shot_layer)
            other_layers = [item for item in house_layer.children if item not in (shot_layer, new_layer)]
            isolated = scene.get(SHOT_ISOLATED, bool(other_layers) and all(item.exclude for item in other_layers))
            show_ceilings = scene.get(SHOT_CEILINGS, not old_ceiling or not old_ceiling.exclude)
            new_layer.exclude = isolated
            ceiling_layer(new_layer).exclude = not show_ceilings


def add_room(house, recipe, center, units, view_layer):
    mesh = room_mesh(recipe)
    group = bpy.data.collections.new(recipe.title.strip())
    group[ROOM] = 1
    house.children.link(group)
    root = bpy.data.objects.new(f"{group.name} · origin", None)
    root[ROOT] = 1
    root.empty_display_size = .35
    root.location = center
    root.scale = (1 / units,) * 3
    group.objects.link(root)
    shell = bpy.data.objects.new(mesh.name, mesh)
    shell[SHELL] = 1
    shell.parent = root
    group.objects.link(shell)
    from . import add_box

    ceiling = bpy.data.collections.new(f"{group.name} · ceiling")
    ceiling[CEILING] = 1
    group.children.link(ceiling)
    roof = add_box(ceiling, "Ceiling", (0, 0, 0), (1, 1, 1), mesh.materials[0])
    roof.parent = root
    set_ceiling_dimensions(roof, recipe)
    set_new_room_visibility(house, group, view_layer)
    for field in FIELDS:
        setattr(group.lightek_room_recipe, field, getattr(recipe, field))
    return group


def update_room(room):
    shell = next((o for o in room.objects if o.get(SHELL) == 1 and o.type == "MESH"), None)
    if not shell:
        raise ValueError("Restore the room shell before applying its recipe.")
    recipe = room.lightek_room_recipe
    replacement = room_mesh(recipe)
    old = shell.data
    shell.data = replacement
    ceiling = next((child for child in room.children if child.get(CEILING) == 1), None)
    if ceiling and len(ceiling.objects) == 1:
        roof = ceiling.objects[0]
        set_ceiling_dimensions(roof, recipe)
        roof.data.materials[0] = replacement.materials[0]
    if not old.users:
        bpy.data.meshes.remove(old)
    room.name = recipe.title.strip()


def create_house(context, name):
    if bpy.ops.lightek.set_create_assembly(name=name) != {"FINISHED"}:
        raise ValueError("Could not open a new set assembly.")
    scene = context.window.scene
    house = scene.lightek_set_workflow.assembly
    house[HOUSE] = 1
    house.asset_data.description = "Multi-room production set with reusable rooms and standalone shot scenes."
    return scene, house


def room_shot(context, name, room, room_only, show_ceilings=True):
    source = context.window.scene
    house = house_for(source)
    origin = room_origin(room)
    if not house or not origin:
        raise ValueError("Select a production room with an origin.")
    recipe = room.lightek_room_recipe
    context.view_layer.update()
    transform = origin.matrix_world.copy()
    scene = fresh_scene(source, name.strip() or f"{room.name} · Wide")
    scene.lightek_set_workflow.source_set = house
    scene.lightek_production_room = room
    scene[SHOT_ISOLATED] = room_only
    scene[SHOT_CEILINGS] = show_ceilings
    scene.collection.children.link(house)
    layer = scene.view_layers[0].layer_collection.children.get(house.name)
    for item in layer.children:
        if room_only:
            item.exclude = item.collection != room
        ceiling = ceiling_layer(item)
        if ceiling:
            ceiling.exclude = not show_ceilings
    unit = transform.to_scale().x
    lens = bpy.data.cameras.new(f"{scene.name} · lens")
    lens.lens = 23
    lens.clip_start = .03 * unit
    camera = bpy.data.objects.new(f"{scene.name} · camera", lens)
    scene.collection.objects.link(camera)
    camera.location = transform @ Vector((recipe.width*.41, -recipe.depth*.43, min(recipe.height*.62, 1.76)))
    aim(camera, transform @ Vector((-recipe.width*.20, recipe.depth*.14, min(recipe.height*.40, 1.05))))
    scene.camera = camera
    temp = STYLE[recipe.style][3]
    for label, location, target, power, size, color in (
        ("Key", (-.30, -.12, .82), (0, .10, .22), 510, 2.7, temp),
        ("Fill", (.34, -.23, .65), (-.12, 0, .23), 230, 2.1, (.68, .77, 1)),
        ("Practical", (0, .35, .78), (.12, .20, .24), 200, 1.2, temp),
    ):
        lamp = bpy.data.lights.new(f"{scene.name} · {label}", "AREA")
        lamp.energy, lamp.size, lamp.color = power * unit**2, size * unit, color
        lamp_object = bpy.data.objects.new(lamp.name, lamp)
        scene.collection.objects.link(lamp_object)
        dimensions = (recipe.width, recipe.depth, recipe.height)
        lamp_object.location = transform @ Vector([a*b for a,b in zip(location, dimensions)])
        aim(lamp_object, transform @ Vector([a*b for a,b in zip(target, dimensions)]))
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 32
        scene.cycles.use_denoising = True
    context.window.scene = scene
    return scene


class LTK_OT_production_set_new(bpy.types.Operator):
    bl_idname = "lightek.production_set_new"
    bl_label = "New Production Set"
    bl_options = {"UNDO"}

    name: StringProperty(name="Set Name", default="My Production House", maxlen=80)

    @classmethod
    def poll(cls, context):
        return context.window is not None and context.mode == "OBJECT"

    def invoke(self, context, _event):
        return context.window_manager.invoke_props_dialog(self)

    def execute(self, context):
        try:
            create_house(context, self.name.strip())
        except ValueError as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


class LTK_OT_production_room_add(bpy.types.Operator):
    bl_idname = "lightek.production_room_add"
    bl_label = "Add Room at Cursor"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        scene = context.scene
        house = house_for(scene)
        return house is not None and scene.lightek_set_workflow.assembly == house

    def execute(self, context):
        scene = context.scene
        try:
            room = add_room(house_for(scene), scene.lightek_room_draft, scene.cursor.location,
                            meters_per_unit(scene), context.view_layer)
        except (RuntimeError, ValueError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        scene.lightek_production_room = room
        return {"FINISHED"}


class LTK_OT_production_room_apply(bpy.types.Operator):
    bl_idname = "lightek.production_room_apply"
    bl_label = "Update Room Shell"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return room_for(context.scene) is not None

    def execute(self, context):
        try:
            update_room(room_for(context.scene))
        except (RuntimeError, ValueError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


class LTK_OT_production_room_place(bpy.types.Operator):
    bl_idname = "lightek.production_room_place"
    bl_label = "Place Asset in Room"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return (LTK_OT_production_room_add.poll(context) and room_for(context.scene) is not None
                and is_asset(context.scene.lightek_set_workflow.asset))

    def execute(self, context):
        scene = context.scene
        asset = scene.lightek_set_workflow.asset
        room, house = room_for(scene), house_for(scene)
        if contains_collection(asset, house) or contains_collection(asset, room):
            self.report({"ERROR"}, "Choose an asset that does not contain this set or room.")
            return {"CANCELLED"}
        origin = room_origin(room)
        if not origin:
            self.report({"ERROR"}, "Restore the room origin before placing assets.")
            return {"CANCELLED"}
        instance = collection_instance(asset, room, asset.name, scene.cursor.location)
        context.view_layer.update()
        transform = instance.matrix_world.copy()
        instance.parent = origin
        instance.matrix_parent_inverse = origin.matrix_world.inverted()
        instance.matrix_world = transform
        return {"FINISHED"}


class LTK_OT_production_room_shot(bpy.types.Operator):
    bl_idname = "lightek.production_room_shot"
    bl_label = "Create Room Shot"
    bl_options = {"UNDO"}

    name: StringProperty(name="Shot Scene Name", maxlen=80)
    room_only: BoolProperty(name="Isolate This Room in the Shot", default=False)
    show_ceilings: BoolProperty(name="Show Ceilings", default=True)

    @classmethod
    def poll(cls, context):
        return context.window is not None and room_for(context.scene) is not None

    def invoke(self, context, _event):
        self.name = f"{room_for(context.scene).name} · Wide"
        return context.window_manager.invoke_props_dialog(self)

    def execute(self, context):
        try:
            room_shot(context, self.name, room_for(context.scene), self.room_only, self.show_ceilings)
        except (RuntimeError, ValueError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


class LTK_OT_production_room_reference(bpy.types.Operator, ImportHelper):
    bl_idname = "lightek.production_room_reference"
    bl_label = "Load Room Reference"
    filter_glob: StringProperty(default="*.jpg;*.jpeg;*.png;*.webp", options={"HIDDEN"})

    @classmethod
    def poll(cls, context):
        return room_for(context.scene) is not None

    def execute(self, context):
        try:
            if Path(self.filepath).suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
                raise ValueError("Choose a JPEG, PNG, or WebP reference photo.")
            image = bpy.data.images.load(self.filepath, check_existing=True)
            if not all(image.size):
                raise ValueError("Blender could not read the image.")
            if not image.packed_file:
                image.pack()
            room_for(context.scene).lightek_asset_reference.image = image
        except (RuntimeError, ValueError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


class LTK_OT_production_date_house(bpy.types.Operator):
    bl_idname = "lightek.production_date_house"
    bl_label = "Build Date Night House"
    bl_description = "Build a shared house and five staged room shots from the date sequence"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return context.window is not None and context.mode == "OBJECT"

    def execute(self, context):
        from .date_house import build

        try:
            build(context)
        except (RuntimeError, ValueError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


def draw_room(layout, recipe):
    for field in ("title", "style", "width", "depth", "height", "open_side", "doorway"):
        layout.prop(recipe, field)
    if recipe.doorway != "NONE":
        layout.prop(recipe, "doorway_width")
        layout.prop(recipe, "doorway_height")
    layout.prop(recipe, "wall_material")
    layout.prop(recipe, "floor_material")


class LTK_PT_production_sets(bpy.types.Panel):
    bl_label = "Production Sets"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, context):
        scene, layout = context.scene, self.layout
        house = house_for(scene)
        layout.operator("lightek.production_set_new")
        layout.operator("lightek.production_date_house")
        layout.prop(scene.lightek_set_workflow, "source_set", text="Set")
        if not house:
            return
        layout.operator("lightek.set_open_assembly", text="Open House Assembly")
        layout.prop(scene, "lightek_production_room")
        room = room_for(scene)
        if room:
            layout.operator("lightek.production_room_shot")
            if scene.lightek_set_workflow.assembly == house:
                layout.prop(scene.lightek_set_workflow, "asset")
                layout.operator("lightek.production_room_place")
            ref = room.lightek_asset_reference
            layout.prop(ref, "image")
            layout.operator("lightek.production_room_reference")
            layout.prop(ref, "direction")
            draw_room(layout, room.lightek_room_recipe)
            layout.operator("lightek.production_room_apply")
        if scene.lightek_set_workflow.assembly == house:
            new_room = layout.box()
            new_room.label(text="New Room")
            draw_room(new_room, scene.lightek_room_draft)
            new_room.operator("lightek.production_room_add")
        layout.operator("lightek.set_export_assembly", text="Save Production Set")


CLASSES = (LTK_RoomRecipe, LTK_OT_production_set_new, LTK_OT_production_room_add,
           LTK_OT_production_room_apply, LTK_OT_production_room_place, LTK_OT_production_room_shot,
           LTK_OT_production_room_reference, LTK_OT_production_date_house, LTK_PT_production_sets)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Collection.lightek_room_recipe = PointerProperty(type=LTK_RoomRecipe)
    bpy.types.Scene.lightek_room_draft = PointerProperty(type=LTK_RoomRecipe)
    bpy.types.Scene.lightek_production_room = PointerProperty(name="Room", type=bpy.types.Collection, poll=pick_room)


def unregister():
    del bpy.types.Scene.lightek_production_room
    del bpy.types.Scene.lightek_room_draft
    del bpy.types.Collection.lightek_room_recipe
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
