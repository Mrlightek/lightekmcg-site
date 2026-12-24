"""Real browser gate for the focused creator; run with a supported Chromium."""
import argparse,json,os,subprocess,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]

def main():
    ap=argparse.ArgumentParser();ap.add_argument("--evidence",type=Path,required=True);out=ap.parse_args().evidence.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        env={**os.environ,"LIGHTEK_OBJECT_DB":str(Path(temporary)/"lom.db"),"LIGHTEK_RENDER_QUEUE":str(Path(temporary)/"queue"),"LIGHTEK_CHUNK_DIR":str(Path(temporary)/"chunks")}
        with subprocess.Popen([sys.executable,str(ROOT/"studio.py"),"--port","0","--no-browser","--workflow-store",str(Path(temporary)/"workflow.db")],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True) as worker:
            try:
                url=next(line.strip() for line in iter(worker.stdout.readline,"") if line.startswith("http://127.0.0.1:"))
                with sync_playwright() as pw:
                    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None,args=["--no-sandbox"])
                    page=browser.new_page(viewport={"width":1440,"height":1000},accept_downloads=True);page.set_default_timeout(120000)
                    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                    page.goto(url)
                    page.get_by_role("button",name="New Project",exact=True).click()
                    page.locator('[data-creative=starter-browse][value=character]').click()
                    page.locator('#creative-workspace [data-creative=starter-blank]').click()
                    page.get_by_label("Project name",exact=True).fill("Modular acceptance")
                    page.get_by_role("button",name="Create blank project").click()
                    expect(page.locator('#creative-workspace')).to_be_hidden()
                    expect(page.locator('[data-action=cloud-workspaces]')).to_be_hidden()
                    page.evaluate("window.lightekNativeCommand('legacy-procedural-workshop')")
                    modal=page.get_by_role("dialog",name="Character Creator")
                    expect(modal.locator('[data-install]')).to_be_enabled(timeout=120000)
                    modal.get_by_role('button',name='Masculine starter').click()
                    modal.get_by_role('button',name='Clothes',exact=True).click()
                    modal.get_by_role('button',name='Tailored suit').click()
                    modal.get_by_role('button',name='Shoes',exact=True).click()
                    modal.get_by_role('button',name='Loafers').click()
                    expect(modal.locator('[data-install]')).to_be_disabled()
                    modal.locator('[data-render]').click()
                    expect(modal.locator('[data-install]')).to_be_enabled(timeout=120000)
                    modal.locator('[data-name]').fill('Wardrobe acceptance')
                    modal.get_by_role('button',name='Add component to library').click()
                    expect(modal.get_by_text('Component saved to asset library.')).to_be_visible()
                    page.screenshot(path=str(out/'modular-creator.png'))
                    modal.locator('[data-install]').click()
                    expect(modal).to_be_hidden()
                    expect(page.locator('#cast')).to_contain_text('Wardrobe acceptance')
                    assert not errors,errors
                    browser.close()
            finally:
                worker.terminate();worker.wait(timeout=20)
    print(json.dumps({"browser":True,"focusedNavigation":True,"creatorInstalled":True,"componentSaved":True}))

if __name__=="__main__":main()
