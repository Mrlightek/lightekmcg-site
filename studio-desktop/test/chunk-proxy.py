"""Inspect real Blender UVs, FX data and overlapping chunk motion with no raster readback."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

STUDIO = Path(__file__).resolve().parents[1]
BLENDER = shutil.which("blender")
if not BLENDER:
    raise SystemExit("Install Blender to run the proxy scene check.")

INSPECT = """
import bpy, json
s=bpy.context.scene
s.frame_set(13)
obj=bpy.data.objects['Nevaeh proxy']
mesh=obj.data
uv=list(mesh.uv_layers.active.data)
values=[tuple(loop.uv) for loop in uv]
anim=s.camera.animation_data.action
curves=anim.fcurves if hasattr(anim,'fcurves') else anim.layers[0].strips[0].channelbag(s.camera.animation_data.action_slot).fcurves
print("RESULT: "+json.dumps(dict(vertices=len(mesh.vertices),faces=len(mesh.polygons),u=[min(v[0] for v in values),max(v[0] for v in values)],
 v=[min(v[1] for v in values),max(v[1] for v in values)],position=list(obj.location),camera=list(s.camera.location),
 lens=s.camera.data.lens,rot=list(s.camera.rotation_euler),engine=s.render.engine,view=obj['Reference view'],first=s.frame_start,last=s.frame_end,
 bloom=any(n.bl_idname=='CompositorNodeGlare' for n in s.node_tree.nodes),focus=s.camera.data.dof.use_dof,
 particles=sum('billboard' in item.name for item in s.objects),modes=sorted({key.interpolation for c in curves for key in c.keyframe_points}),
 noise=sum(len(c.modifiers) for c in curves))))
"""

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    shutil.copyfile(STUDIO / "web/assets/nia.webp", root / "portrait.webp")
    inspect = root / "inspect.py"
    inspect.write_text(INSPECT)
    job = dict(blockId="proxy-test", width=108, height=192, files=directory, frames=str(root / "frame-"),
               camera=dict(name="Close-up", focal=42, move="push", target="nevaeh"), lighting={}, style={},
               stylePreset="spoof", prompt="A sparse tween.", engine="eevee",
               cast=[dict(name="Nevaeh", actor="nevaeh", x=.4, depth=1, height=1.8,
                          views=dict(close="portrait.webp"))],
               effects=[dict(name=name, layer="blender", at=6, frames=24) for name in
                        ("shake_heavy", "bloom_dramatic", "particles_sparks", "dof_focus")],
               motion=dict(total=48, cast=[dict(keys=[
                   dict(frame=0, properties=dict(x=.4), interpolation="BEZIER"),
                   dict(frame=24, properties=dict(x=.6, scale=1.15, squash=.9, rotate=6), interpolation="LINEAR")
               ])], camera=[dict(frame=24, properties=dict(pan=.2, zoom=1.1), interpolation="LINEAR")]))
    results = []
    for start in (0, 12):
        config, blend = root / "job.json", root / f"chunk-{start}.blend"
        config.write_text(json.dumps({**job, "startFrame": start, "endFrame": start+24, "startOffset": start/24}))
        subprocess.run([BLENDER, "--background", "--factory-startup", "--threads", "2", "--python-exit-code", "2",
                        "--python", str(STUDIO / "chunk_blender.py"), "--", str(config), "--inspect", str(blend)],
                       check=True, timeout=75, capture_output=True)
        output = subprocess.run([BLENDER, "--background", str(blend), "--threads", "2", "--python-exit-code", "2",
                                 "--python", str(inspect)], check=True, timeout=75, capture_output=True, text=True).stdout
        results.append(json.loads(next(line.split("RESULT: ",1)[1] for line in output.splitlines() if "RESULT: " in line)))
    first, second = results
    assert first["u"] == first["v"] == [0, 1] and first["vertices"] == 35 and first["faces"] == 24
    assert first["view"] == "close" and first["engine"] in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT")
    assert first["first"] == 1 and second["first"] == 13
    assert first["bloom"] and first["focus"] and first["particles"] == 12 and first["noise"] == 3
    assert first["modes"] == ["BEZIER", "LINEAR"]
    for key in ("position", "camera", "lens", "rot"):
        assert first[key] == second[key], (key, first[key], second[key])
    assert first["position"][0] > -.35
    print("Verified Blender UV islands, selected texture view, sparse F-curves, FX recipes, and deterministic overlap between chunks.")
