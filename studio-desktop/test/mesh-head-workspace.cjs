// Run against Studio's local worker. LTK_TEST_OUTPUT captures the featureless Head variants.
const assert = require('node:assert/strict');
const {mkdir, readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({acceptDownloads:true,viewport:{width:1500,height:1060}});
  const output=process.env.LTK_TEST_OUTPUT, errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    if(output) await mkdir(output,{recursive:true});
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18769/');
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const panel=page.locator('#mesh-workspace'), canvas=panel.locator('canvas');
    const field=name=>panel.locator('[data-'+name+']');
    const key=(attribute,type='number')=>panel.locator('[data-head-'+type+'][data-head-key="'+attribute+'"]');
    const command=async name=>{
      await panel.locator('[data-mesh="'+name+'"]').click();
      assert.equal(await field('mesh-status').textContent(),'');
    };
    const set=async(attribute,value)=>{
      await key(attribute).fill(String(value));
      await key(attribute).press('Tab');
      assert.equal(await key(attribute).inputValue(),String(value),await field('mesh-status').textContent());
    };
    const canvasPixels=()=>canvas.evaluate(surface=>surface.toDataURL());
    const capture=async(name)=>{
      await command('fit');
      for(const view of ['Front','Side','Orbit']){
        await field('view').selectOption(view);
        if(output)await canvas.screenshot({path:join(output,name+'-'+view.toLowerCase()+'.png')});
      }
    };
    const save=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      return readFile(await download.path());
    };
    await page.evaluate(()=>window.lightekNativeCommand('head-new'));
    await field('head-panel').waitFor();
    assert.match(await field('mesh-count').textContent(),/^626 vertices/);
    const first=await canvasPixels();
    // Real range keyboard input updates the numeric control and the drawn surface.
    await key('width','range').focus();
    await key('width','range').press('ArrowRight');
    assert.equal(await key('width').inputValue(),'0.93');
    assert.notEqual(await canvasPixels(),first);
    await command('undo');
    assert.equal(await key('width').inputValue(),'0.92');
    await command('redo');
    assert.equal(await key('width').inputValue(),'0.93');
    await command('undo');
    await capture('01-neutral');
    await command('close');

    await page.getByRole('button',{name:'Duplicate Head',exact:true}).click();
    await set('width',.7); await set('height',1.62); await set('depth',.86);
    await field('head-region').selectOption('1'); await set('rx',.24);
    await capture('02-long');
    await command('close');

    await page.getByRole('button',{name:'Duplicate Head',exact:true}).click();
    await set('width',1.15); await set('height',1.14); await set('depth',1.06);
    await field('head-region').selectOption('1'); await set('rx',.4);
    await field('head-region').selectOption('0'); await set('rx',.135);
    await capture('03-broad');
    await command('close');

    await page.getByRole('button',{name:'Duplicate Head',exact:true}).click();
    await set('width',1.03); await set('height',1.48); await set('depth',.94);
    await field('head-region').selectOption('1'); await set('rx',.235);
    await field('head-region').selectOption('2'); await set('rx',.32);
    await field('head-region').selectOption('4'); await set('rx',.55);
    await field('head-region').selectOption('5'); await set('rz',.315);
    await set('samples',28); await set('subdivisions',0);
    assert.match(await field('mesh-count').textContent(),/^196 vertices/);
    await set('subdivisions',1); await set('smoothing',.55);
    await field('mode').selectOption('curve');
    await field('curve-active').selectOption('4');
    await field('curve-knot').selectOption('0');
    await field('curve-part').selectOption('out');
    await command('curve-read');
    const z=panel.locator('[data-axis="2"]');
    await z.fill(String(Number(await z.inputValue())+.013));
    await command('curve-set');
    await field('mode').selectOption('face');
    await capture('04-tapered');
    await command('close');

    await page.getByRole('button',{name:'Duplicate as Mesh',exact:true}).click();
    assert.equal(await field('head-panel').isHidden(),true);
    await command('close');
    const blob=await save(), doc=JSON.parse(blob);
    const geometries=doc.stage3d.objects.map(object=>object.topology);
    assert.equal(geometries.length,5);
    assert.deepEqual(geometries.slice(0,4).map(mesh=>mesh.head.width),[.92,.7,1.15,1.03]);
    assert.equal(geometries[3].head.rings[4].knots.length,4);
    assert.equal(geometries[4].head,undefined);
    assert.deepEqual(geometries[4].points,geometries[3].points);
    await page.locator('#project-file').setInputFiles({name:'Head studies.ltkstudio',mimeType:'application/json',buffer:blob});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    assert.deepEqual(JSON.parse(await save()).stage3d.objects.map(object=>object.topology),geometries);
    if(output){
      doc.title='Parametric Head Studies';
      doc.stage3d.objects.pop();
      doc.stage3d.objects.forEach((object,i)=>{object.name=['Neutral','Long','Broad','Tapered'][i]+' Head';});
      await require('node:fs/promises').writeFile(join(output,'Lightek-Parametric-Head-Studies.ltkstudio'),JSON.stringify(doc));
    }
    assert.deepEqual(errors,[]);
    console.log('Live range and numeric controls, Head duplication, curve regeneration, baked copy, and project reopening passed.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
