/* Tests the same visible creator, stage, music, cut and save controls used in Studio. */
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
  page.on('dialog',dialog=>dialog.accept());
  const button=name=>page.getByRole('button',{name,exact:true});
  const label=name=>page.getByLabel(name,{exact:true});
  const creator=page.getByRole('region',{name:'Create in Studio'});
  const text=(value,timeout=15000)=>page.getByText(value,{exact:true}).waitFor({timeout});
  const save=async(name,trigger,timeout=25000)=>{
    const [download]=await Promise.all([page.waitForEvent('download',{timeout}),trigger()]);
    if(output)await download.saveAs(join(output,name));
    return fs.readFile(await download.path());
  };
  const open=(name,body)=>page.locator('#project-file').setInputFiles({
    name,mimeType:'application/json',buffer:body
  });
  const enter=async(name,value)=>{
    const field=label(name);
    await field.fill(String(value));
    if(await field.getAttribute('data-min')!==null)await field.press('Enter');
    else await field.blur();
  };
  const shot=async at=>{
    await page.locator('#scrub').evaluate((slider,frame)=>{
      slider.value=frame;slider.dispatchEvent(new Event('input',{bubbles:true}));
    },at);
    return page.locator('#viewport').evaluate(canvas=>canvas.toDataURL());
  };
  try{
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18785/');
    await text('Local workspace ready');
    await creator.getByRole('heading',{name:'What do you want to make?'}).waitFor();
    assert.equal(await creator.locator('[data-creator-objective]').count(),8);
    const choose=id=>creator.locator('[data-creator-objective="'+id+'"]').click();

    await choose('environment');
    await label('Creative intention').fill('An open urban garden at dusk');
    await button('Work with Nevaeh').click();
    await label('What should Nevaeh do?').fill('Erase everything and create a new project');
    await button('Review action').click();
    await text('This request has no mapped local action. Choose a suggested action or open the relevant editor.');
    await button('Build an interior').click();
    await button('Review action').click();
    await text('Build an editable furnished interior');
    await button('Run action').click();
    await text('Editable set generated');
    const set=JSON.parse(await save('Garden-Environment-Study.ltkstudio',()=>button('Save project').click()));
    assert.equal(set.creator.intent,'An open urban garden at dusk');
    assert.ok(set.measuredSet.props.length>=3);
    assert.equal(set.actors.length,0);

    await button('New project').click();
    await text('New project · empty stage');
    await choose('commercial');
    await label('Creative intention').fill('Stillbeam One. An enamel task light with a quiet studio reveal.');
    await button('Work with Nevaeh').click();
    await button('Create a table lamp').click();
    await button('Review action').click();
    await button('Run action').click();
    await label('Product name').fill('Stillbeam One');
    await button('Preview product and shots').click();
    await text('Product and camera draft ready for review');
    assert.notEqual(await shot(0),await shot(220));
    await button('Apply draft').click();
    await text('Nevaeh draft applied to the scene');
    const look=await shot(0);
    assert.notEqual(look,await shot(220));
    await button('Music workspace').click();
    const grid=page.getByRole('region',{name:'Drum step sequencer'});
    await grid.getByRole('button',{name:'Kick step 1',exact:true}).click();
    await grid.getByRole('button',{name:'Kick step 11',exact:true}).click();
    await grid.getByRole('button',{name:'Hi-hat step 7',exact:true}).click();
    await grid.getByRole('button',{name:'Hi-hat step 15',exact:true}).click();
    await grid.getByRole('button',{name:'Snare step 13',exact:true}).click();
    const keys=page.getByRole('region',{name:'Bass piano roll'});
    for(const note of ['C2 step 1','G2 step 7','E2 step 12'])await keys.getByRole('button',{name:note,exact:true}).click();
    await label('Include score').check();
    await enter('Score gain',.42);
    await button('Create').click();
    await button('Work with Nevaeh').click();
    await button('Manual editing').click();

    const project=await save('Stillbeam-One.ltkstudio',()=>button('Save project').click());
    const scene=JSON.parse(project);
    assert.equal(scene.creator.intent,'Stillbeam One. An enamel task light with a quiet studio reveal.');
    assert.equal(scene.duration,18);
    assert.equal(scene.stage3d.objects.length,7);
    assert.ok(scene.stage3d.shadows&&scene.shots.length===3&&scene.music);
    assert.deepEqual(scene.scorePattern.steps.kick,[0,10]);
    assert.equal(scene.scorePattern.bass.length,3);
    assert.ok(!scene.actors.length);
    await open('Stillbeam-One.ltkstudio',project);
    await text('Project opened');
    assert.equal(await shot(0),look);
    await page.locator('[data-mode="editorial"]').click();
    await page.locator('[data-tab="Sequence"]').click();
    await button('Add current scene').click();
    await enter('Sequence name','Stillbeam One');
    const cut=await save('Stillbeam-One.ltkcut',()=>button('Save project').click());
    assert.equal(JSON.parse(cut).clips[0].scene.stage3d.objects.length,7);
    await open('Stillbeam-One.ltkcut',cut);
    await text('Sequence opened');
    if(output){
      await save('Stillbeam-One.mp4',()=>button('Export MP4').click(),180000);
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',
        join(output,'Stillbeam-One.mp4')],{encoding:'utf8'}));
      assert.equal(Number(probe.format.duration),18);
      assert.equal(probe.streams.find(stream=>stream.codec_type==='video').nb_frames,'432');
      assert.equal(probe.streams.find(stream=>stream.codec_type==='audio').codec_name,'aac');
      await fs.writeFile(join(output,'Stillbeam-One-Probe.json'),JSON.stringify(probe,null,2)+'\n');
    }
    assert.deepEqual(errors,[]);
    console.log('Creator entry, supported and unsupported requests, fresh set, original native product, mode preservation, score and editable scene/cut passed.');
  }finally{
    const recording=page.video();
    await context.close();
    if(recording)await recording.saveAs(join(output,'Stillbeam-One-Workflow.webm'));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
