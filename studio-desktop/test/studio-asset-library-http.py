"""Exercise the authenticated Studio/Nevaeh routes across desktop bridge restarts."""
import base64
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from studio_asset_library import import_manifest

FIXTURE = Path(__file__).parent / "fixtures/chibi-cpu-benchmark/export/manifest.ndjson"
UUID = "48dcd11e-9bf7-5669-ac5b-d00c35cbaa08"
SHA = "49e508aff45babeb73fd6260074a9ec812727ebee1006347cd792849d7f32b19"


@contextmanager
def studio(root, log):
    env = {**os.environ, "CHIBI_LIBRARY": str(root / "assets"), "CHIBI_MODELS": str(root / "missing-models"),
           "SD_CLI": str(root / "missing-sd-cli"), "LIGHTEK_RENDER_QUEUE": str(root / "queue"),
           "LIGHTEK_CHUNK_DIR": str(root / "chunks")}
    with subprocess.Popen([sys.executable, str(STUDIO / "studio.py"), "--no-browser",
                           "--workflow-store", str(root / "workflow.sqlite3")],
                          cwd=STUDIO, env=env, stdout=subprocess.PIPE, stderr=log, text=True) as server:
        try:
            lines = iter(server.stdout.readline, "")
            base = next(line.strip().rstrip("/") for line in lines if line.startswith("http://127.0.0.1:"))
            with urllib.request.urlopen(base + "/api/status", timeout=10) as response:
                token = json.load(response)["token"]

            def call(action, *, path="library", authenticated=True, **data):
                request = {"action": action, **data}
                if path == "nevaeh":
                    request = {"library": request}
                headers = {"Origin": base, "X-Studio-Token": token} if authenticated else {}
                with urllib.request.urlopen(urllib.request.Request(
                    base + "/api/" + path, data=json.dumps(request).encode(), headers=headers
                ), timeout=15) as response:
                    return json.load(response)

            yield call
        finally:
            if server.poll() is None:
                server.terminate()
                server.wait(timeout=15)


class StudioAssetHTTP(unittest.TestCase):
    def test_persisted_assets_and_assembly_survive_two_studio_processes(self):
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryFile() as log:
            root = Path(folder)
            import_manifest(FIXTURE, root / "assets")
            with studio(root, log) as call:
                with self.assertRaises(urllib.error.HTTPError) as denied:
                    call("get", id=UUID, authenticated=False)
                self.assertEqual(403, denied.exception.code)
                still = call("get", id=UUID)["still"]
                options = {key: part["key"] for key, part in still["prompt"]["components"].items()}
                options.update(seed=31057, profile="preview", threads=4)
                recipe = call("put", kind="recipe", name="Benchmark recipe", data={"options": options})["resource"]
                hair = call("put", kind="hairstyle", name="Afro", data={"key": "natural_afro"})["resource"]
                original = call("combine", name="Original", parts={"hair": hair["id"], "recipe": recipe["id"]})["resource"]
                hit = call("generate", id=original["id"])
                self.assertTrue(hit["reused"])
                self.assertEqual(UUID, hit["still"]["uuid"])
            with studio(root, log) as call:
                fetched = call("get", path="nevaeh", id=still["request_hash"], include_image=True)
                self.assertEqual(UUID, fetched["still"]["uuid"])
                self.assertEqual(SHA, hashlib.sha256(base64.b64decode(fetched["png_base64"])).hexdigest())
                self.assertTrue(call("generate", path="nevaeh", id=original["id"])["reused"])
                revised = call("put", id=hair["id"], revision=1, kind="hairstyle", name="Braids",
                               data={"key": "braids"})["resource"]
                variant = call("combine", name="Variant", parts={"hair": hair["id"], "recipe": recipe["id"]})["resource"]
                self.assertEqual(hair, call("get", id=original["id"])["resource"]["data"]["parts"]["hair"])
                self.assertEqual(revised, variant["data"]["parts"]["hair"])
                self.assertEqual(2, revised["revision"])
                self.assertEqual(1, len(list((root / "assets").glob("*/asset.json"))))


if __name__ == "__main__":
    unittest.main()
