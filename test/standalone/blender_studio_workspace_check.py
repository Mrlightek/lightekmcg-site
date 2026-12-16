"""Verify the packaged Studio tab inside an already populated Blender file."""
import sys
from pathlib import Path

import bpy

package_root, saved_project = sys.argv[sys.argv.index("--") + 1:]
sys.path.insert(0, package_root)
bpy.ops.preferences.addon_enable(module="lightek_blender_tools")
from lightek_blender_tools import studio_workspace

registered = set(dir(bpy.ops.lightek))
assert all(key in registered for menu in studio_workspace.MENUS for key in menu.operations if key)
scene = bpy.context.scene
scene.name = "Existing production"
original_objects = {item.name for item in scene.objects}
original_scenes = set(bpy.data.scenes)
layout = bpy.data.workspaces["Layout"]
original_areas = [(area.type, area.ui_type) for area in layout.screens[0].areas]
unrelated = bpy.data.workspaces["Modeling"]
unrelated.name = "Lightek Studio"

assert bpy.ops.lightek.open_studio_workspace() == {"FINISHED"}
workspace, = (item for item in bpy.data.workspaces if item.get(studio_workspace.WORKSPACE_TAG) == 1)
assert workspace.name != unrelated.name
assert not workspace.use_pin_scene
assert {area.type for area in workspace.screens[0].areas} == {"VIEW_3D", "OUTLINER", "PROPERTIES", "DOPESHEET_EDITOR"}
assert any(area.ui_type == "DOPESHEET" for area in workspace.screens[0].areas)
assert any(area.type == "VIEW_3D" and area.spaces.active.show_region_ui for area in workspace.screens[0].areas)
assert {(area.type, area.ui_type) for area in layout.screens[0].areas} == set(original_areas)
assert bpy.context.scene == scene
assert set(bpy.data.scenes) == original_scenes
assert {item.name for item in scene.objects} == original_objects
bpy.ops.lightek.open_studio_workspace()
assert sum(item.get(studio_workspace.WORKSPACE_TAG) == 1 for item in bpy.data.workspaces) == 1

bpy.ops.wm.save_as_mainfile(filepath=str(Path(saved_project)))
bpy.ops.wm.open_mainfile(filepath=saved_project, use_scripts=False)
assert bpy.context.scene.name == "Existing production"
assert sum(item.get(studio_workspace.WORKSPACE_TAG) == 1 for item in bpy.data.workspaces) == 1
bpy.ops.preferences.addon_disable(module="lightek_blender_tools")
assert any(item.get(studio_workspace.WORKSPACE_TAG) == 1 for item in bpy.data.workspaces)
print(f"STUDIO_WORKSPACE_VERIFIED Blender {bpy.app.version_string}")
