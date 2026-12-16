"""Installed Blender and Bridge reconstruction regression."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sys

import bpy
import numpy as np

for module in ('lightek_blender_tools','lightek_nevaeh_bridge'):
    assert bpy.ops.preferences.addon_enable(module=module)=={"FINISHED"}
from lightek_blender_tools import reconstruction as r, reconstruction_math as m
import lightek_nevaeh_bridge as bridge
assert bridge.installed_catalog()["version"]==[3,4,35]
assert "workflow_review" not in bridge.installed_catalog()["operators"]
image=np.ones((128,128,3),np.float32)*[.24,.16,.11]
other=image*.47
target=np.full((128,128),.135)
assert np.allclose(m.chromatic_color(image,target),m.chromatic_color(other,target))
assert m.decompose(image)["fine"].shape==(128,128)
assert np.max(m.decompose(image)["edges"])<.002

path=Path(sys.argv[sys.argv.index("--")+1])
bpy.ops.wm.open_mainfile(filepath=str(path))
body=next(o for o in bpy.context.scene.objects if o.type=="MESH" and o.get("lightek_reference_fit"))
keys=body.data.shape_keys.key_blocks
assert set(("Reference fit","Blink.L","Blink.R","Brow inquiry"))<=set(keys.keys())
assert len(body.data.vertices)==13380
assert body.parent.type=="ARMATURE"
assert all(v.groups for v in body.data.vertices)
assert all(bpy.data.images[name].packed_file is not None for name in body["lightek_reference_skin_maps"].values())
assert "detail_support" in body["lightek_reference_skin_maps"]
assert len(body["lightek_reference_analysis"])==2
spec=json.loads(body["lightek_reference_fit"])
valid,P,N=r.uv_grid(body,256)
assert np.isfinite(P[valid]).all() and np.isfinite(N[valid]).all() and valid.sum()>30000
report=json.loads(body["lightek_reference_fit_report"])
assert report['rms_before_mm']>report['rms_after_mm']
for frame in (1,21,31):
    bpy.context.scene.frame_set(frame)
    evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    assert len(evaluated.data.vertices)>len(body.data.vertices)
assert keys["Blink.L"].value>.5
print("REFERENCE_RECONSTRUCTION_RUNTIME_PASS")
