import hashlib
from http.client import HTTPConnection
import math
import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch
import wave

STUDIO = Path(__file__).resolve().parents[1]
FIXTURE = STUDIO / "schemas" / "fixtures"
sys.path.insert(0, str(STUDIO))

from png_sequence import encoding_frames, store_frame_batch, verify_png
from sequence_worker import execute
from validate_shot_pipeline import load


class SequenceTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)

    def test_corrupt_png_never_calls_encoder(self):
        from PIL import Image

        image = self.root / "frame.png"
        Image.new("RGBA", (16, 24), (10, 20, 30, 255)).save(image)
        data = image.read_bytes()
        self.assertEqual(verify_png(image), (16, 24))
        image.write_bytes(data[:-2])
        with self.assertRaisesRegex(ValueError, "truncated"):
            encoding_frames([image], self.root / "video.mp4", "ffmpeg", lambda args: self.fail("encoder invoked"), 24)

    def test_browser_png_batch_and_missing_frames(self):
        from PIL import Image

        image = self.root / "source.png"
        Image.new("RGB", (16, 24), (10, 20, 30)).save(image)
        payload = image.read_bytes()
        frame = struct.pack(">I", len(payload)) + payload
        store_frame_batch(self.root, 1, frame * 2)
        self.assertEqual(verify_png(self.root / "frame-000002.png"), (16, 24))
        with self.assertRaises(FileExistsError):
            store_frame_batch(self.root, 0, frame * 2)
        self.assertFalse((self.root / "frame-000000.png").exists())
        with self.assertRaisesRegex(ValueError, "invalid PNG frame"):
            store_frame_batch(self.root, 3, frame[:-1])

    def fixture(self, root, ranges):
        from PIL import Image

        root.mkdir()
        shot = load(FIXTURE / "waiting-room.shot-pipeline.json")
        manifest = load(FIXTURE / "waiting-room.png-chunk-manifest.json")
        shot["frame_count"] = manifest["frame_count"] = 4
        shot["timeline_start_frame"] = 1
        js = shot["js"]
        js["transition_in"]["frames"] = 2
        js["beat_grid"]["triggers"] = [{"id": "focus", "frame": 2, "tick": 160, "cue_id": "focus-reaction"}]
        js["motion"][0]["keyframes"][1]["frame"] = 3
        js["filter_injections"][0]["keyframes"][1]["frame"] = 3
        js["fx"][0].update(frame=2, frames=2)
        js["fx"].append({"id": "flash", "name": "flash_hit", "frame": 1, "frames": 3, "layer": "overlay"})
        js["physics"][0]["frame"] = 1
        js["layer_motion"] = [{"layer_id": "performer", "property": "opacity", "keyframes": [
            {"frame": 0, "value": .6, "easing": "linear"}, {"frame": 3, "value": .95, "easing": "hold"}
        ]}]
        manifest["target_resolution"] = {"width": 36, "height": 64}
        chunks = []
        for index, (start, end) in enumerate(ranges):
            chunk = manifest["chunks"][index]
            chunk.update(start_frame=start, end_frame_exclusive=end)
            chunk["sequences"]["draft"]["resolution"] = {"width": 18, "height": 32}
            chunk["sequences"]["final"]["resolution"] = manifest["target_resolution"]
            chunks.append(chunk)
        manifest["chunks"] = list(reversed(chunks))
        for index, asset in enumerate(shot["gimp"]["assets"]):
            path = root / asset["path"]
            path.parent.mkdir(exist_ok=True)
            Image.new("RGBA", (8, 8), (220, 45 + index * 20, 20, 255)).save(path)
        bible = root / shot["show"]["path"]
        bible.parent.mkdir()
        bible.write_text("{}")
        audio = root / "timeline.wav"
        with wave.open(str(audio), "wb") as handle:
            handle.setparams((1, 2, 48000, 12000, "NONE", "not compressed"))
            samples = [0 if i < 2000 else int(6000 * math.sin(math.tau * 440 * i / 48000)) for i in range(12000)]
            handle.writeframes(struct.pack("<12000h", *samples))
        shot_path, manifest_path = root / "shot.json", root / "manifest.json"
        shot_path.write_text(json.dumps(shot))
        manifest_path.write_text(json.dumps(manifest))
        return shot_path, manifest_path, chunks

    @unittest.skipUnless(all(shutil.which(command) for command in ("node", "blender", "ffmpeg", "ffprobe")),
                         "Node, Blender, FFmpeg and FFprobe are required for live renders")
    def test_chunk_boundary_equivalence_and_quality(self):
        first = self.root / "one"
        second = self.root / "two"
        a, b, flat = self.fixture(first, [(0, 4)])
        c, d, split = self.fixture(second, [(0, 2), (2, 4)])

        def down(_):
            raise ConnectionError("test index unavailable")

        result = execute(first, a, b, quality="draft", audio=("timeline.wav",), discover=down)
        command = [str(STUDIO / "smoke-render-local.sh"), "--project-root", str(second),
                   "--shot", str(c), "--manifest", str(d), "--quality", "draft", "--png-only"]
        subprocess.run(command, check=True, capture_output=True)
        subprocess.run([str(STUDIO / "validate-render-inputs.sh"), str(c), str(d), "--project-root", str(second),
                        "--check-frames", "--verify-png", "--quality", "draft"], check=True, capture_output=True)

        def rendered(root, chunks, quality):
            return [root / chunk["sequences"][quality]["directory"] / f"frame-{frame:06d}.png"
                    for chunk in chunks for frame in range(chunk["start_frame"], chunk["end_frame_exclusive"])]

        def hashes(paths):
            return [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]

        one, two = rendered(first, flat, "draft"), rendered(second, split, "draft")
        self.assertEqual(hashes(one), hashes(two))
        self.assertGreater(len(set(hashes(two))), 1)
        self.assertTrue(result.name.endswith("-draft.mp4"))
        final = execute(second, c, d, quality="final", audio=("timeline.wav",))
        self.assertEqual([verify_png(path) for path in two], [(18, 32)] * 4)
        execute(first, a, b, quality="final", png_only=True)
        final_frames = rendered(second, split, "final")
        self.assertEqual([verify_png(path) for path in final_frames], [(36, 64)] * 4)
        self.assertEqual(hashes(rendered(first, flat, "final")), hashes(final_frames))
        payload = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-count_frames",
                                                       "-show_streams", "-of", "json", str(final)]))
        streams = {stream["codec_type"]: stream for stream in payload["streams"]}
        self.assertEqual(streams["video"]["codec_name"], "h264")
        self.assertEqual(int(streams["video"]["nb_read_frames"]), 4)
        self.assertEqual(streams["audio"]["codec_name"], "aac")
        self.assertAlmostEqual(float(streams["audio"]["duration"]), 4 / 24, places=2)
        pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(final), "-vn", "-f", "s16le", "-"])
        self.assertGreater(max(abs(value[0]) for value in struct.iter_unpack("<h", pcm[:4000])), 1000)

    @unittest.skipUnless(all(shutil.which(command) for command in ("node", "blender")),
                         "Node and Blender are required for workflow integration")
    def test_workflow_store_controls_lossless_render_settings(self):
        from PIL import Image
        from lightek_intelligence import WorkflowStore
        from lightek_intelligence.store import platform_id

        project = self.root / "project"
        shot, manifest, chunks = self.fixture(project, [(0, 4)])
        execute(project, shot, manifest, quality="draft", png_only=True)
        target = project / chunks[0]["sequences"]["draft"]["directory"] / "frame-000003.png"
        pristine = target.read_bytes()
        with Image.open(target) as image:
            pixels = image.tobytes()
        store_path = self.root / "local-workflow.sqlite3"
        with WorkflowStore(store_path) as store:
            main = store.main()
            sample = {"frames": 4, "elapsed_ms": 2000, "peak_rss_mib": 1000, "failed_frames": 0,
                      "pixel_match": True, "av_match": True, "continuity_match": True}
            evidence = {"version": 1, "platform": platform_id(), "workload_sha256": "1" * 64,
                        "engine_set_sha256": "2" * 64,
                        "baseline": {"config": main["config"], "samples": [sample] * 3},
                        "candidate": {"config": {"render_threads": 1, "png_compression": 1},
                                      "samples": [{**sample, "elapsed_ms": 1600}] * 3}}
            store.propose("should/faster-png", evidence, base=main["commit"])
            store.merge("should/faster-png")
        subprocess.run([sys.executable, str(STUDIO / "sequence_worker.py"), "--project-root", str(project),
                        "--shot", str(shot), "--manifest", str(manifest), "--quality", "draft", "--png-only",
                        "--workflow-store", str(store_path)], check=True, capture_output=True)
        self.assertNotEqual(target.read_bytes(), pristine)
        with Image.open(target) as image:
            self.assertEqual(image.tobytes(), pixels)

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg is required for HTTP delivery")
    def test_timeline_http_png_delivery(self):
        import studio
        from io import BytesIO
        from PIL import Image

        buffer = BytesIO()
        Image.new("RGB", (18, 32), (120, 20, 30)).save(buffer, "PNG")
        png = buffer.getvalue()
        frame = struct.pack(">I", len(png)) + png
        with (self.root / "mix.wav").open("wb") as file, wave.open(file, "wb") as audio:
            audio.setparams((1, 2, 48000, 4000, "NONE", "not compressed"))
            audio.writeframes(bytes(8000))
        with patch.object(studio, "JOBS", self.root), studio.ThreadingHTTPServer(("127.0.0.1", 0), studio.StudioHandler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                origin = f"http://127.0.0.1:{server.server_port}"
                headers = {"Origin": origin, "X-Studio-Token": studio.TOKEN}
                connection = HTTPConnection("127.0.0.1", server.server_port, timeout=30)

                def request(path, data=b""):
                    connection.request("POST", path, body=data, headers=headers)
                    result = connection.getresponse()
                    return result.status, result.read()

                status, response = request("/api/render")
                self.assertEqual(status, 200)
                job = "/api/render/" + json.loads(response)["job"]
                self.assertEqual(request(job + "/png-frames?start=0", frame)[0], 200)
                wav = (self.root / "mix.wav").read_bytes()
                self.assertEqual(request(job + "/finish-png?count=2&fps=24", wav)[0], 400)
                self.assertEqual(request(job + "/png-frames?start=1", frame)[0], 200)
                status, body = request(job + "/finish-png?count=2&fps=24", wav)
                self.assertEqual(status, 200, body[:200])
                self.assertEqual(body[4:8], b"ftyp")
                connection.close()
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
