"""Smoke-test a rebuilt Studio ZIP extracted to ADDONS.

blender --background --factory-startup --python-exit-code 1 --python \
    test/operations/blender_studio_349_review.py -- ADDONS
"""
import math
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace

import bpy
from mathutils import Vector


def close(actual, expected):
    assert math.isclose(actual, expected, rel_tol=1e-5, abs_tol=1e-5), (actual, expected)


def menu_operators(workspace, version):
    for menu in workspace.MENUS:
        for command in filter(None, menu.operations):
            bpy.ops.lightek.__getattr__(command).get_rna_type()
    stage = workspace.LTK_MT_workspace_stage.operations
    for command, introduced in (("set_place_asset", 5), ("sign_build", 6), ("reference_build", 7),
                                ("production_date_house", 8), ("apply_lens_kit", 9)):
        assert (command in stage) == (version >= introduced), (command, version)


def sign_dimensions(scene):
    from lightek_blender_tools import procedural_sign as signs

    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = .1
    recipe = scene.lightek_sign_draft
    recipe.width, recipe.height, recipe.depth = 10, 5, .8
    asset = signs.create_sign(bpy.context, recipe, signs.validate(recipe))
    parts = signs.sign_parts(asset)
    scale = scene.unit_settings.scale_length
    for axis, length in enumerate((1, .08, .5)):
        close(parts["frame"].scale[axis] * scale, length)
    recipe = asset.lightek_sign_recipe
    recipe.width = 11
    signs.apply_recipe(asset)
    close(parts["frame"].scale.x * scale, 1.1)
    title = parts["title"].data
    original_size = title.size
    recipe.title = "New"
    signs.apply_recipe(asset)
    assert title.body == "New"
    close(title.size, min(recipe.height * .20, recipe.width * .84 / 3))
    assert title.size >= original_size
    asset["lightek_sign_units"] = scale
    parts["frame"].scale.x = recipe.width / scale
    signs.apply_recipe(asset)
    close(parts["frame"].scale.x * scale, 1.1)
    scene.unit_settings.scale_length = 1


def pool_uvs():
    from lightek_blender_tools import reference_geometry

    for shape in ("RECT", "ROUNDED", "OVAL"):
        recipe = SimpleNamespace(kind="POOL", width=4, depth=8, height=1.5,
                                 deck_width=1, pool_shape=shape, corner_radius=.5)
        mesh = reference_geometry.generate(recipe)
        walls = 0
        for indices, uv in zip(mesh.faces, mesh.uv_faces):
            vertices = [mesh.vertices[index] for index in indices]
            if len({p[2] for p in vertices}) == 1:
                assert uv == [p[:2] for p in vertices]
                continue
            walls += 1
            close(max(v for _, v in uv) - min(v for _, v in uv), recipe.height)
            close(max(u for u, _ in uv) - min(u for u, _ in uv),
                  math.dist(vertices[0][:2], vertices[1][:2]))
        assert walls >= 4


def check_placement(assembly, house):
    from lightek_blender_tools.set_asset_library import mark_asset

    asset = bpy.data.collections.new("Placement test asset")
    mark_asset(asset)
    assembly.lightek_set_workflow.asset = asset
    layer = bpy.context.view_layer.layer_collection.children[house.name]
    original = len(house.objects)
    layer.exclude = True
    assert not bpy.ops.lightek.set_place_asset.poll()
    assert len(house.objects) == original
    layer.exclude = False
    assert bpy.ops.lightek.set_place_asset() == {"FINISHED"}
    assert len(house.objects) == original + 1
    assert bpy.context.view_layer.objects.active.instance_collection == asset


def check_lens(shot):
    from lightek_blender_tools import lens_kits

    camera = shot.camera
    settings = shot.lightek_lens_kit
    settings.profile, settings.sensor = "ANAM50", "FULL"
    lens_kits.apply(bpy.context, camera, settings)
    close(camera.data.sensor_width, 72)
    camera.data.sensor_width, camera.data.sensor_height = 66, 21
    settings.profile, settings.sensor = "ANAM75", "CURRENT"
    lens_kits.apply(bpy.context, camera, settings)
    close(camera.data.sensor_width, 66)
    close(camera.data.sensor_height, 21)
    settings.profile = "50"
    lens_kits.apply(bpy.context, camera, settings)
    close(camera.data.sensor_width, 33)
    close(camera.data.sensor_height, 21)


def check_house(version):
    from lightek_blender_tools import production_sets as sets

    assert bpy.ops.lightek.production_date_house() == {"FINISHED"}
    assembly = bpy.context.scene
    house = sets.house_for(assembly)
    assert sum(group.get(sets.ROOM) == 1 for group in house.children) == 5
    check_placement(assembly, house)
    recipe = assembly.lightek_room_draft
    recipe.title, recipe.width, recipe.depth = "Rotated room", 18, 2
    room = sets.add_room(house, recipe, (15, 4, 0), 1, bpy.context.view_layer)
    origin = sets.room_origin(room)
    origin.rotation_euler.z = math.pi / 2
    bpy.context.view_layer.update()
    transform = origin.matrix_world.copy()
    isolated = sets.room_shot(bpy.context, "Isolated shot", room, True, False)
    camera_target = transform @ Vector((-recipe.width*.20, recipe.depth*.14, 1.05))
    assert (isolated.camera.location - transform @ Vector((recipe.width*.41, -recipe.depth*.43, 1.76))).length < 1e-5
    forward = isolated.camera.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    close(forward.dot((camera_target - isolated.camera.location).normalized()), 1)
    key = next(obj for obj in isolated.objects if obj.type == "LIGHT" and obj.name.endswith(" · Key"))
    key_location = (-recipe.width*.30, -recipe.depth*.12, recipe.height*.82)
    assert (key.location - transform @ Vector(key_location)).length < 1e-5
    key_forward = key.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    key_target = transform @ Vector((0, recipe.depth*.10, recipe.height*.22))
    close(key_forward.dot((key_target - key.location).normalized()), 1)
    if version == 9:
        check_lens(isolated)
    bpy.context.window.scene = assembly
    sets.room_shot(bpy.context, "Connected shot", room, False, True)
    bpy.context.window.scene = assembly
    # A legacy isolated shot has exclusions but no saved choice metadata.
    legacy = next(scene for scene in bpy.data.scenes if "lightek_story_beat" in scene)
    del legacy[sets.SHOT_ISOLATED]
    del legacy[sets.SHOT_CEILINGS]

    with tempfile.TemporaryDirectory() as directory:
        path = str(Path(directory) / "house.blend")
        bpy.ops.wm.save_as_mainfile(filepath=path)
        bpy.ops.wm.open_mainfile(filepath=path)
        assembly = bpy.context.scene
        house = sets.house_for(assembly)
        recipe = assembly.lightek_room_draft
        recipe.title = "Room added after reopen"
        added = sets.add_room(house, recipe, (0, 25, 0), 1, bpy.context.view_layer)
        for scene_name, exclude, ceiling in (
            (assembly.name, False, True),
            ("Isolated shot", True, True),
            ("Connected shot", False, False),
            (next(scene.name for scene in bpy.data.scenes if "lightek_story_beat" in scene), True, False),
        ):
            scene = bpy.data.scenes[scene_name]
            layer = scene.view_layers[0].layer_collection.children[house.name].children[added.name]
            assert layer.exclude == exclude, (scene_name, layer.exclude)
            # Blender excludes descendant layers until their parent becomes visible.
            if layer.exclude:
                layer.exclude = False
            assert sets.ceiling_layer(layer).exclude == ceiling, scene_name


def main():
    sys.path.insert(0, sys.argv[sys.argv.index("--") + 1])
    import lightek_blender_tools as addon
    from lightek_blender_tools import studio_workspace

    addon.register()
    version = addon.bl_info["version"][-1]
    menu_operators(studio_workspace, version)
    if version >= 6:
        sign_dimensions(bpy.context.scene)
    if version >= 7:
        pool_uvs()
        scene = bpy.context.scene
        scene.lightek_reference_draft.kind = "CHAIR"
        assert bpy.ops.lightek.reference_build() == {"FINISHED"}
    if version >= 8:
        check_house(version)
    addon.unregister()
    print(f"Studio 3.4.{version} review checks passed")


if __name__ == "__main__":
    main()
