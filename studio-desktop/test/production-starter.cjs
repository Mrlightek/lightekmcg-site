const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync,spawnSync}=require('node:child_process');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const out=process.env.LTK_TEST_OUTPUT;
  if(out)await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:960},
    ...(out&&process.env.LTK_RECORD_WORKFLOW?{recordVideo:{dir:out,size:{width:1440,height:960}}}:{})});
  try{
    const page=await context.newPage();
    const errors=[],previews={},renders=[];
    let decisions=0,firstUsefulPreviewMs;
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    const button=name=>page.getByRole('button',{name,exact:true});
    const click=name=>button(name).click();
    const screenshot=name=>out?page.screenshot({path:join(out,name+'.png')}):undefined;
    const start=performance.now();
    const go=async()=>{
      await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');
      await page.getByText('Local workspace ready',{exact:true}).waitFor();
    };
    const download=async name=>{
      const [file]=await Promise.all([page.waitForEvent('download',{timeout:180000}),click(name)]);
      return file;
    };
    const save=async(name,suggested)=>{
      const file=await download('Save project');
      if(suggested)assert.equal(file.suggestedFilename(),suggested);
      if(out)await file.saveAs(join(out,name));
      return fs.readFile(await file.path());
    };
    const render=async(name,expected,suggested)=>{
      const started=performance.now();
      const file=await download('Export MP4');
      if(suggested)assert.equal(file.suggestedFilename(),suggested);
      if(out)await file.saveAs(join(out,name));
      const path=await file.path();
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_name,nb_frames','-of','json',path],
        {encoding:'utf8'}));
      const audio=spawnSync('ffmpeg',['-v','info','-i',path,'-vn','-af','volumedetect','-f','null','-'],{encoding:'utf8'});
      const peak=Number(/max_volume: (-?[0-9.]+) dB/.exec(audio.stderr)?.[1]);
      assert.equal(Number(probe.format.duration),expected);
      assert.ok(probe.streams.some(stream=>stream.codec_name==='h264'&&Number(stream.nb_frames)===24*expected));
      assert.ok(probe.streams.some(stream=>stream.codec_name==='aac')&&Number.isFinite(peak)&&peak>-40);
      return {name,expected,probe,peak,ms:Math.round(performance.now()-started)};
    };
    const seek=seconds=>page.locator('#creative-scrub').evaluate((slider,frame)=>{
      slider.value=frame;
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    },seconds*24);
    const pixels=()=>page.locator('#viewport').evaluate(canvas=>canvas.toDataURL());
    const gallery=()=>click('Film & Television');
    const preview=async(name,marker)=>{
      const started=performance.now();
      await click('Preview '+name);
      await button('Pause scene').waitFor();
      // Seek into the authored scene and verify the native player advances through it.
      await seek(4);
      await click('Play scene');
      await button('Pause scene').waitFor();
      await page.waitForFunction(()=>Number(document.getElementById('creative-scrub').value)>99);
      const sample=await pixels();
      previews[name]=Math.round(performance.now()-started);
      firstUsefulPreviewMs??=Math.round(performance.now()-start);
      await screenshot(marker);
      await click('Pause scene');
      return sample;
    };
    const create=async(pack,title,episode,workspace='Story canvas')=>{
      await click('Use '+pack);
      await page.getByLabel('Project name',{exact:true}).fill(title);
      if(episode)await page.getByLabel('Episode',{exact:true}).fill(String(episode));
      await click('Create editable production');
      await page.getByRole('heading',{name:workspace,exact:true}).first().waitFor();
    };

    await go();
    assert.equal(await page.locator('#creative-launch-art img').isVisible(),true);
    assert.equal(await page.getByLabel('Project name',{exact:true}).count(),0);
    assert.equal(await page.getByRole('combobox',{name:'Creative objective'}).count(),0);
    assert.equal(await page.locator('.starter-workflows button').count(),8);
    await screenshot('01-Branded-Opening');
    decisions++; // objective: keep the preselected story objective
    await gallery();
    await screenshot('02-Production-Gallery');
    const film=await preview('The Last Mile','03-Film-Preview');
    const short=await preview('Look Up','04-Short-Preview');
    const episode=await preview('Harbour Light','05-Series-Preview');
    assert.notEqual(film,short);
    assert.notEqual(short,episode);
    decisions+=2; // pack and project name; episode one is preselected
    await create('Harbour Light','Harbour Sessions');
    assert.equal(await page.locator('.canvas-shot').count(),6);
    await click('Undo');
    await button('Film & Television').waitFor();
    await page.keyboard.press('Control+Shift+z');
    await page.getByRole('heading',{name:'Story canvas'}).waitFor();
    const prefix=await save('Harbour-Episode-1.ltkstudio','Harbour-Sessions-Episode-1.ltkstudio');
    const original=JSON.parse(prefix);
    assert.equal(original.productionStarter.episode,1);
    await screenshot('06-Editable-Episode');
    const card=page.locator('.canvas-shot').filter({hasText:'Mara stays'});
    await card.click();
    const before=await pixels();
    await page.getByText('Framing and beat',{exact:true}).click();
    await page.getByLabel('Camera framing').selectOption('wide');
    await click('Preview framing');
    assert.notEqual(await pixels(),before);
    await click('Apply change');
    const edited=JSON.parse(await save('Harbour-Episode-1-Reframed.ltkstudio'));
    assert.equal(edited.shots.find(shot=>shot.name==='Mara stays').focal,28);
    await click('Undo');
    const undone=JSON.parse(await save('Harbour-Episode-1-Undo.ltkstudio'));
    assert.deepEqual(undone,original);
    await click('Redo');
    await click('Production cut');
    await page.getByText('Starter runtime and titles',{exact:true}).click();
    const opening=await download('Save reusable opening');
    const savedTitle=JSON.parse(await fs.readFile(await opening.path()));
    assert.equal(savedTitle.sequenceRole.role,'opening');
    assert.equal(savedTitle.titles[0].detail,'Episode 1');
    if(out)await opening.saveAs(join(out,'Harbour-Opening.ltkstudio'));
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),click('Open')]);
    await chooser.setFiles({name:'Harbour-Episode-1.ltkstudio',mimeType:'application/json',buffer:prefix});
    await page.getByText('Project opened',{exact:true}).waitFor();
    if(process.env.LTK_STARTER_RENDER)renders.push(await render('Harbour-Episode-1.mp4',30,'Harbour-Sessions-Episode-1-Cut.mp4'));
    await go();await gallery();await create('Harbour Light','Harbour Sessions',2);
    assert.equal(await page.getByText('Recap unavailable until you have an authorized, reviewed episode-one source.',{exact:true}).count(),1);
    await screenshot('07-Episode-Two-Recap-State');
    const next=JSON.parse(await save('Harbour-Episode-2.ltkstudio','Harbour-Sessions-Episode-2.ltkstudio'));
    assert.equal(next.productionStarter.recap,'awaiting-reviewed-source');
    assert.equal(original.productionStarter.recap,'not-required');
    assert.equal(original.titles[0].detail,'Episode 1');
    if(out)assert.deepEqual(await fs.readFile(join(out,'Harbour-Episode-1.ltkstudio')),prefix);

    await go();await gallery();await create('The Last Mile','The Ridge');
    assert.equal(await page.locator('.canvas-shot').count(),6);
    await save('The-Ridge-Film.ltkstudio','The-Ridge.ltkstudio');
    if(process.env.LTK_STARTER_RENDER)renders.push(await render('The-Ridge-Film.mp4',38));
    await go();await gallery();await create('Look Up','Look Up');
    assert.equal(await page.locator('.canvas-shot').count(),5);
    await save('Look-Up-Short.ltkstudio');
    if(process.env.LTK_STARTER_RENDER)renders.push(await render('Look-Up-Short.mp4',20));

    await go();await click('Music & Audio');
    await preview('Night Frequency','09-Audio-Session');
    await create('Night Frequency','Night Frequency',null,'Production cut');
    const score=JSON.parse(await save('Night-Frequency-Score.ltkstudio'));
    assert.equal(score.actors.length,0);
    assert.equal(score.music,true);
    assert.ok(score.scorePattern.bass.length);
    const wav=await download('Export score WAV');
    assert.equal((await fs.readFile(await wav.path())).subarray(0,4).toString(),'RIFF');
    if(out)await wav.saveAs(join(out,'Night-Frequency.wav'));

    await go();await click('Worlds & Environments');
    await preview('Lantern Workshop','10-Workshop-Preview');
    await create('Lantern Workshop','Lantern Workshop',null,'Places');
    const set=JSON.parse(await save('Lantern-Workshop-Set.ltkstudio'));
    assert.ok(set.measuredSet.props.length);
    assert.equal(set.shots.length,2);
    await go();await click('Commercials');
    await page.getByText('There’s no validated pack for this workflow yet. Choose another workflow or start with a blank project.',{exact:true}).waitFor();
    await click('Back to workflows');
    await click('Start from scratch');
    await page.getByLabel('Project name',{exact:true}).fill('Blank route');
    await click('Create blank project');
    await button('Add first scene').waitFor();
    assert.equal(await page.locator('.canvas-shot').count(),0);
    await screenshot('08-Explicit-Blank');
    assert.deepEqual(errors,[]);
    const results={platform:process.platform,browser:browser.version(),mandatorySeriesDecisions:decisions,
      observedAutomationCorrections:0,firstUsefulPreviewMs,previews,renders};
    if(out)await fs.writeFile(join(out,'A0-Test-Results.json'),JSON.stringify(results,null,2)+'\n');
    const video=page.video();await context.close();
    if(out&&video)await video.saveAs(join(out,'A0-Studio-Workflow.webm'));
    console.log(JSON.stringify(results));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
