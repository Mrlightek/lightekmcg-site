"""Verify the installed operator, actual mesh, rig and bridge on Blender 3.6."""
import json
import math
from pathlib import Path
import sys

import bpy

bpy.ops.preferences.addon_enable(module="lightek_blender_tools")
bpy.ops.preferences.addon_enable(module="lightek_nevaeh_bridge")
from lightek_blender_tools import bl_info, character_creator
from lightek_blender_tools.character_spec import CharacterSpec
import lightek_nevaeh_bridge as bridge

out=Path(sys.argv[sys.argv.index("--")+1]).resolve()
assert bl_info["version"]==(3, 4, 32)
catalog=bridge.installed_catalog()
assert catalog["version"]==[3, 4, 32]
bridge.OPERATORS=catalog["operators"]
assert "build_weighted_character" in bridge.OPERATORS
assert "workflow_review" not in bridge.OPERATORS
raw={"name":"Bench build","template":"african-male-old","look":"seller",
     "dimensions":{"height":1.024,"chest":1.08,"waist":.94,"hips":1.05,"shoulders":1.05,
                   "forearm_length":1.05,"leg_length":1.05},
     "brief":"Test validated proportions on a local candidate."}
status,message=bridge.invoke({"operator":"build_weighted_character","options":{"specification":json.dumps(raw)}})
assert status=="completed",(status,message)
context=bpy.context
rig=context.view_layer.objects.active
assert rig.get("lightek_character_status")=="candidate"
assert len(rig.data.bones)==163
body=next(obj for obj in rig.children if 'anatomical skin' in obj.name)
assert len(body.data.uv_layers)==1 and len(body.data.vertices)>9_000
assert all(v.groups for v in body.data.vertices)
neutral=dict(raw, name="Neutral dimensions",dimensions={},position=[3,0,0])
other,base,garment=character_creator.build_from_character_spec(context,neutral)
assert len(body.data.vertices)==len(base.data.vertices)
assert len(body.data.polygons)==len(base.data.polygons)
assert [tuple(p.vertices) for p in body.data.polygons]==[tuple(p.vertices) for p in base.data.polygons]
assert all((a.uv-b.uv).length<1e-7 for a,b in zip(body.data.uv_layers[0].data,base.data.uv_layers[0].data))
movement=max((a.co-b.co).length for a,b in zip(body.data.vertices,base.data.vertices))
assert movement>.05
assert (rig.data.bones['head'].head_local-other.data.bones['head'].head_local).length>.02
try:
    CharacterSpec.read(dict(raw,dimensions={"waist":float("nan")}))
except ValueError:
    pass
else:
    raise AssertionError("Non-finite body dimension was accepted.")
for obj in rig.children:
    if obj.type=="MESH":
        assert all(math.isfinite(t) for point in obj.data.vertices for t in point.co)
out.write_text(json.dumps({"blender":bpy.app.version_string,"bridge_status":status,"bones":len(rig.data.bones),
                           "evaluated_rest_change_m":movement,"mesh_vertex_count":len(body.data.vertices),
                           "same_topology_and_uvs":True,"joint_realignment":True,
                           "finite_weighted_geometry":True,"valid_scope":"installed Linux background Blender"},indent=2))
print("WEIGHTED_CHARACTER_PACKAGE_PASS")

for candidate, skin in ((rig,body),(other,base)):
    data=skin.data
    toned=data.color_attributes['Epidermis'].data
    assert max(toned[i].color[0] for i in range(len(toned))) < .98
    assert len({round(toned[i].color[0],3) for i in range(len(toned))}) > 10
    roughness=data.attributes['Skin roughness'].data
    assert max(x.value for x in roughness)-min(x.value for x in roughness)>.10
    assert set(s.name for s in data.shape_keys.key_blocks)=={
        'Basis','Blink.L','Blink.R','Brow inquiry','Mouth corner'}
    assert sum('wrap strip' in child.name for child in candidate.children)==5
    assert sum('upper lash fibers' in child.name for child in candidate.children)==2
    evaluated=candidate.evaluated_get(context.evaluated_depsgraph_get())
    assert evaluated.type=='ARMATURE'
print("REFINED_CHARACTER_SKIN_LID_AND_WRAP_PASS")
