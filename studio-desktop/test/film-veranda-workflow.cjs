const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const out=process.env.LTK_TEST_OUTPUT;await fs.mkdir(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true});
 const p=await ctx.newPage();p.setDefaultTimeout(120000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const btn=name=>p.getByRole('button',{name,exact:true});
 const save=async(name,file,timeout=150000)=>{
  const [d]=await Promise.all([p.waitForEvent('download',{timeout}),btn(name).click()]);await d.saveAs(path.join(out,file));return d;
 };
 const seek=async frame=>{
  const scrub=p.locator('#scrub');await scrub.evaluate((el,f)=>{el.value=String(f);el.dispatchEvent(new Event('input',{bubbles:true}));},frame);
 };
 try{
  await p.goto(process.env.LTK_STUDIO_URL);await p.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
  await btn('Start from scratch').click();await p.evaluate(()=>window.lightekNativeCommand('stage3d'));
  const human=btn('Build anatomical character');await human.waitFor();await p.locator('[data-character-age]').selectOption('1');await human.click();
  await btn('Create sunrise veranda set').waitFor();
  const title=p.getByLabel('Production title',{exact:true});await title.fill('The Island That Dreamed — Sunrise Veranda');await title.press('Tab');
  const duration=p.locator('[data-field="scene-length"]').last();await duration.fill('4');await duration.press('Tab');
  await btn('Create sunrise veranda set').click();
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Editable sunrise veranda set created'));
  await btn('Plant feet and bake body contacts').click();
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Contact bake complete'));
  const status=await p.locator('#status').textContent();console.log(status);
  await seek(0);await btn('Concern').click();await seek(36);await btn('Relief').click();await seek(70);await btn('Gentle smile').click();
  // Edit a scene object through its canonical set inspector.
  await p.getByLabel('Set piece',{exact:true}).selectOption('top-rail');
  await p.getByLabel('Position Y (m)',{exact:true}).fill('0.95');await p.getByLabel('Position Y (m)',{exact:true}).press('Tab');
  await p.screenshot({path:path.join(out,'Granny-Veranda-Composer.png')});
  await btn('Save project').click();
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Saved locally'));
  await btn('My projects').click();
  await save('Export project copy','Granny-Veranda.ltkstudio');
  await btn('Close').click();
  const doc=JSON.parse(await fs.readFile(path.join(out,'Granny-Veranda.ltkstudio'),'utf8'));
  assert.equal(doc.duration,4);assert.equal(doc.filmScene.filmObjects.find(o=>o.id==='top-rail').position[1],.95);
  assert.equal(doc.stage3d.objects.length,1);assert.equal(doc.stage3d.objects[0].filmContact.receipt.profile,'anatomical');
  assert.ok(doc.stage3d.objects[0].filmExpressions['mouth-corner-puller'].length>=2);
  console.log('Blank project, anatomy, set, IK, performance keys, set geometry edit, save verified.');
  // Both native render choices are real local jobs.
  if(process.env.LTK_TEST_CYCLES==='1'){
   p.once('dialog',d=>d.accept('cycles'));await btn('Choose local render engine').click();
   await save('Render review frame','Granny-Veranda-Standalone-Cycles.png',600000);
   console.log(await p.locator('#status').textContent());
  }
  p.once('dialog',d=>d.accept('mitsuba'));await btn('Choose local render engine').click();
  await save('Render motion draft','Granny-Veranda-Cinematic.mp4',600000);
  console.log(await p.locator('#status').textContent());assert.deepEqual(errors,[]);
 }catch(e){await p.screenshot({path:path.join(out,'workflow-error.png')}).catch(()=>{});console.log('STATUS',await p.locator('#status').textContent().catch(()=>''));throw e}
 finally{await ctx.close();await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
