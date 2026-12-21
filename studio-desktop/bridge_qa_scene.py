"""Build the portable verification camera and small CPU-renderable stage."""

import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

root = Path(sys.argv[sys.argv.index("--") + 1])
camera = json.loads((root / "camera.json").read_text())
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y = 360, 640
scene.camera.name = camera["id"]
scene.camera.data.sensor_fit = "HORIZONTAL"
scene.camera.data.sensor_width = 36
scene.camera.location = Vector(camera["position_mm"]) / 1000
target = Vector(camera["target_mm"]) / 1000
scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
bpy.data.objects["Cube"].location = target
bpy.data.objects["Cube"].scale = (.4, .35, .6)
bpy.data.objects["Light"].location = target + Vector((0, -2, 2))
bpy.ops.wm.save_as_mainfile(filepath=str(root / "stage.blend"))
