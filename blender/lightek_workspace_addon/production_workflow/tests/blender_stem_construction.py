"""Installed addon smoke for determinism, surface restore, landmarks and the bridge."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np

for name in ("lightek_blender_tools","lightek_nevaeh_bridge"):
    assert bpy.ops.preferences.addon_enable(module=name)=={"FINISHED"}
from lightek_blender_tools import construction_panel as ui, procedural_surface as engine, workflow_panel
from lightek_blender_tools.construction_spec import STAGES, method_record, presets, textile_spec
from lightek_blender_tools.reference_engineering import analyze
import lightek_nevaeh_bridge as bridge
assert bridge.installed_catalog()["version"]==[3,4,35]
bridge.OPERATORS=bridge.installed_catalog()["operators"]
assert "surface_recipe" in bridge.OPERATORS and "workflow_review" not in bridge.OPERATORS

recipe=presets("clay")
recipe["resolution"]=128
spec,first=engine.evaluate(recipe)
_,again=engine.evaluate(spec)
assert all(np.array_equal(first[k],again[k]) for k in first)
variant=json.loads(json.dumps(recipe))
variant["layers"][1]["seed"]+=1
assert not np.array_equal(first["height_m"],engine.evaluate(variant)[1]["height_m"])
variant["layers"][1]["scale_m"]=float('nan')
try:
    engine.evaluate(variant)
except ValueError:
    pass
else:
    raise AssertionError("Non-finite construction scale accepted")
mask=spec['layers'][2]
_,localized=engine.evaluate({**spec,'layers':[{**mask,'stamps_uv':[[.5,.5]],'radius_m':.12}]})
assert not np.any(localized['height_m'][:30])
assert np.any(localized['height_m'][45:80,45:80])

bpy.ops.mesh.primitive_plane_add()
obj=bpy.context.object
base=bpy.data.materials.new("Restore this")
obj.data.materials.append(base)
status,text=bridge.invoke({"operator":"surface_recipe","options":{"specification":json.dumps(recipe),"slot":0}})
assert status=="completed",(status,text)
assert obj.material_slots[0].material!=base and obj.data.materials[0]==base
assert bpy.ops.lightek.surface_edit()=={"FINISHED"}
assert bpy.context.scene.lightek_surface_recipe_document and 'schema_version' in bpy.context.scene.lightek_surface_recipe_document.as_string()
assert bpy.ops.lightek.surface_restore()=={"FINISHED"}
assert obj.material_slots[0].material==base
recipe_text={"schema_version":1,"name":"Laboratory swatch","warp_pitch_m":.0015,"weft_pitch_m":.0019,
             "yarn_diameter_m":.00087,"count":10}
obj=ui.build_textile_sample(bpy.context,recipe_text)
assert len(obj.data.vertices)>3000
assert any((v.co-b.co).length>0 for v,b in zip(obj.data.shape_keys.key_blocks[1].data,obj.data.vertices))
assert len(obj.data.uv_layers)==1

sample=np.zeros((16,20,3),np.float32)
sample[:,10:,:]=1.
reference,edge=analyze(sample,(21,37),{'a':(23,39),'b':(26,43)},[['a','b']],.02)
assert reference["edges"][0]["distance_px"]==5 and reference["edges"][0]["distance_m"]==.1
assert float(edge.mean())>0
assert sum(reference["rgb_histograms"][0])==320

with TemporaryDirectory() as td:
    path=Path(td)
    bpy.ops.wm.save_as_mainfile(filepath=str(path/"verification.blend"))
    assert bpy.ops.lightek.workflow_initialize(title="Test",profile="documentary")=={"FINISHED"}
    flow=workflow_panel.current()
    payload={"schema_version":1,"objective":"Record bounded fixture evidence",
       "stages":{stage:{"status":"open","evidence":"Fixture"} for stage in STAGES}}
    status,text=bridge.invoke({"operator":"founder_method","options":{"task":"world_environment","specification":json.dumps(payload)}})
    assert status=="completed",(status,text)
    assert flow.load()["tasks"]["world_environment"]["founder_method"]["revision"]==1
    assert flow.load()["tasks"]["director_approval"]["state"]=="not_started"

print("STEM_BRUSH_REFERENCES_LEDGER_RUNTIME_PASS")
