"""Extract editable scene data using only Studio's trusted migration script."""
import json
import sys
from pathlib import Path
import bpy


def matrix(value):
    return [list(row) for row in value]


def properties(owner):
    return {k: v for k, v in owner.items()
            if k.startswith("lightek_") and isinstance(v, (str, int, float, bool))}


scene = bpy.context.scene
result = {"name": scene.name, "fps": scene.render.fps / scene.render.fps_base,
          "unitScale": scene.unit_settings.scale_length,
          "activeCamera": scene.camera.name if scene.camera else None,
          "frameStart": scene.frame_start, "frameEnd": scene.frame_end,
          "objects": [], "materials": [], "notes": []}
if len(scene.objects) > 3000:
    raise ValueError("This build supports up to 3,000 objects per imported scene.")
for obj in scene.objects:
    row = {"name": obj.name, "type": obj.type, "parent": obj.parent.name if obj.parent else None,
           "world": matrix(obj.matrix_world), "local": matrix(obj.matrix_local),
           "dimensions": list(obj.dimensions), "studio": properties(obj)}
    if obj.animation_data and obj.animation_data.action:
        action = obj.animation_data.action
        curves = action.fcurves if hasattr(action, "fcurves") else []
        row["curves"] = [{"path": c.data_path, "index": c.array_index,
                          "keys": [[*key.co, key.interpolation, *key.handle_left, *key.handle_right]
                                   for key in c.keyframe_points]}
                         for c in curves]
    if obj.type == "CAMERA":
        cam = obj.data
        row["camera"] = {"lens": cam.lens, "sensorWidth": cam.sensor_width,
                         "sensorHeight": cam.sensor_height, "shift": [cam.shift_x, cam.shift_y],
                         "aperture": cam.dof.aperture_fstop, "focusDistance": cam.dof.focus_distance,
                         "focusObject": cam.dof.focus_object.name if cam.dof.focus_object else None,
                         "studio": properties(cam)}
    elif obj.type == "ARMATURE":
        row["bones"] = [{"name": b.name, "parent": b.parent.name if b.parent else None,
                         "head": list(b.head_local), "tail": list(b.tail_local),
                         "rest": matrix(b.matrix_local)} for b in obj.data.bones]
    elif obj.type == "MESH":
        row["materials"] = [slot.material.name for slot in obj.material_slots if slot.material]
    result["objects"].append(row)
for material in bpy.data.materials:
    result["materials"].append({"name": material.name, "color": list(material.diffuse_color),
                                "studio": properties(material)})
result["notes"].append("Scene hierarchy, matrices, camera parameters, material references and available object action curves are retained. Mesh surfaces, Blender shaders, constraints, drivers and simulations require further migration.")
Path(sys.argv[sys.argv.index("--") + 1]).write_text(json.dumps(result, allow_nan=False), encoding="utf-8")
