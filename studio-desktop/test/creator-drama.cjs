/* Each asset and take is authored through the visible Studio workspace. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const {chromium}=require('playwright');

const screenplay=`Title: Last Signal

INT. WEATHER RELAY - NIGHT

The storm has knocked out the relay. VEY watches the monitor.

VEY
The channel went quiet.

TOMA
Then we keep the lamp on.

VEY
Nobody can see it from the ridge.

TOMA
I could. The night I walked home.

VEY
I thought you never made it past the gate.

TOMA
I stayed until the light came back.

VEY
Leave it for whoever's still out there.
`;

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
  const status=(message,timeout=25000)=>page.waitForFunction(message=>{
    const state=document.getElementById('status');
    if(state?.classList.contains('failure'))throw new Error(state.textContent);
    return state?.textContent===message;
  },message,{timeout});
  const change=async(name,value)=>{
    const field=label(name);
    await field.fill(String(value));
    if(await field.getAttribute('data-min')!==null)await field.press('Enter');
    else await field.blur();
  };
  const seek=at=>page.locator('#scrub').evaluate((slider,frame)=>{
    slider.value=frame;slider.dispatchEvent(new Event('input',{bubbles:true}));
  },at);
  const save=async(name,trigger,timeout=25000)=>{
    const [download]=await Promise.all([page.waitForEvent('download',{timeout}),trigger()]);
    if(output)await download.saveAs(join(output,name));
    return fs.readFile(await download.path());
  };
  const open=(name,bytes)=>page.locator('#project-file').setInputFiles({
    name,mimeType:'application/json',buffer:bytes
  });
  const creator=async(name)=>{
    await button('Create').click();
    await button(name).click();
  };
  try{
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18787/');
    await status('Local workspace ready');
    await page.locator('[data-creator-objective=animation]').click();
    await label('Creative intention').fill('Two relay workers decide whether to keep the light on during a storm.');
    await button('Create and dress the cast').click();

    const characters=[
      {name:'Vey',shell:'#86a69e',coat:'#52677a',design:'rounded',accessory:'receiver'},
      {name:'Toma',shell:'#c39a64',coat:'#885741',design:'angular',accessory:'utility'}
    ];
    for(const person of characters){
      await button('Fabricate an original character').click();
      await label('Fabricated character name').fill(person.name);
      await label('Shell color').fill(person.shell);
      await label('Jacket color').fill(person.coat);
      await label('Shell profile').selectOption(person.design);
      await label('Accessory').selectOption(person.accessory);
      await button('Build character').click();
      await status(person.name+' added to the cast');
    }
    await label('Stock voice').selectOption('deep');
    await creator('Build the environment');
    await change('Seed',293);
    await button('Generate editable set').click();
    await status('Editable set generated');
    await change('Set name','Storm relay 03');
    await label('Wall color').fill('#40525d');
    await label('Floor color').fill('#3e4447');
    await button('Add sign').click();
    await change('Prop name','Relay status sign');
    await change('Sign text','RELAY 03');
    await label('Sign recipe').selectOption('neon');
    await page.locator('[data-tab="Light"]').click();
    await label('Enable practical light').check();
    await change('Practical X (%)',51);
    await change('Practical Y (%)',28);
    await change('Practical level (%)',42);
    await change('Practical radius (%)',29);
    await creator('Write the scene');
    await label('Fountain screenplay').fill(screenplay);
    await creator('Manual editing');
    await page.locator('[data-tab="Nevaeh"]').click();
    await change('Production duration (seconds)',32);
    await button('Draft production from screenplay').click();
    await status('Production draft ready for review');
    await button('Apply draft').click();
    await status('Nevaeh draft applied to the scene');
    await button('Generate aligned dialogue with system voices').click();
    await status('Production dialogue aligned',150000);
    await page.locator('[data-mode=stage]').click();
    await page.locator('[data-tab="Camera"]').click();
    const cameraChoices=await label('Shot').locator('option').evaluateAll(items=>items.map(item=>[item.value,item.textContent]));
    for(const [id,name] of cameraChoices){
      if(name==='Establishing wide'||name==='Close-up'){
        await label('Shot').selectOption(id);
        await change('Frame Y (%)',name==='Establishing wide'?7:-9);
      }
    }
    await page.locator('[data-mode=cast]').click();
    await page.locator('[data-tab=Artwork]').click();
    await label('Actor').selectOption({label:'Toma'});
    await label('Artwork layer').selectOption('forearm_L');
    await seek(99);
    await change('Limb rotation (°)',0);
    await button('Key limb at playhead').click();
    await seek(168);
    await change('Limb rotation (°)',-22);
    await button('Key limb at playhead').click();
    await seek(239);
    await change('Limb rotation (°)',0);
    await button('Key limb at playhead').click();

    const source=await save('Last-Signal.ltkstudio',()=>button('Save project').click());
    const scene=JSON.parse(source);
    assert.equal(scene.duration,32);
    assert.deepEqual(scene.actors.map(actor=>actor.name),['Vey','Toma']);
    assert.ok(scene.actors.every(actor=>Object.keys(actor.layers).length===15));
    assert.equal(scene.actors.find(actor=>actor.name==='Toma').layers.forearm_L.joint.keys.length,3);
    assert.equal(scene.measuredSet.name,'Storm relay 03');
    assert.ok(scene.measuredSet.props.some(prop=>prop.lettering==='RELAY 03'));
    assert.ok(scene.shots.every(shot=>shot.lighting?.practical?.intensity===42));
    assert.equal(scene.lines.length,7);
    assert.ok(scene.lines.every(line=>line.takes.some(take=>take.alignment==='rhubarb'&&take.cues.length)));
    await open('Last-Signal.ltkstudio',source);
    await status('Project opened');
    await creator('Assemble the edit');
    await button('Add current scene').click();
    await change('Sequence name','Last Signal');
    const cut=await save('Last-Signal.ltkcut',()=>button('Save project').click());
    await open('Last-Signal.ltkcut',cut);
    await status('Sequence opened');
    if(output){
      await fs.writeFile(join(output,'Last-Signal.fountain'),screenplay);
      await save('Last-Signal.mp4',()=>button('Export MP4').click(),240000);
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',
        join(output,'Last-Signal.mp4')],{encoding:'utf8'}));
      assert.equal(Number(probe.format.duration),32);
      assert.equal(probe.streams.find(stream=>stream.codec_type==='video').nb_frames,'768');
      assert.equal(probe.streams.find(stream=>stream.codec_type==='audio').codec_name,'aac');
      await fs.writeFile(join(output,'Last-Signal-Probe.json'),JSON.stringify(probe,null,2)+'\n');
    }
    assert.deepEqual(errors,[]);
    console.log('Original screenplay, fabricated layered cast, editable set, articulated limb keys, real Rhubarb takes and saved cut passed.');
  }finally{
    const recording=page.video();
    await context.close();
    if(recording)await recording.saveAs(join(output,'Last-Signal-Workflow.webm'));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
