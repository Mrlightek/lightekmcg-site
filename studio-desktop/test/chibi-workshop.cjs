// Run with Studio's real loopback worker already running. No external inference.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:850},acceptDownloads:true});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');
  await page.getByRole('button',{name:'Characters',exact:true}).click();
  await page.getByRole('button',{name:'Create a character',exact:true}).click();
  await page.getByLabel('Project name',{exact:true}).fill('Character workshop');
  await page.getByRole('button',{name:'Create blank project'}).click();
  await page.getByLabel('Character name',{exact:true}).fill('Kai');
  await page.getByRole('button',{name:'Create and rig character'}).click();
  await page.getByText('Layer and bone editor',{exact:true}).waitFor();
  await page.getByLabel('Animation',{exact:true}).selectOption('wave');
  await page.getByRole('button',{name:'Place animation at playhead'}).click();
  await page.getByLabel('Bone',{exact:true}).selectOption('forearm_l');
  await page.locator('[data-field="chibi-rotate"]').fill('27');
  await page.locator('[data-field="chibi-rotate"]').press('Tab');
  assert.ok(await page.locator('[data-chibi-clip]').count()>0);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save reusable character'}).click()]);
  const saved=JSON.parse(await fs.readFile(await download.path(),'utf8'));
  assert.equal(saved.character.chibiRig.parts.length,18);
  assert.equal(saved.character.chibiRig.bones.length,19);
  assert.ok(saved.character.chibiRig.clips.some(c=>c.name==='wave'));
  assert.equal(saved.character.chibiRig.manual.forearm_l.rotate[0][1],27);
  assert.deepEqual(errors,[]);
  console.log('Studio launcher, local author, rig timeline, manual bone edit and reusable character save passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
