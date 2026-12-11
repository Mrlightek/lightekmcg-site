// Run against the standalone worker. LTK_LEAF_REFERENCE selects the linked leaf construction project.
const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const fixture=JSON.parse(await readFile(process.env.LTK_LEAF_REFERENCE));
  const original=fixture.stage3d.objects[0].topology;
  const output=process.env.LTK_TEST_OUTPUT;
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1510,height:1080}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    const root=page.locator('#mesh-workspace'),f=key=>root.locator('[data-'+key+']'),canvas=root.locator('canvas');
    const button=key=>root.locator('[data-build-trace="'+key+'"]');
    const field=key=>root.locator('[data-surface-field="'+key+'"]');
    const capture=async name=>output?canvas.screenshot({path:join(output,name+'.png')}):null;
    const command=async key=>root.locator('[data-mesh="'+key+'"]').click();
    const load=async doc=>{
      await page.locator('#project-file').setInputFiles({
        name:'Leaf Surface.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))
      });
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    };
    const edit=async()=>{
      await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
      for(const key of ['workplanes-panel','trace-automation','trace-construction'])
        await f(key).evaluate(details=>{details.open=true;});
    };
    const save=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return JSON.parse(await readFile(await download.path()));
    };
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    await load(fixture);await edit();
    await button('profiles').click();
    await f('construction-guides').uncheck();
    await f('wp-labels').uncheck();
    await f('mode').selectOption('face');
    await f('trace-layer').selectOption('reference');
    await f('trace-visible').check();
    await f('trace-opacity').fill('1');
    await f('wp-face').click();
    await capture('01-leaf-reference');
    await f('trace-visible').uncheck();
    await f('trace-backlight').uncheck();
    await button('finish').click();
    await command('fit');
    await capture('02-leaf-clay');

    await root.locator('[data-auto-trace="pigment"]').click();
    await page.waitForFunction(()=>/RGB values assigned/.test(document.querySelector('[data-auto-result]').textContent));
    await field('appearance').selectOption('smooth');
    await field('light').selectOption('reference');
    await capture('03-leaf-color');
    await f('view').selectOption('Orbit');
    const rect=await canvas.boundingBox();
    await page.mouse.move(rect.x+550,rect.y+300);
    await page.mouse.down({button:'right'});
    await page.mouse.move(rect.x+467,rect.y+332,{steps:6});
    await page.mouse.up({button:'right'});
    await field('light').selectOption('studio');
    await capture('04-leaf-rotated');
    await field('appearance').selectOption('values');
    await capture('05-leaf-values');
    await field('appearance').selectOption('points');
    await capture('06-leaf-points');
    await field('appearance').selectOption('smooth');
    await field('light').selectOption('reference');
    await command('close');
    const study=await save();
    const painted=study.stage3d.objects[0].topology;
    assert.deepEqual(painted.points,original.points);
    assert.deepEqual(painted.faces,original.faces);
    assert.deepEqual(painted.curves,original.curves);
    const sheet=painted.workplanes.planes[0].sheets[0];
    const ink=kind=>sheet.layers.find(l=>l.kind===kind);
    assert.equal(ink('pigment').dots.length,279);
    assert.deepEqual(ink('pigment').dots.map(d=>d.p),ink('stipple').dots.map(d=>d.p));
    assert.equal(ink('reference').image.src,original.workplanes.planes[0].sheets[0].layers[0].image.src);
    const checks=await page.evaluate(async ({stage,shot})=>{
      const {nativeMeshFrame}=await import('/metal-mesh.mjs');
      const {renderStage3D}=await import('/stage3d-render.mjs');
      const {bakeTraceSurface,traceSurfaceMapping}=await import('/mesh-trace-surface.mjs');
      const object=stage.objects[0],mesh=object.topology,mapping=traceSurfaceMapping(mesh);
      const {width,bytes}=bakeTraceSurface(mapping);
      const source=new Image();
      source.src=mapping.sheet.layers.find(layer=>layer.kind==='reference').image.src;
      await source.decode();
      const canvas=document.createElement('canvas');
      canvas.width=source.width;canvas.height=source.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(source,0,0);
      const reference=mapping.sheet.layers.find(layer=>layer.kind==='reference').image;
      const green=(u,v)=>{
        const [bx,by]=mapping.bounds;
        const s=bx.mid+(u-.5)*bx.size,t=by.mid+(.5-v)*by.size;
        const x=Math.floor((.5+(s-reference.u)/reference.width)*canvas.width);
        const y=Math.floor((.5-(t-reference.v)*reference.aspect/reference.width)*canvas.height);
        return [ctx.getImageData(x,y,1,1).data[1],bytes[(Math.floor(v*width)*width+Math.floor(u*width))*4+1]];
      };
      const bands=[[.25,.50],[.40,.50],[.56,.50],[.78,.50]].map(([u,v])=>green(u,v));
      const view={shot:{...shot,focal:35},scale:1,progress:0,time:0};
      const frame=nativeMeshFrame(stage,view),draw=frame.draws.at(-1);
      const stageCanvas=renderStage3D({...stage,floor:'#444444',sky:'#222222'},view,320,180);
      const proof=document.createElement('canvas');
      proof.width=320;proof.height=180;
      const proofContext=proof.getContext('2d');
      proofContext.drawImage(stageCanvas,0,0);
      const rgba=proofContext.getImageData(0,0,320,180).data;
      let greenPixels=0;
      for(let i=0;i<rgba.length;i+=4)if(rgba[i+1]>rgba[i]+15&&rgba[i]>rgba[i+2]+10)greenPixels++;
      return {bands,texture:!!frame.textures[draw.maps[0]],unlit:draw.values[16],greenPixels};
    },{stage:study.stage3d,shot:study.shots[0]});
    console.log(checks);
    for(const i of [0,1])assert.ok(checks.bands[1][i]>checks.bands[0][i]&&checks.bands[2][i]>checks.bands[3][i]);
    assert.ok(checks.texture&&checks.greenPixels>50);
    assert.equal(checks.unlit,2);

    await load(study);await edit();
    assert.equal(await field('appearance').inputValue(),'smooth');
    assert.equal(await field('light').inputValue(),'reference');
    const width=root.locator('[data-construction-number="width"]');
    await width.fill('1.02');await width.press('Tab');
    assert.equal(await width.inputValue(),'1.02');
    assert.equal(await field('appearance').inputValue(),'smooth');
    await command('close');
    const resized=await save();
    assert.notDeepEqual(resized.stage3d.objects[0].topology.points,painted.points);
    assert.deepEqual(resized.stage3d.objects[0].topology.workplanes,painted.workplanes);
    if(output)await writeFile(join(output,'Lightek-Leaf-Surface.ltkstudio'),JSON.stringify(study,null,2));
    assert.deepEqual(errors,[]);
    console.log('Leaf previews, source-color bands, Stage texture packet, and save/reopen passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
