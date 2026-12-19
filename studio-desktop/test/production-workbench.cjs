// Use the actual film development file for the role-to-timeline acceptance check.
// LTK_PLAN_PROJECT points at a .ltkstudio containing a script and production pack.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const props=process.env.LTK_PLAN_PROJECT?JSON.parse(await fs.readFile(process.env.LTK_PLAN_PROJECT,'utf8')):await import('../web/project.mjs').then(({blankProject})=>({
    ...blankProject({title:'Production acceptance',show:'Studio original'}),
    planning:{script:'Title: Production acceptance\n\nEXT. YARD - DUSK\n\n[[SHOT 0 ESTABLISH]]\nA quiet yard.\n\n[[SHOT 8 INSERT]]\nA shell.\n\n[[SHOT 14 MED_A]]\n\nGRANNY\nYou found it.\n\nBOY\nYes.\n\nEXT. BEACH - NIGHT\n\n[[SHOT 0 WIDE]]\n\nBOY\nLook.\n',notes:'',casting:{}},
    productionPack:{kind:'production_template',title:'Granny’s Story',segments:[{name:'The silent shell',duration_seconds:42},{name:'The beach',duration_seconds:44}]},
    showBible:{kind:'show_bible',title:'Granny’s Story',body:{characters:[{name:'BOY'},{name:'GRANNY'}]}}
  }));
  const open=async(doc)=>{
   await page.locator('#project-file').setInputFiles({name:'Story.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
   await page.waitForFunction(()=>document.querySelector('#status').textContent==='Project opened');
   await page.locator('#production-workbench').waitFor({state:'visible'});
  };
  await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');
  await page.getByRole('button',{name:'Open a project',exact:true}).waitFor();
  await open(props);
  assert.equal(await page.locator('.workspace>.timeline').isVisible(),false);
  const first=page.locator('.production-scenes button').first(),second=page.locator('.production-scenes button').nth(1);
  assert.equal(await first.getAttribute('aria-pressed'),'true');
  await second.click();assert.equal(await second.getAttribute('aria-pressed'),'true');await first.click();
  const primary=page.locator('.production-step');
  await primary.getByRole('button',{name:'Create Granny',exact:true}).waitFor();
  if(process.env.LTK_SCREENSHOT)await page.screenshot({path:process.env.LTK_SCREENSHOT});
  for(const who of ['Granny','Boy']){
   await primary.getByRole('button',{name:'Create '+who,exact:true}).click();
   if(who==='Granny'){
    const composer=page.locator('#human-workshop');await composer.waitFor({state:'visible'});
    assert.equal(await composer.locator('#human-name').inputValue(),who);
    await composer.getByRole('button',{name:'Add to cast',exact:true}).click();
    await composer.waitFor({state:'hidden'});
   }else{
    const form=page.locator('#chibi-author-form');await form.waitFor();
    assert.equal(await form.locator('[name="name"]').inputValue(),who);
    await form.getByRole('button',{name:'Create and rig character'}).click();
    await page.waitForFunction(name=>document.getElementById('status').textContent.startsWith(name+' added'),who);
   }
   await page.getByRole('button',{name:'Production plan',exact:true}).click();
   await page.locator('#production-workbench').waitFor({state:'visible'});
   assert.notEqual(await page.getByLabel('Cast '+who,{exact:true}).inputValue(),'');
  }
  await primary.getByRole('button',{name:'Prepare 42-second scene',exact:true}).click();
  await primary.getByRole('heading',{name:'Build the environment'}).waitFor();
  await primary.getByRole('button',{name:'Open set builder'}).click();
  // A real editor, not a dummy workflow tile; clicking a tool returns the timeline.
  assert.equal(await page.locator('[data-tab="Set"].active').count(),1);
  await page.locator('.workspace>.timeline').waitFor({state:'visible'});
  assert.equal(await page.locator('.clip.picture').count(),3);
  assert.ok(await page.locator('.clip.voice').count()>=2);
  await page.getByRole('button',{name:'Production plan',exact:true}).click();
  const [save]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const doc=JSON.parse(await fs.readFile(await save.path(),'utf8'));
  assert.equal(doc.actors.length,2);
  assert.equal(doc.duration,42);
  assert.equal(doc.shots.length,3);
  assert.deepEqual(doc.shots.map(s=>s.start),[0,8,14]);
  assert.equal(doc.lines[0].start,14);
  assert.deepEqual(doc.planning.script,props.planning.script);
  assert.deepEqual(doc.productionPack,props.productionPack);
  assert.equal(doc.lines[0].actor,doc.planning.casting.GRANNY);
  assert.equal(doc.shots[2].target,doc.planning.casting.BOY);
  const compiled=await page.evaluate(async doc=>{
   const {productionScenes,prepareStoryScene}=await import('/production-workbench.mjs');
   const plans=productionScenes(doc);
   return plans.map((plan,i)=>{
    const next=prepareStoryScene(doc,i,24,{separate:true});
    return {duration:next.duration,shots:next.shots.length,lines:next.lines.length,plan:plan.seconds,
      expectedCuts:plan.cuts.length,expectedLines:plan.lines.length};
   });
  },doc);
  for(const scene of compiled){
   assert.equal(scene.duration,scene.plan);
   assert.equal(scene.shots,scene.expectedCuts);
   assert.equal(scene.lines,scene.expectedLines);
  }
  await open(doc);
  await primary.getByRole('heading',{name:'Build the environment'}).waitFor();
  await page.locator('.production-scenes button').nth(1).click();
  await primary.getByRole('button',{name:'Save new scene draft'}).waitFor();
  const [separate]=await Promise.all([page.waitForEvent('download'),primary.getByRole('button',{name:'Save new scene draft'}).click()]);
  const other=JSON.parse(await fs.readFile(await separate.path(),'utf8'));
  assert.notEqual(other.scene,doc.scene);
  assert.equal(other.duration,44);
  assert.equal(other.actors.length,2);
  assert.deepEqual(other.planning,doc.planning);
  // Saving the other scene must not replace the open scene.
  const [again]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const same=JSON.parse(await fs.readFile(await again.path(),'utf8'));
  assert.equal(same.scene,doc.scene);assert.deepEqual(same.lines,doc.lines);
  assert.deepEqual(errors,[]);
  console.log('Production workbench: scene navigation, two locally authored draft rigs, persistent casting, actual 42-second timeline with authored cuts and dialogue, next-step routing, save/reopen, separate scene preservation passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
