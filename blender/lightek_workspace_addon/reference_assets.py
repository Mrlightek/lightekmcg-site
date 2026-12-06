"""A shared entry point for assembling, referencing and revising Studio assets."""
from math import isfinite
from pathlib import Path

import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, IntProperty, PointerProperty, StringProperty
from bpy_extras.io_utils import ImportHelper

from . import chair_geometry, reference_geometry as geometry, reference_materials as materials
from .set_asset_library import mark_asset
from .set_builder import meters_per_unit
from .set_workflow import collection_instance, is_set

TAG = "lightek_reference_asset_version"
RECIPE_FIELDS = ("kind", "title", "width", "depth", "height", "opening_width", "opening_height",
                 "open_front", "door_open", "pool_shape", "corner_radius", "deck_width", "full_court",
                 "grass_density", "seed", "finish", "chair_style", "seat_height", "back_recline", "seams", "frame_finish")


def load_defaults(recipe, _context):
    label, _, dimensions = geometry.CATALOG[recipe.kind]
    recipe.title = label
    recipe.width, recipe.depth, recipe.height = dimensions
    recipe.opening_width = 3.02 if recipe.kind == "ROOM" else 1.01
    recipe.opening_height = 2.12
    recipe.finish = None
    recipe.frame_finish = None


class LTK_ReferenceRecipe(bpy.types.PropertyGroup):
    kind: EnumProperty(name="Asset", items=[(key, name, category)
                                           for key, (name, category, _) in geometry.CATALOG.items()],
                       default="ROOM", update=load_defaults)
    title: StringProperty(name="Asset Name", default="Room shell", maxlen=80)
    width: FloatProperty(name="Width (m)", default=7, min=.08, max=150)
    depth: FloatProperty(name="Length / Depth (m)", default=5, min=.025, max=150)
    height: FloatProperty(name="Height (m)", default=2.8, min=.015, max=50)
    opening_width: FloatProperty(name="Opening Width (m)", default=3.02, min=0, max=40)
    opening_height: FloatProperty(name="Opening Height (m)", default=2.12, min=.1, max=15)
    open_front: BoolProperty(name="Open Front for Camera", default=True)
    door_open: FloatProperty(name="Slide Open", default=0, min=0, max=1, subtype="FACTOR")
    pool_shape: EnumProperty(name="Pool Outline", items=[("RECT", "Rectangle", ""),
                                                        ("ROUNDED", "Rounded Rectangle", ""),
                                                        ("OVAL", "Oval", "")], default="ROUNDED")
    corner_radius: FloatProperty(name="Corner Radius (m)", default=.65, min=.02, max=30)
    deck_width: FloatProperty(name="Deck Width (m)", default=1.1, min=.1, max=15)
    full_court: BoolProperty(name="Full Court (Two Baskets)", default=False)
    grass_density: FloatProperty(name="Blades per m²", default=12, min=0, max=200)
    seed: IntProperty(name="Variation Seed", default=15, min=0)
    finish: PointerProperty(name="Surface Material", type=bpy.types.Material)
    chair_style: EnumProperty(name="Chair Style", items=chair_geometry.STYLES, default="DINING")
    seat_height: FloatProperty(name="Seat Height (m)", default=.46, min=.18, max=2)
    back_recline: FloatProperty(name="Back Recline (degrees)", default=9, min=0, max=37)
    seams: BoolProperty(name="Cushion Piping", default=True)
    frame_finish: PointerProperty(name="Frame Material", type=bpy.types.Material)


class LTK_AssetReference(bpy.types.PropertyGroup):
    image: PointerProperty(name="Reference Photo", type=bpy.types.Image)
    direction: StringProperty(name="Design Notes", maxlen=1200)


def selected_asset(scene):
    return scene.lightek_set_workflow.asset


def is_recipe(asset):
    return asset is not None and not asset.library and asset.get(TAG) == 1


def recipe_target(scene):
    asset = selected_asset(scene)
    return asset.lightek_reference_recipe if is_recipe(asset) else scene.lightek_reference_draft


def copy_fields(source, target):
    for key in RECIPE_FIELDS:
        setattr(target, key, getattr(source, key))


def remember_reference(source, target):
    target.image, target.direction = source.image, source.direction


def pack(reference):
    image = reference.image
    if image and image.source == "FILE" and image.packed_file is None:
        image.pack()


def validate(recipe):
    if not recipe.title.strip():
        raise ValueError("Enter a name for the asset.")
    if not all(isfinite(value) and value > 0 for value in (recipe.width, recipe.depth, recipe.height)):
        raise ValueError("Enter positive asset dimensions.")
    if recipe.kind == "CHAIR" and (min(recipe.width, recipe.depth) < .32
                                   or recipe.height - recipe.seat_height < .19):
        raise ValueError("Use a chair at least 0.32 m wide and deep and leave room for the back above the seat.")
    if recipe.kind in {"GLASS", "SLIDER"} and (recipe.width < .45 or recipe.height < .55):
        raise ValueError("Use a door at least 0.45 m wide and 0.55 m high.")
    if recipe.kind == "POOL" and min(recipe.width, recipe.depth, recipe.height) < .35:
        raise ValueError("Use pool dimensions of at least 0.35 m.")
    if recipe.kind == "COURT" and min(recipe.width, recipe.depth) < 2:
        raise ValueError("Court width and length must be at least 2 m.")


def build_mesh(recipe):
    validate(recipe)
    spec = geometry.generate(recipe)
    mesh = bpy.data.meshes.new(recipe.title.strip())
    try:
        mesh.from_pydata(spec.vertices, [], spec.faces)
        mesh.update()
        if mesh.validate():
            raise ValueError("These dimensions created invalid faces. Adjust the recipe and try again.")
        structure = {"ROOM": "WOOD", "POOL": "PAVING", "CHAIR": "WOOD"}
        fallback = {
            "finish": recipe.finish or materials.material(geometry.FINISHES[recipe.kind]),
            "structure": materials.material(structure.get(recipe.kind, "METAL")),
            "glass": materials.material("GLASS"), "water": materials.material("WATER"),
            "lines": materials.material("LINES"),
            "foliage": materials.material("GRASS" if recipe.kind == "GRASS" else "FOLIAGE"),
            "soil": materials.material("SOIL"),
        }
        if recipe.kind == "CHAIR":
            from . import furniture_materials
            upholstery, frame, piping = chair_geometry.DEFAULT_FINISHES[recipe.chair_style]
            fallback["finish"] = recipe.finish or furniture_materials.material(upholstery)
            fallback["structure"] = recipe.frame_finish or (
                materials.material(frame) if frame in materials.PALETTE else furniture_materials.material(frame))
            fallback["lines"] = furniture_materials.material(piping)
        for slot in geometry.SLOTS:
            mesh.materials.append(fallback[slot])
        mesh.polygons.foreach_set("material_index", spec.slots)
        if spec.smooth:
            mesh.polygons.foreach_set("use_smooth", [i in spec.smooth for i in range(len(spec.faces))])
        uv = mesh.uv_layers.new(name="Surface UV").data
        for polygon, coords in zip(mesh.polygons, spec.uv_faces):
            for index, position in zip(polygon.loop_indices, coords):
                uv[index].uv = position
        return mesh
    except Exception:
        bpy.data.meshes.remove(mesh)
        raise


def create_asset(scene, recipe, reference, origin):
    pack(reference)
    mesh = build_mesh(recipe)
    group = bpy.data.collections.new(recipe.title.strip())
    group[TAG] = 1
    group.use_fake_user = True
    group.instance_offset = origin
    asset = bpy.data.objects.new(recipe.title.strip(), mesh)
    asset["lightek_generated_reference_mesh"] = 1
    group.objects.link(asset)
    asset.location = origin
    asset.scale = (1 / meters_per_unit(scene),) * 3
    if recipe.kind in {"GLASS", "SLIDER", "DESK", "CHAIR", "TABLE", "SOFA", "BOOKCASE"}:
        bevel = asset.modifiers.new("Soft edges", "BEVEL")
        bevel.width = .012
        bevel.segments = 3
    mark_asset(group)
    group.asset_data.author = "Lightek Studio"
    group.asset_data.tags.new(geometry.CATALOG[recipe.kind][1], skip_if_exists=True)
    copy_fields(recipe, group.lightek_reference_recipe)
    remember_reference(reference, group.lightek_asset_reference)
    remember_finishes(group, recipe)
    if not is_set(scene.lightek_set_workflow.assembly):
        scene.collection.children.link(group)
    return group


def remember_finishes(group, recipe):
    for key, value in (("lightek_approved_finish", recipe.finish),
                       ("lightek_approved_frame", recipe.frame_finish)):
        if value:
            group[key] = value
        elif key in group:
            del group[key]


def regenerate(group):
    recipe = group.lightek_reference_recipe
    asset = next((item for item in group.objects if item.get("lightek_generated_reference_mesh") == 1
                  and item.type == "MESH" and not item.library), None)
    if asset is None:
        raise ValueError("The generated mesh is missing. Restore it or build a new asset.")
    pack(group.lightek_asset_reference)
    replacement = build_mesh(recipe)
    previous = asset.data
    previous_finish = group.get("lightek_approved_finish")
    changed_finish = recipe.finish != previous_finish
    changed_frame = recipe.frame_finish != group.get("lightek_approved_frame")
    for index, old in enumerate(previous.materials):
        if index >= len(replacement.materials) or not old:
            continue
        slot = geometry.SLOTS[index]
        generated = old.get("lightek_library_material") is not None
        if (slot == "finish" and changed_finish) or (slot == "structure" and changed_frame):
            continue
        if not generated or (slot == "finish" and recipe.finish) or (slot == "structure" and recipe.frame_finish):
            replacement.materials[index] = old
    asset.data = replacement
    remember_finishes(group, recipe)
    if not previous.users:
        bpy.data.meshes.remove(previous)


class LTK_OT_reference_build(bpy.types.Operator):
    bl_idname = "lightek.reference_build"
    bl_label = "Build Reference Asset"
    bl_options = {"UNDO"}

    def execute(self, context):
        scene = context.scene
        selected = selected_asset(scene)
        recipe = recipe_target(scene)
        reference = selected.lightek_asset_reference if is_recipe(selected) else scene.lightek_asset_reference
        try:
            group = create_asset(scene, recipe, reference, scene.cursor.location)
        except (ValueError, RuntimeError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        scene.lightek_set_workflow.asset = scene.lightek_set_assets.source = group
        self.report({"INFO"}, f"Built {group.name}. Ready to place in a set.")
        return {"FINISHED"}


class LTK_OT_reference_update(bpy.types.Operator):
    bl_idname = "lightek.reference_update"
    bl_label = "Update Shared Asset"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return is_recipe(selected_asset(context.scene))

    def execute(self, context):
        try:
            regenerate(selected_asset(context.scene))
        except (ValueError, RuntimeError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


def reference_target(scene):
    asset = selected_asset(scene)
    return asset.lightek_asset_reference if asset and not asset.library else scene.lightek_asset_reference


class LTK_OT_reference_load(bpy.types.Operator, ImportHelper):
    bl_idname = "lightek.reference_load"
    bl_label = "Load Reference Photo"
    filter_glob: StringProperty(default="*.png;*.jpg;*.jpeg;*.webp", options={"HIDDEN"})

    def execute(self, context):
        if Path(self.filepath).suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            self.report({"ERROR"}, "Choose a local JPEG, PNG, or WebP.")
            return {"CANCELLED"}
        try:
            image = bpy.data.images.load(self.filepath, check_existing=True)
            if not all(image.size):
                raise ValueError("Blender could not read the image.")
            if not image.packed_file:
                image.pack()
        except (ValueError, RuntimeError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        reference_target(context.scene).image = image
        return {"FINISHED"}


class LTK_OT_reference_view(bpy.types.Operator):
    bl_idname = "lightek.reference_view"
    bl_label = "View Asset Reference"

    @classmethod
    def poll(cls, context):
        return bool(context.area and context.area.type in {"VIEW_3D", "IMAGE_EDITOR"})

    def execute(self, context):
        area = context.area
        if area.type == "IMAGE_EDITOR":
            area.type = "VIEW_3D"
        else:
            image = reference_target(context.scene).image
            if not image:
                self.report({"ERROR"}, "Load a reference photo first.")
                return {"CANCELLED"}
            area.ui_type = "IMAGE_EDITOR"
            area.spaces.active.image = image
            area.spaces.active.show_region_ui = True
        return {"FINISHED"}


class LTK_OT_reference_pack(bpy.types.Operator):
    bl_idname = "lightek.reference_pack"
    bl_label = "Save Reference on Asset"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        asset = selected_asset(context.scene)
        return asset is not None and not asset.library

    def execute(self, context):
        scene = context.scene
        asset = selected_asset(scene)
        reference = scene.lightek_asset_reference
        if reference.image:
            try:
                pack(reference)
            except RuntimeError as error:
                self.report({"ERROR"}, str(error))
                return {"CANCELLED"}
        remember_reference(reference, asset.lightek_asset_reference)
        return {"FINISHED"}


class LTK_OT_reference_materials(bpy.types.Operator):
    bl_idname = "lightek.reference_materials"
    bl_label = "Add Starter Materials"
    bl_options = {"UNDO"}

    def execute(self, _context):
        for key in materials.PALETTE:
            materials.material(key)
        self.report({"INFO"}, f"{len(materials.PALETTE)} reusable materials are available in this file.")
        return {"FINISHED"}


class LTK_OT_reference_photo_material(bpy.types.Operator):
    bl_idname = "lightek.reference_photo_material"
    bl_label = "Make Photo Texture"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return bool(reference_target(context.scene).image)

    def execute(self, context):
        scene = context.scene
        reference = reference_target(scene)
        try:
            pack(reference)
            surface = materials.photo_material(reference.image)
        except RuntimeError as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        recipe_target(scene).finish = surface
        self.report({"INFO"}, "Photo material saved. Build or update the asset to use it as the surface.")
        return {"FINISHED"}


class LTK_OT_reference_save(bpy.types.Operator):
    bl_idname = "lightek.reference_save"
    bl_label = "Save Library Asset"

    @classmethod
    def poll(cls, context):
        asset = selected_asset(context.scene)
        return asset is not None and not asset.library

    def invoke(self, context, _event):
        asset = selected_asset(context.scene)
        try:
            pack(asset.lightek_asset_reference)
        except RuntimeError as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        context.scene.lightek_set_assets.source = asset
        return bpy.ops.lightek.set_asset_save("INVOKE_DEFAULT")

    def execute(self, context):
        return self.invoke(context, None)


class LTK_OT_reference_showcase(bpy.types.Operator):
    bl_idname = "lightek.reference_showcase"
    bl_label = "Build Dream Home Example"
    bl_description = "Build an editable room and yard with separately reusable assets"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return context.window is not None and context.mode == "OBJECT"

    def execute(self, context):
        source = context.scene
        if bpy.ops.lightek.set_create_assembly(name="Dream Home · Room and Yard") != {"FINISHED"}:
            return {"CANCELLED"}
        scene = context.scene
        state, draft = scene.lightek_set_workflow, scene.lightek_reference_draft
        reference = scene.lightek_asset_reference
        units = meters_per_unit(scene)
        plan = [
            ("ROOM", (0, 0, 0), None),
            ("SLIDER", (0, 2.50, 0), None),
            ("SOFA", (-1.65, 1.10, 0), None),
            ("TABLE", (-1.65, .02, 0), None),
            ("BOOKCASE", (2.8, -.85, 0), None),
            ("PLANTER", (2.5, 1.75, 0), None),
            ("POOL", (-4.5, 9.45, 0), None),
            ("COURT", (6.35, 10.5, 0), (9, 11, .12)),
            ("GRASS", (-9.15, 9.4, -.015), (3, 10.50, .08)),
            ("GRASS", (-.4, 9.4, -.015), (1.28, 10.5, .08)),
            ("GRASS", (1.5, 4.15, -.015), (17, 1.1, .08)),
            ("TREE", (-9.15, 10.4, 0), None),
            ("ROCK", (-8.55, 6.2, 0), None),
        ]
        try:
            for kind, coords, size in plan:
                draft.kind = kind
                if size:
                    draft.width, draft.depth, draft.height = size
                if kind == "SLIDER":
                    draft.door_open = .42
                if kind == "POOL":
                    draft.pool_shape = "ROUNDED"
                group = create_asset(scene, draft, reference, scene.cursor.location)
                collection_instance(group, state.assembly, group.name,
                                    tuple(value / units for value in coords))
                state.asset = group
                scene.lightek_set_assets.source = group
        except (RuntimeError, ValueError) as error:
            context.window.scene = source
            self.report({"ERROR"}, f"Example stopped after building part of the set: {error}")
            return {"FINISHED"}  # Blender can undo a partially completed example.
        self.report({"INFO"}, "Built the room and yard. Each piece is an editable library asset.")
        return {"FINISHED"}


def draw_recipe(layout, recipe):
    layout.prop(recipe, "kind")
    layout.label(text=geometry.CATALOG[recipe.kind][1])
    for attr in ("title", "width", "depth"):
        layout.prop(recipe, attr)
    layout.prop(recipe, "height", text="Basin Depth (m)" if recipe.kind == "POOL" else "Height (m)")
    if recipe.kind in {"ROOM", "WALL"}:
        layout.prop(recipe, "opening_width")
        if recipe.opening_width:
            layout.prop(recipe, "opening_height")
        if recipe.kind == "ROOM":
            layout.prop(recipe, "open_front")
    if recipe.kind == "SLIDER":
        layout.prop(recipe, "door_open")
    if recipe.kind == "POOL":
        layout.prop(recipe, "pool_shape")
        if recipe.pool_shape == "ROUNDED":
            layout.prop(recipe, "corner_radius")
        layout.prop(recipe, "deck_width")
    if recipe.kind == "COURT":
        layout.prop(recipe, "full_court")
    if recipe.kind == "GRASS":
        layout.prop(recipe, "grass_density")
    if recipe.kind in {"TREE", "PLANTER", "ROCK", "GRASS"}:
        layout.prop(recipe, "seed")
    if recipe.kind == "CHAIR":
        for attr in ("chair_style", "seat_height", "back_recline", "seams", "frame_finish"):
            layout.prop(recipe, attr)
    layout.prop(recipe, "finish")


class LTK_PT_reference_assets(bpy.types.Panel):
    bl_label = "Reference Assets"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, context):
        scene, layout = context.scene, self.layout
        asset = selected_asset(scene)
        layout.prop(scene.lightek_set_workflow, "asset", text="Library Asset")
        library = layout.box()
        library.operator("lightek.set_asset_append", text="Open Library Collection")
        library.operator("lightek.reference_save")
        library.operator("lightek.set_place_asset")
        layout.operator("lightek.reference_showcase")
        reference = reference_target(scene)
        photo = layout.box()
        photo.prop(reference, "image")
        photo.prop(reference, "direction")
        photo.operator("lightek.reference_load")
        if reference.image:
            photo.operator("lightek.reference_view")
            if not asset or is_recipe(asset):
                photo.operator("lightek.reference_photo_material")
        layout.operator("lightek.reference_materials")
        if not asset or is_recipe(asset):
            draw_recipe(layout, recipe_target(scene))
            if asset:
                layout.operator("lightek.reference_update")
                layout.operator("lightek.reference_build", text="Build an Independent Copy")
            else:
                layout.operator("lightek.reference_build")
        else:
            if scene.lightek_asset_reference.image or scene.lightek_asset_reference.direction:
                layout.operator("lightek.reference_pack", text="Copy Draft Reference to Asset")
            if asset.get("lightek_procedural_sign") == 1:
                layout.label(text="Edit the sign in Sign Recipes.")
            else:
                layout.label(text="Edit the geometry or rig in its authoring tools.")
        layout.operator("lightek.create_character", text="Create Rigged Character")
        layout.operator("lightek.set_make_asset", text="Save Selected Model or Rig as Asset")


class LTK_PT_reference_photo(bpy.types.Panel):
    bl_label = "Asset Reference"
    bl_space_type = "IMAGE_EDITOR"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, _context):
        self.layout.operator("lightek.reference_view", text="Return to 3D View")


CLASSES = (LTK_ReferenceRecipe, LTK_AssetReference, LTK_OT_reference_build, LTK_OT_reference_update,
           LTK_OT_reference_load, LTK_OT_reference_view, LTK_OT_reference_pack, LTK_OT_reference_materials,
           LTK_OT_reference_photo_material, LTK_OT_reference_save, LTK_OT_reference_showcase,
           LTK_PT_reference_assets, LTK_PT_reference_photo)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Collection.lightek_reference_recipe = PointerProperty(type=LTK_ReferenceRecipe)
    bpy.types.Collection.lightek_asset_reference = PointerProperty(type=LTK_AssetReference)
    bpy.types.Scene.lightek_reference_draft = PointerProperty(type=LTK_ReferenceRecipe)
    bpy.types.Scene.lightek_asset_reference = PointerProperty(type=LTK_AssetReference)


def unregister():
    del bpy.types.Scene.lightek_asset_reference
    del bpy.types.Scene.lightek_reference_draft
    del bpy.types.Collection.lightek_asset_reference
    del bpy.types.Collection.lightek_reference_recipe
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
