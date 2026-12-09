import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from blender_bridge import response, run_job, validate_manifest, validate_result
from blender_bridge_detector import PACKAGE, Readiness, detect, runtime_environment


def manifest():
    shot = json.loads((ROOT / "schemas/fixtures/waiting-room.shot-pipeline.json").read_text(encoding="utf-8"))
    state = shot["continuity"]
    state["active_camera_id"] = "Camera"
    return {"schema_version": "1.0", "job_id": "bridge-test", "action": "render_chunk",
            "scene_path": "scene.blend", "character_bible_ref": "cast/test",
            "camera_preset": "standard_35", "preset_mode": "draft",
            "frame_range": {"start": 1, "end": 2}, "output_dir": "bridge/take",
            "continuity_state": state}


def addon_fixture(root, minimum=(3, 6, 0), version=(3, 4, 9)):
    package = root / "addons" / PACKAGE
    package.mkdir(parents=True, exist_ok=True)
    (package / "__init__.py").write_text(
        f'bl_info = {{"name": "Lightek Studio", "blender": {minimum!r}, "version": {version!r}}}\n'
        "def register():\n"
        "    import bpy\n"
        "    bpy.context.scene['fixture_addon_registered'] = 1\n",
        encoding="utf-8")
    return package


class BridgeTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory(prefix="Studio bridge ")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()

    def test_detector_states_and_static_metadata(self):
        options = dict(env={"PATH": ""}, platform="darwin", probe=lambda *args: (3, 6, 7))
        self.assertEqual(detect(self.root, "bin/blender", **options).public(platform="darwin")["fallback"], "local-mac")
        self.assertEqual(detect(self.root, "bin/blender", **options).state, "blender_missing")
        binary = self.root / "bin/blender"
        binary.parent.mkdir()
        binary.touch(mode=0o700)
        self.assertEqual(detect(self.root, "bin/blender", "addons", **options).state, "addon_missing")
        package = addon_fixture(self.root)
        with (package / "__init__.py").open("a", encoding="utf-8") as source:
            source.write("raise RuntimeError('detector must never import package')\n")
        ready = detect(self.root, "bin/blender", "addons", **options)
        self.assertEqual((ready.state, ready.addon_version, ready.addon), ("ready", (3, 4, 9), package))
        self.assertNotIn(str(self.root), json.dumps(ready.public()))
        addon_fixture(self.root, version=(3, 3, 0))
        self.assertEqual(detect(self.root, "bin/blender", "addons", **options).state, "incompatible_version")
        addon_fixture(self.root)
        options["probe"] = lambda *args: (4, 3, 0)
        self.assertEqual(detect(self.root, "bin/blender", "addons", **options).state, "incompatible_version")

    def test_manifest_validation_no_paths_or_extra_fields(self):
        valid = manifest()
        self.assertEqual(validate_manifest(valid), valid)
        for update in ({"scene_path": "../outside.blend"}, {"output_dir": "C:\\Users\\private"},
                       {"output_dir": "/Users/private"}, {"output_dir": "exports/COM1"},
                       {"character_bible_ref": "section/sk-demo-values"}, {"password": "synthetic"},
                       {"preset_mode": "fast"}, {"frame_range": {"start": 2, "end": 1}}):
            with self.subTest(update=update), self.assertRaises(ValueError):
                validate_manifest({**valid, **update})
        cyclic = copy.deepcopy(valid)
        cyclic["continuity_state"]["anchors"][0]["parent_id"] = cyclic["continuity_state"]["anchors"][0]["id"]
        with self.assertRaisesRegex(ValueError, "anchors"):
            validate_manifest(cyclic)

    def test_result_binds_manifest_and_counts(self):
        job = manifest()
        first = response(job, "completed", 100, registered=True, frames=1)
        repeated = response(job, "completed", 200, registered=True, frames=1)
        self.assertEqual(first["sme_metrics"], repeated["sme_metrics"])
        self.assertEqual(validate_result(first, job), first)
        with self.assertRaises(ValueError):
            validate_result({**first, "frames_rendered": 0}, job)
        with self.assertRaises(ValueError):
            validate_result(first, {**job, "preset_mode": "final"})
        with self.assertRaises(ValueError):
            validate_result({**first, "warnings": ["private-file-path"]}, job)

    def test_fallback_and_unsupported_do_not_launch_worker(self):
        job = manifest()
        (self.root / "scene.blend").touch()
        path = self.root / "job.json"
        path.write_text(json.dumps(job), encoding="utf-8")
        with self.assertRaises(ValueError):
            run_job(self.root, str(path))
        with patch("blender_bridge.detect", return_value=Readiness("addon_missing")), patch("subprocess.Popen") as spawn:
            result = run_job(self.root, "job.json")
            self.assertEqual((result["status"], result["exit_code"], result["warnings"]),
                             ("fallback", 2, ["addon_missing"]))
            path.write_text(json.dumps({**job, "action": "mesh_retarget_pass"}), encoding="utf-8")
            self.assertEqual(run_job(self.root, "job.json")["warnings"], ["unsupported_action"])
            spawn.assert_not_called()
        self.assertFalse((self.root / job["output_dir"]).exists())
        self.assertEqual(runtime_environment({"PATH": "::", "LIGHTEK_CLOUD_TOKEN": "fixture", "PYTHONPATH": "/test"}),
                         {"PATH": "::"})

    @unittest.skipUnless(os.environ.get("LTK_LIVE_BRIDGE") and shutil.which("blender"), "opt-in real Blender smoke")
    def test_actual_headless_render_camera_and_bake(self):
        binary = shutil.which("blender")
        result = subprocess.run([binary, "--version"], text=True, capture_output=True, check=True)
        version = tuple(map(int, result.stdout.splitlines()[0].split()[1].split(".")))
        package = addon_fixture(self.root, minimum=version)
        scene_path = self.root / "scene.blend"
        setup = (
            "import bpy\n"
            "scene=bpy.context.scene\n"
            "scene.render.resolution_x=32; scene.render.resolution_y=32\n"
            "mesh=bpy.data.objects['Cube']; mesh['lightek_character_bible_ref']='cast/test'\n"
            "mat=bpy.data.materials.new('Fixture'); mat.use_nodes=True; mesh.data.materials.clear(); mesh.data.materials.append(mat)\n"
            f"bpy.ops.wm.save_as_mainfile(filepath={str(scene_path)!r})"
        )
        subprocess.run([binary, "-b", "--factory-startup", "--python-exit-code", "1", "--python-expr", setup],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=45)
        for action, asset in (("apply_camera_preset", "camera-preset.blend"), ("render_chunk", "frame-000001.png"),
                              ("bake_lookdev_pass", "lookdev.png")):
            job = {**manifest(), "action": action, "output_dir": f"bridge/{action}"}
            (self.root / "job.json").write_text(json.dumps(job), encoding="utf-8")
            self.assertEqual((result := run_job(self.root, "job.json", binary, str(package), timeout=90))["status"],
                             "completed", result)
            target = self.root / job["output_dir"]
            self.assertTrue((target / asset).is_file())
            if action == "render_chunk":
                previous = self.root / "first-render"
                target.rename(previous)
                retry = run_job(self.root, "job.json", binary, str(package), timeout=90)
                self.assertEqual(retry["sme_metrics"], result["sme_metrics"])
                self.assertEqual((previous / asset).read_bytes(), (target / asset).read_bytes())


if __name__ == "__main__":
    unittest.main()
