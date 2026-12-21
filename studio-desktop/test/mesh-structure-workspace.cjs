// Run against the local Studio worker. LTK_TEST_OUTPUT saves the viewport studies.
const assert=require('node:assert/strict');
const {mkdir,readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1500,height:1080}});
  const output=process.env.LTK_TEST_OUTPUT, errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    if(output)await mkdir(output,{recursive:true});
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18769/');
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const panel=page.locator('#mesh-workspace'),canvas=panel.locator('canvas');
    const field=name=>panel.locator('[data-'+name+']');
    const relation=key=>panel.locator('[data-relationship="'+key+'"]');
    const number=key=>panel.locator('[data-head-number][data-head-key="'+key+'"]');
    const region=index=>field('head-region').selectOption(String(index));
    const status=()=>field('mesh-status').textContent();
    const command=async key=>{
      await panel.locator('[data-mesh="'+key+'"]').click();
      assert.equal(await status(),'');
    };
    const set=async(control,value,expected='')=>{
      await control.fill(String(value));await control.press('Tab');
      assert.match(await status(),expected?new RegExp(expected):/^$/);
    };
    const frame=async()=>{
      const line=await field('resolved-frame').textContent();
      const xyz=line.slice('Resolved XYZ '.length).split(' · ')[0].split(', ').map(Number);
      const width=Number(line.split(' · width ')[1]?.split(' · ')[0]);
      return {xyz,width};
    };
    const capture=async name=>{
      await command('fit');
      for(const view of ['Front','Orbit']){
        await field('view').selectOption(view);
        if(output)await canvas.screenshot({path:join(output,name+'-'+view.toLowerCase()+'.png')});
      }
    };
    const duplicate=async()=>{
      await command('close');
      await page.getByRole('button',{name:'Duplicate Head',exact:true}).click();
      await field('head-panel').waitFor();
    };
    await page.evaluate(()=>window.lightekNativeCommand('head-new'));
    await field('head-panel').waitFor();
    await field('structure-panel').locator('summary').click();
    assert.equal(await field('root-symmetry').inputValue(),'x');

    await region(1);
    const initialJaw=await frame();
    await relation('neighbor').selectOption('2');
    assert.deepEqual(await frame(),initialJaw);
    await region(5);
    await relation('fixed').check();
    const initialCrown=await frame();
    await region(3);
    const initialMid=await frame();
    await set(field('transition-rings'),1);
    assert.match(await field('mesh-count').textContent(),/^1202 vertices/);
    await capture('01-parent');

    await duplicate();
    await set(number('width'),1.20);
    await set(number('height'),1.65);
    await set(number('depth'),1.13);
    await region(3);
    assert.ok((await frame()).width>initialMid.width);
    await region(5);
    assert.deepEqual(await frame(),initialCrown);
    await region(1);
    const jawAfterScale=await frame();
    await region(2);
    const before=await frame();
    await set(number('y'),-.18);
    const after=await frame();
    await region(1);
    assert.ok(Math.abs(((await frame()).xyz[1]-jawAfterScale.xyz[1])-(after.xyz[1]-before.xyz[1]))<.002);
    await capture('02-responsive');
    await field('mode').selectOption('curve');
    await field('curve-active').selectOption('5');
    await command('fit');
    if(output)await canvas.screenshot({path:join(output,'04-contours.png')});
    await field('mode').selectOption('face');

    await duplicate();
    await region(4);
    await set(number('x'),.115);
    assert.equal((await frame()).xyz[0],0);
    await relation('asymmetric').check();
    assert.ok((await frame()).xyz[0]>.1);
    await set(panel.locator('[data-tilt="2"]'),6);
    await set(relation('maxWidth'),.94);
    assert.ok((await frame()).width<=.94);
    await capture('03-override');

    await region(5);
    await set(number('rz'),.50);
    const safeFrame=await frame();
    await set(panel.locator('[data-tilt="0"]'),25,'intersect');
    assert.equal(await panel.locator('[data-tilt="0"]').inputValue(),'0');
    assert.deepEqual(await frame(),safeFrame);
    await set(number('rz'),.25);
    await region(2);
    await relation('neighbor').selectOption('1');
    assert.match(await status(),/Circular/);
    assert.equal(await relation('neighbor').inputValue(),'');
    await command('close');

    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const bytes=await readFile(await download.path()),doc=JSON.parse(bytes);
    const objects=doc.stage3d.objects;
    assert.equal(objects.length,3);
    assert.equal(objects[0].topology.head.width,.92);
    assert.equal(objects[1].topology.head.width,1.2);
    assert.equal(objects[2].topology.head.rings[4].relationship.tilt[2],6);
    assert.equal(objects[2].topology.head.rings[5].relationship.tilt[0],0);
    await page.locator('#project-file').setInputFiles({name:'Responsive studies.ltkstudio',mimeType:'application/json',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    const [again]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    assert.deepEqual(JSON.parse(await readFile(await again.path())).stage3d.objects,objects);
    if(output){
      doc.title='Responsive Head Studies';
      objects.forEach((object,i)=>{object.name=['Parent proportions','Responsive resize','Explicit skew'][i];});
      await writeFile(join(output,'Lightek-Responsive-Geometry.ltkstudio'),JSON.stringify(doc));
    }
    assert.deepEqual(errors,[]);
    console.log('Live resize, fixed contour, neighbor tracking, symmetry, skew, intersection rejection and persistence passed.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
