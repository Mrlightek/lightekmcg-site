import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from raster_worker import RasterRenderer, read_states, resolve_properties
from validate_shot_pipeline import FILTERS, Invalid, load


class RasterWorkerTest(unittest.TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        fixtures = STUDIO / "schemas" / "fixtures"
        self.shot = load(fixtures / "waiting-room.shot-pipeline.json")
        self.manifest = load(fixtures / "waiting-room.png-chunk-manifest.json")
        self.spec = self.shot["gimp"]["filters"][0]

    def test_property_defaults_bounds_and_invalid_values(self):
        self.spec["parameters"].pop()
        self.assertEqual(resolve_properties(self.spec, {}), {"radius_x_px": 2, "radius_y_px": 0})
        self.assertEqual(resolve_properties(self.spec, {"radius_x_px": 999})["radius_x_px"], 16)
        self.assertEqual(resolve_properties(self.spec, {"radius_x_px": -1})["radius_x_px"], 0)
        for value in ("4", True, float("inf"), float("nan"), None):
            with self.subTest(value=value), self.assertRaisesRegex(Invalid, "finite number"):
                resolve_properties(self.spec, {"radius_x_px": value})
        with self.assertRaisesRegex(Invalid, "unknown injected filter property"):
            resolve_properties(self.spec, {"radius_y_px": 2})
        spec = {"id": "film", "operation": "grain", "parameters": [{"name": "seed_offset", **FILTERS["grain"]["seed_offset"]}]}
        self.assertEqual(resolve_properties(spec, {"seed_offset": 2.5})["seed_offset"], 3)

    def test_mask_and_alpha_aware_blend(self):
        renderer = RasterRenderer(self.root, self.shot, (36, 64), (36, 64))
        source = Image.new("RGBA", (1, 1), (200, 160, 80, 128))
        for mode in ("multiply", "screen", "overlay", "darken", "lighten"):
            empty = Image.new("RGBA", (1, 1), (255, 0, 255, 0))
            self.assertEqual(renderer.composite(empty, source, mode).getpixel((0, 0)), (200, 160, 80, 128))
        opaque = Image.new("RGBA", (1, 1), (128, 128, 128, 255))
        red = Image.new("RGBA", (1, 1), (255, 0, 0, 255))
        self.assertEqual(renderer.composite(opaque, red, "multiply").getpixel((0, 0)), (128, 0, 0, 255))

    def test_worker_rejects_invalid_frame_envelopes(self):
        chunk = self.manifest["chunks"][0]
        original = {"frame": 0, "continuity_state_id": self.shot["continuity"]["state_id"], "filters": {}}
        path = self.root / "states.json"
        for value, reason in [
            ([{**original, "continuity_state_id": "other"}], "continuity state mismatch"),
            ([{**original, "token": "secret"}], "unknown or missing"),
            ([original, original], "duplicate frame"),
            ([{**original, "frame": 48}], "outside the chunk"),
            ([{**original, "filters": {"unknown": {}}}], "unknown filter"),
        ]:
            with self.subTest(value=value):
                path.write_text(json.dumps(value))
                with self.assertRaisesRegex(Invalid, reason):
                    read_states(path, self.shot, chunk)

    def test_js_to_worker_png_passes(self):
        size = {"width": 36, "height": 64}
        self.manifest["target_resolution"] = size
        for chunk in self.manifest["chunks"]:
            chunk["sequences"]["draft"]["resolution"] = {"width": 18, "height": 32}
            chunk["sequences"]["final"]["resolution"] = size
        layer = self.shot["gimp"]["layers"][-1]
        layer.update(role="prop", blend_mode="screen", mask_channel="alpha",
                     placement={"x": 6, "y": 8, "width": 20, "height": 40})
        for operation, prop, value in [
            ("glow", "strength", 0.6), ("color_tone", "warmth", 0.4),
            ("mask_feather", "radius_px", 2), ("grain", "amount", 0.7),
            ("brightness_contrast", "contrast", 0.1), ("opacity", "amount", 0.8),
        ]:
            spec = {**FILTERS[operation][prop], "default": value, "name": prop}
            self.shot["gimp"]["filters"].append({"id": operation, "operation": operation,
                                               "layer_id": layer["id"], "parameters": [spec]})
        self.shot["gimp"]["fx_bindings"] = [{"cue_id": "focus-reaction", "filter_id": "glow",
                                            "props": {"strength": 1}}]
        bible = self.root / self.shot["show"]["path"]
        bible.parent.mkdir()
        bible.write_text("{}")
        for asset in self.shot["gimp"]["assets"]:
            path = self.root / asset["path"]
            path.parent.mkdir(exist_ok=True)
            color = (0, 0, 0, 128) if asset["role"] == "alpha_mask" else (220, 185, 150, 255)
            image = Image.new("RGBA", (24, 40), color)
            if asset["role"] == "alpha_mask":
                image.paste((0, 0, 0, 0), (0, 0, 10, 40))
            image.save(path)
        shot_path, manifest_path, states = (self.root / name for name in ("shot.json", "manifest.json", "states.json"))
        shot_path.write_text(json.dumps(self.shot))
        manifest_path.write_text(json.dumps(self.manifest))
        script = """
            import {readFileSync} from 'node:fs';
            import {createRasterEvaluator} from './web/raster-state.mjs';
            const read = path => JSON.parse(readFileSync(path));
            const engine = createRasterEvaluator(read(process.argv[1]), read('./web/raster-filter-contracts.json'));
            process.stdout.write(JSON.stringify([engine.frame(25), engine.frame(24)]));
        """
        result = subprocess.run(["node", "--input-type=module", "-e", script, str(shot_path)],
                                cwd=STUDIO, capture_output=True, check=True)
        states.write_bytes(result.stdout)
        cmd = [sys.executable, str(STUDIO / "raster_worker.py"), "--project-root", str(self.root),
               "--shot", str(shot_path), "--manifest", str(manifest_path), "--chunk", "push-00",
               "--states", str(states), "--layer-pass", "outfit", "--quality"]
        for quality, dims in (("draft", (18, 32)), ("final", (36, 64))):
            report = subprocess.run(cmd + [quality], check=True, capture_output=True, text=True)
            self.assertEqual([json.loads(line)["frame"] for line in report.stdout.splitlines()], [24, 25])
            directory = self.root / self.manifest["chunks"][0]["sequences"][quality]["directory"]
            with Image.open(directory / "raster/composite/frame-000024.png") as composite:
                self.assertEqual((composite.size, composite.format, composite.mode), (dims, "PNG", "RGBA"))
                self.assertEqual(composite.info["srgb"], 0)
            pass_path = directory / "raster/layers/outfit/frame-000024.png"
            pristine = pass_path.read_bytes()
            with Image.open(pass_path) as image:
                self.assertEqual(image.getpixel((0, 0))[3], 0)
                maximum_alpha = image.getchannel("A").getextrema()[1]
                self.assertGreater(maximum_alpha, 20)
                self.assertLessEqual(maximum_alpha, 110)
            self.assertNotEqual(pristine, (directory / "raster/layers/outfit/frame-000025.png").read_bytes())
            subprocess.run(cmd + [quality], check=True, capture_output=True)
            self.assertEqual(pass_path.read_bytes(), pristine)


if __name__ == "__main__":
    unittest.main()
