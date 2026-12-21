"""Open the completed test/episode-3d.py fixture in Studio through Kaiso history."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright


def check(root):
    db=(root/'test.db').resolve()
    assert db.is_file(),'Run test/episode-3d.py with a fixture directory first.'
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        env=dict(os.environ,HOME=tmp,LIGHTEK_OBJECT_DB=str(db))
        server=subprocess.Popen([sys.executable,'studio.py','--no-browser'],
                                cwd=Path(__file__).resolve().parents[1],env=env,stdout=subprocess.PIPE)
        try:
            url=server.stdout.readline().decode().strip()
            browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True)
            page=browser.new_page()
            page.set_default_timeout(180000)
            page.goto(url)
            page.wait_for_selector('#lom-projects',state='attached')
            page.evaluate("document.querySelector('#lom-projects').click()")
            dialog=page.locator('#lom-browser')
            dialog.locator('button').filter(has_text='Studio.Project · revision').first.click()
            dialog.get_by_text('Nevaeh · 1080p 3D production',exact=True).click()
            assert dialog.get_by_label('Kaiso intelligence expression').input_value()=='Nevaeh.produce3D()'
            dialog.get_by_text('Execution history',exact=True).click()
            dialog.get_by_text('View nevaeh.produce3D',exact=False).first.click()
            dialog.get_by_text('Open 3D episode',exact=True).click()
            dialog.wait_for(state='hidden')
            assert 'Sequence opened' in page.locator('#status').inner_text()
            print('PASS 3D production, job history and editable sequence opening')
            browser.close()
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__=='__main__':
    check(Path(sys.argv[1]))
