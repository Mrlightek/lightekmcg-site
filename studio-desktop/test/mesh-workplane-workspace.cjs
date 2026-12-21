// Run against Studio's local worker. LTK_TEST_OUTPUT saves the two construction studies.
const assert=require('node:assert/strict');
const {mkdir,readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1510,height:1080}});
  const output=process.env.LTK_TEST_OUTPUT, errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    if(output)await mkdir(output,{recursive:true});
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18769/');
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const panel=page.locator('#mesh-workspace'),canvas=panel.locator('canvas');
    const find=selector=>panel.locator(selector);
    const field=key=>find('[data-'+key+']');
    const graph=key=>find('[data-wp="'+key+'"]');
    const status=()=>field('mesh-status').textContent();
    const button=async key=>{await field('wp-'+key).click();assert.equal(await status(),'');};
    const command=async key=>{await find('[data-mesh="'+key+'"]').click();assert.equal(await status(),'');};
    const set=async(input,value)=>{await input.fill(String(value));await input.press('Tab');assert.equal(await status(),'');};
    const openGraph=()=>field('workplanes-panel').evaluate(node=>{node.open=true;});
    const pixels=()=>canvas.evaluate(c=>c.toDataURL());
    const capture=async name=>{if(output)await canvas.screenshot({path:join(output,name+'.png')});};
    const place=async(u,v)=>{await set(field('wp-u'),u);await set(field('wp-v'),v);await button('place');};
    await page.evaluate(()=>window.lightekNativeCommand('mesh-new'));
    await openGraph();
    await button('add');
    await graph('axes').selectOption('XZ');
    await field('wp-unit').selectOption('cm');
    await set(graph('spacing'),10);
    await set(graph('count'),2);
    await set(graph('interval'),40);
    await set(find('[data-wp-rotation="2"]'),20);
    await field('wp-tool').selectOption('edge');
    await button('face');
    await canvas.scrollIntoViewIfNeeded();
    const box=await canvas.boundingBox();
    await page.mouse.click(box.x+box.width*.5,box.y+box.height*.5);
    assert.match(await field('mesh-count').textContent(),/^1 vertices/);
    await field('wp-layer').selectOption('1');
    await place(20,10);
    assert.match(await field('mesh-count').textContent(),/^2 vertices · 1 edges/);
    assert.match(await field('wp-coordinate').textContent(),/Edge length 45.825757 cm/);
    await command('undo');await command('undo');
    assert.match(await field('mesh-count').textContent(),/^0 vertices · 0 edges/);
    await set(find('[data-wp-rotation="2"]'),0);

    await field('wp-tool').selectOption('contour');
    await field('contours').evaluate(node=>{node.open=true;});
    for(const layer of [0,1]){
      await field('wp-layer').selectOption(String(layer));
      for(const [u,v] of [[-60,-40],[60,-40],[60,40],[-60,40]])await place(u,v);
      await field('curve-closed').check();
      await field('tension').fill('0');
      await command('curve-smooth');
    }
    assert.match(await field('mesh-count').textContent(),/2 contours/);
    await field('wp-tool').selectOption('');
    await set(field('loft-samples'),16);
    await command('loft');
    assert.match(await field('mesh-count').textContent(),/^32 vertices · 48 edges · 18 faces/);
    await command('fit'); await field('view').selectOption('Orbit');
    await capture('01-dimensioned-loft');

    const blueprint=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=360;canvas.height=240;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#124263';ctx.fillRect(0,0,360,240);
      ctx.strokeStyle='#e1f6ff';ctx.lineWidth=3;ctx.strokeRect(30,30,300,180);
      ctx.strokeStyle='#90d8f5';ctx.setLineDash([7,5]);
      ctx.beginPath();ctx.moveTo(180,18);ctx.lineTo(180,222);ctx.moveTo(18,120);ctx.lineTo(342,120);ctx.stroke();
      return canvas.toDataURL().split(',')[1];
    });
    const before=await pixels();
    await field('wp-file').setInputFiles({name:'Construction reference.png',mimeType:'image/png',buffer:Buffer.from(blueprint,'base64')});
    await find('[data-wp-image-controls]').waitFor();
    await set(find('[data-wp-image="width"]'),95);
    await set(find('[data-wp-image="u"]'),78);
    await find('[data-wp-image="opacity"]').fill('.65');
    assert.notEqual(await pixels(),before);
    await capture('02-reference-overlay');
    await command('close');

    await page.evaluate(()=>window.lightekNativeCommand('head-new'));
    await openGraph();
    await button('add');
    await graph('axes').selectOption('XZ');
    await graph('target').selectOption('ring4');
    await field('wp-unit').selectOption('cm');
    await set(graph('count'),3);
    await set(graph('interval'),10);
    await field('view').selectOption('Orbit');
    await capture('03-head-attached');
    const old=await pixels();
    const height=find('[data-head-number][data-head-key="height"]');
    await set(height,1.78);
    assert.equal(await graph('target').inputValue(),'ring4');
    assert.notEqual(await pixels(),old);
    await command('fit');await capture('04-head-resized');
    await command('close');

    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const bytes=await readFile(await download.path()),doc=JSON.parse(bytes);
    const [solid,head]=doc.stage3d.objects.map(object=>object.topology);
    const extent=axis=>Math.max(...solid.points.map(p=>p[axis]))-Math.min(...solid.points.map(p=>p[axis]));
    [1.2,.4,.8].forEach((size,i)=>assert.ok(Math.abs(extent(i)-size)<1e-8));
    assert.equal(solid.workplanes.units,'cm');
    assert.equal(solid.workplanes.planes[0].interval,.4);
    assert.ok(Math.abs(solid.workplanes.planes[0].image.width-.95)<1e-8);
    assert.equal(solid.workplanes.planes[0].image.opacity,.65);
    assert.match(solid.workplanes.planes[0].image.src,/^data:image\/png;base64,/);
    assert.equal(head.head.height,1.78);
    assert.equal(head.workplanes.planes[0].target,'ring4');
    assert.equal(head.workplanes.planes[0].interval,.1);
    await page.locator('#project-file').setInputFiles({name:'Graph paper.ltkstudio',mimeType:'application/json',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    const [again]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    assert.deepEqual(JSON.parse(await readFile(await again.path())).stage3d.objects.map(o=>o.topology),[solid,head]);
    if(output){
      doc.title='3D Graph Paper Studies';
      doc.stage3d.objects[0].name='120 × 40 × 80 cm construction loft';
      doc.stage3d.objects[1].name='Head with upper-contour construction planes';
      await writeFile(join(output,'Lightek-3D-Graph-Paper.ltkstudio'),JSON.stringify(doc));
    }
    assert.deepEqual(errors,[]);
    console.log('Rotated mouse placement, cross-plane edge and contour loft, reference overlay, responsive Head guides, and reopening passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
