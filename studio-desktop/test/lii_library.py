"""Model selection, consent and optional real CPU integration. No user projects."""

import json, os, subprocess, sys, tempfile, time, base64
from pathlib import Path
from unittest.mock import patch
from contextlib import closing

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from film import image_studio as api, lii_library as lib
import lom


def test(root, live):
    os.environ["LIGHTEK_OBJECT_DB"] = str(root / "projects.db")
    p = lom.Engine().action(
        dict(
            action="import",
            document=json.loads(
                (ROOT / "examples/Granny-Veranda.ltkstudio").read_text()
            ),
        )
    )["project"]["id"]

    def call(name, **b):
        return api.act(dict(project=p, operation=name, mode="manual", **b))

    assert call("library.sync")["status"] == "blocked"
    with patch.object(lib, "ROOT", root):
        assert not lib.ready("motion")
        (root / "rife.onnx").write_bytes(b"wrong")
        (root / "motion.json").write_text(
            json.dumps(dict(system=lib.fingerprint("motion"), time=time.time()))
        )
        assert not lib.ready("motion")
    data = api.core.png_write(
        96, 96, [(x, y, 200, 255) for x in range(96) for y in range(96)]
    )
    r = call(
        "reference.ingest",
        image=api.url(data),
        args=dict(purpose="subject"),
        consent="local-storage",
    )
    private = r["result"]["artwork"]
    consent = dict(confirmed=True, consent="lightek-owned-color")
    assert call("library.learn", pin=private, **consent)["status"] == "blocked"
    assert call("library.prefer", pin=private, confirmed=True)["status"] == "blocked"
    assert call("library.status")["preference"]["approved"] == {}
    # Offline test of approved project votes using synthetic queue output.
    with closing(api.open_project(p)) as db:
        store = api.store
        spec = dict(kind="text_to_image", steps=6, sampler="euler_a")
        job = "job-fixture"
        with store.tx(db):
            store.submit(db, p, p, "test", "fixture", "generate", spec, job)
        _, fence = store.lease(db, p, "desktop", time.time())
        png = api.core.png_write(
            64, 64, [(255, x, y, 255) for x in range(64) for y in range(64)]
        )
        store.complete(db, p, job, fence, [png], time.time())
    artwork = call("gallery")["records"][0]["pin"]
    assert call("library.prefer", pin=artwork)["status"] == "blocked"
    for _ in range(2):
        assert call("library.prefer", pin=artwork, confirmed=True) == dict(
            preferred="euler_a", approved={"euler_a": 1}
        )
    assert call("library.unprefer", pin=artwork, confirmed=True)["approved"] == {}
    if not live:
        return
    with closing(api.open_project(p)) as db:
        api.register(db, p)
        s = api.Studio(db, p)
        assert lib.ready("motion") and lib.ready("fast")
        for steps, reference, expected in [
            (4, None, "lcm"),
            (12, None, "euler_a"),
            (4, private, "euler_a"),
        ]:
            spec = api.recipe(
                s,
                dict(prompt="A bright ceramic bowl", steps=steps, reference=reference),
            )["spec"]
            assert spec["sampler"] == expected
    r = call(
        "generate.create",
        prompt="A fishing boat in a tropical bay at sunrise",
        steps=4,
        width=384,
    )
    assert r["status"] == "accepted", r
    for i in range(1000):
        gallery = call("gallery")
        state = gallery["jobs"][0]["state"]
        if state not in ("queued", "running"):
            break
        time.sleep(2)
    assert state == "succeeded", gallery["jobs"]
    pin = gallery["records"][0]["pin"]
    assert call("library.learn", pin=pin)["status"] == "blocked"
    for _ in range(2):
        assert call("library.learn", pin=pin, **consent) == {"examples": 1}
    grade = call("library.grade", pin=pin)["record"]
    assert call("library.forget", pin=pin, **consent) == {"examples": 0}
    assert call("library.grade", pin=pin)["status"] == "blocked"
    video = call("library.clip", pin=pin, end=grade)["video"]
    clip = root / "sample.mp4"
    clip.write_bytes(base64.b64decode(video.split(",")[1]))
    info = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(clip)]
        )
    )["streams"][0]
    assert info["nb_frames"] == "13" and info["r_frame_rate"] == "24/1"
    print("LCM generation, approved color learning, removal and RIFE MP4 passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        test(Path(d), "--live" in sys.argv)
    print("Library checks passed")
