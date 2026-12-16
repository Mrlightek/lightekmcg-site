"""Exercise the released add-on through asset, set and scene assembly in Blender."""
import sys
from pathlib import Path

import bpy

package_root, output = sys.argv[sys.argv.index("--") + 1:]
output = Path(output)
output.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, package_root)
bpy.ops.preferences.addon_enable(module="lightek_blender_tools")
from lightek_blender_tools import set_workflow, studio_workspace

assert all(key in dir(bpy.ops.lightek) for menu in studio_workspace.MENUS for key in menu.operations if key)
source = bpy.context.scene
source.name = "Individual assets"
cfg = source.lightek_set_builder
cfg.preset = "DESK"
cfg.asset_name = "Reception desk source"
assert bpy.ops.lightek.cad_build() == {"FINISHED"}
desk = bpy.context.active_object
assert bpy.ops.lightek.set_make_asset(name="Reception desk") == {"FINISHED"}
desk_asset = source.lightek_set_workflow.asset
assert desk in desk_asset.objects[:]
assert desk in source.objects[:]
assert desk_asset.asset_data is not None

cfg.preset = "CHAIR"
cfg.asset_name = "Visitor chair source"
source.cursor.location = (4, 0, 0)
assert bpy.ops.lightek.cad_build() == {"FINISHED"}
assert bpy.ops.lightek.set_make_asset(name="Visitor chair") == {"FINISHED"}
chair_asset = source.lightek_set_workflow.asset
assert tuple(chair_asset.instance_offset) == (4, 0, 0)

assert bpy.ops.lightek.set_create_assembly(name="Clinic waiting room") == {"FINISHED"}
assembly = bpy.context.scene
set_collection = assembly.lightek_set_workflow.assembly
assert assembly != source and len(assembly.objects) == 0
assert set_workflow.is_set(set_collection)
assembly.lightek_set_workflow.asset = desk_asset
assert bpy.ops.lightek.set_place_asset() == {"FINISHED"}
desk_instance = bpy.context.active_object
assert desk_instance.instance_collection == desk_asset
assembly.lightek_set_workflow.asset = chair_asset
for x in (-1.5, 1.5):
    assembly.cursor.location = (x, 2, 0)
    assert bpy.ops.lightek.set_place_asset() == {"FINISHED"}
assert len(set_collection.objects) == 3
assert len(source.objects) == 5

assert bpy.ops.lightek.set_stage_scene(scene_name="Arrival") == {"FINISHED"}
arrival = bpy.context.scene
assert arrival != assembly and arrival.camera is None
assert [obj.instance_collection for obj in arrival.objects] == [set_collection]
assert bpy.ops.lightek.set_stage_scene(destination="CURRENT") == {"FINISHED"}
assert len(arrival.objects) == 1
assert bpy.ops.lightek.set_stage_scene(scene_name="Reception dialogue") == {"FINISHED"}
dialogue = bpy.context.scene
assert dialogue != arrival and dialogue.camera is None
assert [obj.instance_collection for obj in dialogue.objects] == [set_collection]
assert bpy.ops.lightek.set_open_assembly() == {"FINISHED"}
assert bpy.context.scene == assembly
desk_instance.location.z = 0.25
assert next(iter(arrival.objects)).instance_collection.objects[desk_instance.name].location.z == 0.25

preset = str(output / "Clinic waiting room.blend")
assert bpy.ops.lightek.set_asset_save(filepath=preset) == {"FINISHED"}
with bpy.data.libraries.load(preset, assets_only=True) as (stored, target):
    assert set_collection.name in stored.collections
    target.collections = [set_collection.name]
loaded, = target.collections
assert loaded is not set_collection and set_workflow.is_set(loaded)
assert len(loaded.objects) == 3
assert all(obj.instance_collection and obj.instance_collection.objects for obj in loaded.objects)
print(f"STUDIO_SET_WORKFLOW_VERIFIED Blender {bpy.app.version_string}")
