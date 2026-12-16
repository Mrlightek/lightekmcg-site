"""Persistence and offline regression using the independently measured real CPU still."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from studio_asset_library import act, import_manifest

FIXTURE = Path(__file__).parent / "fixtures/chibi-cpu-benchmark"
UUID = "48dcd11e-9bf7-5669-ac5b-d00c35cbaa08"
SHA = "49e508aff45babeb73fd6260074a9ec812727ebee1006347cd792849d7f32b19"


class StudioAssets(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.library = Path(self.directory.name) / "assets"

    def test_real_still_import_reuse_after_restart_and_without_inference(self):
        manifest = FIXTURE / "export/manifest.ndjson"
        self.assertEqual([UUID], import_manifest(manifest, self.library))
        self.assertEqual([UUID], import_manifest(manifest, self.library))
        self.assertEqual(1, len(list(self.library.glob("*/asset.json"))))
        still = act({"action": "get", "id": UUID}, self.library)["still"]
        digest = still["request_hash"]
        options = {key: item["key"] for key, item in still["prompt"]["components"].items()}
        options.update(profile="preview", seed=31057, threads=4)
        recipe = act({"action": "put", "kind": "recipe", "name": "CPU benchmark",
                      "data": {"options": options}}, self.library)["resource"]
        code = ("import json,sys; from studio_asset_library import act; "
                "print(json.dumps(act(json.loads(sys.argv[1]))))")
        env = {**os.environ, "PYTHONPATH": str(STUDIO), "CHIBI_LIBRARY": str(self.library),
               "CHIBI_MODELS": str(self.library / "no-models"), "SD_CLI": str(self.library / "no-executable"),
               "CHIBI_PYTHON": sys.executable}
        for request in ({"action": "get", "id": digest, "include_image": True},
                        {"action": "generate", "id": recipe["id"]}):
            result = json.loads(subprocess.check_output([sys.executable, "-S", "-c", code, json.dumps(request)], env=env))
            self.assertEqual(UUID, result["still"]["uuid"])
            self.assertEqual(SHA, result["still"]["files"]["final"]["sha256"])
            if request["action"] == "get":
                self.assertEqual(SHA, hashlib.sha256(base64.b64decode(result["png_base64"])).hexdigest())
            else:
                self.assertTrue(result["reused"])
        self.assertEqual(1, len(list(self.library.glob("*/asset.json"))))
        image, = self.library.glob("*/final.png")
        image.write_bytes(b"corrupt")
        with self.assertRaisesRegex(ValueError, "not found"):
            act({"action": "get", "id": UUID}, self.library)

    def test_revision_and_assembly_preserve_prior_component(self):
        def library(action, **request):
            return act({"action": action, **request}, self.library)["resource"]

        original = library("put", kind="hairstyle", name="Afro", data={"key": "natural_afro"})
        first = library("combine", name="First assembly", parts={"hair": original["id"]})
        updated = library("put", id=original["id"], revision=1, kind="hairstyle",
                          name="Braids", data={"key": "braids"})
        with self.assertRaisesRegex(ValueError, "changed"):
            library("put", id=original["id"], revision=1, kind="hairstyle", name="Stale", data={})
        second = library("combine", name="Second assembly", parts={"hair": original["id"]})
        self.assertEqual(original, library("get", id=first["id"])["data"]["parts"]["hair"])
        self.assertEqual(updated, library("get", id=second["id"])["data"]["parts"]["hair"])
        self.assertEqual(2, updated["revision"])
        self.assertEqual(["Braids"], [item["name"] for item in
            act({"action": "search", "query": "braids", "kind": "hairstyle"}, self.library)["resources"]])

    def test_benchmark_evidence_retains_real_generation_and_offline_behavior(self):
        records = json.loads((FIXTURE / "evidence/package-benchmark.json").read_text())
        by_action = {row["operation"]: row for row in records}
        self.assertEqual(0, by_action["generation"]["status"])
        self.assertAlmostEqual(57.045671373, by_action["generation"]["wall_seconds"])
        self.assertEqual(1, by_action["upstream_recipe_runtime_offline"]["status"])
        self.assertEqual(0, by_action["offline_manifest_and_png_read"]["status"])


if __name__ == "__main__":
    unittest.main()
