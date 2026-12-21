const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const source=await readFile(process.env.LTK_NOSE_STUDY),original=JSON.parse(source);
  const output=process.env.LTK_TEST_OUTPUT;
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1510,height:1080},acceptDownloads:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  try{
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const load=async buffer=>{
      await page.locator('#project-file').setInputFiles({name:'Nose.ltkstudio',mimeType:'application/json',buffer});
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    };
    const save=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return readFile(await download.path());
    };
    const edit=()=>page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    const panel=page.locator('#mesh-workspace'),canvas=panel.locator('canvas');
    const field=name=>panel.locator('[data-'+name+']');
    const action=name=>panel.locator('[data-mesh="'+name+'"]').click();
    const number=key=>panel.locator('[data-nose-number][data-nose-key="'+key+'"]');
    const capture=async name=>{if(output)await canvas.screenshot({path:join(output,name+'.png')});};
    await load(source);
    await edit();
    await field('nose-panel').waitFor();
    assert.equal(Number(await number('nostrilAngle').inputValue()),44);
    await action('nose-fit-tracing');
    assert.match(await field('mesh-status').textContent(),/measured from/);

    await panel.locator('[data-nose-flag="asymmetry"]').check();
    await number('leftAngle').fill('50');
    await number('leftAngle').press('Tab');
    assert.equal(Number(await number('leftAngle').inputValue()),50);
    assert.equal(Number(await number('rightAngle').inputValue()),44);
    await action('undo');
    assert.equal(Number(await number('leftAngle').inputValue()),44);
    await panel.locator('[data-nose-flag="asymmetry"]').uncheck();

    // Preserve the study's named presets and apply the refreshed side-sheet
    // measurements to each on the same original object.
    await field('model-config').evaluate(input=>{input.open=true;});
    for(const name of ['Low','Medium','High','Localized nostril detail']){
      await field('config-selected').selectOption(name);
      await field('config-apply').click();
      await page.waitForFunction(value=>document.querySelector('[data-config-status]').textContent.includes(value),name);
      await action('nose-fit-tracing');
      assert.match(await field('mesh-status').textContent(),/measured from/);
      if(name==='Low')assert.ok(Number((await field('mesh-count').textContent()).split(' ')[0])<1200);
    }
    await field('workplanes-panel').evaluate(input=>{input.open=true;});
    await field('view').selectOption('Orbit');
    await field('mode').selectOption('curve');
    await field('shading').selectOption('Wireframe');
    assert.match(await field('mesh-count').textContent(),/12 contours/);
    await capture('references-wire');
    await field('mode').selectOption('face');
    await field('shading').selectOption('Matte');
    for(const [view,name] of [['Front','front'],['Left','left'],['Side','right'],['Orbit','three-quarter'],['Underside','underside']]){
      await field('view').selectOption(view);
      await action('fit');
      const pixels=await canvas.evaluate(surface=>{
        const {width,height}=surface;
        const data=surface.getContext('2d').getImageData(width*.3,height*.23,width*.4,height*.55).data;
        let lights=0;
        for(let i=0;i<data.length;i+=4)if(data[i]>80&&data[i]===data[i+2])lights++;
        return lights;
      });
      assert.ok(pixels>1500,view+' matte must visibly contain the nose');
      await capture(name);
    }
    await field('shading').selectOption('Wireframe');
    await capture('underside-wire');
    await action('close');
    const saved=await save(),document=JSON.parse(saved);
    const object=document.stage3d.objects[0],initial=original.stage3d.objects[0];
    assert.equal(object.id,initial.id);
    assert.deepEqual(object.topology.workplanes,initial.topology.workplanes);
    assert.equal(object.topology.curves.length,12);
    assert.equal(object.topology.noseInlets.length,2);
    assert.equal(object.topology.nose.asymmetry,false);
    assert.equal(object.topology.configurations.active,'Localized nostril detail');
    await load(saved);
    await edit();
    await field('nose-panel').waitFor();
    assert.equal(Number(await number('nostrilAngle').inputValue()),44);
    assert.match(await field('mesh-count').textContent(),new RegExp('^'+object.topology.points.length+' vertices'));
    if(output)await writeFile(join(output,'Lightek-Nose-Refinement.ltkstudio'),saved);
    assert.deepEqual(errors,[]);
    console.log('Existing object and sheets, independent edits, all presets, five matte views, wireframe and reopening passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
