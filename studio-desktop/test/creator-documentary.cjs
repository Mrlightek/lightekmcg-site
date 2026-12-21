/* Original observational film created with the public Studio controls. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const output=process.env.LTK_TEST_OUTPUT;
  if(output)await fs.mkdir(output,{recursive:true});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1365,height:900},
    ...(output&&process.env.LTK_RECORD_WORKFLOW?{recordVideo:{dir:output,size:{width:1365,height:900}}}:{})});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const label=name=>page.getByLabel(name,{exact:true});
  const status=message=>page.waitForFunction(message=>{
    const state=document.getElementById('status');
    if(state?.classList.contains('failure'))throw new Error(state.textContent);
    return state?.textContent===message;
  },message,{timeout:30000});
  const enter=async(name,value)=>{
    const field=label(name);
    await field.fill(String(value));
    if(await field.getAttribute('data-min')!==null)await field.press('Enter');
    else await field.blur();
  };
  const color=(key,value)=>page.locator('[data-field="'+key+'"]').fill(value);
  const seek=at=>page.locator('#scrub').evaluate((slider,frame)=>{
    slider.value=frame;slider.dispatchEvent(new Event('input',{bubbles:true}));
  },at);
  const creator=async(name)=>{
    await button('Create').click();
    await button(name).click();
  };
  const save=async(name,trigger,timeout=25000)=>{
    const [download]=await Promise.all([page.waitForEvent('download',{timeout}),trigger()]);
    if(output)await download.saveAs(join(output,name));
    return fs.readFile(await download.path());
  };
  const open=(name,bytes)=>page.locator('#project-file').setInputFiles({
    name,mimeType:'application/json',buffer:bytes
  });
  try{
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18786/');
    await status('Local workspace ready');
    await page.locator('[data-creator-objective=documentary]').click();
    await label('Creative intention').fill('An original observation of one falling object and the change in its shadow.');
    await button('Manual editing').click();
    await enter('Project title','Before Contact');
    await enter('Scene name','The observation');
    await enter('Scene length (seconds)',30);
    await page.locator('[data-tab="3D"]').click();
    await button('Activate 3D stage').click();
    await label('Floor guides').uncheck();
    await label('Cast shadows').check();
    await color('3d-stage-floor','#313843');
    await color('3d-stage-sky','#1e293c');
    await enter('Key light (%)',93);
    await button('Add sphere').click();
    await enter('Object name','Ceramic test sphere');
    await enter('Object height (m)',.75);
    await enter('Object width (m)',.75);
    await enter('Object depth (m)',.75);
    await enter('Object elevation (m)',2.4);
    await color('3d-object-color','#c9764c');
    await enter('Roughness',.38);
    await seek(11*24);
    await button('Drop at playhead').click();
    await enter('Drop gravity (m/s²)',.32);
    await page.locator('[data-tab="Camera"]').click();
    await enter('Shot name','Observation wide');
    await enter('Camera distance (m)',7);
    await enter('Aim height (m)',1.55);
    await enter('Focal length (mm)',39);
    await label('Camera move').selectOption('push');
    await enter('Move amount (%)',5);
    await seek(11*24);
    await button('Add cut at playhead').click();
    await enter('Shot name','Fall and shadow');
    await enter('Camera azimuth (°)',-37);
    await enter('Camera elevation (°)',18);
    await label('Camera move').selectOption('locked');
    await seek(19*24);
    await button('Add cut at playhead').click();
    await enter('Shot name','Contact detail');
    await enter('Camera distance (m)',2.9);
    await enter('Aim height (m)',.42);
    await enter('Focal length (mm)',65);
    await label('Camera move').selectOption('left');
    await enter('Move amount (%)',9);

    await creator('Add titles');
    await seek(10);
    await button('Add lower third at playhead').click();
    await enter('Headline','Before Contact');
    await enter('Second line','A Studio motion observation');
    await enter('Title duration (seconds)',5);
    await seek(20*24);
    await button('Add lower third at playhead').click();
    await enter('Headline','Ground contact');
    await enter('Second line','Illustrative simulation · slowed for observation');
    await enter('Title duration (seconds)',5);

    await creator('Record and align dialogue');
    const paragraphs=[
      [1,'Watch the shaded side of the ceramic sphere first. The wide shot keeps the ball and its shadow in the same frame. In this Studio simulation, we slow the fall so we can follow the space between the two.'],
      [12.5,'Now watch the floor. The shape of the shadow changes as the ball gets closer. A lower viewpoint keeps the last part of its motion in view.'],
      [21,'The ball has reached the surface. We begin with a wide view and finish with a close view so the contact stays easy to see.']
    ];
    for(const [start,words] of paragraphs){
      await seek(Math.round(start*24));
      await button('Add narration at playhead').click();
      await enter('Script',words);
      await button('Generate take').click();
      await status('Take ready · save project to keep it');
    }
    const scene=await save('Before-Contact.ltkstudio',()=>button('Save project').click());
    const project=JSON.parse(scene);
    assert.equal(project.duration,30);
    assert.equal(project.stage3d.floorGrid,false);
    assert.equal(project.stage3d.objects[0].drop.start,11);
    assert.deepEqual(project.shots.map(shot=>shot.start),[0,11,19]);
    assert.equal(project.actors.length,1);
    assert.equal(project.actors[0].voiceOnly,true);
    assert.equal(project.actors[0].art,undefined);
    assert.ok(project.lines.every(({takes})=>takes.length===1&&takes[0].cues.length===0));
    assert.ok(project.lines.every((line,i)=>line.start+line.takes[0].duration<=(project.lines[i+1]?.start??30)));
    await open('Before-Contact.ltkstudio',scene);
    await status('Project opened');
    await creator('Assemble the edit');
    await button('Add current scene').click();
    await enter('Sequence name','Before Contact');
    const cut=await save('Before-Contact.ltkcut',()=>button('Save project').click());
    await open('Before-Contact.ltkcut',cut);
    await status('Sequence opened');
    if(output){
      await save('Before-Contact.mp4',()=>button('Export MP4').click(),220000);
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',
        join(output,'Before-Contact.mp4')],{encoding:'utf8'}));
      assert.equal(Number(probe.format.duration),30);
      assert.equal(probe.streams.find(stream=>stream.codec_type==='video').nb_frames,'720');
      assert.equal(probe.streams.find(stream=>stream.codec_type==='audio').codec_name,'aac');
      await fs.writeFile(join(output,'Before-Contact-Probe.json'),JSON.stringify(probe,null,2)+'\n');
    }
    assert.deepEqual(errors,[]);
    console.log('Documentary objective, authored 3D observation, camera cuts, titles and narration with no visible actor passed.');
  }finally{
    const recording=page.video();
    await context.close();
    if(recording)await recording.saveAs(join(output,'Before-Contact-Workflow.webm'));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
