"""Run the real Studio creator in Chromium with a reviewed local parts pack."""
import os,sys,tempfile,subprocess,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
pack=Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as temp:
    root=Path(temp);env={**os.environ,"LIGHTEK_OBJECT_DB":str(root/"lom.db"),"CHIBI_LIBRARY":str(root/"library"),
    "LIGHTEK_RENDER_QUEUE":str(root/"queue"),"LIGHTEK_CHUNK_DIR":str(root/"chunks")}
    with subprocess.Popen([sys.executable,str(ROOT/"studio.py"),"--no-browser","--workflow-store",str(root/"workflow.db")],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True) as worker:
        try:
            url=next(line.strip() for line in iter(worker.stdout.readline,"") if line.startswith("http://127.0.0.1:"))
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None,args=["--no-sandbox"])
                page=browser.new_page(viewport={"width":1440,"height":1000});page.set_default_timeout(120000);errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                page.goto(url)
                page.get_by_role("button",name="New Project",exact=True).click()
                page.locator('[data-creative=starter-browse][value=character]').click()
                page.locator('#creative-workspace [data-creative=starter-blank]').click()
                page.get_by_label("Project name",exact=True).fill("Illustrated acceptance")
                page.get_by_role("button",name="Create blank project").click()
                page.locator('#character-creator-open').click()
                modal=page.get_by_role("dialog",name="Character Creator")
                modal.locator("[data-import]").set_input_files(pack)
                expect(modal.locator("[data-install]")).to_be_enabled()
                expect(modal.locator("[data-status]")).to_contain_text("33 source-derived parts")
                expect(modal.get_by_role("button",name="Head & face",exact=True)).to_be_visible()
                modal.get_by_role("button",name="Clothes",exact=True).click()
                modal.get_by_role("button",name="Dress Bodice",exact=True).click()
                modal.get_by_role("button",name="Silver detail variant",exact=True).click()
                expect(modal.get_by_role("button",name="Save this part variant",exact=True)).to_be_visible()
                modal.get_by_role("button",name="Save this part variant",exact=True).click()
                expect(modal.locator("[data-status]")).to_contain_text("saved")
                modal.locator("[data-name]").fill("Illustrated female")
                modal.locator("[data-install]").click()
                expect(modal).to_be_hidden()
                expect(page.locator("#cast")).to_contain_text("Illustrated female")
                assert not errors,errors
                browser.close()
        finally:
            worker.terminate();worker.wait(timeout=20)
print(json.dumps({"actualBrowser":True,"baselineImported":True,"variantSaved":True,"actorInstalled":True}))
