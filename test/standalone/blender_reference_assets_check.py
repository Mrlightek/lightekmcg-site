"""Exercise the reference library, dream-home patch, and in-place studio updates."""
import sys
from pathlib import Path

import bpy

package_root, output_path, reference = sys.argv[sys.argv.index("--") + 1:]
output = Path(output_path)
output.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, package_root)
bpy.ops.preferences.addon_enable(module="lightek_blender_tools")
from lightek_blender_tools import reference_assets, reference_geometry, reference_materials

scene = bpy.context.scene
scene.cursor.location = (1, 1, 1)
assert bpy.ops.lightek.reference_materials() == {"FINISHED"}
assert all(reference_materials.material(key).asset_data for key in reference_materials.PALETTE)
draft = scene.lightek_reference_draft
assert bpy.ops.lightek.reference_load(filepath=reference) == {"FINISHED"}
scene.lightek_asset_reference.direction = "Preserve the client's material selection."
for kind in reference_geometry.CATALOG:
    draft.kind = kind
    mesh = reference_assets.build_mesh(draft)
    assert len(mesh.vertices) and len(mesh.polygons), kind
    assert len(mesh.uv_layers) == 1, kind
    if kind in {"GLASS", "SLIDER", "COURT"}:
        assert reference_geometry.SLOTS.index("glass") in {face.material_index for face in mesh.polygons}
    bpy.data.meshes.remove(mesh)

draft.kind = "TABLE"
assert bpy.ops.lightek.reference_photo_material() == {"FINISHED"}
assert draft.finish.asset_data
assert bpy.ops.lightek.reference_build() == {"FINISHED"}
table = scene.lightek_set_workflow.asset
assert table.lightek_asset_reference.image.packed_file
assert table.lightek_asset_reference.direction == "Preserve the client's material selection."
table_mesh_obj = next(iter(table.objects))
assert table_mesh_obj.data.materials[0] == draft.finish
table.lightek_reference_recipe.finish = reference_materials.material("STONE")
assert bpy.ops.lightek.reference_update() == {"FINISHED"}
assert table_mesh_obj.data.materials[0] == reference_materials.material("STONE")

assert bpy.ops.lightek.reference_showcase() == {"FINISHED"}
assembly = bpy.context.scene
set_collection = assembly.lightek_set_workflow.assembly
assets = {instance.instance_collection.lightek_reference_recipe.kind: instance
          for instance in set_collection.objects if instance.instance_collection}
assert {"ROOM", "SLIDER", "POOL", "COURT", "GRASS", "SOFA", "TREE"} <= set(assets)
pool_instance = assets["POOL"]
pool = pool_instance.instance_collection
pool_name = pool.name
pool_model = next(iter(pool.objects))
pool_offsets = tuple(pool_instance.location)
pool_recipe = pool.lightek_reference_recipe
first_geometry = pool_model.data
assert {0, 1, 3} <= {face.material_index for face in first_geometry.polygons}
assert bpy.ops.lightek.set_stage_scene(scene_name="Indoor Design") == {"FINISHED"}
indoor = bpy.context.scene
assert bpy.ops.lightek.set_stage_scene(scene_name="Backyard Design") == {"FINISHED"}
yard = bpy.context.scene
scene_cameras = []
for scene in (indoor, yard):
    camera = bpy.data.objects.new(scene.name + " Camera", bpy.data.cameras.new(scene.name + " Lens"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene_cameras.append(camera)
    assert any(obj.instance_collection == set_collection for obj in scene.objects)

yard.lightek_set_workflow.asset = pool
pool_recipe.pool_shape = "OVAL"
pool_recipe.depth = 9
pool_recipe.height = 2
pool_recipe.deck_width = 1.22
assert bpy.ops.lightek.reference_update() == {"FINISHED"}
assert pool_instance.instance_collection == pool and tuple(pool_instance.location) == pool_offsets
assert next(iter(pool.objects)) == pool_model
assert pool_model.data != first_geometry
assert max(vertex.co.y for vertex in pool_model.data.vertices) > 5.8
assert min(vertex.co.z for vertex in pool_model.data.vertices) == -2
for scene, camera in zip((indoor, yard), scene_cameras):
    assert scene.camera == camera

pool_file = str(output / "pool-library.blend")
yard.lightek_set_assets.source = pool
assert bpy.ops.lightek.set_asset_save(filepath=pool_file) == {"FINISHED"}
assert bpy.ops.lightek.set_open_assembly() == {"FINISHED"}
scene = bpy.context.scene
assert bpy.ops.lightek.set_asset_append(filepath=pool_file) == {"FINISHED"}
imported = scene.lightek_set_workflow.asset
assert imported != pool and imported.lightek_reference_recipe.pool_shape == "OVAL"
assert imported.name not in scene.collection.children
assert bpy.ops.lightek.set_place_asset() == {"FINISHED"}

# Store a photo on an authored armature asset without regenerating its data.
armature = bpy.data.armatures.new("Approved actor rig")
actor = bpy.data.objects.new("Approved actor", armature)
scene.collection.objects.link(actor)
for obj in list(bpy.context.selected_objects):
    obj.select_set(False)
actor.select_set(True)
bpy.context.view_layer.objects.active = actor
assert bpy.ops.lightek.set_make_asset(name="Client presentation actor") == {"FINISHED"}
person = scene.lightek_set_workflow.asset
assert bpy.ops.lightek.reference_load(filepath=reference) == {"FINISHED"}
person.lightek_asset_reference.direction = "Keep the approved silhouette."
assert actor.data == armature
person_name = person.name
studio_file = str(output / "dream-home-check.blend")
bpy.ops.wm.save_as_mainfile(filepath=studio_file)
bpy.ops.wm.open_mainfile(filepath=studio_file)
assert bpy.data.collections[pool_name].lightek_reference_recipe.depth == 9
assert bpy.data.collections[person_name].lightek_asset_reference.image.packed_file
assert bpy.data.collections[person_name].lightek_asset_reference.direction == "Keep the approved silhouette."
print(f"STUDIO_REFERENCE_ASSETS_VERIFIED Blender {bpy.app.version_string}")
