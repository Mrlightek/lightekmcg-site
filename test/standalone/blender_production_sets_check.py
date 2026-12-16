"""Verify the production house, shared room revisions, and portable references."""
import sys
from pathlib import Path

import bpy

package_root, output_dir, reference = sys.argv[sys.argv.index("--") + 1:]
output = Path(output_dir)
output.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, package_root)
bpy.ops.preferences.addon_enable(module="lightek_blender_tools")
from lightek_blender_tools import date_house, production_sets, studio_workspace

assert all(key in dir(bpy.ops.lightek) for menu in studio_workspace.MENUS for key in menu.operations if key)
assert bpy.ops.lightek.production_date_house() == {"FINISHED"}
assembly = bpy.context.scene
house = production_sets.house_for(assembly)
assert production_sets.is_house(house)
rooms = [child for child in house.children if child.get(production_sets.ROOM) == 1]
assert len(rooms) == len(date_house.BEATS) == 5
cinema = next(room for room in rooms if room.lightek_room_recipe.style == "CINEMA")
screen = next(obj for obj in cinema.objects if obj.name.startswith("Projection surface"))
assert cinema.lightek_room_recipe.doorway == "BACK" and screen.location.y < 0
assert any("Story Outline" in text.name for text in bpy.data.texts)
shots = [scene for scene in bpy.data.scenes if scene.get("lightek_story_beat")]
assert len(shots) == 5
for scene in shots:
    assert scene.camera and scene.collection.children.get(house.name) == house
    assert scene.lightek_production_room in rooms
    layer = scene.view_layers[0].layer_collection.children[house.name]
    assert [child.collection for child in layer.children if not child.exclude] == [scene.lightek_production_room]
    assert not production_sets.ceiling_layer(layer.children[scene.lightek_production_room.name]).exclude
assert len({shot.camera for shot in shots}) == 5
pool = rooms[0]
assert bpy.ops.lightek.production_room_reference(filepath=reference) == {"FINISHED"}
assert pool.lightek_asset_reference.image.packed_file
assert pool.lightek_asset_reference.direction.startswith("First date")
shell = next(obj for obj in pool.objects if obj.get(production_sets.SHELL))
props = sorted(obj.name for obj in pool.objects if obj.parent and obj != shell)
camera_locations = [tuple(shot.camera.location) for shot in shots]
pool.lightek_room_recipe.width = 6.8
pool.lightek_room_recipe.open_side = "LEFT"
assert bpy.ops.lightek.production_room_apply() == {"FINISHED"}
assert shell.dimensions.x > 6
assert sorted(obj.name for obj in pool.objects if obj.parent and obj != shell) == props
assert [tuple(shot.camera.location) for shot in shots] == camera_locations

assembly.lightek_room_draft.title = "Extra corridor"
assembly.lightek_room_draft.doorway = "NONE"
assembly.cursor.location = (8, 0, 0)
assert bpy.ops.lightek.production_room_add() == {"FINISHED"}
corridor = assembly.lightek_production_room
draft = assembly.lightek_reference_draft
draft.kind = "BOOKCASE"
assert bpy.ops.lightek.reference_build() == {"FINISHED"}
bookcase = assembly.lightek_set_workflow.asset
assert bpy.ops.lightek.production_room_place() == {"FINISHED"}
placed = next(obj for obj in corridor.objects if obj.instance_collection == bookcase)
assert placed.parent == production_sets.room_origin(corridor)
bpy.context.view_layer.update()
assert tuple(placed.matrix_world.translation) == (8, 0, 0)
placed.parent.location.x += 1
bpy.context.view_layer.update()
assert tuple(placed.matrix_world.translation) == (9, 0, 0)
assembly.lightek_production_room = pool
assert bpy.ops.lightek.production_room_shot(name="Walk between rooms", room_only=False, show_ceilings=False) == {"FINISHED"}
walking = bpy.context.scene
layer = walking.view_layers[0].layer_collection.children[house.name]
assert not any(child.exclude for child in layer.children)
assert production_sets.ceiling_layer(layer.children[pool.name]).exclude
assert bpy.ops.lightek.set_open_assembly() == {"FINISHED"}
assert bpy.context.scene == assembly

house_name, pool_name = house.name, pool.name
filename = str(output / "date-house-check.blend")
bpy.ops.wm.save_as_mainfile(filepath=filename)
bpy.ops.wm.open_mainfile(filepath=filename)
assert bpy.data.collections[house_name].children[pool_name].lightek_room_recipe.width == bpy.data.collections[pool_name].lightek_room_recipe.width
assert abs(bpy.data.collections[pool_name].lightek_room_recipe.width - 6.8) < 1e-5
assert bpy.data.collections[pool_name].lightek_asset_reference.image.packed_file
assert bpy.data.scenes["Walk between rooms"].camera
print(f"STUDIO_PRODUCTION_SETS_VERIFIED Blender {bpy.app.version_string}")
