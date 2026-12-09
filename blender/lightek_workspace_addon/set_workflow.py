"""Assemble reusable assets into sets and stage those sets in separate scenes."""
import bpy
from bpy.props import EnumProperty, PointerProperty, StringProperty

from . import production, set_asset_library

SET_TAG = "lightek_set_assembly"


def is_set(collection):
    return collection is not None and collection.get(SET_TAG) == 1


def is_asset(collection):
    return collection is not None and collection.asset_data is not None and not is_set(collection)


def contains_collection(root, target):
    pending = [root]
    seen = set()
    while pending:
        collection = pending.pop()
        if collection == target:
            return True
        if collection in seen:
            continue
        seen.add(collection)
        pending.extend(collection.children)
        pending.extend(obj.instance_collection for obj in collection.objects
                       if obj.instance_type == "COLLECTION" and obj.instance_collection)
    return False


def collection_instance(collection, parent, name, location):
    instance = bpy.data.objects.new(name, None)
    instance.instance_type = "COLLECTION"
    instance.instance_collection = collection
    instance.empty_display_size = 0.65
    instance.location = location
    parent.objects.link(instance)
    return instance


def fresh_scene(source, name):
    scene = production.new_scene(name, int(source.lightek.fps),
                                 (source.render.resolution_x, source.render.resolution_y),
                                 int(source.lightek.duration))
    scene.unit_settings.system = source.unit_settings.system
    scene.unit_settings.scale_length = source.unit_settings.scale_length
    scene.lightek.fps = source.lightek.fps
    scene.lightek.duration = source.lightek.duration
    return scene


class LTK_SetWorkflow(bpy.types.PropertyGroup):
    asset: PointerProperty(name="Reusable Asset", type=bpy.types.Collection,
                           poll=lambda _settings, collection: is_asset(collection))
    source_set: PointerProperty(name="Set", type=bpy.types.Collection,
                                 poll=lambda _settings, collection: is_set(collection))
    assembly: PointerProperty(type=bpy.types.Collection)


class LTK_OT_asset_from_selection(bpy.types.Operator):
    bl_idname = "lightek.set_make_asset"
    bl_label = "Make Asset from Selection"
    bl_description = "Collect the selected objects as a reusable asset with its placement origin at the 3D cursor"
    bl_options = {"REGISTER", "UNDO"}

    name: StringProperty(name="Asset Name", maxlen=80)

    @classmethod
    def poll(cls, context):
        return context.mode == "OBJECT" and bool(context.selected_objects)

    def invoke(self, context, _event):
        if not self.name and context.active_object:
            self.name = context.active_object.name
        return context.window_manager.invoke_props_dialog(self)

    def execute(self, context):
        name = self.name.strip()
        objects = {obj for selected in context.selected_objects
                   for obj in (selected, *selected.children_recursive)}
        if not name or not objects:
            self.report({"ERROR"}, "Select the asset objects and enter a name.")
            return {"CANCELLED"}
        if any(obj.parent and obj.parent not in objects for obj in objects):
            self.report({"ERROR"}, "Select the root object so the asset can keep its hierarchy.")
            return {"CANCELLED"}
        asset = bpy.data.collections.new(name)
        asset.instance_offset = context.scene.cursor.location
        for obj in sorted(objects, key=lambda item: item.name):
            asset.objects.link(obj)
        asset.use_fake_user = True
        set_asset_library.mark_asset(asset)
        asset.asset_data.description = "Reusable Lightek set component."
        context.scene.lightek_set_workflow.asset = asset
        context.scene.lightek_set_assets.source = asset
        self.report({"INFO"}, f"Made reusable asset {asset.name}.")
        return {"FINISHED"}


class LTK_OT_set_create_assembly(bpy.types.Operator):
    bl_idname = "lightek.set_create_assembly"
    bl_label = "Create Set Assembly"
    bl_description = "Create a separate scene for arranging a reusable location"
    bl_options = {"REGISTER", "UNDO"}

    name: StringProperty(name="Set Name", maxlen=80)

    @classmethod
    def poll(cls, context):
        return context.window is not None and context.mode == "OBJECT"

    def invoke(self, context, _event):
        return context.window_manager.invoke_props_dialog(self)

    def execute(self, context):
        name = self.name.strip()
        if not name:
            self.report({"ERROR"}, "Enter a name for this set.")
            return {"CANCELLED"}
        source = context.scene
        collection = bpy.data.collections.new(name)
        collection[SET_TAG] = 1
        collection.use_fake_user = True
        set_asset_library.mark_asset(collection)
        collection.asset_data.description = "Reusable Lightek set assembly."
        scene = fresh_scene(source, f"Set · {collection.name}")
        scene.collection.children.link(collection)
        settings = scene.lightek_set_workflow
        settings.assembly = settings.source_set = collection
        settings.asset = source.lightek_set_workflow.asset
        source.lightek_set_workflow.source_set = collection
        scene.lightek_set_assets.source = collection
        context.window.scene = scene
        return {"FINISHED"}


def selectable_assembly(view_layer, assembly):
    # A collection may appear more than once in the view-layer tree.
    pending = [view_layer.layer_collection]
    while pending:
        layer = pending.pop()
        if layer.collection == assembly and layer.is_visible and not assembly.hide_select:
            return True
        pending.extend(layer.children)
    return False


class LTK_OT_set_place_asset(bpy.types.Operator):
    bl_idname = "lightek.set_place_asset"
    bl_label = "Place Asset in Set"
    bl_description = "Place a reusable asset at the 3D cursor with an independently adjustable transform"
    bl_options = {"REGISTER", "UNDO"}

    @classmethod
    def poll(cls, context):
        settings = context.scene.lightek_set_workflow
        if context.mode != "OBJECT" or not is_set(settings.assembly) or not is_asset(settings.asset):
            return False
        if not selectable_assembly(context.view_layer, settings.assembly):
            cls.poll_message_set("Show the set collection and enable selection in this view layer.")
            return False
        return True

    def execute(self, context):
        settings = context.scene.lightek_set_workflow
        if contains_collection(settings.asset, settings.assembly):
            self.report({"ERROR"}, "That asset already contains this set.")
            return {"CANCELLED"}
        instance = collection_instance(settings.asset, settings.assembly, settings.asset.name,
                                       context.scene.cursor.location)
        view_layer = context.view_layer
        view_layer.update()
        for obj in context.selected_objects:
            obj.select_set(False)
        instance.select_set(True)
        view_layer.objects.active = instance
        return {"FINISHED"}


class LTK_OT_set_stage_scene(bpy.types.Operator):
    bl_idname = "lightek.set_stage_scene"
    bl_label = "Stage Set in Scene"
    bl_description = "Use the assembled set while keeping scene animation, lighting and cameras separate"
    bl_options = {"REGISTER", "UNDO"}

    destination: EnumProperty(name="Destination", items=[
        ("NEW", "New Scene", "Create a scene with its own cast, lights and cameras"),
        ("CURRENT", "Current Scene", "Place the set in the scene you already have open"),
    ], default="NEW")
    scene_name: StringProperty(name="Scene Name", maxlen=80)

    @classmethod
    def poll(cls, context):
        return (context.window is not None and context.mode == "OBJECT" and
                is_set(context.scene.lightek_set_workflow.source_set))

    def invoke(self, context, _event):
        return context.window_manager.invoke_props_dialog(self)

    def draw(self, _context):
        self.layout.prop(self, "destination")
        if self.destination == "NEW":
            self.layout.prop(self, "scene_name")

    def execute(self, context):
        source = context.scene
        collection = source.lightek_set_workflow.source_set
        if not collection.all_objects:
            self.report({"ERROR"}, "Place at least one asset in the set assembly before staging it.")
            return {"CANCELLED"}
        if self.destination == "CURRENT":
            if contains_collection(source.collection, collection):
                self.report({"INFO"}, "This set is already in the current scene.")
                return {"FINISHED"}
            scene = source
        else:
            scene = fresh_scene(source, self.scene_name.strip() or collection.name + " · Scene")
        collection_instance(collection, scene.collection, collection.name + " · Set", (0, 0, 0))
        scene.lightek_set_workflow.source_set = collection
        context.window.scene = scene
        return {"FINISHED"}


class LTK_OT_set_open_assembly(bpy.types.Operator):
    bl_idname = "lightek.set_open_assembly"
    bl_label = "Open Set Assembly"
    bl_description = "Return to the shared set and edit its asset placement"

    @classmethod
    def poll(cls, context):
        return context.window is not None and is_set(context.scene.lightek_set_workflow.source_set)

    def execute(self, context):
        collection = context.scene.lightek_set_workflow.source_set
        scene = next((item for item in bpy.data.scenes if item.lightek_set_workflow.assembly == collection), None)
        if scene is None:
            scene = fresh_scene(context.scene, f"Set · {collection.name}")
            scene.collection.children.link(collection)
            settings = scene.lightek_set_workflow
            settings.assembly = settings.source_set = collection
            scene.lightek_set_assets.source = collection
        context.window.scene = scene
        return {"FINISHED"}


class LTK_OT_set_export_assembly(bpy.types.Operator):
    bl_idname = "lightek.set_export_assembly"
    bl_label = "Save Set Collection"
    bl_description = "Save this location and the assets it uses as a reusable Blender collection"

    @classmethod
    def poll(cls, context):
        return is_set(context.scene.lightek_set_workflow.source_set)

    def invoke(self, context, _event):
        return self.execute(context)

    def execute(self, context):
        context.scene.lightek_set_assets.source = context.scene.lightek_set_workflow.source_set
        return bpy.ops.lightek.set_asset_save("INVOKE_DEFAULT")


class LTK_PT_set_workflow(bpy.types.Panel):
    bl_label = "Assets → Sets → Scenes"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, context):
        settings = context.scene.lightek_set_workflow
        layout = self.layout
        layout.operator_context = "INVOKE_DEFAULT"
        assets = layout.box()
        assets.label(text="Assets")
        assets.operator("lightek.cad_build")
        assets.operator("lightek.set_make_asset")
        assets.prop(settings, "asset")
        sets = layout.box()
        sets.label(text="Sets")
        sets.operator("lightek.set_create_assembly")
        sets.prop(settings, "source_set")
        sets.operator("lightek.set_open_assembly")
        sets.operator("lightek.set_place_asset")
        sets.operator("lightek.set_export_assembly")
        scenes = layout.box()
        scenes.label(text="Scenes")
        scenes.operator("lightek.set_stage_scene")


CLASSES = (LTK_SetWorkflow, LTK_OT_asset_from_selection, LTK_OT_set_create_assembly, LTK_OT_set_place_asset,
           LTK_OT_set_stage_scene, LTK_OT_set_open_assembly, LTK_OT_set_export_assembly, LTK_PT_set_workflow)


def register():
    for item in CLASSES:
        bpy.utils.register_class(item)
    bpy.types.Scene.lightek_set_workflow = PointerProperty(type=LTK_SetWorkflow)


def unregister():
    del bpy.types.Scene.lightek_set_workflow
    for item in reversed(CLASSES):
        bpy.utils.unregister_class(item)
