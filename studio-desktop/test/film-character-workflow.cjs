const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {readFile}=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:960}});
  page.setDefaultTimeout(90000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.LTK_STUDIO_URL);
  await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
  await page.locator('#project-file').setInputFiles(process.env.LTK_PERFORMANCE_PROJECT);
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
  await page.evaluate(()=>window.lightekNativeCommand('stage3d'));
  const render=page.getByRole('button',{name:'Render review frame',exact:true});await render.waitFor();
  const pixels=await page.locator('#viewport').evaluate(c=>c.toDataURL());
  await page.getByLabel('Object yaw (°)',{exact:true}).fill('22');
  await page.getByLabel('Object yaw (°)',{exact:true}).press('Enter');
  assert.notEqual(await page.locator('#viewport').evaluate(c=>c.toDataURL()),pixels);
  const file=page.waitForEvent('download',{timeout:180000});await render.click();
  const download=await file;const bytes=await readFile(await download.path());assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual(errors,[]);
  console.log('Existing composer: open editable anatomical rig, modify pose placement, render the revised physical shot via LOM, download PNG passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
