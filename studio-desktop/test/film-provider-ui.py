"""Exercise the actual Studio local server and browser runtime provider controls."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    env=dict(os.environ,HOME=tmp,LIGHTEK_OBJECT_DB=str(Path(tmp)/"lom.db"))
    env.pop("LIGHTEK_FILM_VM_CONFIG",None)
    server=subprocess.Popen([sys.executable,"studio.py","--no-browser"],cwd=ROOT,
                            stdout=subprocess.PIPE,env=env)
    try:
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or os.environ.get("LTK_CHROMIUM"),
                                   headless=True)
        page=browser.new_page()
        page.set_default_timeout(35000)
        page.goto(server.stdout.readline().decode().strip())
        page.wait_for_selector("#film-provider",state="attached")
        panel=page.locator("#film-provider")
        # The existing Production bin may be collapsed by workspace preferences.
        panel.evaluate("(el)=>{el.open=true}")
        page.wait_for_function("document.querySelector('#film-provider-status').textContent==='Local runtime selected.'")
        assert panel.locator("#film-provider-type").text_content()=="Local Studio"
        panel.evaluate("""el=>{
          el.querySelector('#film-provider-revision').value='a'.repeat(40);
          el.querySelector('#film-provider-key').value='/nonexistent/key';
          el.querySelector('#film-provider-hosts').value='/nonexistent/hosts';
          el.querySelector('form').requestSubmit();
        }""")
        page.wait_for_function("document.querySelector('#film-provider-status').classList.contains('failure')")
        assert not (Path(tmp)/".lightek-studio"/"film-vm.json").exists()
        assert panel.locator("#film-provider-type").text_content()=="Local Studio"
        # Real UI/LOM rejection; this is not a successful connection test.
        browser.close()
        print("PASS local Studio provider selection and rejected invalid VM key path")
    finally:
        server.terminate()
        server.wait(timeout=15)
