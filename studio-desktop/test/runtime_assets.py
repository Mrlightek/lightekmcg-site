"""Exercise actual project state, FFmpeg and the loopback Linux protocol."""

import os, sys, json, threading, tempfile, base64, subprocess, http.client
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lom
from film import lightek_runtime as rt, runtime_bridge as bridge


def blocked(f):
    try:
        f()
    except ValueError:
        return
    raise AssertionError("Expected block")


def test(tmp):
    os.environ["LIGHTEK_OBJECT_DB"] = str(tmp / "db")
    e = lom.Engine()

    def project():
        return e.action(
            dict(
                action="import",
                document=json.loads(
                    (ROOT / "examples/Granny-Veranda.ltkstudio").read_text()
                ),
            )
        )["project"]["id"]

    p = project()

    def call(action, **kw):
        return bridge.act(dict(project=p, action=action, **kw))

    assert len(call("catalog")["items"]) == 44
    from film import image_studio as images

    sample = images.core.png_write(
        64, 64, [(x, y, 77, 255) for x in range(64) for y in range(64)]
    )
    ref = images.act(
        dict(
            project=p,
            operation="reference.ingest",
            args=dict(purpose="subject"),
            image=images.url(sample),
            consent="local-storage",
        )
    )
    assert ref["status"] == "ok"
    assert len(call("catalog")["items"]) == 44
    blocked(
        lambda: call("thumbnail", asset="art-" + ref["result"]["artwork"]["digest"])
    )
    for prompt in (
        "chair",
        "Cartership",
        "Nia without Carter",
        "Nia dancing",
        "Nia warm cool",
        "Shelly then spaceship",
    ):
        r = call("plan", prompt=prompt)
        assert r["questions"], prompt
        blocked(lambda: call("render", prompt=prompt, digest=r["digest"]))
    prompt = "lead actor with red armchair push in 1 second then Shelly warm pull back"
    assert call("plan", prompt=prompt)["questions"]
    alias = dict(phrase="lead actor", asset="nia")
    blocked(lambda: call("map", **alias))
    call("map", **alias, confirmed=True)
    result = call("plan", prompt=prompt)
    assert not result["questions"] and result["shots"][0]["keys"] == [
        "nia",
        "seat-2-1",
    ], result
    assert bridge.act(dict(project=project(), action="plan", prompt=prompt))[
        "questions"
    ]
    blocked(lambda: call("render", prompt=prompt, digest="stale"))
    still = "Carter on teal brocade"
    png = call(
        "render", prompt=still, digest=call("plan", prompt=still)["digest"], still=True
    )
    assert png["media"].startswith("data:image/png;base64,")
    token = os.urandom(32).hex()
    service = rt.server(0, token)
    threading.Thread(target=service.serve_forever, daemon=True).start()
    try:
        port = service.server_port
        c = http.client.HTTPConnection("127.0.0.1", port)
        c.request("POST", "/v1/jobs", "{}")
        assert c.getresponse().status == 403
        c.close()
        with patch.dict(
            os.environ, LIGHTEK_RUNTIME_PORT=str(port), LIGHTEK_RUNTIME_TOKEN=token
        ):
            assert call("health")["schema"] == rt.VERSION
            video = call("render", prompt=prompt, digest=result["digest"])
            assert video["receipt"]["worker"] == "bridge"
            clip = tmp / "out.mp4"
            clip.write_bytes(base64.b64decode(video["media"].split(",")[1]))
            info = json.loads(
                subprocess.check_output(
                    [
                        "ffprobe",
                        "-v",
                        "error",
                        "-show_streams",
                        "-of",
                        "json",
                        str(clip),
                    ]
                )
            )["streams"][0]
            assert (
                info["width"],
                info["height"],
                info["r_frame_rate"],
                info["nb_frames"],
            ) == (1280, 720, "24/1", "72"), info
            blocked(
                lambda: bridge.send(
                    dict(
                        action="render",
                        schema=rt.VERSION,
                        shots=[
                            dict(
                                keys=["../../bad"], seconds=1, camera="in", grade="warm"
                            )
                        ],
                    )
                )
            )
    finally:
        service.shutdown()
        service.server_close()
    call("remove", **alias, confirmed=True)
    blocked(lambda: call("render", prompt=prompt, digest=result["digest"]))
    assert len(call("catalog")["recent"]) == 2
    layers = [
        dict(source="nia", x=0, y=0, endX=100, endY=0, size=50),
        dict(source="carter", x=50, y=100, endX=50, endY=100, size=35),
    ]
    variant = dict(name="Blocking", category="Rehearsals", parent="nia",
                   revision=0, keywords=["blocking"], layers=layers)
    key = call("saveAsset", **variant)["id"]
    assert call("thumbnail", asset=key)["image"].startswith("data:image/png")
    assert bridge.act(dict(project=project(), action="plan", prompt="blocking"))["questions"]
    reviewed = call("plan", prompt="blocking")
    assert not reviewed["questions"]
    with patch.object(rt, "ART", tmp):
        assert call("plan", prompt="blocking")["questions"]
    call("saveAsset", asset="nia", revision=0, category="Leads", keywords=["lead"],
         name="Nia", notes="Principal cast")
    blocked(lambda: call("render", prompt="blocking", digest=reviewed["digest"]))
    fresh = call("plan", prompt="blocking")
    clip = call("render", prompt="blocking", digest=fresh["digest"])
    assert clip["receipt"]["frames"] == 48
    assert set(clip["receipt"]["assets"]) == {"nia", "carter"}
    if "--browser" in sys.argv:
        from playwright.sync_api import sync_playwright

        proc = subprocess.Popen(
            [sys.executable, "studio.py", "--no-browser"],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
                page = browser.new_page(viewport={"width": 1280, "height": 820})
                page.on("pageerror", lambda x: print("JS", x))
                page.on("dialog", lambda x: x.accept())
                page.goto(proc.stdout.readline().decode().strip())
                page.locator("#asset-map-open").click()
                panel = page.get_by_role("dialog", name="Production assets")
                panel.locator("#project").select_option(value=p)
                panel.locator("#tiles button").first.wait_for()
                panel.locator("#prompt").fill("red chair")
                panel.locator("#resolve").click()
                panel.locator(".ask button").filter(
                    has_text="Red Armchair"
                ).first.click()
                panel.locator("#video").click()
                panel.locator("video").wait_for()
                page.wait_for_function(
                    "document.querySelector('section[style*=fixed]')!==null"
                )
                assert (
                    panel.locator("video").evaluate(
                        "v=>new Promise(r=>v.readyState?r(v.duration):v.onloadedmetadata=()=>r(v.duration))"
                    )
                    == 2
                )
                panel.locator("#close").click()
                browser.close()
        finally:
            proc.terminate()
            proc.wait()
    print("Runtime OK")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        test(Path(d))
