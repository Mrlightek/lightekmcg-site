// Native character creation through actual Studio controls, not fixture images.
const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const {chromium}=require('playwright');
(async()=>{
 const out=process.env.LTK_TEST_OUTPUT;await fs.mkdir(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true});const p=await ctx.newPage();p.setDefaultTimeout(120000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const btn=n=>p.getByRole('button',{name:n,exact:true});const status=()=>p.locator('#status').textContent();
 const download=async(n,file)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:420000}),btn(n).click()]);await d.saveAs(path.join(out,file));};
 try{
  await p.goto(process.env.LTK_STUDIO_URL);await p.waitForFunction(()=>typeof window.lightekNativeCommand==='function');await btn('Start from scratch').click();await p.evaluate(()=>window.lightekNativeCommand('stage3d'));
  const make=async(name,options,count)=>{
   await btn('Build anatomical character').waitFor();
   for(const [field,v] of Object.entries(options))await p.locator('[data-character-'+field+']').selectOption(v);
   await btn('Build anatomical character').click();
   await p.waitForFunction(n=>document.querySelector('[data-field="3d-select"]')?.options.length===n,count);
   const field=p.locator('[data-field="3d-object-name"]');await field.fill(name);await field.press('Tab');
   console.log('Created',name,await status());
  };
  await make('Granny',{age:'1',face:'rounded',hair:'coils',complexion:'warm',wardrobe:'indigo'},1);
  await btn('Portrait lighting and camera').click();await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Editable portrait stage created'));
  const title=p.getByLabel('Production title',{exact:true});await title.fill('The Island That Dreamed — character reviews');await title.press('Tab');
  if(process.env.LTK_TEST_RENDER!=='0'){await download('Render review frame','Granny-Studio-Review.png');console.log(await status());}
  await make('Asha',{age:'0.18',face:'angular',hair:'wrap',complexion:'deep',wardrobe:'terracotta'},2);
  p.once('dialog',d=>d.accept());await btn('Portrait lighting and camera').click();await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Editable portrait stage created'));
  if(process.env.LTK_TEST_RENDER!=='0'){await download('Render review frame','Asha-Studio-Review.png');console.log(await status());}
  await p.screenshot({path:path.join(out,'composer.png')});
  await btn('My projects').click();await download('Export project copy','Characters.ltkstudio');
  const doc=JSON.parse(await fs.readFile(path.join(out,'Characters.ltkstudio'),'utf8'));
  assert.equal(doc.stage3d.objects.length,2);assert.equal(doc.stage3d.objects[0].characterDesign.hair,'coils');assert.equal(doc.stage3d.objects[1].characterDesign.hair,'wrap');assert.notEqual(doc.stage3d.objects[0].x,doc.stage3d.objects[1].x);assert.deepEqual(errors,[]);
  console.log('Two character designs, separate rigs, camera re-framing and portable copy verified.');
 }catch(e){await p.screenshot({path:path.join(out,'workflow-error.png')}).catch(()=>{});console.log('STATUS',await status().catch(()=>''));throw e}finally{await ctx.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
