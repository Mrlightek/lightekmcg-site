"""Exercise the real Studio UI, saved cast actor, LOM and 1080p scene renderer."""
import argparse,base64,hashlib,json,os,subprocess,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import lom

def main():
    p=argparse.ArgumentParser();p.add_argument('--evidence',type=Path,required=True)
    p.add_argument('--art',type=Path);p.add_argument('--profile',type=Path);p.add_argument('--photo',type=Path)
    a=p.parse_args();out=a.evidence.resolve();out.mkdir(parents=True,exist_ok=True)
    art=(a.art or out/'fixture.png').resolve();profile=(a.profile or out/'fixture-profile.json').resolve()
    env=dict(os.environ,LIGHTEK_OBJECT_DB=str(out/'workshop-ui.db'),LIGHTEK_RENDER_QUEUE=str(out/'queue'),LIGHTEK_CHUNK_DIR=str(out/'chunks'))
    with (out/'worker.log').open('w') as log:
        worker=subprocess.Popen([sys.executable,str(ROOT/'studio.py'),'--port','0','--no-browser','--workflow-store',str(out/'workflow.db')],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=log,text=True)
        try:
            line=worker.stdout.readline().strip();assert line.startswith('http://127.0.0.1:'),line
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox'])
                page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
                page.set_default_timeout(120000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(line)
                page.get_by_role('button',name='New Project',exact=True).click()
                page.get_by_role('button',name='Characters',exact=True).click()
                page.locator('#creative-workspace [data-creative=starter-blank]').click()
                page.get_by_label('Project name',exact=True).fill('Layered acceptance')
                page.get_by_role('button',name='Create blank project').click()
                page.locator('#creative-workspace').wait_for(state='hidden')
                page.get_by_role('button',name='Trace artwork and sample photo colors').click()
                modal=page.get_by_role('dialog',name='Trace character artwork')
                modal.locator('[data-art]').set_input_files(art)
                expect(modal.locator('[data-status]')).to_contain_text('Trace each visible part',timeout=120000)
                modal.locator('[data-profile]').set_input_files(profile)
                expect(modal.locator('[data-status]')).to_contain_text('Profile loaded',timeout=120000)
                if a.photo:
                    modal.locator('[data-photo]').set_input_files(a.photo.resolve())
                    page.wait_for_function("document.querySelector('[data-sample]').width>1")
                    c=modal.locator('[data-sample]');c.scroll_into_view_if_needed();b=c.bounding_box()
                    cfg=json.loads(profile.read_text());x,y=cfg['spec']['points']['skin']
                    size=c.evaluate('c=>[c.width,c.height]')
                    c.click(position={'x':x/size[0]*b['width'],'y':y/size[1]*b['height']})
                    assert 'skin #' in modal.locator('[data-colors]').inner_text()
                modal.get_by_role('button',name='Build and inspect rig').click()
                expect(modal.locator('[data-status]')).to_contain_text('6 parts',timeout=120000)
                modal.get_by_role('button',name='Install editable actor').click()
                page.get_by_text('Layer and bone editor',exact=True).wait_for()
                page.get_by_label('Animation',exact=True).select_option('pose_check')
                page.get_by_role('button',name='Place animation at playhead').click()
                page.get_by_label('Bone',exact=True).select_option('arm_l')
                page.locator('[data-field="chibi-rotate"]').fill('4')
                page.locator('[data-field="chibi-rotate"]').press('Tab')
                with page.expect_download() as pending:
                    page.get_by_role('button',name='Save reusable character').click()
                character=out/'character.ltkactor';pending.value.save_as(character)
                actor=json.loads(character.read_text())['character'];rig=actor['chibiRig']
                assert len(rig['parts'])==6 and rig['manual']['arm_l']['rotate'][0][1]==4
                assert rig['meta']['layerWorkflow']=='reviewed-polygon-cutout'
                assert any(c['name']=='pose_check' for c in rig['clips'])
                if a.photo:assert 'skin' in rig['meta']['palette']
                # Import the portable layer folder through the actual existing picker.
                page.locator('#chibi-rig-folder').set_input_files(out/'authored-folder')
                page.wait_for_function("document.querySelector('[data-field=chibi-bone]')?.options.length===8")
                # Wait for import status/selected actor before saving its actual metadata.
                page.get_by_text('Imported rig added to the cast',exact=True).wait_for()
                with page.expect_download() as pending:
                    page.get_by_role('button',name='Save reusable character').click()
                imported=out/'imported.ltkactor';pending.value.save_as(imported)
                assert json.loads(imported.read_text())['character']['chibiRig']['meta']['layerWorkflow']=='portable-png-import'
                assert not errors,errors
                page.screenshot(path=str(out/'workshop.png'))
                # Re-open canonical actor, validate native project and render actual scene.
                doc=page.evaluate("""async payload=>{
                  const {openCharacterFile}=await import('/characters.mjs');
                  const {blankProject,readProject}=await import('/project.mjs');
                  const {loadArt,stage}=await import('/scene.mjs');
                  const actor=openCharacterFile(payload,'layered-character');
                  actor.x=.5;actor.layerMode='flat';
                  const project=blankProject({title:'Layered WDD performance'});
                  project.duration=2;project.actors=[actor];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:'layered-character'}];
                  readProject(project);await loadArt(project);
                  const c=document.createElement('canvas');c.width=1920;c.height=1080;
                  window.layeredFrame=t=>{stage(c,project,t,null,false,true);return c.toDataURL('image/png');};
                  return project;
                }""",json.loads(character.read_text()))
                perf=out/'performance.ltkstudio';perf.write_text(json.dumps(doc,separators=(',',':')))
                db=lom.Engine(out/'acceptance.db');record=db.action(dict(action='import',document=doc))['project']
                assert db.action(dict(action='open',project=record['id']))['document']==doc
                frames=out/'stage-frames';frames.mkdir(exist_ok=True)
                hashes=set()
                for i in range(48):
                    data=base64.b64decode(page.evaluate('t=>window.layeredFrame(t)',i/24).split(',',1)[1])
                    (frames/f'frame-{i:03d}.png').write_bytes(data);hashes.add(hashlib.sha256(data).hexdigest())
                assert len(hashes)>24
                browser.close()
            video=out/'performance.mp4'
            subprocess.run(['ffmpeg','-v','error','-y','-framerate','24','-i',str(frames/'frame-%03d.png'),'-c:v','libx264','-pix_fmt','yuv420p',str(video)],check=True)
            streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(video)]))['streams']
            v=streams[0];assert (v['width'],v['height'],int(v['nb_read_frames']))==(1920,1080,48)
            receipt={'technical':'pass','uiTrace':True,'uiFolderImport':True,'manualBoneEdit':True,'palette':bool(a.photo),'lomRoundtrip':True,'stageFrames':48,'uniqueFrames':len(hashes),'resolution':[1920,1080],'artistic':'pending; flat cutout only','sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [character,perf,video,imported]}}
            (out/'workshop-receipt.json').write_text(json.dumps(receipt,indent=2));print(json.dumps(receipt),flush=True)
        finally:
            worker.terminate()
            try:worker.wait(timeout=15)
            except subprocess.TimeoutExpired:worker.kill();worker.wait()

if __name__=='__main__':main()
