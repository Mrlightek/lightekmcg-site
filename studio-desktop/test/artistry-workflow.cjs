const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});page.setDefaultTimeout(60000);
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
  const url=process.env.LTK_STUDIO_URL??'http://127.0.0.1:8796/';
  page.on('request',req=>{if(!req.url().startsWith(url)&&!/^(data:|blob:)/.test(req.url()))external.push(req.url())});
  const out=process.env.LTK_TEST_OUTPUT;const dl=async (button,filename)=>{const [d]=await Promise.all([page.waitForEvent('download'),button.click()]);if(out&&filename)await d.saveAs(path.join(out,filename));return fs.readFile(await d.path())};
  await page.goto(url);await page.waitForFunction(()=>document.querySelector('#status').textContent==='Local workspace ready');
  const scratch=page.getByRole('button',{name:'Start from scratch',exact:true});if(await scratch.isVisible()){await scratch.click();await page.getByLabel('Project name').fill('Granny – artwork workshop');await page.getByRole('button',{name:'Create blank project',exact:true}).click();}
  if(!await page.getByRole('button',{name:'Cast & Rig',exact:true}).isVisible())await page.getByRole('button',{name:'Studio tools',exact:true}).click();await page.getByRole('button',{name:'Cast & Rig',exact:true}).click();
  await page.getByRole('button',{name:'Create Granny · original artwork',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Character artistry workshop'});await modal.waitFor();
  const canvas=modal.getByLabel('Editable character art canvas');
  const original=JSON.parse(await dl(modal.getByRole('button',{name:'Save editable artwork',exact:true}),'Granny-Artistry.ltkcharacter'));
  assert.equal(original.surfaces.length,26);
  await modal.getByRole('button',{name:'Face close-up',exact:true}).click();
  await modal.getByLabel('Anatomical surface').selectOption('nose');
  const shape=modal.getByLabel('Paint path',{exact:true});await shape.selectOption(original.surfaces.find(s=>s.id==='nose').shapes[0].id);
  const before=await canvas.evaluate(c=>c.toDataURL());
  const coord=modal.getByLabel('Editable path source');const initial=await coord.inputValue();
  // Direct canvas manipulations use the local geometry coordinate system.
  let [x,y]=initial.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)/g).slice(0,2).map(Number);
  for(let id="nose";id!=="root";){
    const l=original.surfaces.find(s=>s.id===id);
    const [a,b]=l.pivot, u=(x-a)*l.scale[0], v=(y-b)*l.scale[1], angle=l.rotation*Math.PI/180;
    x=a+u*Math.cos(angle)-v*Math.sin(angle)+l.offset[0];
    y=b+u*Math.sin(angle)+v*Math.cos(angle)+l.offset[1];
    id=l.parent;
  }
  // Face close-up starts at the top edge of the artwork.
  const [w,h]=original.canvas, box=await canvas.boundingBox();
  const [cw,ch]=await canvas.evaluate(c=>[c.width,c.height]);
  const k=Math.min(cw/(w*.5),ch/(h*.37));
  const px=box.x+((x-w*.26)*k+(cw-w*.5*k)/2)/cw*box.width;
  const py=box.y+(y*k+(ch-h*.37*k)/2)/ch*box.height;
  await page.mouse.move(px,py);await page.mouse.down();await page.mouse.move(px+8,py-3,{steps:5});await page.mouse.up();
  assert.equal(await modal.getByLabel('Anatomical surface').inputValue(),'nose');
  assert.notEqual(await coord.inputValue(),initial);assert.notEqual(await canvas.evaluate(c=>c.toDataURL()),before);
  await modal.getByRole('button',{name:'Undo',exact:true}).click();assert.equal(await coord.inputValue(),initial);
  await modal.getByRole('button',{name:'Render local review',exact:true}).click();await modal.getByText('Local painted render ready.',{exact:true}).waitFor();
  await dl(modal.getByRole('button',{name:'Export portrait PNG',exact:true}),'Granny-Portrait.png');
  await modal.getByRole('button',{name:'Use character in scene',exact:true}).click();await modal.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Edit original artwork',exact:true}).click();await modal.waitFor();
  await modal.getByLabel('Anatomical surface').selectOption('headwrap');
  const scale=modal.getByLabel('Width scale',{exact:true});await scale.fill('1.02');await scale.press('Tab');
  assert.equal(await scale.inputValue(),'1.02');
  const variant=JSON.parse(await dl(modal.getByRole('button',{name:'Save editable artwork',exact:true})));
  assert.equal(variant.surfaces.find(x=>x.id==='headwrap').scale[0],1.02);
  await modal.getByRole('button',{name:'Undo',exact:true}).click();
  await modal.getByRole('button',{name:'Use character in scene',exact:true}).click();await modal.waitFor({state:'hidden'});
  await page.locator('#save').click();await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Saved locally · revision '));
  await page.locator('#lom-projects').click();const dialog=page.locator('#lom-browser');await dialog.getByLabel('Object type',{exact:true}).waitFor();
  const doc=JSON.parse(await dl(dialog.getByRole('button',{name:'Export project copy'}),'Granny-Artistry.ltkstudio'));
  const granny=doc.actors.find(a=>a.name==='Granny');assert(granny);
  assert.deepEqual(granny.chibiRig.meta.artistry,original);assert.equal(granny.chibiRig.parts.length,26);
  await dialog.locator('[data-lom=originals]').click();
  await dialog.getByRole('button',{name:/A Familiar Tune · Linked performance/}).click();
  await dialog.getByText('Ready to open, reuse or create a variation.',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Kaiso composition',exact:true}).click();
  const registry=dialog.locator('details').filter({has:page.getByLabel('Kaiso intelligence expression')}).last();
  await registry.locator('summary').first().click();
  const execute=registry.getByRole('button',{name:'Run Kaiso expression'});
  await page.locator('#lom-browser:not([aria-busy])').waitFor();
  await execute.click();
  await registry.locator('pre').filter({hasText:'Granny'}).waitFor();
  await registry.getByLabel('Kaiso intelligence expression').fill('Nevaeh.lti.');
  await registry.getByRole('button',{name:'lti.gcd',exact:true}).click();
  await execute.click();
  await registry.locator('pre').filter({hasText:'"divisor": 80'}).waitFor();
  await registry.getByRole('button',{name:'Execution history'}).click();
  await registry.locator('pre').filter({hasText:'nevaeh.production'}).waitFor();
  console.log('PASS Studio registry: Granny, typed completion, execution and history');
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('#project-file').setInputFiles({name:'Granny-Artistry.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
  if(!await page.getByRole('button',{name:'Cast & Rig',exact:true}).isVisible())await page.getByRole('button',{name:'Studio tools',exact:true}).click();await page.getByRole('button',{name:'Cast & Rig',exact:true}).click();await page.getByRole('button',{name:'Edit original artwork',exact:true}).click();await modal.waitFor();
  const reopened=JSON.parse(await dl(modal.getByRole('button',{name:'Save editable artwork',exact:true})));assert.deepEqual(reopened,original);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS Studio: direct curve drag, undo, renderer portrait, rig, surface editing, LOM save/export/reopen, no external requests');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
