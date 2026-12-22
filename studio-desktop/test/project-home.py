"""Exercise project creation, navigation and persistent recents through Studio."""

import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import json
import lom

with (
    tempfile.TemporaryDirectory(dir=os.getenv("LPI_TEST_SCRATCH")) as tmp,
    sync_playwright() as pw,
):
    db = Path(tmp) / "lom.db"
    engine = lom.Engine(db)
    doc = json.loads((ROOT / "examples/Granny-Veranda.ltkstudio").read_text())

    server = subprocess.Popen(
        [sys.executable, "studio.py", "--no-browser"],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        env=dict(os.environ, HOME=tmp, LIGHTEK_OBJECT_DB=str(db)),
    )
    try:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM"), headless=True
        )
        page = browser.new_page()
        page.on(
            "response",
            lambda r: print(r.text()[:400], flush=True) if r.status == 400 else None,
        )
        page.on("pageerror", lambda error: print(error, flush=True))
        page.set_default_timeout(14000)
        page.goto(server.stdout.readline().decode().strip())
        page.get_by_role("button", name="New Project", exact=True).wait_for()
        page.get_by_text(
            "Your recent projects will appear here.", exact=True
        ).wait_for()
        engine.action(dict(action="import", document=doc))
        page.reload()
        root = page.locator("#creative-workspace")

        def click(name):
            root.get_by_role("button", name=name, exact=True).click()

        root.locator("[data-creative=resume-project]").first.wait_for()
        assert root.locator('[data-creative="resume-project"]').count() == 1
        click("New Project")
        assert root.locator(".starter-workflows button").count() == 8
        click("Back to Projects")
        click("New Project")
        click("Film & Television")
        root.locator(".film-route").wait_for()

        click("Start from scratch")
        root.get_by_label("Project name").fill("First Feature")
        click("Create blank project")
        rail = root.locator('nav[aria-label="Film & Television"]')
        rail.wait_for()

        for name in [
            "Create",
            "Write",
            "Design",
            "Direct",
            "Edit",
            "Review",
            "Deliver",
        ]:
            rail.get_by_text(name, exact=True).click()
            root.get_by_role("heading", name=name, exact=True, level=1).wait_for()
        click("New production")
        click("Back to Projects")
        root.get_by_text("First Feature", exact=True).click()
        rail.wait_for()
        page.reload()
        root.get_by_text("First Feature", exact=True).wait_for()
        assert root.locator('[data-creative="resume-project"]').count() == 2
        click("New Project")
        click("Start from scratch")
        root.get_by_label("Project name").fill("Empty Studio")
        click("Create blank project")
        root.wait_for(state="hidden")
        page.reload()
        root.get_by_text("Empty Studio", exact=True).wait_for()
        root.get_by_text("First Feature", exact=True).click()
        rail.wait_for()
        page.reload()
        root.get_by_text("First Feature", exact=True).wait_for()
        assert (
            root.locator('[data-creative="resume-project"]')
            .first.locator("strong")
            .inner_text()
            == "First Feature"
        )
        assert root.locator('[data-creative="resume-project"]').count() == 3
        click("New Project")
        click("Music & Audio")
        root.get_by_text("Back to workflows", exact=True).wait_for()
        assert not root.locator(".film-route").count()
        click("Back to workflows")
        click("Film & Television")
        click("Use Harbour Light")
        click("Create editable production")
        rail.wait_for()
        page.reload()
        root.get_by_text("Harbour Light", exact=True).first.click()
        rail.wait_for()
        print(
            "PASS startup, eight types, seven steps, neutral scratch, persistent recents"
        )
    except Exception:
        print(page.locator("body").inner_text()[:1300])

        raise
    finally:
        server.terminate()
        server.wait(timeout=15)
