"""Exercise checkpoint/resume, actual FFmpeg encode, output validation and local export."""
from pathlib import Path
import bpy, sys, json, shutil

source, root, fixture = [Path(x).resolve() for x in sys.argv[sys.argv.index("--") + 1:]]
sys.path.insert(0, str(source))
from lightek_blender_tools.production_workflow import Workflow, WorkflowError, atomic_write
from lightek_blender_tools.workflow_render import render_movie
from lightek_blender_tools.workflow_requirements import STAGES, verify_masters

# Reduced scene, synthetic requirements and explicit fixture approval for this regression only.
bpy.ops.wm.open_mainfile(filepath=str(fixture), use_scripts=False)
scene = bpy.context.scene
scene.frame_end = 4
scene.render.resolution_x, scene.render.resolution_y = 128, 72
scene.render.threads_mode = "FIXED"
scene.render.threads = 2
scene.cycles.samples = 2
checkpoint = root / "test-only.blend"
bpy.ops.wm.save_as_mainfile(filepath=str(checkpoint), compress=True)
workflow = Workflow(root)
workflow.initialize("Render contract regression fixture", "narrative", "shot")
approval_doc = root / "test-director-decision.json"
atomic_write(approval_doc, {"deliveries": {"test": {"width": 128, "height": 72, "fps": 24, "frames": 4, "audio": False}}})
with workflow.transaction() as state:
    for stage in list(STAGES)[:6]:
        state["tasks"][stage]["state"] = "completed"
    task = state["tasks"]["director_approval"]
    task["state"] = "approved"
    task["artifacts"] = {"checkpoint": workflow.fingerprint(checkpoint), "evidence": workflow.fingerprint(approval_doc)}
    task["approval"] = {"id": "test-fixture", "artifacts": task["artifacts"]}

movie = root / "master.mp4"
render_movie(bpy, workflow, scene, checkpoint, movie, label="test")
cache = next(root.glob("master-frames-*"))
files = sorted(cache.glob("*.png"))
assert len(files) == 4
before = [file.stat().st_mtime_ns for file in files]
# Simulate interruption after PNG completion. Remove only the scratch fixture's movie.
movie.unlink()
render_movie(bpy, workflow, scene, checkpoint, movie, label="test")
assert before == [file.stat().st_mtime_ns for file in files]
captions = root / "captions.srt"
captions.write_text("1\n00:00:00,010 --> 00:00:00,125\nRender validation fixture.\n")
state = workflow.load()
receipt = verify_masters(workflow, state, {"masters": {"test": "master.mp4"}, "captions": "captions.srt"})
assert receipt["master:test"] == "master.mp4"
bad = root / "bad.mp4"
shutil.copyfile(movie, bad)
with bad.open("r+b") as handle:
    handle.truncate(64)
with workflow.transaction() as state:
    fingerprint = workflow.fingerprint(bad)
    state["renders"]["bad.mp4"] = {"artifact": fingerprint, "approval": "test-fixture"}
try:
    verify_masters(workflow, workflow.load(), {"masters": {"test": "bad.mp4"}, "captions": "captions.srt"})
except ValueError:
    pass
else:
    raise AssertionError("Truncated master passed validation")
path = root / "final.json"
atomic_write(path, {"stage":"final_mastering", "subject":"production", "masters":{"test":"master.mp4"}, "captions":"captions.srt"})
workflow.submit("final_mastering", workflow.claim("final_mastering","fixture"), path)
fields = {"stage":"distribution_publishing", "subject":"production", "master":"master.mp4", "targets":["local_export"],
          "description":"Fixture-only rights and publishing check.", "captions":"captions.srt"}
for key in ("rights", "asset_licenses", "music_rights", "voice_likeness", "credits", "thumbnail"):
    rel = key + ".txt"
    (root / rel).write_text("Test evidence. No published production.")
    fields[key] = rel
path = root / "test-distribution-decision.json"
atomic_write(path, fields)
try:
    workflow.export_local(movie, root / "export.mp4")
except WorkflowError:
    pass
else:
    raise AssertionError("Unapproved master was exported")
workflow._director_action("distribution_publishing", "Fixture-only", "Local regression only.", path)
destination = workflow.export_local(movie, root / "export.mp4")
assert workflow.fingerprint(destination)["sha256"] == workflow.fingerprint(movie)["sha256"]
assert workflow.load()["tasks"]["distribution_publishing"]["state"] == "published"
print("RENDER_RESUME_MASTER_AND_EXPORT_PASS")
