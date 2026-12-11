"""Blender runtime check on the installed add-on and bridge."""
from pathlib import Path
import sys
import tempfile

import bpy

for module in ("lightek_blender_tools", "lightek_nevaeh_bridge"):
    assert bpy.ops.preferences.addon_enable(module=module) == {"FINISHED"}
from lightek_blender_tools import art_direction_panel, workflow_panel
import lightek_nevaeh_bridge as bridge

assert bridge.installed_catalog()["version"] == [3, 4, 33]
assert "direction_review" not in bridge.installed_catalog()["operators"]
assert bpy.types.LTK_PT_art_direction.bl_parent_id == "LTK_PT_workflow"
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    bpy.ops.wm.save_as_mainfile(filepath=str(root / "Runtime.blend"))
    assert bpy.ops.lightek.workflow_initialize(title="Runtime", profile="documentary") == {"FINISHED"}
    assert bpy.ops.lightek.assign_department(task="pre_production", department="art", operator_type="artist",
                                             operator_name="Studio/Fixture") == {"FINISHED"}
    sample = bpy.data.images.new("Fixture", 32, 24)
    sample.pixels[:] = [.2, .3, .4, 1] * (32*24)
    source = root / "reference.png"
    sample.filepath_raw = str(source)
    sample.file_format = "PNG"
    sample.save()
    status = bpy.ops.lightek.direction_record(key="eyes", title="Eye finish", reference=str(source),
        task="pre_production", subject="Runtime", source="Runtime fixture", attribution="Fixture", rights="Original",
        department="art", tool="Character Creator", requirement="Separate iris and sclera", validation="Review close-up",
        shape="box", points="0.3,0.35,0.7,0.5")
    assert status == {"FINISHED"}
    result = workflow_panel.bridge_status()
    assert result["art_direction_pending"] == ["eyes"]
    assert result["tasks"]["pre_production"]["assignment"]["name"] == "Studio/Fixture"
    item = workflow_panel.current().load()["art_direction"]["entries"]["eyes"]
    plate = art_direction_panel.comparison_plate(root / item["reference"]["path"], source, item["annotation"])
    assert tuple(plate.size) == (960, 540)
    assert bpy.ops.lightek.direction_review(key="eyes", reviewer="Worker", notes="Fixture", approve=True) == {"CANCELLED"}
print("ART_DIRECTION_INSTALLED_RUNTIME_PASS")
