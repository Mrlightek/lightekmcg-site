"""Run approved Lightek Originals productions from a fresh Blender process."""
import json
from pathlib import Path
import sys
import traceback
from tempfile import TemporaryDirectory

import bpy

SCRIPT = Path(__file__).resolve()
sys.path.insert(0, str(SCRIPT.parents[1]))
PACKAGE = SCRIPT.parent.name
documentary_audio = __import__(PACKAGE + ".documentary_audio", fromlist=["render_voice"])
documentary_plan = __import__(PACKAGE + ".documentary_plan", fromlist=["plan"])
documentary_stage = __import__(PACKAGE + ".documentary_stage", fromlist=["build"])
voice = __import__(PACKAGE + ".voice_engine", fromlist=["Speech"])


def status(root, phase, message):
    documentary_plan.write_json(root / "status.json", {"phase": phase, "message": message})


def document(root, project):
    transcript = [f"# {project['topic']}", f"{project['brand']} · {project['series']}", ""]
    board = ["# Storyboard and shot list", ""]
    for shot in project["shots"]:
        label = shot["label"]
        transcript += [f"## {shot['id']} · {label}", shot["narration"], *shot["references"], ""]
        board += [f"## {shot['id']} · {shot['visual'].title()} · {label}",
                  f"Frames {shot['start']}–{shot['end']} (exclusive) · {shot['dimension']} · {shot['camera']}",
                  f"![Panel](storyboard/{shot['id']}.png)", ""]
    (root / "script.md").write_text("\n".join(transcript), encoding="utf-8")
    (root / "storyboard.md").write_text("\n".join(board), encoding="utf-8")
    project["deliverables"] = {
        "edit": "production.blend", "script": "script.md", "storyboard": "storyboard.md",
        "captions": "captions.srt", "editable_score": "score.music.json",
        "panels": [f"storyboard/{shot['id']}.png" for shot in project["shots"]],
        "promotional_art": {ratio: f"promo-{ratio}.png" for ratio in project["formats"]},
        "video": {ratio: f"{ratio}.mp4" for ratio in project["formats"]},
    }
    documentary_plan.write_json(root / "manifest.json", project)


def promotions(root, timelines):
    for ratio, scene in timelines.items():
        status(root, "artwork", f"Rendering {ratio} title artwork")
        scene.frame_set(1)
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = str(root / f"promo-{ratio}.png")
        bpy.ops.render.render(write_still=True, scene=scene.name)


def storyboard(root, timeline, project):
    panels = root / "storyboard"
    panels.mkdir()
    timeline.render.resolution_percentage = 100
    size = timeline.render.resolution_x, timeline.render.resolution_y
    timeline.render.resolution_x, timeline.render.resolution_y = 320, 180
    try:
        for shot in project["shots"]:
            timeline.frame_set(1+(shot["start"]+shot["end"])//2)
            timeline.render.filepath = str(panels / (shot["id"] + ".png"))
            bpy.ops.render.render(write_still=True, scene=timeline.name)
    finally:
        timeline.render.resolution_x, timeline.render.resolution_y = size
        timeline.frame_set(1)


def render(root, timelines):
    for ratio, scene in timelines.items():
        status(root, "rendering", f"Rendering {ratio} with Cycles CPU")
        scene.render.image_settings.file_format = "FFMPEG"
        scene.render.ffmpeg.format = "MPEG4"
        scene.render.ffmpeg.codec = "H264"
        scene.render.ffmpeg.audio_codec = "AAC"
        scene.render.ffmpeg.constant_rate_factor = "MEDIUM"
        with TemporaryDirectory(prefix="render-", dir=root) as private:
            prefix = Path(private) / "frames-"
            scene.render.filepath = str(prefix)
            bpy.ops.render.render(animation=True, scene=scene.name)
            files = list(prefix.parent.glob("frames-*.mp4"))
            if len(files) != 1 or files[0].stat().st_size < 100:
                raise ValueError(f"Blender did not finish the {ratio} movie.")
            files[0].replace(root / f"{ratio}.mp4")


def main(root, render_only=False):
    if render_only:
        bpy.ops.wm.open_mainfile(filepath=str(root / "production.blend"), use_scripts=False)
        timelines = {name: bpy.data.scenes["Documentary_" + name] for name in documentary_plan.FORMATS}
        render(root, timelines)
        return
    request = json.loads((root / "request.json").read_text(encoding="utf-8"))
    status(root, "research", "Checking historical evidence and separating hypotheses")
    dossier = json.loads((root / "research-input.json").read_text(encoding="utf-8")) if (root / "research-input.json").is_file() else None
    project = documentary_plan.plan(request, dossier)
    status(root, "narration", "Recording timed narration through Voice Studio")
    documentary_audio.render_voice(project, root, voice, request["narrator"])
    status(root, "score", "Writing the editable score and transition effects")
    documentary_audio.score(project, root)
    document(root, project)
    status(root, "building", "Building editable shots and three format-specific compositions")
    previous = bpy.context.scene
    timelines = documentary_stage.build(project, root, request["quality"])
    bpy.context.window.scene = timelines["landscape"]
    if previous:
        bpy.data.scenes.remove(previous)
    bpy.ops.file.pack_all()
    for sound in bpy.data.sounds:
        sound.filepath = "//audio/" + Path(sound.filepath).name
    bpy.ops.wm.save_as_mainfile(filepath=str(root / "production.blend"), compress=True, relative_remap=False)
    promotions(root, timelines)
    status(root, "artwork", "Rendering the storyboard panels")
    storyboard(root, timelines["landscape"], project)
    if request["render"]:
        render(root, timelines)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--")+1:]
    root = Path(args[0]).resolve()
    try:
        main(root, render_only="--render-only" in args)
        status(root, "completed", "Production complete. Open the editable Blender project from the episode folder.")
    except Exception as error:
        (root / "worker.log").write_text(traceback.format_exc(), encoding="utf-8")
        status(root, "failed", " ".join(str(error).split())[:400] if isinstance(error, ValueError)
               else "Blender could not finish this stage. See the episode's local worker log.")
        raise
