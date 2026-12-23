"""Synthetic-only integration against a real project, worker and desktop server."""

import os, sys, tempfile, json, time, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from film.image_studio import act, core, url, Studio, ops
import lom


def smoke(tmp):
    os.environ["LIGHTEK_OBJECT_DB"] = str(tmp / "db")
    p = lom.Engine().action(
        dict(
            action="import",
            document=json.loads(
                (ROOT / "examples/Granny-Veranda.ltkstudio").read_text()
            ),
        )
    )["project"]["id"]

    def call(operation, **kw):
        return act(dict(operation=operation, project=p, **kw))

    catalog = call("catalog")["operations"]
    assert len(catalog) == 39 and all(
        hasattr(Studio, k.replace(".", "_")) for k in catalog
    )
    for k in catalog:
        assert call(k, mode="autonomous", args={})["status"] == "blocked", k
    png = core.png_write(
        64, 64, [(100 + x, 50 + y, 160, 255) for y in range(64) for x in range(64)]
    )
    (tmp / "source.png").write_bytes(png)
    args = dict(args=dict(purpose="subject"), image=url(png), requestId="first")
    assert call("reference.ingest", **args)["status"] == "blocked"
    args.update(consent="local-storage")
    r = call("reference.ingest", **args)
    assert r["status"] == "ok" and call("reference.ingest", **args) == r, r
    pin = r["result"]["artwork"]
    assert call("preview", pin=pin)["image"] == url(png)
    assert (
        call(
            "evaluation.run", args=dict(target=pin, technical="pass", measurements=[])
        )["status"]
        == "blocked"
    )
    assert call("rights.export", args=dict(targets=[pin]))["status"] == "blocked"
    assert (
        call("edit.relight", args=dict(source=pin, lighting="left"), dryRun=True)[
            "status"
        ]
        == "dry_run"
    )
    assert not call("gallery")["jobs"]
    for k, v in [
        ("relight", dict(lighting="right")),
        ("restore", {}),
        ("denoise", {}),
        ("outpaint", dict(expand=[80, 80])),
        (
            "upscale",
            dict(
                tiles=dict(
                    output=[128, 128], tile=64, overlap=8, jobClass="interactive"
                )
            ),
        ),
        ("inpaint", {}),
    ]:
        result = call(
            "edit." + k, args=dict(source=pin, **v), maskValues=[255] + [0] * 4095
        )
        assert result["status"] == "accepted", result
    for _ in range(240):
        g = call("gallery")
        if all(j["state"] == "succeeded" for j in g["jobs"]):
            break
        time.sleep(0.25)
    else:
        raise AssertionError(g["jobs"])
    target = g["records"][0]["pin"]
    assert (
        call(
            "evaluation.run",
            args=dict(target=target, technical="not_run", measurements=[]),
        )["status"]
        == "ok"
    )
    if "--browser" in sys.argv:
        from playwright.sync_api import sync_playwright

        server = subprocess.Popen(
            [sys.executable, "studio.py", "--no-browser"],
            cwd=ROOT,
            stdout=subprocess.PIPE,
        )
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
                page = browser.new_page()
                page.on("pageerror", lambda e: print(e))
                page.goto(server.stdout.readline().decode().strip())
                page.locator("#lii-open").click()
                page.locator("#lii-desk #project").select_option(value=p)
                page.wait_for_function(
                    'document.querySelector("#lii-desk img")?.naturalWidth>0'
                )
                assert page.locator("#lii-desk #ops option").count() == 39
                page.locator("#lii-desk #light").click()
                page.wait_for_function(
                    'document.querySelectorAll("#lii-desk #gallery option").length===9'
                )
                page.locator("#lii-desk #close").click()
                browser.close()
        finally:
            server.terminate()
            server.wait()
    assert (
        call("reference.delete", args=dict(consent=r["result"]["consent"]))["status"]
        == "ok"
    )
    assert call("preview", pin=target)["status"] == "blocked"
    assert not call("gallery")["records"]
    print("Image Studio integration passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        smoke(Path(d))
