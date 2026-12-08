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
s.frame_set(1)
first_pan=s.camera.rotation_euler.z
s.frame_set(43)
last_pan=s.camera.rotation_euler.z
s.frame_set(13)
obj=bpy.data.objects['Nevaeh proxy']
mesh=obj.data
physics=s.get('Lightek physics cache')
cloth=[key.value for key in mesh.shape_keys.key_blocks if key.name!='Basis'] if mesh.shape_keys else []
uv=list(mesh.uv_layers.active.data)
values=[tuple(loop.uv) for loop in uv]
anim=s.camera.animation_data.action
curves=anim.fcurves if hasattr(anim,'fcurves') else anim.layers[0].strips[0].channelbag(s.camera.animation_data.action_slot).fcurves
print("RESULT: "+json.dumps(dict(vertices=len(mesh.vertices),faces=len(mesh.polygons),u=[min(v[0] for v in values),max(v[0] for v in values)],
 v=[min(v[1] for v in values),max(v[1] for v in values)],position=list(obj.location),camera=list(s.camera.location),
 lens=s.camera.data.lens,rot=list(s.camera.rotation_euler),engine=s.render.engine,view=obj['Reference view'],first=s.frame_start,last=s.frame_end,
 bloom=bool(s.node_tree and any(n.bl_idname=='CompositorNodeGlare' for n in s.node_tree.nodes)),focus=s.camera.data.dof.use_dof,
 particles=sum('billboard' in item.name for item in s.objects),modes=sorted({key.interpolation for c in curves for key in c.keyframe_points}),
 quality=s['Lightek render quality'],size=[s.render.resolution_x,s.render.resolution_y],samples=s.eevee.taa_render_samples,
 noise=sum(len(c.modifiers) for c in curves),physics=physics,cloth=cloth,delta=list(obj.delta_location),pan=[first_pan,last_pan])))
"""

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    shutil.copyfile(STUDIO / "web/assets/nia.webp", root / "portrait.webp")
    inspect = root / "inspect.py"
    inspect.write_text(INSPECT)
    job = dict(blockId="proxy-test", width=108, height=192, files=directory, frames=str(root / "frame-"),
               camera=dict(name="Close-up", focal=42, move="snapRight", target="nevaeh", directed=True, moveAmount=16),
               lighting={}, style={},
               stylePreset="spoof", prompt="A sparse tween.", engine="eevee",
               cast=[dict(name="Nevaeh", actor="nevaeh", x=.4, depth=1, height=1.8,
                          views=dict(close="portrait.webp"))],
               effects=[dict(name=name, layer="blender", at=6, frames=24) for name in
                        ("shake_heavy", "bloom_dramatic", "particles_sparks", "dof_focus")],
               motion=dict(total=48, cast=[dict(keys=[
                   dict(frame=0, properties=dict(x=.4), interpolation="BEZIER"),
                   dict(frame=24, properties=dict(x=.6, scale=1.15, squash=.9, rotate=6), interpolation="LINEAR")
               ])], camera=[dict(frame=24, properties=dict(pan=.2, zoom=1.1), interpolation="LINEAR")]))
    job["physicsCache"] = str(root / "physics")
    job["physics"] = [dict(name="cloth_sway", at=0, actor=0, partner=-1, mass=1, restitution=.1,
                           gravity=[0, 0, -9.81], wind=[0, 2, 0], preroll=8)]
    results = {}
    for quality, start in (("final", 0), ("final", 12), ("draft", 0), ("draft", 12)):
        config, blend = root / "job.json", root / f"chunk-{quality}-{start}.blend"
        config.write_text(json.dumps({**job, "quality": quality, "startFrame": start, "endFrame": start+24, "startOffset": start/24}))
        render = subprocess.run([BLENDER, "--background", "--factory-startup", "--threads", "2", "--python-exit-code", "2",
                        "--python", str(STUDIO / "chunk_blender.py"), "--", str(config), "--inspect", str(blend)],
                       check=True, timeout=75, capture_output=True, text=True)
        assert ("LTK_PHYSICS baked " if start == 0 else "LTK_PHYSICS reused ") in render.stdout
        output = subprocess.run([BLENDER, "--background", str(blend), "--threads", "2", "--python-exit-code", "2",
                                 "--python", str(inspect)], check=True, timeout=75, capture_output=True, text=True).stdout
        results[quality, start] = json.loads(next(line.split("RESULT: ",1)[1] for line in output.splitlines() if "RESULT: " in line))
    first, second = results["final", 0], results["final", 12]
    draft, next_draft = results["draft", 0], results["draft", 12]
    assert first["u"] == first["v"] == [0, 1] and first["vertices"] == 35 and first["faces"] == 24
    assert first["view"] == "close" and first["engine"] in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT")
    assert first["first"] == 1 and second["first"] == 13
    assert first["bloom"] and first["focus"] and first["particles"] == 12 and first["noise"] == 3
    assert first["modes"] == ["BEZIER", "LINEAR"]
    assert first["physics"] and max(first["cloth"]) > .01
    assert len(list((root / "physics").glob("*.json"))) == 2
    for key in ("position", "camera", "lens", "rot", "physics", "cloth", "delta"):
        assert first[key] == second[key], (key, first[key], second[key])
    assert first["position"][0] > -.35
    assert all(frame["pan"][1] < frame["pan"][0] - .08 for frame in results.values())
    assert first["quality"] == "final" and first["size"] == [108, 192] and first["samples"] == 32
    assert draft["quality"] == "draft" and draft["size"] == [54, 96] and draft["samples"] == 4
    assert not draft["bloom"] and not draft["focus"] and draft["particles"] == 4
    assert draft["physics"] == next_draft["physics"] != first["physics"]
    assert draft["cloth"] == next_draft["cloth"] != first["cloth"]
    for key in ("first", "last", "position", "camera", "lens", "rot"):
        assert draft[key] == first[key], key
    print("Verified Blender Draft and Final resolution, samples, FX, camera continuity, and separate physics caches.")
