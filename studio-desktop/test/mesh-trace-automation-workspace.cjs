// Run mesh-tracing-workspace.cjs into LTK_TEST_OUTPUT first to produce the same leaf fixture.
const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const output=process.env.LTK_TEST_OUTPUT;
  assert.ok(output,'Set LTK_TEST_OUTPUT to the manual tracing fixture directory.');
  const baseline=JSON.parse(await readFile(join(output,'Lightek-Backlit-Tracing-Paper.ltkstudio')));
  const manual=baseline.stage3d.objects[0],sheet=manual.topology.workplanes.planes[0].sheets[0];
  const layer=(item,kind)=>item.layers.find(l=>l.kind===kind);
  const automated=JSON.parse(JSON.stringify(baseline));
  const target=automated.stage3d.objects[0],plane=target.topology.workplanes.planes[0];
  const cleanSheet={...sheet,layers:sheet.layers.map(l=>l.kind==='reference'?{...l,visible:false}:
    {...l,visible:true,locked:false,dots:[],...(l.kind==='outline'?{paths:[]}:null)})};
  plane.count=1;plane.sheets={0:cleanSheet};
  target.topology={points:[],edges:[],faces:[],workplanes:target.topology.workplanes};
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1510,height:1080}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18769/');
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const panel=page.locator('#mesh-workspace'),canvas=panel.locator('canvas');
    const f=key=>panel.locator('[data-'+key+']');
    const action=name=>panel.locator('[data-auto-trace="'+name+'"]');
    const result=f('auto-result'),validity=f('auto-validity');
    const run=async(name,match)=>{
      await action(name).click();
      await page.waitForFunction(([pattern])=>new RegExp(pattern).test(document.querySelector('[data-auto-result]').textContent),[match]);
    };
    const command=async key=>panel.locator('[data-mesh="'+key+'"]').click();
    const load=async doc=>{
      await page.locator('#project-file').setInputFiles({
        name:'Leaf Reference.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))
      });
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    };
    const save=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return JSON.parse(await readFile(await download.path()));
    };
    const capture=async name=>canvas.screenshot({path:join(output,name+'.png')});
    const display=JSON.parse(JSON.stringify(baseline));
    const displayTopology=display.stage3d.objects[0].topology;
    Object.assign(displayTopology,{points:[],faces:[],edges:[],curves:[]});
    const displayPlane=displayTopology.workplanes.planes[0];
    displayPlane.count=1;delete displayPlane.sheets[1];
    displayPlane.sheets[0].layers.forEach(l=>{l.visible=l.kind==='outline';});
    await load(display);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await f('workplanes-panel').evaluate(node=>{node.open=true;});
    await f('wp-labels').uncheck();
    await f('wp-face').click();
    await capture('07-manual-outline');
    await f('trace-layer').selectOption('outline');await f('trace-visible').uncheck();
    await f('trace-layer').selectOption('stipple');await f('trace-visible').check();
    await capture('08-manual-stipple');
    await f('trace-layer').selectOption('stipple');await f('trace-visible').uncheck();
    await f('trace-layer').selectOption('pigment');await f('trace-visible').check();
    await capture('09-manual-color');
    await command('close');await save();

    await load(automated);
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await f('workplanes-panel').evaluate(node=>{node.open=true;});
    await f('trace-automation').evaluate(node=>{node.open=true;});
    await f('wp-labels').uncheck();
    await f('wp-face').click();
    await run('pixels','256 × 256 aligned pixels');
    await run('find','exterior.+internal contours found');
    await run('outline','editable Bézier paths built');
    await capture('11-auto-outline');
    await f('trace-layer').selectOption('outline');await f('trace-visible').uncheck();
    await run('stipple','grayscale stipple dots generated');
    await capture('12-auto-stipple');
    await f('trace-layer').selectOption('stipple');await f('trace-visible').uncheck();
    await run('pigment','reference RGB values assigned');
    await capture('13-auto-color');
    const density=panel.locator('[data-auto-setting="density"]');
    await density.fill('1.2');
    assert.match(await validity.textContent(),/Stipple: regenerate.*Color: regenerate/);
    await density.fill('1');
    await run('transfer','Generated curves transferred');
    const count=await f('mesh-count').textContent();
    await run('all','Curves transferred');
    assert.equal(await f('mesh-count').textContent(),count,'re-running transfer replaces its prior native curves');

    await f('trace-layer').selectOption('outline');await f('trace-lock').check();
    await run('all','Unlock the outline layer');
    assert.equal(await f('mesh-count').textContent(),count);
    await f('trace-lock').uncheck();
    await f('trace-layer').selectOption('reference');await f('trace-lock').uncheck();
    const imageU=panel.locator('[data-wp-image="u"]');
    await imageU.fill('.025');await imageU.press('Tab');
    assert.match(await validity.textContent(),/Outline: regenerate.*Stipple: regenerate.*Color: regenerate/);
    await run('transfer','Regenerate the outline');
    await command('undo');
    assert.match(await validity.textContent(),/Outline: source current.*Stipple: source current.*Color: source current/);

    await f('trace-layer').selectOption('stipple');await f('trace-visible').check();
    await f('trace-tool').selectOption('dot');
    await f('trace-u').fill('.001');await f('trace-v').fill('.002');
    await f('trace-place').click();
    assert.match(await validity.textContent(),/Color: regenerate/);
    await run('pigment','reference RGB values assigned');
    assert.match(await validity.textContent(),/Color: source current/);
    await command('undo');await command('undo');
    await f('trace-tool').selectOption('');
    await f('trace-layer').selectOption('outline');await f('trace-visible').check();
    await f('view').selectOption('Orbit');await command('fit');await capture('14-native-contours');
    await command('close');
    const generated=await save();
    const mesh=generated.stage3d.objects[0].topology;
    const autoSheet=mesh.workplanes.planes[0].sheets[0];
    const dots=layer(autoSheet,'stipple').dots,rgb=layer(autoSheet,'pigment').dots;
    assert.deepEqual(dots.map(d=>[d.p,d.radius]),rgb.map(d=>[d.p,d.radius]));
    assert.equal(mesh.curves.length,layer(autoSheet,'outline').paths.length);
    assert.ok(mesh.curves.every(curve=>curve.traceSource==='1:0'));
    assert.ok(layer(autoSheet,'outline').paths.some(path=>path.feature==='detail'));

    const metrics=await page.evaluate(async({manual,automatic,image})=>{
      const {traceRaster,foregroundPixels,colorTrace}=await import('/mesh-trace-automation.mjs');
      const {sampleContour}=await import('/mesh-contours.mjs');
      const ref=new Image();
      await new Promise((resolve,reject)=>{ref.onload=resolve;ref.onerror=reject;ref.src=image.src;});
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=256;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(ref,0,0,256,256);
      const raster=traceRaster(256,256,ctx.getImageData(0,0,256,256).data),mask=foregroundPixels(raster);
      const get=(sheet,kind)=>sheet.layers.find(layer=>layer.kind===kind);
      function analyze(sheet){
        const paths=get(sheet,'outline').paths;
        const exterior=paths.filter(path=>path.closed&&path.feature!=='detail');
        ctx.clearRect(0,0,256,256);ctx.beginPath();
        for(const path of exterior){
          for(let i=0;i<=path.knots.length*14;i++){
            const p=sampleContour(path,i/(path.knots.length*14));
            const x=256*((p[0]-image.u)/image.width+.5);
            const y=256*(.5-(p[1]-image.v)*image.aspect/image.width);
            if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
          }
          ctx.closePath();
        }
        ctx.fill('evenodd');
        const pixels=ctx.getImageData(0,0,256,256).data;
        let overlap=0,union=0;
        for(let i=0;i<mask.length;i++){
          const traced=pixels[i*4+3]>127;
          overlap+=Number(traced&&mask[i]);union+=Number(traced||mask[i]);
        }
        const dots=get(sheet,'stipple').dots,rgb=get(sheet,'pigment').dots;
        const samples=colorTrace(raster,image,dots);
        let paired=0;
        for(const [i,dot] of rgb.entries()){
          if(samples[i]&&JSON.stringify([samples[i].p,samples[i].ink])===JSON.stringify([dot.p,dot.ink]))paired++;
        }
        return {exterior:exterior.length,internal:paths.length-exterior.length,iou:overlap/union,dots:dots.length,rgb:rgb.length,paired};
      }
      return {manual:analyze(manual),automated:analyze(automatic)};
    },{manual:sheet,automatic:autoSheet,image:layer(sheet,'reference').image});
    assert.equal(metrics.automated.paired,metrics.automated.rgb);
    assert.ok(metrics.automated.iou>.94);
    assert.ok(metrics.manual.iou>.78);
    await writeFile(join(output,'metrics.json'),JSON.stringify(metrics,null,2));
    const combined=JSON.parse(JSON.stringify(generated));
    combined.title='Manual and Automated Leaf Tracing';
    const manualObject={...manual,id:'manual-leaf-study',name:'Manual leaf study',x:-1.25};
    combined.stage3d.objects[0].name='Automated leaf study';
    combined.stage3d.objects.unshift(manualObject);
    await load(combined);
    assert.deepEqual((await save()).stage3d.objects,combined.stage3d.objects);
    assert.deepEqual(errors,[]);
    await writeFile(join(output,'Lightek-Leaf-Trace-Comparison.ltkstudio'),JSON.stringify(combined));
    console.log(JSON.stringify(metrics));
    console.log('Independent steps, atomic run all, RGB correspondence, dependency regeneration, native transfer and project reopening passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
