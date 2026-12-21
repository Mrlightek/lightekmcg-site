import copy
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

STUDIO = Path(__file__).resolve().parents[1]
FIXTURES = STUDIO / "schemas" / "fixtures"
sys.path.insert(0, str(STUDIO))

from cad_scene import evaluate_target, resolve_scene
from cad_worker import CadChunkAdapter, CadChunkRequest, WorkerUnavailable, dispatch
from validate_shot_pipeline import Invalid, check_files, continuity_hash, load, validate


class CadTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.shot = load(FIXTURES / "waiting-room.shot-pipeline.json")
        self.manifest = load(FIXTURES / "waiting-room.png-chunk-manifest.json")

    def add_assembly(self):
        self.shot["continuity"]["anchors"].extend([
            {"id": "camera-rail-end", "position_mm": [0, -2850, 1480]},
            {"id": "rotated-frame", "parent_id": "room", "position_mm": [10, 20, 30],
             "rotation_mdeg": [0, 0, 90000]},
            {"id": "rotated-prop", "parent_id": "rotated-frame", "position_mm": [200, 0, 0]},
        ])
        digest = continuity_hash(self.shot["continuity"])
        for chunk in self.manifest["chunks"]:
            chunk["continuity_hash"] = digest
        cad = self.shot["cad"]
        cad["cameras"][0]["guide_anchor_id"] = "camera-rail-end"
        cad["assemblies"] = [{"id": "room-group", "anchor_id": "room"},
                             {"id": "frame-group", "anchor_id": "rotated-frame", "parent_id": "room-group"}]
        cad["geometry"][0]["assembly_id"] = "room-group"
        cad["geometry"].append({"id": "prop", "primitive": "box", "anchor_id": "rotated-prop",
                                "assembly_id": "frame-group", "dimensions_mm": [100, 150, 300]})
        cad["dimension_constraints"] = [{"geometry_id": "prop", "axis": "x", "source_geometry_id": "prop",
                                         "source_axis": "y", "offset_mm": 10}]

    def test_stable_artifact_and_continuity_across_chunks(self):
        self.add_assembly()
        first = CadChunkAdapter(self.root, self.shot, self.manifest)
        path = self.root / first.export("push-00")
        before = path.read_bytes()
        rekeyed = json.loads(json.dumps(self.shot, sort_keys=True))
        rekeyed["cad"]["cameras"][0]["focal_length_mm"] = 35.0
        clone = CadChunkAdapter(self.root, rekeyed, self.manifest)
        clone.export("push-00")
        self.assertEqual(path.read_bytes(), before)
        second = load(self.root / clone.export("push-01"))
        self.assertEqual(first.scene["continuity_hash"], second["continuity_hash"])
        self.assertEqual(second["continuity_hash"], self.manifest["chunks"][1]["continuity_hash"])
        self.assertEqual(second["scene_hash"], first.scene_hash)
        self.assertNotIn(str(self.root), before.decode())
        rekeyed["cad"]["geometry"][0]["dimensions_mm"][0] += 100
        changed_part = CadChunkAdapter(self.root, rekeyed, self.manifest)
        self.assertNotEqual(changed_part.scene_hash, first.scene_hash)
        self.assertEqual(changed_part.scene["continuity_hash"], first.scene["continuity_hash"])
        changed = copy.deepcopy(rekeyed)
        changed["continuity"]["anchors"][0]["position_mm"][0] += 1
        with self.assertRaisesRegex(Invalid, "continuity_hash"):
            CadChunkAdapter(self.root, changed, self.manifest)

    def test_anchor_and_camera_resolution_and_js_lookup(self):
        self.add_assembly()
        adapter = CadChunkAdapter(self.root, self.shot, self.manifest)
        scene = adapter.scene
        self.assertEqual(scene["anchors"]["rotated-prop"]["world_position_mm"], [10, 220, 30])
        self.assertEqual(scene["geometry"]["prop"]["dimensions_mm"], [160, 150, 300])
        self.assertEqual(len(scene["geometry"]["prop"]["mesh"]["faces"]), 6)
        self.assertEqual(scene["geometry"]["nevaeh-proxy"]["textures"][1]["mask_path"], "masks/wardrobe-alpha.png")
        self.assertEqual(evaluate_target(scene, "camera", "slow-push", 95)["position_mm"], [-80, -2950, 1480])
        self.assertEqual(scene["cameras"]["slow-push"]["guide_anchor_id"], "camera-rail-end")
        with self.assertRaisesRegex(Invalid, "unknown reference"):
            evaluate_target(scene, "camera", "missing", 0)
        if shutil.which("node"):
            artifact = self.root / adapter.export("push-00")
            script = """
                import assert from 'node:assert/strict';
                import {readFileSync} from 'node:fs';
                import {openCadScene} from './web/cad-scene.mjs';
                const data = JSON.parse(readFileSync(process.argv[1]));
                const scene = openCadScene(data, data.continuity_hash);
                assert.equal(scene.target({target_type:'camera',target_id:'slow-push'}).guide.id,'camera-rail-end');
                assert.deepEqual(scene.geometry('prop').dimensions_mm,[160,150,300]);
                assert.throws(() => scene.anchor('constructor'), /Unknown CAD reference/);
                assert.throws(() => openCadScene(data,'wrong'), /continuity hash/);
            """
            subprocess.run(["node", "--input-type=module", "-e", script, str(artifact)], cwd=STUDIO, check=True)

    def test_invalid_constraints_and_missing_mounts(self):
        self.add_assembly()
        parts = self.shot["cad"]["geometry"]
        constraints = self.shot["cad"]["dimension_constraints"]
        constraints[0]["source_axis"] = "x"
        with self.assertRaisesRegex(Invalid, "constraint cycle"):
            resolve_scene(self.shot)
        constraints.clear()
        parts[-1]["assembly_id"] = "missing"
        with self.assertRaisesRegex(Invalid, "unknown reference"):
            resolve_scene(self.shot)
        parts[-1]["assembly_id"] = "frame-group"
        parts[-1]["anchor_id"] = "room"
        with self.assertRaisesRegex(Invalid, "must descend"):
            resolve_scene(self.shot)

    def test_peer_index_and_optional_tool_fallback(self):
        adapter = CadChunkAdapter(self.root, self.shot, self.manifest)
        routing = self.manifest["routing"]
        request = CadChunkRequest(adapter.export("push-00"), "push-00", adapter.scene["continuity_hash"], adapter.scene_hash, "render")

        def offline(_):
            raise ConnectionError("offline")

        def broken(_):
            raise Invalid("bad geometry")

        local = lambda work: ("local", work)
        healthy = lambda work: ("peer", work)
        for platform in ("darwin", "win32", "linux"):
            with self.subTest(platform=platform):
                self.assertEqual(dispatch(request, routing, local, discover=offline, platform=platform), ("local", request))
                self.assertEqual(dispatch(request, routing, local, discover=lambda _: [offline], platform=platform),
                                 ("local", request))
                self.assertEqual(dispatch(request, routing, local, discover=lambda _: [offline, healthy], platform=platform),
                                 ("peer", request))
        with self.assertRaisesRegex(Invalid, "bad geometry"):
            dispatch(request, routing, local, discover=lambda _: [broken], platform="linux")
        with patch("cad_worker.blender_binary", return_value=None):
            with self.assertRaisesRegex(WorkerUnavailable, "CAD scene is ready"):
                adapter.execute("push-00", action="build", discover=offline)
        self.assertTrue((self.root / request.artifact).is_file())
        self.assertFalse((self.root / request.artifact).with_suffix(".blend").exists())

    @unittest.skipUnless(shutil.which("blender") and importlib.util.find_spec("PIL"),
                         "optional Blender or Pillow is unavailable")
    def test_background_blender_build_and_render(self):
        from PIL import Image

        self.shot["frame_count"] = self.manifest["frame_count"] = 2
        self.shot["js"].update(motion=[], filter_injections=[], fx=[], physics=[],
                               transition_in={"type": "cut", "frames": 0})
        self.shot["js"]["beat_grid"]["triggers"] = []
        self.manifest["chunks"] = self.manifest["chunks"][:1]
        chunk = self.manifest["chunks"][0]
        chunk["end_frame_exclusive"] = 2
        self.manifest["target_resolution"] = {"width": 36, "height": 64}
        chunk["sequences"]["draft"]["resolution"] = {"width": 18, "height": 32}
        chunk["sequences"]["final"]["resolution"] = self.manifest["target_resolution"]
        for asset in self.shot["gimp"]["assets"]:
            path = self.root / asset["path"]
            path.parent.mkdir(exist_ok=True)
            Image.new("RGBA", (8, 8), (220, 60, 20, 255)).save(path)
        bible = self.root / self.shot["show"]["path"]
        bible.parent.mkdir()
        bible.write_text("{}")
        sequence = self.root / chunk["sequences"]["draft"]["directory"]
        prepared = sequence / "raster/layers/performer"
        prepared.mkdir(parents=True)
        Image.new("RGBA", (18, 32), (30, 205, 60, 255)).save(prepared / "frame-000000.png")
        adapter = CadChunkAdapter(self.root, self.shot, self.manifest)
        artifact = adapter.execute("push-00", action="build")
        self.assertTrue((self.root / artifact).with_suffix(".blend").is_file())
        adapter.execute("push-00", action="render")
        check_files(self.root, self.shot, self.manifest, "draft")
        with Image.open(sequence / "frame-000000.png") as a, Image.open(sequence / "frame-000001.png") as b:
            self.assertIsNotNone(a.getbbox())
            self.assertNotEqual(a.tobytes(), b.tobytes())


if __name__ == "__main__":
    unittest.main()
