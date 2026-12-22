"""Import Artistry through the Studio editor and inspect the LPI production graph."""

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
    engine.action(dict(action="import", document=doc))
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
        page.set_default_timeout(90000)
        page.goto(server.stdout.readline().decode().strip())
        page.wait_for_selector("#lom-projects", state="attached")
        page.evaluate("document.querySelector('#lom-projects').click()")
        dialog = page.locator("#lom-browser")
        dialog.locator("button").filter(
            has_text="Studio.Project · revision"
        ).last.click()
        dialog.get_by_text("Vary portrait brief", exact=True).click()
        dialog.get_by_label("Original 2.5D character").set_input_files(
            ROOT / "examples/Granny-Artistry.ltkcharacter"
        )
        dialog.get_by_text("Save new portrait brief", exact=True).click()
        dialog.get_by_role("heading", name="Granny · Portrait brief").wait_for()
        dialog.get_by_text("Production intelligence", exact=True).click()
        select = dialog.get_by_label("Production recipe")
        select.wait_for()
        assert select.locator("option").count() == 34
        dialog.get_by_text("lpiIdentityMeasureRatios", exact=False).first.wait_for()
        portrait = select.input_value()
        select.select_option("lpi.recipe.uhd4k_video")
        dialog.get_by_text("lpiMasterEncode", exact=False).first.wait_for()
        dialog.get_by_text("Compare 2.5D and 3D", exact=True).wait_for(state="hidden")
        if os.environ.get("LPI_UI_RECIPE") == "1":
            select.select_option("lpi.recipe.vector_illustration")
            dialog.get_by_text("lpiPaintVectorRaster", exact=False).first.wait_for()
            dialog.get_by_text("Run recipe for review", exact=True).click()
            expr = dialog.get_by_label("Kaiso intelligence expression")
            assert (
                expr.input_value()
                == 'Nevaeh.lpi.runRecipe(recipe: "lpi.recipe.vector_illustration")'
            )
            dialog.get_by_text("Run Kaiso expression", exact=True).click()
            refresh = dialog.get_by_text("Refresh Nevaeh job", exact=True)
            refresh.wait_for()
            import time

            deadline = time.monotonic() + 180
            while refresh.is_visible() and time.monotonic() < deadline:
                page.wait_for_timeout(2000)
                refresh.click()
                page.wait_for_timeout(500)
            img = dialog.get_by_alt_text("Vector illustration review", exact=True)
            img.wait_for()
            assert img.evaluate("el=>el.decode().then(()=>el.naturalWidth)") > 0
            dialog.get_by_text("Save review.json", exact=True).wait_for()
            print("PASS Studio recipe picker, Kaiso, live review image and evidence")
            browser.close()
            sys.exit(0)
        select.select_option(portrait)
        dialog.get_by_text("Compare 2.5D and 3D", exact=True).click()
        assert (
            dialog.get_by_label("Kaiso intelligence expression").input_value()
            == "Nevaeh.lpi.identityReview()"
        )
        if os.environ.get("LPI_UI_RENDER") == "1":
            dialog.get_by_text("Run Kaiso expression", exact=True).click()
            refresh = dialog.get_by_text("Refresh Nevaeh job", exact=True)
            refresh.wait_for()
            import time

            deadline = time.monotonic() + 900
            while refresh.is_visible() and time.monotonic() < deadline:
                time.sleep(4)
                refresh.click()
                page.wait_for_timeout(500)
            dialog.get_by_label("Source Artistry character").wait_for()
            dialog.get_by_alt_text("Rendered 3D identity review").wait_for()
        browser.close()
        print("PASS Studio comparison routes through Kaiso")
    finally:
        server.terminate()
        server.wait(timeout=15)
