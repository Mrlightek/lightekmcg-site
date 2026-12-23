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

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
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
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or os.environ.get("LTK_CHROMIUM"), headless=True)
        page = browser.new_page()
        page.on("pageerror", lambda error: print(error, flush=True))
        page.set_default_timeout(35000)
        page.goto(server.stdout.readline().decode().strip())
        page.wait_for_selector("#lom-projects", state="attached")
        page.evaluate("document.querySelector('#lom-projects').click()")
        dialog = page.locator("#lom-browser")
        dialog.locator("button").filter(has_text="Studio.Project · revision").last.click()
        dialog.get_by_text("Vary portrait brief", exact=True).click()
        renderer=dialog.get_by_label("Renderer",exact=True)
        assert renderer.input_value()=="Standalone Cycles"
        renderer.select_option("Optional hosted Cycles")
        dialog.get_by_label("Original 2.5D character").set_input_files(
            ROOT / "examples/Granny-Artistry.ltkcharacter"
        )
        dialog.get_by_text("Save new portrait brief", exact=True).click()
        dialog.get_by_role("heading", name="Granny · Portrait brief").wait_for()
        dialog.get_by_text("Vary portrait brief",exact=True).click()
        assert dialog.get_by_label("Renderer",exact=True).input_value()=="Optional hosted Cycles"
        dialog.get_by_text("Back to objects",exact=True).click()
        dialog.get_by_text("Production intelligence", exact=True).click()
        select = dialog.get_by_label("Production recipe")
        select.wait_for()
        assert select.locator("option").count() == 34
        dialog.get_by_text("lpiIdentityMeasureRatios", exact=False).first.wait_for()
        portrait = select.input_value()
        select.select_option("lpi.recipe.uhd4k_video")
        dialog.get_by_text("lpiMasterEncode", exact=False).first.wait_for()
        dialog.get_by_text("Direct Artistry portrait", exact=True).wait_for(state="hidden")
        select.select_option(portrait)
        select.select_option("lpi.recipe.uhd4k_video")
        select.select_option(portrait)
        dialog.get_by_text("Direct Artistry portrait", exact=True).wait_for(state="visible")
        dialog.get_by_text("Direct Artistry portrait", exact=True).click()
        assert (
            dialog.get_by_label("Kaiso intelligence expression").input_value() == "Nevaeh.lpi.portrait()"
        )
        browser.close()
        print("PASS Studio Artistry import, LPI recipe selection and Kaiso handoff")
    finally:
        server.terminate()
        server.wait(timeout=15)
