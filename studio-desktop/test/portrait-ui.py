"""Open the completed test/portrait-human.py fixture in Studio through Kaiso history."""
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright


def check(root):
    db=(root/'test.db').resolve()
    assert db.is_file(),'Run test/portrait-human.py with a fixture directory first.'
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
            dialog.locator('button').filter(has_text='Studio.Project · revision').last.click()
            dialog.get_by_text('Vary portrait brief',exact=True).click()
            assert dialog.get_by_label('Face proportions',exact=True).input_value()=='Artistry'
            assert dialog.get_by_text('LMMI recorded performance',exact=False).is_visible()
            dialog.get_by_label('Character name',exact=True).fill('Amara')
            dialog.get_by_label('Spoken line',exact=True).fill('Good morning.')
            assert dialog.get_by_text('LMMI vocal tract synthesis',exact=False).is_visible()
            dialog.get_by_text('Skin, hair, eyes and expression',exact=True).click()
            for field,value in [('Melanin','0.68'),('Silver fraction','0.7'),('Eye moisture','0.92'),('Smile','0.55')]:
                dialog.get_by_label(field,exact=True).fill(value)
            dialog.get_by_text('Save new portrait brief',exact=True).click()
            dialog.get_by_role('heading',name='Amara · Portrait brief').wait_for()
            dialog.get_by_text('Vary portrait brief',exact=True).click()
            assert dialog.get_by_label('Face proportions',exact=True).input_value()=='Artistry'
            assert dialog.get_by_label('Melanin',exact=True).input_value()=='0.68'
            assert dialog.get_by_label('Smile',exact=True).input_value()=='0.55'
            dialog.locator('button').filter(has_text='Studio.Project · revision').last.click()
            dialog.get_by_text('Nevaeh · Speaking portrait',exact=True).click()
            assert dialog.get_by_label('Kaiso intelligence expression').input_value()=='Nevaeh.createHuman()'
            dialog.get_by_text('Execution history',exact=True).click()
            dialog.get_by_text(re.compile(r'View nevaeh\.(createHuman|refinePortrait)')).first.click()
            dialog.get_by_text('Open speaking portrait',exact=True).click()
            dialog.wait_for(state='hidden')
            assert dialog.is_hidden()
            print('PASS Kaiso speaking portrait, job history and project opening')
            browser.close()
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__=='__main__':
    check(Path(sys.argv[1]))
