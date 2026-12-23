"""Browser acceptance for the actual photo-measurement workshop and local voice route."""
import argparse, json, os, subprocess, sys, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=Path,required=True);out=ap.parse_args().evidence.resolve()
    env=dict(os.environ,LIGHTEK_OBJECT_DB=str(out/'glam-ui.db'),LIGHTEK_RENDER_QUEUE=str(out/'ui-queue'),LIGHTEK_CHUNK_DIR=str(out/'ui-chunks'))
    with (out/'worker.log').open('w') as log:
        worker=subprocess.Popen([sys.executable,str(ROOT/'studio.py'),'--port','0','--no-browser','--workflow-store',str(out/'ui-workflow.db')],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=log,text=True)
        try:
            url=worker.stdout.readline().strip();assert url.startswith('http://127.0.0.1:'),url
            origin=url.split('/')[0]+'//'+url.split('/')[2]
            token=json.load(urllib.request.urlopen(origin+'/api/status'))['token']
            req=urllib.request.Request(origin+'/api/voice/native-phoneme',json.dumps({'text':'Welcome to Lightek Studio.','frames':72}).encode(),{'Origin':origin,'X-Studio-Token':token,'Content-Type':'application/json'})
            with urllib.request.urlopen(req,timeout=120) as res:take=json.load(res)
            assert take['source']=='lmmi-native-phoneme' and take['alignment']=='local-phoneme-timing' and len(take['cues'])>5
            cfg=json.loads((out/'public-reference-marks.json').read_text())
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox'])
                page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True);page.set_default_timeout(120000)
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(url)
                page.get_by_role('button',name='New Project',exact=True).click()
                page.get_by_role('button',name='Characters',exact=True).click()
                page.locator('#creative-workspace [data-creative=starter-blank]').click()
                page.get_by_label('Project name',exact=True).fill('Glamour acceptance')
                page.get_by_role('button',name='Create blank project').click()
                page.locator('#creative-workspace').wait_for(state='hidden')
                page.get_by_role('button',name='Paint original glamour character').click()
                modal=page.get_by_role('dialog',name='Original glamour character workshop')
                modal.locator('[data-face]').set_input_files(out/'public-reference.png')
                canvas=modal.locator('[data-photo]')
                page.wait_for_function("document.querySelector('[data-photo]').width===600")
                for group,prefix in [('marks','m:'),('samples','c:')]:
                    for key,(x,y) in cfg[group].items():
                        modal.locator('[data-mark]').select_option(prefix+key)
                        canvas.scroll_into_view_if_needed();box=canvas.bounding_box();w,h=canvas.evaluate('c=>[c.width,c.height]')
                        canvas.click(position={'x':x/w*box['width'],'y':y/h*box['height']})
                expect(modal.locator('[data-mark-status]')).to_contain_text('8/8 facial landmarks · 7/7 photo colors')
                modal.locator('[data-measure]').click();expect(modal.locator('[data-status]')).to_contain_text('Reviewed photo measurements loaded')
                assert modal.locator('[data-finish]').input_value()=='relief'
                modal.locator('[data-finish-control=hairShine]').evaluate("e=>{e.value=.7;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                modal.locator('[data-build]').click();expect(modal.locator('[data-status]')).to_contain_text('32 painted components')
                before=modal.locator('[data-preview]').evaluate('c=>c.toDataURL()')
                modal.locator('[data-pose]').evaluate("(e)=>{e.value=1.35;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                after=modal.locator('[data-preview]').evaluate('c=>c.toDataURL()');assert before!=after
                modal.locator('[data-install]').click()
                page.get_by_text('Layer and bone editor',exact=True).wait_for()
                with page.expect_download() as pending:page.get_by_role('button',name='Save reusable character').click()
                pending.value.save_as(out/'ui-character.ltkactor')
                actor=json.loads((out/'ui-character.ltkactor').read_text())['character'];rig=actor['chibiRig'];assert len(rig['parts'])==32
                assert rig['meta']['glamRecipe']['source']=='photo-measured'
                assert rig['meta']['glamRecipe']['finish']['hairShine']==.7
                page.screenshot(path=str(out/'workshop.png'));assert not errors,errors;browser.close()
            (out/'workshop-receipt.json').write_text(json.dumps({'technical':'pass','photoMeasurementUI':True,'paintAndPoseUI':True,'actorSave':True,'nativeVoiceHTTP':True,'artistic':'not benchmark accepted'}))
        finally:
            worker.terminate()
            try:worker.wait(timeout=15)
            except subprocess.TimeoutExpired:worker.kill();worker.wait()
if __name__=='__main__':main()
