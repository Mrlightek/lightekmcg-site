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
  const report={artifact:'Canvas engineering proof. Uses a geometric test asset.',counts,timings,environment:{
    platform:process.platform,arch:process.arch,browser:browser.version()}};
  const apply=()=>click('Apply change');
  const shot=(name)=>page.locator('.canvas-shot').filter({hasText:name});
  const saveProject=name=>save(name,'Save project');
  const ask=async text=>{
    const summary=page.getByText('Work with Nevaeh',{exact:true});
    if(await summary.evaluate(node=>!node.parentElement.open))await summary.click();
    await fill('What would you like to change?',text);
    await click('Review suggestion');
  };
  try{
    await measure('launch',async()=>{
      await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783/');
      await wait('Local workspace ready');
    });
    report.startVisibleButtons=await page.getByRole('button').count();
    assert.equal(await page.locator('.starter-workflows button').count(),8);
    assert.ok(report.startVisibleButtons<=18);
    assert.equal(await page.locator('#production-bin').isVisible(),false);
    assert.equal(await page.evaluate(async()=> (await fetch('/api/render',{method:'POST'})).status),403);
    await measure('createCanvas',async()=>{
      await click('Film & Television');
      await click('Start from scratch');
      await fill('Project name','Window Study');
      await click('Create blank project');
      assert.equal(await page.getByText('Where does it happen?',{exact:true}).count(),0);
      await click('Add first scene');
      await apply();
      await click('Add shot');
      await apply();
      assert.equal(await page.locator('.canvas-shot').count(),2);
      await shot('Shot 1').click();
      const thumb=page.locator('.canvas-shot canvas').first();
      await page.waitForFunction(()=>document.querySelector('.canvas-shot canvas').getContext('2d').getImageData(10,10,1,1).data[3]===255);
      assert.ok((await thumb.evaluate(el=>el.toDataURL())).startsWith('data:image/png'));
    });
    await measure('createSharedAssets',async()=>{
      await click('Places');
      await click('Preview the setting');
      await apply();
      await click('People');
      const art=await page.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=120;canvas.height=160;
        const c=canvas.getContext('2d');c.fillStyle='#f28a38';c.fillRect(36,47,48,92);
        c.beginPath();c.arc(60,38,23,0,2*Math.PI);c.fill();
        return canvas.toDataURL().split(',')[1];
      });
      const [chooser]=await Promise.all([page.waitForEvent('filechooser'),click('Bring in original character artwork')]);
      await chooser.setFiles({name:'Motion Marker.png',mimeType:'image/png',buffer:Buffer.from(art,'base64')});
      await wait('Motion Marker added to the cast');
      if(out)await fs.writeFile(join(out,'Motion-Marker-Technical-Asset.png'),Buffer.from(art,'base64'));
      await click('Story canvas');
      for(const name of ['Shot 1','Shot 2']){
        await shot(name).click();
        const links=page.getByText('Cast and place',{exact:true});
        if(await links.evaluate(node=>!node.parentElement.open))await links.click();
        await page.getByLabel('Keep the whole cast connected',{exact:true}).uncheck();
        await page.getByLabel('Motion Marker',{exact:true}).check();
        await click('Preview connections');
        await apply();
      }
      const frame=page.getByText('Framing and beat',{exact:true});
      if(await frame.evaluate(node=>!node.parentElement.open))await frame.click();
      await fill('Shot name','Detail');
      await select('Camera framing','close');
      await fill('Story beat','A reflection crosses the empty room.');
      await click('Preview framing');
      await apply();
      const dialogue=page.getByText('Dialogue',{exact:true});
      if(await dialogue.evaluate(node=>!node.parentElement.open))await dialogue.click();
      await fill('Spoken line','Can you see the reflection?');
      await click('Add dialogue');
      await apply();
    });
    await measure('reorderAndPlay',async()=>{
      await shot('Detail').dragTo(shot('Shot 1'));
      await wait('Move shot. Attached dialogue follows it.');
      await apply();
      assert.match(await page.locator('.canvas-shot strong').first().textContent(),/Detail/);
      await click('Undo');
      assert.match(await page.locator('.canvas-shot strong').first().textContent(),/Shot 1/);
      await click('Redo');
      assert.match(await page.locator('.canvas-shot strong').first().textContent(),/Detail/);
      await click('Play scene');
      await page.waitForFunction(()=>Number(document.getElementById('creative-scrub').value)>=15);
      await click('Pause scene');
    });
    const before=await saveProject('Canvas-Before.ltkstudio');
    const project=JSON.parse(before);
    assert.equal(project.duration,8);
    assert.equal(project.shots[0].name,'Detail');
    assert.equal(project.shots[0].focal,63);
    assert.equal(project.lines[0].canvasShot,project.shots[0].id);
    assert.equal(project.lines[0].start,0);
    assert.ok(project.shots.every(item=>item.canvasLinks.place==='shared'&&item.canvasLinks.cast[0]===project.actors[0].id));
    await click('Production cut');
    if(out)await measure('firstRender',()=>save('Canvas-Before.mp4','Render MP4'));
    await measure('reopenAndUpdateDependencies',async()=>{
      await page.locator('#project-file').setInputFiles({name:'Canvas-Before.ltkstudio',
        mimeType:'application/json',buffer:before});
      await wait('Project opened');
      assert.equal(await page.locator('.canvas-shot').count(),2);
      const beforeImages=[];
      for(const name of ['Detail','Shot 1']){
        await shot(name).click();
        beforeImages.push(await canvas());
      }
      await ask('Build a room and publish it');
      await wait('Try “Add a scene”, “Add a shot”, “Move this shot earlier” or “Use warm light”.');
      assert.equal(await page.getByRole('button',{name:'Apply change',exact:true}).count(),0);
      await ask('Build a park');
      await apply();
      for(const [index,name] of ['Detail','Shot 1'].entries()){
        await shot(name).click();
        assert.notEqual(await canvas(),beforeImages[index]);
      }
      await click('People');
      await click('Place on stage');
      await page.locator('#viewport').click({position:{x:180,y:100}});
      await wait('Change where the person stands');
      await apply();
    });
    const revised=await saveProject('Canvas-Revision.ltkstudio');
    const revision=JSON.parse(revised);
    assert.equal(revision.ground.surface,'grass');
    assert.deepEqual(revision.shots,project.shots);
    assert.equal(revision.actors[0].id,project.actors[0].id);
    assert.notEqual(revision.actors[0].x,project.actors[0].x);
    await click('Production cut');
    if(out){
      await measure('secondRender',()=>save('Canvas-Revision.mp4','Render MP4'));
      report.renders=[];
      for(const name of ['Canvas-Before.mp4','Canvas-Revision.mp4']){
        const path=join(out,name);
        const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
          'stream=codec_name,nb_frames:format=duration','-of','json',path],{encoding:'utf8'}));
        assert.equal(Number(probe.format.duration),8);
        assert.equal(probe.streams[0].nb_frames,'192');
        execFileSync('ffmpeg',['-v','error','-xerror','-i',path,'-map','0:v','-f','null','-']);
        report.renders.push({name,probe,sha256:createHash('sha256').update(await fs.readFile(path)).digest('hex')});
      }
      assert.notEqual(report.renders[0].sha256,report.renders[1].sha256);
    }
    await click('Story canvas');
    await ask('Add a scene');
    await apply();
    assert.equal(await page.locator('.canvas-scene').count(),2);
    await click('Duplicate shot');
    await apply();
    assert.equal(await page.locator('.canvas-shot').count(),4);
    assert.deepEqual(errors,[]);
    if(out)await fs.writeFile(join(out,'Canvas-Engineering-Evidence.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  }finally{
    const recording=page.video();
    await context.close();
    if(recording)await recording.saveAs(join(out,'Canvas-Workflow.webm'));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
