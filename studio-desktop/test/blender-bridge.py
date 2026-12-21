import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import struct
import sys
import zlib
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from blender_bridge import RESULT_NAME, response, run_job, validate_manifest, validate_result
from png_verify import SIGNATURE, verify_png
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

    def test_action_options_and_fixture(self):
        path = ROOT / "schemas/fixtures/blender-bridge-headless-job.json"
        validate_manifest(json.loads(path.read_text(encoding="utf-8")))
        for action, options in (
            ("render_chunk", {"camera_target_anchor_id": "eyeline"}),
            ("extract_photo_layers", {"photo_path": "../other.png"}),
            ("assemble_sign_recipe", {"sign_anchor_id": "unknown", "sign_recipe": "wall_plate",
                                     "sign_label": "ROOM_1"}),
            ("mesh_retarget_pass", {"source_armature": "rig", "target_armature": "new-rig",
                                   "bone_map": [{"source": "hip", "target": "hip"},
                                                {"source": "hip", "target": "spine"}]}),
            ("bake_lookdev_pass", {"lookdev_pass": "sss"}),
        ):
            with self.subTest(action=action), self.assertRaises(ValueError):
                validate_manifest({**manifest(), "action": action, "action_options": options})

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

    def test_fallback_and_invalid_options_do_not_launch_worker(self):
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
            with self.assertRaises(ValueError):
                run_job(self.root, "job.json")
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
                self.assertEqual(retry["sme_metrics"]["measurements"]["subject_bounds_mm"], result["sme_metrics"]["measurements"]["subject_bounds_mm"])
                self.assertEqual((previous / asset).read_bytes(), (target / asset).read_bytes())

    @unittest.skipUnless(os.environ.get("LTK_LIVE_BRIDGE") and shutil.which("blender"), "opt-in real Blender smoke")
    def test_addon_cli_finishing_actions_and_failure_receipt(self):
        binary = shutil.which("blender")
        version = tuple(map(int, subprocess.check_output([binary, "--version"], text=True)
                            .splitlines()[0].split()[1].split(".")))
        package = addon_fixture(self.root, minimum=version)
        headless = package / "headless.py"
        shutil.copyfile(ROOT.parent / "blender/lightek_workspace_addon/headless.py", headless)
        setup = """
import bpy
from mathutils import Vector
scene = bpy.context.scene
scene.render.resolution_x = scene.render.resolution_y = 32
scene.camera.location = (0, -4, 2)
scene.camera.rotation_euler = (Vector((0, 0, 0)) - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
mesh = bpy.data.objects["Cube"]
mesh["lightek_character_bible_ref"] = "cast/test"
mat = bpy.data.materials.new("Fixture")
mat.use_nodes = True
node = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
(node.inputs.get("Subsurface Weight") or node.inputs.get("Subsurface")).default_value = .25
mesh.data.materials.clear()
mesh.data.materials.append(mat)
curve = bpy.data.curves.new("Groom", "CURVE")
curve.dimensions = "3D"
curve.bevel_depth = .05
strand = curve.splines.new("POLY")
strand.points.add(1)
strand.points[0].co = (0, 0, 0, 1)
strand.points[1].co = (0, 0, 1, 1)
scene.collection.objects.link(bpy.data.objects.new("Groom", curve))
for name in ("Source", "Target"):
    rig = bpy.data.objects.new(name, bpy.data.armatures.new(name))
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    bone = rig.data.edit_bones.new("Head")
    bone.tail.z = 1
    bpy.ops.object.mode_set(mode="POSE")
    if name == "Source":
        joint = rig.pose.bones["Head"]
        joint.rotation_mode = "QUATERNION"
        joint.rotation_quaternion = (.923879533, .382683432, 0, 0)
        joint.keyframe_insert(data_path="rotation_quaternion", frame=1)
    bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.wm.save_as_mainfile(filepath="scene.blend")
"""
        scene_path = self.root / "scene.blend"
        setup = setup.replace('"scene.blend"', repr(str(scene_path)))
        subprocess.run([binary, "-b", "--factory-startup", "--python-exit-code", "1", "--python-expr", setup],
                       cwd=self.root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=45)

        self.assertTrue(scene_path.is_file())

        def chunk(kind, data):
            return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
        (self.root / "portrait.png").write_bytes(
            SIGNATURE + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 1, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0\xff\0\0\xff\0\0\0\0")) + chunk(b"IEND", b""))

        job = manifest()
        job["continuity_state"]["anchors"] = [
            {"id": "lens", "position_mm": [0, -4000, 2000]},
            {"id": "subject", "position_mm": [0, 0, 0]},
        ]
        locked = {"camera_anchor_id": "lens", "camera_target_anchor_id": "subject"}
        headless_command = [binary, "--background", "--factory-startup", "--disable-autoexec",
                            "--python-exit-code", "1", "--python", str(headless), "--",
                            "--studio-runtime", str(ROOT), "--lightek-job", "job.json"]

        def invoke(name, action, settings, preset="draft", code=0):
            active = {**job, "action": action, "action_options": settings, "preset_mode": preset,
                      "output_dir": f"bridge/{name}"}
            (self.root / "job.json").write_text(json.dumps(active), encoding="utf-8")
            process = subprocess.run(headless_command, cwd=self.root, capture_output=True, timeout=90)
            output = self.root / active["output_dir"]
            receipt = output / RESULT_NAME
            result = json.loads(receipt.read_text()) if receipt.is_file() else None
            self.assertEqual(process.returncode, code, (name, result, process.stdout, process.stderr))
            self.assertNotIn(str(self.root).encode(), process.stdout + process.stderr)
            return output, validate_result(result, active)

        for preset, dimensions in (("draft", (16, 16)), ("final", (32, 32))):
            folder, result = invoke(preset, "render_chunk", locked, preset)
            self.assertEqual(verify_png(folder / "frame-000001.png"), dimensions)
            metrics = result["sme_metrics"]["measurements"]
            self.assertEqual((metrics["camera_error_mm"], metrics["camera_aim_error_mdeg"]), (0, 0))
            self.assertEqual(metrics["subject_bounds_mm"], [-1000] * 3 + [1000] * 3)
        for mode, subject in (("material", "Cube"), ("sss", "Cube"), ("groom", "Groom")):
            folder, result = invoke(mode, "bake_lookdev_pass", {"lookdev_pass": mode, "lookdev_subject": subject})
            self.assertEqual(verify_png(folder / "frame-000001.png"), (16, 16))
            self.assertEqual(result["frames_rendered"], 1)
        folder, result = invoke("layers", "extract_photo_layers", {"photo_path": "portrait.png"})
        self.assertEqual(result["sme_metrics"]["measurements"]["photo_bounds_px"], [0, 0, 1, 1])
        self.assertEqual(verify_png(folder / "photo-mask.png"), (2, 1))
        folder, result = invoke("sign", "assemble_sign_recipe",
                                {"sign_anchor_id": "subject", "sign_recipe": "wall_plate", "sign_label": "ROOM_1"})
        self.assertTrue((folder / "sign-assembly.blend").is_file())
        self.assertEqual(result["frames_rendered"], 1)
        folder, result = invoke("rig", "mesh_retarget_pass", {"source_armature": "Source",
                                "target_armature": "Target", "bone_map": [{"source": "Head", "target": "Head"}]})
        self.assertEqual(result["sme_metrics"]["measurements"]["retargeted_bones"], 1)
        subprocess.run([binary, "-b", str(folder / "retarget.blend"), "--disable-autoexec", "--python-exit-code", "1",
                        "--python-expr", "import bpy; bpy.context.scene.frame_set(1); "
                        "assert abs(bpy.data.objects['Target'].pose.bones['Head'].rotation_quaternion.x - .382683432) < .001"],
                       capture_output=True, check=True, timeout=45)
        folder, result = invoke("mismatch", "apply_camera_preset", {"camera_anchor_id": "subject"}, code=1)
        self.assertEqual(result["warnings"], ["camera_anchor_mismatch"])
        self.assertEqual({path.name for path in folder.iterdir()}, {RESULT_NAME})
        self.assertFalse(list((self.root / "bridge").glob(".lightek-add-on-*")))


if __name__ == "__main__":
    unittest.main()
