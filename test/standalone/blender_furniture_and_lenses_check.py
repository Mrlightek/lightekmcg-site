"""Verify reusable furniture, packed PBR maps, and optics on existing shots."""
import sys
from pathlib import Path

import bpy
from mathutils import Vector

package_root, output_path, image_path = sys.argv[sys.argv.index("--") + 1:]
output = Path(output_path)
output.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, package_root)
bpy.ops.preferences.addon_enable(module="lightek_blender_tools")
from lightek_blender_tools import chair_geometry, lens_kits, furniture_materials, reference_assets, studio_workspace

scene = bpy.context.scene
assert all(key in dir(bpy.ops.lightek) for menu in studio_workspace.MENUS for key in menu.operations if key)
assert bpy.ops.lightek.furniture_finishes() == {"FINISHED"}
for key in furniture_materials.FINISHES:
    assert furniture_materials.material(key).asset_data
d = scene.lightek_reference_draft
d.kind = "CHAIR"
for style, *_ in chair_geometry.STYLES:
    d.chair_style = style
    mesh = reference_assets.build_mesh(d)
    assert len(mesh.polygons) > 180 and any(face.use_smooth for face in mesh.polygons)
    assert {"finish", "structure", "lines"} <= {
        reference_assets.geometry.SLOTS[face.material_index] for face in mesh.polygons}
    assert len(mesh.uv_layers[0].data) == len(mesh.loops)
    bpy.data.meshes.remove(mesh)

image = bpy.data.images.load(image_path)
color_space = image.colorspace_settings.name
maps = scene.lightek_surface_maps
maps.name = "PBR Test Upholstery"
maps.base_color = maps.roughness = maps.normal = maps.height = maps.metallic = image
assert bpy.ops.lightek.furniture_pbr() == {"FINISHED"}
pbr = d.finish
channels = [node.image for node in pbr.node_tree.nodes if node.type=="TEX_IMAGE"]
assert len(channels) == 5 and all(item.packed_file for item in channels)
assert image.colorspace_settings.name == color_space
shader = next(node for node in pbr.node_tree.nodes if node.type=="BSDF_PRINCIPLED")
assert all(shader.inputs[key].is_linked for key in ("Base Color","Roughness","Normal","Metallic"))
d.chair_style = "DINING"
d.frame_finish = furniture_materials.material("OAK")
assert bpy.ops.lightek.reference_build() == {"FINISHED"}
asset = scene.lightek_set_workflow.asset
chair = next(iter(asset.objects))
assert chair.data.materials[0] == pbr
assert chair.data.materials[1] == d.frame_finish
asset.lightek_reference_recipe.chair_style = "LOUNGE"
asset.lightek_reference_recipe.back_recline = 16
asset.lightek_reference_recipe.frame_finish = furniture_materials.material("BRASS_FINE")
assert bpy.ops.lightek.reference_update() == {"FINISHED"}
assert next(iter(asset.objects)) == chair
assert chair.data.materials[0] == pbr
assert chair.data.materials[1] == furniture_materials.material("BRASS_FINE")

camera = scene.camera
other = bpy.data.objects.new("Other shot", camera.data)
scene.collection.objects.link(other)
original = camera.data
original.lens = 77
original.dof.focus_object = bpy.data.objects["Cube"]
camera.location = (4, -5, 2)
camera.keyframe_insert(data_path="location", frame=1)
camera.location.x += 1
camera.keyframe_insert(data_path="location", frame=20)
scene.frame_set(1)
action = camera.animation_data.action
location = tuple(camera.location)
render_size = (scene.render.resolution_x,scene.render.resolution_y)
kit = scene.lightek_lens_kit
kit.profile = "ANAM50"
kit.sensor = "ALEXA"
assert bpy.ops.lightek.apply_lens_kit() == {"FINISHED"}
assert camera.data.lens == 50 and camera.data.dof.aperture_ratio == 2
assert abs(camera.data.sensor_width - 55.98) < .0001
assert other.data == original and other.data.lens == 77
assert tuple(camera.location) == location and camera.animation_data.action == action
assert camera.data.dof.focus_object == bpy.data.objects["Cube"]
assert (scene.render.resolution_x,scene.render.resolution_y) == render_size

kit.profile = "35"
kit.sensor = "CURRENT"
kit.focus = "DISTANCE"
kit.distance = 4.2
assert bpy.ops.lightek.apply_lens_kit() == {"FINISHED"}
assert abs(camera.data.sensor_width - 27.99) < .0001
assert camera.data.dof.focus_object is None and abs(camera.data.dof.focus_distance - 4.2) < .001
camera.data.keyframe_insert(data_path="lens",frame=1)
assert lens_kits.lens_keyed(camera.data)
try:
    lens_kits.apply(bpy.context,camera,kit)
except ValueError:
    pass
else:
    raise AssertionError("Replaced a keyed lens without confirmation.")
scene.frame_set(12)
kit.key_lens = True
kit.profile = "ZOOM24"
kit.focal = 61
assert bpy.ops.lightek.apply_lens_kit() == {"FINISHED"}
scene.frame_set(1)
assert camera.data.lens == 35
scene.frame_set(12)
assert camera.data.lens == 61 and camera.animation_data.action == action

assert bpy.ops.lightek.production_date_house() == {"FINISHED"}
assembly=bpy.context.scene
house=assembly.lightek_set_workflow.assembly
cinema=next(child for child in house.children if child.lightek_room_recipe.style=="CINEMA")
chairs=[ob for ob in cinema.objects if ob.instance_collection]
assert len(chairs) == 8
assert len({ob.instance_collection for ob in chairs}) == 1
assert chairs[0].instance_collection.lightek_reference_recipe.chair_style == "CINEMA"

name=asset.name
path=str(output/"Furniture and optics check.blend")
bpy.ops.wm.save_as_mainfile(filepath=path)
bpy.ops.wm.open_mainfile(filepath=path)
assert bpy.data.collections[name].lightek_reference_recipe.chair_style=="LOUNGE"
assert bpy.data.materials["PBR Test Upholstery"].asset_data
print(f"STUDIO_FURNITURE_LENSES_VERIFIED Blender {bpy.app.version_string}")
