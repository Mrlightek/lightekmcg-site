const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(!req.url().startsWith(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783')&&!/^(data:|blob:)/.test(req.url()))external.push(req.url());});
  const fixture=process.env.LTK_PLAN_PROJECT?JSON.parse(await fs.readFile(process.env.LTK_PLAN_PROJECT,'utf8')):await import('../web/project.mjs').then(({blankProject})=>({
    ...blankProject({title:'Original film',show:'Lightek'}),
    planning:{script:'Title: Original film\n\nEXT. YARD - DUSK\n\n[[SHOT 0 WIDE]]\n\nGRANNY\nCome inside.\n',notes:'',casting:{}},
    productionPack:{kind:'production_template',title:'Original film',segments:[{name:'The yard',duration_seconds:42}]},
    showBible:{kind:'show_bible',title:'Original film',body:{characters:[{name:'GRANNY',age:'Elder'}]}}
  }));
  const open=async doc=>{
   await page.locator('#project-file').setInputFiles({name:'Granny.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
   await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
   await page.locator('#production-workbench').waitFor({state:'visible'});
  };
  await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');
  await page.getByRole('button',{name:'Open a project',exact:true}).waitFor();await open(fixture);
  await page.locator('.production-step').getByRole('button',{name:'Create Granny',exact:true}).click();
  const modal=page.locator('#human-workshop');await modal.waitFor({state:'visible'});
  assert.equal(await modal.locator('#human-name').inputValue(),'Granny');
  await modal.getByText('Local render · current',{exact:true}).waitFor();
  const canvas=modal.locator('#human-preview');
  const pixels=()=>canvas.evaluate(c=>c.toDataURL());
  const original=await pixels();
  // Real blank-graph authoring and typed source creation.
  await modal.getByRole('button',{name:'Start empty',exact:true}).click();
  await modal.getByText('Output unavailable',{exact:true}).waitFor();
  assert.equal(await modal.locator('.human-node').count(),1);
  for(const type of ['body','face','skin','hair','wardrobe','light','motion']){
   await modal.locator('#human-component-library').selectOption(type);
   await modal.getByRole('button',{name:'Add node',exact:true}).click();
   await modal.getByRole('button',{name:'Connect to output',exact:true}).click();
  }
  await modal.getByText('Local render · current',{exact:true}).waitFor();
  // Same procedural parameters rebuilt via nodes produce the same character.
  assert.equal(await pixels(),original);
  await modal.locator('[data-node="face"] .human-grip').click();
  // An age control is not a decorative label: the actual preview changes.
  await modal.getByRole('button',{name:'Close-up',exact:true}).click();
  await page.waitForFunction((prev)=>document.getElementById('human-preview').toDataURL()!==prev,original);
  const portrait=await pixels();
  const age=modal.locator('#human-field-age');
  await age.fill('85');
  await page.waitForFunction((prev)=>document.getElementById('human-preview').toDataURL()!==prev,portrait);
  const older=await pixels();assert.notEqual(older,portrait);
  await modal.getByRole('button',{name:'Undo',exact:true}).click();
  await page.waitForFunction((prev)=>document.getElementById('human-preview').toDataURL()===prev,portrait);
  await modal.getByRole('button',{name:'Redo',exact:true}).click();
  await page.waitForFunction((prev)=>document.getElementById('human-preview').toDataURL()===prev,older);
  // Duplicate a source and edit it, disconnected changes do not affect result.
  await modal.getByRole('button',{name:'Duplicate component',exact:true}).click();
  await modal.locator('#human-field-age').fill('57');
  await page.waitForTimeout(200);
  assert.equal(await pixels(),older);
  await modal.getByRole('button',{name:'Connect to output',exact:true}).click();
  await page.waitForFunction((prev)=>document.getElementById('human-preview').toDataURL()!==prev,older);
  const variant=await pixels();assert.notEqual(variant,older);
  // Reject an incompatible input and show disconnected/blocking semantics.
  const contracts=await page.evaluate(async()=>{
   const {newHumanGraph,humanConnect,evaluateHumanGraph,validateHumanGraph}=await import('/human-character-graph.mjs');
   const {validateComposition}=await import('/typed-composition.mjs');
   let invalid=false,disconnected=false,cycle=false;
   try{humanConnect(newHumanGraph(),'face','body');}catch(_){invalid=true;}
   try{evaluateHumanGraph(humanConnect(newHumanGraph(),null,'face'));}catch(_){disconnected=true;}
   try{const types={link:{inputs:{x:'same'},outputs:{y:'same'}}};validateComposition({version:1,nodes:[{id:'a',type:'link',position:[0,0],params:{}},{id:'b',type:'link',position:[0,0],params:{}}],edges:[{from:{node:'a',port:'y'},to:{node:'b',port:'x'}},{from:{node:'b',port:'y'},to:{node:'a',port:'x'}}]},types);}catch(_){cycle=true;}
   return {invalid,disconnected,cycle};
  });assert.deepEqual(contracts,{invalid:true,disconnected:true,cycle:true});
  await modal.getByRole('button',{name:'Character output',exact:true}).click();
  await modal.getByLabel('Face & age source').selectOption('');
  await modal.getByText('Output unavailable',{exact:true}).waitFor();
  assert.equal(await modal.getByRole('button',{name:'Add to cast',exact:true}).isDisabled(),true);
  await modal.getByLabel('Face & age source').selectOption('face');
  await modal.getByText('Local render · current',{exact:true}).waitFor();
  await modal.getByRole('button',{name:'Full body',exact:true}).click();
  await modal.locator('[data-node="wardrobe"] .human-grip').click();
  await modal.locator('#human-field-dress').fill('#23538b');
  await modal.getByRole('button',{name:'Preview motion',exact:true}).click();
  await modal.getByRole('button',{name:'Stop motion',exact:true}).waitFor();
  const moving1=await pixels();await page.waitForTimeout(300);const moving2=await pixels();assert.notEqual(moving1,moving2);
  await modal.getByRole('button',{name:'Stop motion',exact:true}).click();
  if(process.env.LTK_SCREENSHOT)await page.screenshot({path:process.env.LTK_SCREENSHOT});
  await modal.getByRole('button',{name:'Add to cast',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Production plan',exact:true}).click();
  assert.notEqual(await page.getByLabel('Cast Granny',{exact:true}).inputValue(),'');
  const [save]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const doc=JSON.parse(await fs.readFile(await save.path(),'utf8')),actor=doc.actors.find(a=>a.name==='Granny');
  assert.equal(actor.id,doc.planning.casting.GRANNY);
  assert.equal(actor.chibiRig.meta.tool,'LMMI painted human graph');
  assert.equal(actor.chibiRig.meta.characterComposition.nodes.find(n=>n.id==='wardrobe').params.dress,'#23538b');
  assert.equal(actor.chibiRig.parts.length,20);
  assert.ok(actor.chibiRig.parts.every(p=>p.art.startsWith('data:image/png;base64,')&&p.w>0&&p.h>0));
  assert.ok(actor.chibiRig.animations.walk&&actor.chibiRig.animations.listen);
  assert.equal(actor.rig.height,1.58);
  await open(doc);
  await page.getByRole('button',{name:'Edit character composition',exact:true}).click();
  await modal.waitFor({state:'visible'});
  await modal.locator('[data-node="wardrobe"] .human-grip').click();
  assert.equal(await modal.locator('#human-field-dress').inputValue(),'#23538b');
  await modal.locator('#human-field-dress').fill('#405e43');
  await modal.getByRole('button',{name:'Apply to character',exact:true}).click();await modal.waitFor({state:'hidden'});
  const [save2]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
  const updated=JSON.parse(await fs.readFile(await save2.path(),'utf8'));
  assert.equal(updated.actors.length,1);assert.equal(updated.actors[0].id,actor.id);
  assert.equal(updated.planning.casting.GRANNY,actor.id);
  assert.notEqual(updated.actors[0].art,actor.art);
  assert.deepEqual(fixture.planning.script,updated.planning.script);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('Human composer: actual local Granny, typed connection rejection, graph-driven raster changes, undo/redo, variants, disconnect, live animation, cast-role assignment, save/reopen and in-place edit passed with no remote requests.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
