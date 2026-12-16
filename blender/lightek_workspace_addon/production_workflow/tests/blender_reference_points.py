"""Installed addon regression for preserved RGB, adaptive points and rigged UV bake."""
from pathlib import Path
import json
import sys

import bpy
import numpy as np

for addon in ("lightek_blender_tools","lightek_nevaeh_bridge"):
    assert bpy.ops.preferences.addon_enable(module=addon)=={"FINISHED"}
from lightek_blender_tools import reference_points as engine, reconstruction as studio, workflow_panel
import lightek_nevaeh_bridge as bridge
catalog=bridge.installed_catalog()
assert catalog["version"]==[3,4,35]
assert "character_reference_points" in catalog["operators"]

# Uneven dimensions exercise clipped edge cells. With constant input the interpolation is exact.
f=np.empty((57,47,3),np.float32)
f[:]=[.38,.25,.14]
p=engine.sample(f)
base,confidence=engine.interpolate(p)
assert np.allclose(base,f) and confidence.min()>0
x,y=p.xy.T
assert np.array_equal(p.rgb,f[y,x])
assert engine.dot_image(p).shape==f.shape[:2]
assert engine.dot_image(p,ground=base).shape==f.shape
assert not np.any(engine.interpolate(p,np.zeros(len(p.xy),dtype=bool))[1])
assert len(engine.sample(f,features=[(21,19)]).xy)>len(p.xy)

path=Path(sys.argv[sys.argv.index("--")+1])
bpy.ops.wm.open_mainfile(filepath=str(path))
body=next(o for o in bpy.context.scene.objects if o.type=="MESH" and o.get("lightek_reference_fit"))
workflow=workflow_panel.current()
spec=json.loads(body["lightek_reference_fit"])
skin_report=json.loads(body["lightek_reference_skin_report"])
assert skin_report["pigmentation_sampling"]=="adaptive_points"
assert skin_report["head_source_texels"]>0
for view in spec["views"]:
    matches=[o for o in bpy.context.scene.objects if o.get("reference_board_key")==view["key"]]
    assert len(matches)==1
    obj=matches[0]
    rgb,artifact=studio.source_pixels(workflow,view)
    points=studio.adaptive_points(view,rgb,spec)
    assert len(obj.data.vertices)==len(points.xy)
    xy=np.empty((len(points.xy),3),np.float32)
    obj.data.vertices.foreach_get("co",xy.ravel())
    assert np.array_equal(xy[:,:2],points.xy+view["crop"][:2])
    rgba=np.empty((len(points.xy),4),np.float32)
    obj.data.color_attributes["Source RGB linear"].data.foreach_get("color",rgba.ravel())
    assert np.array_equal(rgba[:,:3],points.rgb)
    assert obj["reference_sha256"]==artifact["sha256"]
    assert all(bpy.data.images[obj_name].packed_file for obj_name in body["lightek_reference_analysis"][view["key"]].values())
assert len(body.data.vertices)==13380 and all(v.groups for v in body.data.vertices)
assert studio.FIT_KEY in body.data.shape_keys.key_blocks
for frame in (1,21,31):
    bpy.context.scene.frame_set(frame)
    evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    assert len(evaluated.data.vertices)>len(body.data.vertices)
assert body.data.shape_keys.key_blocks["Blink.L"].value>.5
print("SHARED_POINTS_RIG_UV_RUNTIME_PASS")
