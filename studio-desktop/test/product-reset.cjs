/* Runs the production workspace through its public controls. The short output is an engineering check. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const out=process.env.LTK_TEST_OUTPUT;
  if(out)await fs.mkdir(out,{recursive:true});
  const bundled=process.env.LTK_BROWSER_PACKAGE?require(process.env.LTK_BROWSER_PACKAGE):null;
  const browser=await chromium.launch(bundled?{executablePath:await bundled.executablePath(),args:bundled.args.filter(arg=>!['--disable-web-security','--allow-running-insecure-content'].includes(arg))}:
    {executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1365,height:900},
    ...(out&&process.env.LTK_RECORD_WORKFLOW?{recordVideo:{dir:out,size:{width:1365,height:900}}}:{})});
  const page=await context.newPage();
  const counts={clicks:0,fieldEdits:0};
  const timings={};
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  const click=async(name)=>{counts.clicks++;await page.getByRole('button',{name,exact:true}).click();};
  const fill=async(name,value)=>{counts.fieldEdits++;await page.getByLabel(name,{exact:true}).fill(value);};
  const select=async(name,value)=>{counts.fieldEdits++;await page.getByLabel(name,{exact:true}).selectOption(value);};
  const wait=text=>page.getByText(text,{exact:true}).waitFor();
  const canvas=()=>page.locator('#viewport').evaluate(node=>node.toDataURL());
  const save=async(name,label)=>{
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:120000}),click(label)]);
    if(out)await download.saveAs(join(out,name));
    return fs.readFile(await download.path());
  };
  const measure=async (stage,operation)=>{
    const start=performance.now();
    const result=await operation();
    timings[stage]=Math.round(performance.now()-start);
    return result;
  };
  const report={artifact:'Technical workflow proof; no artistic acceptance',counts,timings,environment:{
    platform:process.platform,arch:process.arch,browser:browser.version()}};
  try{
    await measure('load',async()=>{
      await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783/');
      await wait('Local workspace ready');
    });
    report.startVisibleButtons=await page.getByRole('button').count();
    assert.ok(report.startVisibleButtons<=10);
    assert.equal(await page.locator('#production-bin').isVisible(),false);
    assert.equal(await page.evaluate(async()=> (await fetch('/api/render',{method:'POST'})).status),403);
    await measure('nameAndWrite',async()=>{
      await fill('Project name','Courtyard After Rain');
      await click('Start creating');
      await fill('Where does it happen?','Courtyard');
      await fill('What happens?','A stray reflection crosses the floor as the lights change.');
      await click('Save story');
      await wait('Story saved.');
    });
    await measure('placeAndRevisions',async()=>{
      await click('Place');
      const empty=await canvas();
      await click('Preview the setting');
      await wait('Preview of proposed change');
      const provisional=await canvas();
      assert.notEqual(provisional,empty);
      assert.equal(await page.locator('#creative-undo').isDisabled(),true);
      await click('Discard preview');
      assert.equal(await canvas(),empty);
      await click('Preview the setting');
      await click('Apply change');
      assert.equal(await canvas(),provisional);
      await click('Undo');
      assert.equal(await canvas(),empty);
      await click('Redo');
      assert.equal(await canvas(),provisional);
    });
    await measure('nevaehLight',async()=>{
      await page.getByText('Work with Nevaeh',{exact:true}).click();counts.clicks++;
      await fill('What would you like to change?','Build a room and publish it');
      await click('Review suggestion');
      await wait('Try “Build a room”, “Use warm light”, “Draft 30 seconds” or “Add a quiet score”.');
      assert.equal(await page.getByRole('button',{name:'Apply change',exact:true}).count(),0);
      await fill('What would you like to change?','Use warm light');
      await click('Review suggestion');
      await click('Apply change');
    });
    await measure('previewCutAndScore',async()=>{
      await click('Performance');
      await fill('Scene length in seconds','5');
      await click('Preview the shot plan');
      await click('Apply change');
      await click('Finish');
      await select('Scene music','pulse');
      await click('Preview music choice');
      await click('Apply change');
    });
    const source=await measure('save',()=>save('Courtyard-Technical-Check.ltkstudio','Save editable project'));
    const project=JSON.parse(source);
    assert.equal(project.title,'Courtyard After Rain');
    assert.equal(project.duration,5);
    assert.ok(project.music&&project.measuredSet.props.length&&project.shots.length>1);
    assert.equal(project.shots[0].lighting.practical.color,'#ffd0a0');
    const recovery=await save('Courtyard-Recovery.ltkstudio','Save a recovery copy');
    await click('Studio tools');
    assert.equal(await page.locator('#panel').isVisible(),true);
    await click('Back to creation');
    assert.equal(await page.locator('#panel').isVisible(),false);
    if(out){
      await measure('firstRender',()=>save('Courtyard-Technical-Check.mp4','Render MP4'));
    }
    await measure('reopenAndEdit',async()=>{
      await page.locator('#project-file').setInputFiles({name:'Courtyard-Technical-Check.ltkstudio',
        mimeType:'application/json',buffer:source});
      await wait('Project opened');
      await click('Place');
      await select('Lighting mood','cool');
      await click('Preview the light');
      await click('Apply change');
      await click('Finish');
    });
    const revised=await save('Courtyard-Technical-Revision.ltkstudio','Save editable project');
    await measure('playback',async()=>{
      await click('Play scene');
      await page.waitForFunction(()=>Number(document.getElementById('creative-scrub').value)>=15);
      await click('Pause scene');
    });
    assert.equal(JSON.parse(revised).shots[0].lighting.practical.color,'#aacfff');
    assert.equal(JSON.parse(source).shots[0].lighting.practical.color,'#ffd0a0');
    if(out){
      await measure('secondRender',()=>save('Courtyard-Technical-Revision.mp4','Render MP4'));
      report.renders=[];
      for(const name of ['Courtyard-Technical-Check.mp4','Courtyard-Technical-Revision.mp4']){
        const path=join(out,name);
        const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
          'stream=codec_name,nb_frames:format=duration','-of','json',path],{encoding:'utf8'}));
        assert.equal(Number(probe.format.duration),5);
        assert.equal(probe.streams[0].nb_frames,'120');
        assert.equal(probe.streams[1].codec_name,'aac');
        execFileSync('ffmpeg',['-v','error','-xerror','-i',path,'-map','0:v','-map','0:a','-f','null','-']);
        report.renders.push({name,probe,sha256:createHash('sha256').update(await fs.readFile(path)).digest('hex')});
      }
      assert.notEqual(report.renders[0].sha256,report.renders[1].sha256);

    }
    await measure('restoreRecoveryCopy',async()=>{
      await page.locator('#project-file').setInputFiles({name:'Courtyard-Recovery.ltkstudio',
        mimeType:'application/json',buffer:recovery});
      await wait('Project opened');
      await click('Finish');
      const restored=JSON.parse(await save('Courtyard-Restored.ltkstudio','Save editable project'));
      assert.equal(restored.shots[0].lighting.practical.color,'#ffd0a0');
      assert.equal(restored.title,project.title);
    });
    report.provenance='Environment built with the local measured-set generator. Brief and score authored through visible Studio controls. No cast or external assets.';
    if(out)await fs.writeFile(join(out,'Product-Reset-Engineering-Evidence.json'),JSON.stringify(report,null,2)+'\n');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(report));
  }finally{
    const recording=page.video();
    await context.close();
    if(recording)await recording.saveAs(join(out,'Product-Reset-Workflow.webm'));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
