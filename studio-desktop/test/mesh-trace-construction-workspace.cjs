// Set LTK_LEAF_REFERENCE to the saved manual tracing study or trace comparison project.
const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const output=process.env.LTK_TEST_OUTPUT;
  const doc=JSON.parse(await readFile(process.env.LTK_LEAF_REFERENCE));
  const object=doc.stage3d.objects.find(item=>item.name==='Automated leaf study')??doc.stage3d.objects[0];
  doc.stage3d.objects=[object];
  object.name='Leaf · Linked Trace Construction';
  const original=object.topology.workplanes.planes[0].sheets[0].layers.find(l=>l.kind==='reference').image.src;
  const plane=object.topology.workplanes.planes[0];
  const sheet=plane.sheets[0];
  plane.count=1;
  plane.sheets={0:{...sheet,layers:sheet.layers.map(l=>l.kind==='reference'?{...l,visible:true}:
    {...l,locked:false,visible:l.kind==='outline',dots:[],...(l.kind==='outline'?{paths:[]}:null)})}};
  object.topology={points:[],edges:[],faces:[],workplanes:object.topology.workplanes};
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1510,height:1080}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18798/');
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const panel=page.locator('#mesh-workspace'),canvas=panel.locator('canvas');
    const f=key=>panel.locator('[data-'+key+']');
    const action=key=>panel.locator('[data-build-trace="'+key+'"]').click();
    const command=key=>panel.locator('[data-mesh="'+key+'"]').click();
    const status=()=>f('construction-status').textContent();
    const capture=name=>output?canvas.screenshot({path:join(output,name+'.png')}):null;
    const load=async data=>{
      await page.locator('#project-file').setInputFiles({
        name:'Leaf Reference.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
      });
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    };
    const edit=async()=>{
      await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
      await f('workplanes-panel').evaluate(node=>{node.open=true;});
      await f('trace-construction').evaluate(node=>{node.open=true;});
    };
    const save=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return JSON.parse(await readFile(await download.path()));
    };
    const params=key=>panel.locator('[data-construction-number="'+key+'"]');
    const set=async (key,value)=>{await params(key).fill(value);await params(key).press('Tab');};
    await load(doc);
    await edit();
    await f('wp-labels').uncheck();
    await f('wp-face').click();
    await capture('01-leaf-reference');
    await action('trace');
    await page.waitForFunction(()=>document.querySelector('[data-construction-status]').textContent.includes('Closed native surface'));
    await action('profiles');
    assert.match(await status(),/Four linked construction contours/);
    await f('trace-layer').selectOption('reference');
    await f('trace-visible').uncheck();
    await f('construction-guides').uncheck();
    await f('wp-face').click();
    await capture('02-leaf-trace');
    await f('trace-layer').selectOption('outline');
    await f('trace-visible').uncheck();
    await f('construction-guides').check();
    await f('view').selectOption('Orbit');
    await set('depth','.32');
    await command('fit');
    await capture('03-leaf-contours');
    await action('loft');
    assert.match(await status(),/Closed native loft/);
    await f('shading').selectOption('Wireframe');
    await capture('04-leaf-loft');
    await set('depth','.12');
    await f('construction-guides').uncheck();
    await action('finish');
    assert.match(await status(),/Closed native surface/);
    await f('shading').selectOption('Solid');
    await command('fit');
    await capture('05-leaf-finished');
    await set('width','1.15');
    assert.equal(await params('width').inputValue(),'1.15');
    await set('depth','.018');
    assert.match(await status(),/Depth must exceed thickness/);
    assert.equal(await params('depth').inputValue(),'0.12');
    await command('undo');
    assert.equal(await params('width').inputValue(),'0.85');
    await command('redo');
    assert.equal(await params('width').inputValue(),'1.15');
    await set('depth','.21');
    await command('fit');
    await capture('06-leaf-responsive');
    await command('close');

    const result=await save();
    const mesh=result.stage3d.objects[0].topology;
    const layers=mesh.workplanes.planes[0].sheets[0].layers;
    assert.equal(layers.find(l=>l.kind==='reference').image.src,original);
    assert.ok(layers.find(l=>l.kind==='outline').paths.some(p=>p.closed&&p.feature==='boundary'));
    assert.ok(layers.find(l=>l.kind==='stipple').dots.length>100);
    assert.equal(layers.find(l=>l.kind==='pigment').dots.length,0);
    assert.equal(mesh.curves.filter(c=>c.constructionProfile!==undefined).length,4);
    assert.deepEqual(mesh.construction.params,{width:1.15,height:1.16,depth:.21,thickness:.025,curvature:.55,samples:32,subdivisions:1,smoothing:.28});
    assert.equal(mesh.points.length,506);
    assert.equal(mesh.faces.length,1008);
    const comparisonOutput=structuredClone(result);
    await load(result);await edit();
    assert.equal(await params('width').inputValue(),'1.15');
    assert.match(await status(),/Closed native surface/);
    await f('wp-face').click();
    await f('trace-layer').selectOption('outline');
    await f('trace-visible').check();
    await f('trace-tool').selectOption('select');
    const boundary=layers.find(l=>l.kind==='outline').paths.find(p=>p.closed&&p.feature==='boundary');
    const [u,v]=boundary.knots.reduce((a,b)=>a.p[1]>b.p[1]?a:b).p;
    const zoom=420/Math.hypot(1.15,1.16,.21);
    const rect=await canvas.boundingBox();
    await canvas.click({position:{x:(500+u*zoom)*rect.width/1000,y:(300-v*zoom)*rect.height/600}});
    assert.equal(await f('trace-apply').isEnabled(),true);
    const selectedU=Number(await f('trace-u').inputValue());
    await f('trace-u').fill(String(selectedU+.012));
    await f('trace-apply').click();
    assert.equal(await f('mesh-status').textContent(),'');
    await command('close');
    const revised=await save();
    assert.notDeepEqual(revised.stage3d.objects[0].topology.points,mesh.points);
    assert.equal(revised.stage3d.objects[0].topology.points.length,mesh.points.length);
    await load(result);await edit();
    await action('detach');
    assert.equal(await status(),'');
    await command('undo');
    assert.match(await status(),/Closed native surface/);
    await command('close');
    assert.deepEqual((await save()).stage3d.objects[0].topology,mesh);
    // Preserve the aligned original and traces, and open the final proof at its original dimensions.
    if(output){
      const construction=await import('../web/mesh-trace-construction.mjs');
      comparisonOutput.stage3d.objects[0].topology=construction.refreshTraceConstruction(
        construction.setTraceConstruction(mesh,plane.id,0,construction.constructionDefaults,'finish'),mesh);
      await writeFile(join(output,'Lightek-Leaf-Construction.ltkstudio'),JSON.stringify(comparisonOutput,null,2));
    }
    assert.deepEqual(errors,[]);
    console.log('Leaf construction passes automatic trace, profiles, loft, finish, resize, invalid edit, undo/redo and reopen.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
