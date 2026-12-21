"""Exercise the real serial scheduler, FFmpeg normalization, and both plug-in transports."""
import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import time

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from chunk_queue import ChunkQueue
from chunk_physics import physics_in_chunk, sample_tracks
from studio import StudioHandler, atomic_bytes, executable

with TemporaryDirectory() as root:
    os.environ["LIGHTEK_VIDEO_COMMAND"] = str(Path(__file__).with_name("chunk-video-fixture.py"))
    os.environ.pop("LIGHTEK_VIDEO_ENDPOINT", None)
    os.environ.pop("LIGHTEK_VIDEO_TOKEN", None)
    worker = ChunkQueue(root, atomic_bytes, executable, StudioHandler.blender)

    def call(action, **kwargs):
        return worker.dispatch(action, {"episodeId": "test-episode", **kwargs})

    def wait(job_id, statuses, seconds=70):
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            record = next(job for job in call("list")["jobs"] if job["id"] == job_id)
            if record["status"] in statuses:
                return record
            time.sleep(.12)
        raise AssertionError(record)

    def spec(identifier, backend, prompt="shot", **extra):
        return dict(id=identifier, sceneTitle="Test", blockId="test-block", chunkIndex=0, startFrame=0, endFrame=6,
                    width=96, height=96, backend=backend, prompt=prompt, aspect="1:1", style={}, stylePreset="drama",
                    referencePaths=[], cast=[], lighting=None, camera=dict(name="Shot", focal=35, target="both"),
                    voice={"cues": []}, **extra)

    def assert_clip(identifier):
        record = wait(identifier, {"completed", "failed"})
        assert record["status"] == "completed", record
        output = Path(root) / record["outputClipPath"]
        codecs = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name",
                                         "-of", "csv=p=0", str(output)], text=True)
        assert codecs.split() == ["h264", "aac"], codecs
        return output

    def video_shape(file):
        data = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                        "-show_entries", "stream=width,height,nb_frames", "-of", "json", str(file)])
        stream = json.loads(data)["streams"][0]
        return stream["width"], stream["height"], int(stream["nb_frames"])

    blender, ai = "headless_blender", "pluggable_ai_video"
    def physics(name, actor=0, partner=-1, at=0, **overrides):
        return {**dict(name=name, at=at, actor=actor, partner=partner, mass=1, restitution=.75,
                       gravity=[0, 0, -9.81], wind=[0, 0, 0], preroll=0), **overrides}

    poses = [(0, 0, .01, .25, .14, 1.8, 3), (1.2, 0, .01, .25, .14, 1.8, 3)]
    bounce = sample_tracks([physics("bounce")], 50, [poses], "physics")["0"]
    drop = sample_tracks([physics("rigid_drop", restitution=.06)], 50, [poses], "physics")["0"]
    assert bounce[0][2] > 1 and bounce[12][2] < .2 and bounce[20][2] > .4
    assert abs(drop[-1][2]) < .02
    pre_roll = sample_tracks([physics("bounce", preroll=12)], 30, [poses], "physics")["0"]
    assert pre_roll[0] == bounce[12]
    collision = sample_tracks([physics("collide", partner=1)], 30, [poses], "physics")
    assert collision["1"][0][0] == 0 and collision["1"][24][0] > .3
    stop = physics("none", actor=-1, at=12)
    pendulum = sample_tracks([physics("pendulum_swing"), stop], 30, [poses, poses], "physics")["0"]
    assert pendulum[0][3] > pendulum[8][3] and pendulum[12][3] == 0
    cue_range = dict(startFrame=0, endFrame=6, physics=[physics("bounce", at=6), stop])
    assert not physics_in_chunk(cue_range)
    assert physics_in_chunk({**cue_range, "startOffset": 6/24})
    assert not physics_in_chunk({**cue_range, "startOffset": 12/24})

    jobs = [spec("plugin", ai), spec("cancel", ai, "cancel-example")]
    assets = {"reference.webp": base64.b64encode((STUDIO / "web/assets/nia.webp").read_bytes()).decode()}
    if worker.blender():
        local = spec("blender", blender)
        local.update(referencePaths=["reference.webp"], cast=[dict(name="Nia", image="reference.webp", x=.5)],
                     startFrame=12, endFrame=18, startOffset=.5,
                     motion=dict(total=24, camera=[dict(frame=16, properties=dict(pan=.1), interpolation="LINEAR")],
                                 cast=[dict(keys=[dict(frame=16, properties=dict(x=.65, scale=1.1),
                                                       interpolation="BEZIER")])]),
                     effects=[dict(name=name, at=10, frames=12, layer="blender") for name in
                              ("shake_light", "bloom_dramatic", "particles_dust", "dof_focus")],
                     overlays=[dict(name="flash_hit", at=1, frames=3)])
        jobs.insert(0, local)
    try:
        call("add", batchId="invalid-quality", jobs=[spec("invalid", ai, quality="ultra")], assets={})
    except ValueError as error:
        assert "Draft Preview or Final Render" in str(error)
    else:
        raise AssertionError("Invalid quality accepted")
    call("add", batchId="local", jobs=jobs, assets=assets)
    call("run")
    if worker.blender():
        assert_clip("blender")
        rendered = wait("blender", {"completed"})
        assert rendered["renderer"] in ("eevee", "cycles") and rendered["overlays"][0]["name"] == "flash_hit"
        cache = Path(root) / "test-episode" / ".physics-cache"
        assert not cache.exists() and rendered["physicsStatus"] is None

        print("Blender engine:", rendered["renderer"])
    mp4 = assert_clip("plugin").read_bytes()
    wait("cancel", {"running"})
    call("cancel", id="cancel")
    wait("cancel", {"cancelled"})
    deadline = time.monotonic() + 5
    while worker.active and time.monotonic() < deadline:
        time.sleep(.1)
    assert not worker.active

    if worker.blender():
        baked = [{**local, "id": f"physics-{index}", "startFrame": start, "endFrame": start+6,
                  "startOffset": start/24, "chunkIndex": index, "quality": "draft", "physics": [physics("bounce")]}
                 for index, start in enumerate((6, 12))]
        try:
            call("add", batchId="bad-physics", jobs=[{**baked[0], "physics": [physics("bounce", mass=0)]}], assets=assets)
        except ValueError as error:
            assert "invalid physics" in str(error)
        else:
            raise AssertionError("Invalid simulation mass accepted")
        call("add", batchId="physics", jobs=baked, assets=assets)
        call("start", id="physics-0", backend=blender)
        draft_clip = assert_clip("physics-0")
        assert video_shape(draft_clip) == (48, 48, 6)
        finished = wait("physics-0", {"completed"})
        assert finished["physicsStatus"] == "baked", finished
        worker.shutdown()
        worker = ChunkQueue(root, atomic_bytes, executable, StudioHandler.blender)
        call("start", id="physics-1", backend=blender)
        assert_clip("physics-1")
        adjacent = wait("physics-1", {"completed"})
        assert adjacent["physicsStatus"] == "reused" and adjacent["physicsCacheKey"] == finished["physicsCacheKey"]
        assert (cache / (finished["physicsCacheKey"] + ".json")).is_file()
        original = draft_clip.read_bytes()
        promotion = call("promote", id="physics-0")["id"]
        assert call("promote", id="physics-0")["id"] == promotion
        final_clip = assert_clip(promotion)
        final_job = wait(promotion, {"completed"})
        assert final_clip != draft_clip and draft_clip.read_bytes() == original
        assert video_shape(final_clip) == (96, 96, 6)
        assert final_job["physicsStatus"] == "baked" and final_job["physicsCacheKey"] != finished["physicsCacheKey"]
        assert final_job["quality"] == "final" and final_job["promotionOf"] == "physics-0"
        deadline = time.monotonic() + 5
        while any(key[1] == "physics-1" for key in worker.active) and time.monotonic() < deadline:
            time.sleep(.1)

    class Endpoint(BaseHTTPRequestHandler):
        def do_POST(self):
            assert self.headers["Authorization"] == "Bearer fake-test-credential"
            assert self.headers["X-Lightek-Job"] in ("remote", "cancel")
            payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            assert payload["duration"] == .25
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson")
            self.end_headers()
            self.wfile.write(b'{"progress":0.6}\n')
            self.wfile.flush()
            time.sleep(.35)
            self.wfile.write(json.dumps({"video": base64.b64encode(mp4).decode()}).encode() + b"\n")

    with ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as endpoint:
        Thread(target=endpoint.serve_forever, daemon=True).start()
        os.environ.pop("LIGHTEK_VIDEO_COMMAND")
        os.environ["LIGHTEK_VIDEO_ENDPOINT"] = "http://127.0.0.1:" + str(endpoint.server_port) + "/render"
        os.environ["LIGHTEK_VIDEO_TOKEN"] = "fake-test-credential"
        call("add", batchId="remote", jobs=[spec("remote", ai)], assets={})
        call("start", id="remote", backend=ai)
        assert_clip("remote")
        call("retry", id="cancel")
        assert_clip("cancel")
        call("clear")
        if worker.blender():
            deadline = time.monotonic() + 5
            while worker.active and time.monotonic() < deadline:
                time.sleep(.1)
            call("clear-physics")
            assert not cache.exists()
            assert (Path(root) / adjacent["outputClipPath"]).is_file()
        endpoint.shutdown()
    os.environ["LIGHTEK_VIDEO_COMMAND"] = str(Path(__file__).with_name("chunk-video-fixture.py"))
    call("add", batchId="restart", jobs=[spec("interrupted", ai, "cancel-example")], assets={})
    call("start", id="interrupted", backend=ai)
    wait("interrupted", {"running"})
    worker.shutdown()
    reopened = ChunkQueue(root, atomic_bytes, executable, StudioHandler.blender)
    records = reopened.dispatch("list", {"episodeId": "test-episode"})["jobs"]
    assert all(row["archived"] and row["status"] == "completed" for row in records if row["id"] != "interrupted")
    interrupted = next(row for row in records if row["id"] == "interrupted")
    assert interrupted["status"] == "queued" and interrupted["progress"] == 0
    assert all("fake-test-credential" not in file.read_text() for file in Path(root).rglob("job.json"))
    reopened.shutdown()
    os.environ.pop("LIGHTEK_BLENDER", None)
    missing = ChunkQueue(Path(root) / "missing", atomic_bytes, executable, lambda: None)
    missing.dispatch("add", {"episodeId": "missing", "batchId": "draft", "jobs": [spec("no-blender", blender, quality="draft")], "assets": {}})
    missing.dispatch("start", {"episodeId": "missing", "id": "no-blender"})
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        failure = missing.dispatch("list", {"episodeId": "missing"})["jobs"][0]
        if failure["status"] == "failed":
            break
        time.sleep(.05)
    assert failure["status"] == "failed" and "Set the Blender executable" in failure["errorLog"]
    assert failure["quality"] == "draft"
    missing.shutdown()
    print("Verified physics cache reuse, Draft/Final MP4 promotion, missing Blender errors, and queue recovery.")
