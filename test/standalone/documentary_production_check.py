"""Blender 3.6 LTS acceptance for the packaged Lightek Originals engine."""
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "blender/lightek_workspace_addon"
SPEC = importlib.util.spec_from_file_location("documentary_plan", SOURCE / "documentary_plan.py")
PLANNER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PLANNER)
SETTINGS = {"topic": "What if Apollo 11 had aborted its landing?", "duration": 12,
            "series": "WHAT_IF", "premise": "Suppose the crew aborts its landing and returns safely.",
            "model": "", "quality": "SMOKE", "narrator": "lower", "render": True}


class Planning(unittest.TestCase):
    def test_research_and_speculation_are_separate(self):
        plan = PLANNER.plan({**SETTINGS, "duration": 64})
        facts = [shot for shot in plan["shots"] if shot["label"] == "DOCUMENTED RECORD"]
        speculation = [shot for shot in plan["shots"] if shot["label"] == "SPECULATIVE RECONSTRUCTION"]
        self.assertTrue(facts and speculation)
        self.assertTrue(all(shot["references"] for shot in facts))
        self.assertTrue(all(not shot["references"] for shot in speculation))
        self.assertEqual({shot["dimension"] for shot in plan["shots"]}, {"2D", "2.5D", "3D"})
        self.assertEqual({shot["camera"] for shot in plan["shots"]}, {"aerial", "dolly", "crane", "establishing", "tracking"})

    def test_dossier_provenance(self):
        row = {"statement": "A fixture event occurred.", "url": "https://example.org/record",
               "evidence": "A fixture event occurred", "source_text": "A fixture event occurred."}
        request = {**SETTINGS, "series": "ORIGINALS", "topic": "An unsourced fixture"}
        with self.assertRaisesRegex(ValueError, "reviewed source dossier"):
            PLANNER.plan(request)
        with self.assertRaisesRegex(ValueError, "source snapshot"):
            PLANNER.plan(request, {"claims": [{**row, "source_text": "Other material"}]})
        with self.assertRaisesRegex(ValueError, "reviewed source dossier"):
            PLANNER.plan(request, {"claims": [{**row, "statement": "An unrelated claim."}]})
        result = PLANNER.plan(request, {"claims": [row]})
        self.assertEqual(result["claims"][0]["status"], "matches_local_snapshot")
        self.assertFalse(any(shot["label"] == "SPECULATIVE RECONSTRUCTION" for shot in result["shots"]))


def blender_call(binary, folder, *arguments):
    logfile = folder / ("blender-" + str(len(list(folder.glob("blender-*.log")))) + ".log")
    with logfile.open("wb") as output:
        result = subprocess.run([str(binary), "-b", "--factory-startup", "--disable-autoexec", "--threads", "2",
                                 "--python-exit-code", "1", *arguments], cwd=folder, stdout=output,
                                stderr=subprocess.STDOUT, timeout=420)
    if result.returncode:
        raise AssertionError(logfile.read_text(errors="replace")[-5000:])


def run_episode(binary, worker, folder, request):
    folder.mkdir()
    (folder / "request.json").write_text(json.dumps(request))
    blender_call(binary, folder, "--python", str(worker), "--", str(folder))
    result = json.loads((folder / "status.json").read_text())
    assert result["phase"] == "completed", result
    return json.loads((folder / "manifest.json").read_text())


def verify_movies(folder, manifest):
    for ratio, expected in {"landscape": (192,108), "vertical": (108,192), "square": (108,108)}.items():
        path = folder / (ratio + ".mp4")
        ffprobe = subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)])
        streams = {stream["codec_type"]: stream for stream in json.loads(ffprobe)["streams"]}
        v, a = streams["video"], streams["audio"]
        assert (v["width"],v["height"]) == expected
        assert (v["codec_name"],a["codec_name"]) == ("h264","aac")
        assert int(v["nb_frames"]) == manifest["duration"]*manifest["fps"]
        assert abs(float(a["duration"])-float(v["duration"])) < .1
        assert (folder / f"promo-{ratio}.png").read_bytes().startswith(b"\x89PNG")
    assert all((folder / name).read_bytes().startswith(b"\x89PNG") for name in manifest["deliverables"]["panels"])
    captions = manifest["captions"]
    assert all(shot["end"] == following["start"] for shot, following in zip(manifest["shots"],manifest["shots"][1:]))
    assert all(cue["start"] < cue["end"] <= cue["out"] for cue in captions)
    assert captions[-1]["out"] == manifest["duration"]*manifest["fps"]
    first_narration = (folder / captions[0]["audio"]).read_bytes()
    assert first_narration.startswith(b"RIFF") and len(set(first_narration[44:])) > 16


def live(binary, archive):
    with tempfile.TemporaryDirectory(prefix="documentary-check-") as directory:
        root = Path(directory)
        with ZipFile(archive) as source:
            source.extractall(root)
        addon = root / "lightek_blender_tools"
        worker = addon / "documentary_worker.py"
        short = run_episode(binary, worker, root / "short", SETTINGS)
        verify_movies(root / "short", short)
        if shutil.which("node"):
            subprocess.run(["node", "-e",
                "global.window={};require(process.argv[1]);"
                "let score=JSON.parse(require('fs').readFileSync(process.argv[2]));"
                "if(!window.LightekMusicCore.events(score).length)process.exit(1)",
                str(ROOT / "public/lightek/studio-music-core.js"),
                str(root / "short/score.music.json")], check=True)
        full = run_episode(binary, worker, root / "full", {**SETTINGS, "duration": 64, "render": False})
        assert len(full["shots"]) == 8
        assert len(list((root / "full/storyboard").glob("*.png"))) == 8
        probe = root / "probe.py"
        probe.write_text(f"""
import bpy, sys, json
from pathlib import Path
sys.path[:0] = [{str(root)!r}, {str(ROOT / 'blender')!r}]
import lightek_blender_tools
import lightek_nevaeh_bridge as bridge
lightek_blender_tools.register()
bridge.register()
assert set(bridge.DOCUMENTARY_CATALOG['operators']) >= {{'documentary_generate','documentary_render','documentary_status'}}
bridge.OPERATORS = bridge.DOCUMENTARY_CATALOG['operators']
assert bridge.invoke({{'operator':'documentary_status','options':{{}}}})[0] == 'completed'
assert not {{'documentary_generate','documentary_render'}} & bridge.AUTO_RUN
assert bpy.ops.lightek.documentary_generate.get_rna_type().properties['duration'].hard_max == 600
for name in ('landscape','vertical','square'):
    scene = bpy.data.scenes['Documentary_' + name]
    assert scene.render.engine == 'CYCLES' and scene.cycles.device == 'CPU'
    sequences = list(scene.sequence_editor.sequences)
    assert sum(seq.type == 'SCENE' for seq in sequences) == 8
    assert sum(seq.type == 'SOUND' for seq in sequences) == 3
    assert any(seq.type == 'TEXT' and seq.text.startswith('SPECULATIVE') for seq in sequences)
    assert len(scene.timeline_markers) == 8
assert any(obj.name.startswith('Route') and obj.data.animation_data for obj in bpy.data.objects)
assert any(obj.name.startswith('Alternate branch') for obj in bpy.data.objects)
assert any(obj.asset_data for obj in bpy.data.objects)
assert all(sound.filepath.startswith('//audio/') for sound in bpy.data.sounds)
from lightek_blender_tools import documentary_workspace as ui
directory = Path({str(root / "approved")!r})
directory.mkdir()
bpy.context.scene.lightek_documentary.output = str(directory)
state, _ = bridge.invoke({{'operator':'documentary_generate','options':{{
    'topic':'What if Apollo 11 had aborted its landing?', 'series':'WHAT_IF', 'duration':12, 'render':False
}}}})
assert state == 'opened'
assert ui._worker.wait(timeout=120) == 0, ui._folder
ui.refresh()
assert 'Production complete' in bridge.invoke({{'operator':'documentary_status','options':{{}}}})[1]
assert (ui._folder / 'production.blend').is_file()
""", encoding="utf-8")
        blender_call(binary, root, str(root / "full/production.blend"), "--python", str(probe))
        print("Packaged Blender 3.6 workflow passed: audio, editable layouts, map and timelines, captions, bridge, artwork and 3 MP4s.")


if __name__ == "__main__":
    if len(sys.argv) == 3:
        result = unittest.TextTestRunner().run(unittest.defaultTestLoader.loadTestsFromTestCase(Planning))
        if not result.wasSuccessful():
            raise SystemExit(1)
        live(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
    else:
        unittest.main()
