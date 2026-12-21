// Browser regression for reopening saved projects from Studio's launcher.
// Run against the local Studio server (LTK_STUDIO_URL); LTK_PLAN_PROJECT
// optionally points to a real pre-production .ltkstudio for an integration check.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:850},acceptDownloads:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');
  await page.getByRole('button',{name:'Open a project',exact:true}).waitFor();
  const fixtures=await page.evaluate(async()=>{
   const {blankProject,sample}=await import('/project.mjs');
   const {emptySession}=await import('/music-session.mjs');
   const title='Production planning regression';
   const plan={...blankProject({title,show:title}),planning:{script:'Title: Original\n\nEXT. NORTH SHORE - DUSK\n\nA boat crosses the bay.\n',notes:'An original plan awaiting artwork.',casting:{}},
    showBible:{kind:'show_bible',key:'test/planning',title,body:{logline:'Original short.'}},
    productionPack:{kind:'production_template',title,segments:[{name:'The crossing',duration_seconds:35,brief:'Boat crosses the bay.'}]}};
   const legacy=sample(),music={...blankProject({title:'Music project regression'}),musicSession:emptySession()};
   const guided={...blankProject({title:'Guided project regression'}),creator:{objective:'animation',intent:'New animated scene'}};
   return {plan,legacy,music,guided};
  });
  const open=async(doc,name='Project.ltkstudio')=>{
   await page.locator('#project-file').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
   await page.waitForFunction(title=>document.getElementById('title').textContent===title&&document.getElementById('status').textContent==='Project opened',doc.title);
   assert.equal(await page.locator('.workspace.creative-launch').count(),0,'saved project returned to launcher');
  };
  // Open actual project via the exact launcher button/file chooser.
  const plan=process.env.LTK_PLAN_PROJECT?JSON.parse(await fs.readFile(process.env.LTK_PLAN_PROJECT,'utf8')):fixtures.plan;
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Open a project',exact:true}).click()]);
  await chooser.setFiles({name:'Planning.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plan))});
  await page.waitForFunction(title=>document.getElementById('title').textContent===title&&document.getElementById('status').textContent==='Project opened',plan.title);
  assert.equal(await page.locator('.workspace.creative-launch').count(),0);
  await page.locator('#plan-workspace').waitFor({state:'visible'});
  await page.locator('#production-workbench').waitFor({state:'visible'});
  assert.equal(await page.locator('nav.production-scenes button').count(),(plan.planning.script.match(/^(INT|EXT)\./gm)||[]).length);
  await page.getByRole('button',{name:'Screenplay & advanced',exact:true}).click();
  assert.equal(await page.locator('#plan-script').inputValue(),plan.planning.script);
  assert.equal(await page.locator('select[data-field="plan-scene"] option').count(),(plan.planning.script.match(/^(INT|EXT)\./gm)||[]).length);
  await page.getByRole('heading',{name:'Show bible',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Production packs',exact:true}).waitFor();
  await page.getByRole('button',{name:'Build editable production reels',exact:true}).click();
  await page.getByRole('button',{name:'Open production reel',exact:true}).waitFor();
  const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const roundtrip=JSON.parse(await fs.readFile(await saved.path(),'utf8'));
  assert.deepEqual(roundtrip.planning,plan.planning);
  assert.deepEqual(roundtrip.showBible,plan.showBible);
  assert.deepEqual(roundtrip.productionPack,plan.productionPack);
  await open(fixtures.legacy);
  assert.equal(await page.locator('#plan-workspace').isVisible(),false);
  assert.equal(await page.locator('[data-tab="Camera"].active').count(),1);
  await open(fixtures.music);
  await page.locator('#score-workspace').waitFor({state:'visible'});
  await page.getByRole('button',{name:'Back to creation',exact:true}).click();
  await page.getByRole('button',{name:'Open a project',exact:true}).waitFor();
  await open(fixtures.guided);
  await page.getByRole('heading',{name:'Story canvas',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Open project routing passed: planning document from launcher, script/bible/pack preserved on save, production reels, legacy camera, music workstation and guided creative scene.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
