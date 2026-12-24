"""Installable Studio runtime probe and editable Character Creator shot."""
from pathlib import Path
import sys
import time
import json
import bpy

source, root = [Path(x).resolve() for x in sys.argv[sys.argv.index("--") + 1:]]
sys.path.insert(0, str(source))
import lightek_blender_tools as studio
from lightek_blender_tools import documentary_stage as doc, workflow_panel as panel
from lightek_blender_tools.production_workflow import Workflow

assert bpy.app.background and bpy.app.version[:2] == (3, 6)
studio.register()
try:
    bpy.ops.lightek.workflow_review("EXEC_DEFAULT", task="director_approval")
except RuntimeError as error:
    assert "interactive Studio panel" in str(error)
else:
    raise AssertionError("Background authorization was accepted")
assert bpy.types.LTK_PT_workflow
scene = bpy.data.scenes.new("WHAT IF? · Character Creator draft proof")
bpy.context.window.scene = scene
scene.frame_end = 24
shot = {"id":"courtyard-proof", "visual":"historical", "dimension":"3D", "camera":"dolly","date":""}
doc.setup(scene, 640, 360, False)
scene.cycles.samples = 6
scene.cycles.use_denoising = True
doc.world_set(scene, shot, {"seed": 27, "topic": "What If?"}, {}, doc.LAYOUT["landscape"], 0, True)
doc.camera(scene, shot, doc.LAYOUT["landscape"])
rigs = [obj for obj in scene.objects if obj.get("lightek_workflow_origin") == "studio_character_creator"]
assert len(rigs) == 2 and all(x.type == "ARMATURE" and x.animation_data and len(x.children) > 3 for x in rigs)
assert not any(obj.name.startswith("Crowd performer") for obj in scene.objects)
assert all(obj.get("lightek_workflow_classification") == "draft" for obj in rigs)
scene.frame_set(12)
filepath = root / "what-if-character-creator-proof.blend"
bpy.ops.wm.save_as_mainfile(filepath=str(filepath), compress=True)
workflow = Workflow(root)
if not workflow.path.exists():
    workflow.initialize("WHAT IF? · Character Creator draft proof", "documentary", "shot")
workflow.focus("pre_production", True)
bpy.ops.wm.open_mainfile(filepath=str(filepath), use_scripts=False)
assert panel.bridge_status()["next_task"] == "pre_production"
assert panel.state_on_draw()["focus"]["enabled"]
scene = bpy.context.scene
scene.render.filepath = str(root / "what-if-character-creator-proof.png")
start = time.monotonic()
bpy.ops.render.render(write_still=True)
(root / "runtime.json").write_text(json.dumps({"blender": bpy.app.version_string, "checks":
    ["Loaded add-on", "Rejected automation on approval operator", "Built and keyed two Character Creator rigs",
     "Reopened the .blend in Blender", "Restored project scope and Focus Mode", "Rendered draft still with CPU Cycles"],
    "rigs": [obj.name for obj in bpy.context.scene.objects if obj.type == "ARMATURE"],
    "seconds": round(time.monotonic() - start, 2)}, indent=2))
studio.unregister()
print("BLENDER_RUNTIME_PASS")
