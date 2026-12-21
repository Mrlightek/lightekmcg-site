"""Trusted headless installation probe run inside Blender's Python."""

import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_bridge import RESULT_NAME, manifest_job
from blender_bridge_worker import execute
from cad_worker import atomic_json


root, addon = map(Path, sys.argv[sys.argv.index("--") + 1:])
job = manifest_job(root, "job.json")
scene = bpy.context.scene
scene.render.resolution_x = scene.render.resolution_y = 32
bpy.ops.wm.save_as_mainfile(filepath=str(root / "probe.blend"))
output = root / "output"
output.mkdir()
result = execute(root, job, addon, output)
atomic_json(output / RESULT_NAME, result)
if result["exit_code"]:
    raise SystemExit(1)
