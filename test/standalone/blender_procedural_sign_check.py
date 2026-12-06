"""Verify photo mapping, shared updates, and packed sign recipes in the release."""
import sys
from pathlib import Path

import bpy

package_root, output, reference = sys.argv[sys.argv.index("--") + 1:]
output = Path(output)
output.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, package_root)
bpy.ops.preferences.addon_enable(module="lightek_blender_tools")
from lightek_blender_tools import procedural_sign, studio_workspace

assert all(key in dir(bpy.ops.lightek) for menu in studio_workspace.MENUS for key in menu.operations if key)
source = bpy.context.scene
source.cursor.location = (3, 1, 2)
recipe = source.lightek_sign_draft
recipe.title = "THE JOHNSON’S"
recipe.subtitle = "BILLIARDS"
recipe.width = 3.62
assert bpy.ops.lightek.sign_load_photo(filepath=reference) == {"FINISHED"}
assert recipe.image.packed_file
recipe.corners = (.22, .81, .8, .78, .76, .56, .26, .54)
assert bpy.ops.lightek.sign_build() == {"FINISHED"}
asset = source.lightek_sign_asset
parts = procedural_sign.sign_parts(asset)
assert asset.asset_data and tuple(asset.instance_offset) == (3, 1, 2)
assert asset.lightek_sign_recipe.image == recipe.image
assert parts["title"].data.body == "THE JOHNSON’S"
assert parts["subtitle"].data.body == "BILLIARDS"
assert all(role in parts for role in ("frame", "artwork", "top"))

assert bpy.ops.lightek.set_create_assembly(name="Billiards venue") == {"FINISHED"}
assembly = bpy.context.scene
assembly.cursor.location = (0, 4, 2)
assert bpy.ops.lightek.set_place_asset() == {"FINISHED"}
instance = bpy.context.view_layer.objects.active
assert instance.instance_collection == asset
assert bpy.ops.lightek.set_stage_scene(scene_name="Billiards shot A") == {"FINISHED"}
shot_a = bpy.context.scene
assert bpy.ops.lightek.set_stage_scene(scene_name="Billiards shot B") == {"FINISHED"}
shot_b = bpy.context.scene
cameras = []
for scene in (shot_a, shot_b):
    camera = bpy.data.objects.new(scene.name, bpy.data.cameras.new(scene.name))
    scene.collection.objects.link(camera)
    scene.camera = camera
    cameras.append(camera)
shot_b.lightek_sign_asset = asset
asset.lightek_sign_recipe.title = "RACK CITY"
frame_position = tuple(parts["frame"].location)
texture_material = parts["artwork"].data.materials[0]
assert bpy.ops.lightek.sign_update() == {"FINISHED"}
assert parts["title"].data.body == "RACK CITY"
assert parts["subtitle"].data.body == "BILLIARDS"
assert instance.instance_collection == asset and tuple(instance.location) == (0, 4, 2)
assert tuple(parts["frame"].location) == frame_position
assert parts["artwork"].data.materials[0] == texture_material
for scene, camera in zip((shot_a, shot_b), cameras):
    assert scene.camera == camera
    set_instance = next(obj for obj in scene.objects if obj.instance_type == "COLLECTION")
    assert set_instance.instance_collection.objects[instance.name].instance_collection == asset

saved_recipe = asset.lightek_sign_recipe
saved_recipe.face = "PHOTO"
assert bpy.ops.lightek.sign_update() == {"FINISHED"}
assert parts["title"].hide_render and parts["top"].hide_render
assert {polygon.material_index for polygon in parts["artwork"].data.polygons} == {1}
uv = parts["artwork"].data.uv_layers[0].data
mesh = parts["artwork"].data
first = next(loop.index for loop in mesh.loops if loop.vertex_index == 0)
assert max(abs(actual - expected) for actual, expected in zip(uv[first].uv, saved_recipe.corners[:2])) < 1e-5
for uv_position in uv:
    assert all(0 <= coord <= 1 for coord in uv_position.uv)

saved_recipe.face = "EDITABLE"
saved_recipe.width = 4
assert bpy.ops.lightek.sign_update() == {"FINISHED"}
assert not parts["title"].hide_render and parts["frame"].scale.x == 4
assert parts["title"].data.body == "RACK CITY"
assert {polygon.material_index for polygon in mesh.polygons} == {0}

saved_recipe.face = "PHOTO"
corners = tuple(saved_recipe.corners)
saved_recipe.corners = (0, 1, 1, 0, 1, 1, 0, 0)
try:
    procedural_sign.apply_recipe(asset)
except ValueError:
    pass
else:
    raise AssertionError("accepted an intersecting corner order")
assert {polygon.material_index for polygon in mesh.polygons} == {0}
saved_recipe.corners = corners
saved_recipe.face = "EDITABLE"

name = asset.name
filename = str(output / "Billiards sign proof.blend")
bpy.ops.wm.save_as_mainfile(filepath=filename)
bpy.ops.wm.open_mainfile(filepath=filename)
restored = bpy.data.collections[name]
parts = procedural_sign.sign_parts(restored)
assert restored.lightek_sign_recipe.title == "RACK CITY"
assert restored.lightek_sign_recipe.image.packed_file
assert parts["title"].data.body == "RACK CITY"
assert bpy.data.scenes["Billiards shot A"].camera and bpy.data.scenes["Billiards shot B"].camera
print(f"STUDIO_PROCEDURAL_SIGN_VERIFIED Blender {bpy.app.version_string}")
