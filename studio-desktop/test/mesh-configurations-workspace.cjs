const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const output=process.env.LTK_TEST_OUTPUT;
  const project=JSON.parse(await readFile(process.env.LTK_MAPLE));
  const {editConstructionSurface}=await import('../web/mesh-trace-construction.mjs');
  const {meshEdit}=await import('../web/mesh-topology.mjs');
  const mesh=project.stage3d.objects[0].topology;
  const authored=editConstructionSurface(mesh,meshEdit(mesh,'move',[0],[0,0,.00003]));
  project.stage3d.objects[0].topology=authored;
  const artwork=topology=>{
    const {layers}=topology.workplanes.planes[0].sheets[0];
    return {image:layers[0].image.src,paths:layers.find(l=>l.kind==='outline').paths.filter(path=>!path.generated)};
  };
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1510,height:1080},acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const panel=page.locator('#mesh-workspace'),f=k=>panel.locator('[data-'+k+']');
    const canvas=panel.locator('canvas'),config=k=>f('config-'+k);
    const menu=name=>panel.locator('[data-config-preset="'+name+'"]');
    const cmd=key=>panel.locator('[data-mesh="'+key+'"]');
    const number=key=>panel.locator('[data-construction-number="'+key+'"]');
    const setting=key=>panel.locator('[data-auto-setting="'+key+'"]');
    const inspect=name=>page.waitForFunction(name=>document.querySelector('[data-config-status]').textContent==='Active: '+name,name);
    async function load(doc){
      await page.locator('#project-file').setInputFiles({name:'Maple.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    }
    async function open(){
      await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
      await layout();
    }
    async function layout(){
      for(const key of ['model-config','workplanes-panel','trace-automation','trace-construction'])
        await f(key).evaluate(el=>el.open=true);
      await f('construction-guides').uncheck();
      await f('wp-labels').uncheck();
      await f('view').selectOption('Orbit');
      await f('mode').selectOption('face');
      await cmd('fit').click();
    }
    async function save(){
      const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return JSON.parse(await readFile(await dl.path()));
    }
    const shot=async key=>{
      await cmd('fit').click();
      if(output)await canvas.screenshot({path:join(output,key+'.png')});
    };
    const choose=async name=>{
      await config('selected').selectOption(name);
      await config('apply').click();
      await inspect(name);
    };
    await load(project);await open();
    const counts={};
    for(const [name,samples] of [['Low',24],['Medium',48],['High',64]]){
      await menu(name).click();await inspect(name);
      assert.equal(await number('samples').inputValue(),String(samples));
      counts[name]=(await f('mesh-count').textContent()).match(/^\d+/)[0];
      await shot(name.toLowerCase());
    }
    const region='High vein region';
    await config('name').fill(region);await config('parent').selectOption('High');
    await config('save').click();await inspect(region);
    for(const [key,value] of [['focusX','73'],['focusY','34'],['focusSize','37']])await setting(key).fill(value);
    await panel.locator('[data-auto-trace="settings"]').click();
    await page.waitForFunction(()=>document.querySelector('[data-auto-result]').textContent==='Tracing settings applied.');
    assert.match(await f('construction-status').textContent(),/faces refined locally/);
    counts[region]=(await f('mesh-count').textContent()).match(/^\d+/)[0];
    assert.ok(Number(counts[region])>Number(counts.High));
    await shot('region');
    await choose('Low');
    assert.equal(await setting('focusSize').inputValue(),'0');
    await cmd('undo').click();await inspect(region);
    assert.equal(await setting('focusSize').inputValue(),'37');
    await cmd('redo').click();await inspect('Low');
    await choose(region);
    await cmd('close').click();
    const study=await save(),topology=study.stage3d.objects[0].topology;
    assert.deepEqual(artwork(topology),artwork(authored));
    assert.deepEqual(topology.construction.detail,authored.construction.detail);
    assert.equal(topology.configurations.entries.at(-1).parent,'High');
    assert.deepEqual(Object.keys(topology.configurations.entries.at(-1).values).sort(),
      ['sheet.1.0.focusSize','sheet.1.0.focusX','sheet.1.0.focusY']);
    study.title='Maple Leaf · Model Configurations';
    if(output)await writeFile(join(output,'Lightek-Maple-Configurations.ltkstudio'),JSON.stringify(study,null,2));

    await load(study);await open();await inspect(region);
    await choose('Medium');
    assert.equal(await number('samples').inputValue(),'48');
    await cmd('close').click();
    const beforeDuplicate=await save();
    await page.locator('[data-action="mesh-duplicate"]').click();
    await f('model-config').waitFor();
    await layout();await inspect('Medium');
    await choose('Low');await cmd('close').click();
    const copied=await save(),[original,duplicate]=copied.stage3d.objects;
    assert.notEqual(original.id,duplicate.id);
    assert.deepEqual(original.topology.configurations,beforeDuplicate.stage3d.objects[0].topology.configurations);
    assert.equal(original.topology.configurations.active,'Medium');
    assert.equal(duplicate.topology.configurations.active,'Low');
    assert.deepEqual(artwork(original.topology),artwork(duplicate.topology));
    assert.deepEqual(errors,[]);
    console.log('Same maple switched through '+JSON.stringify(counts)+' vertices. Reopen, inherited region, undo/redo and independent duplicate passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
