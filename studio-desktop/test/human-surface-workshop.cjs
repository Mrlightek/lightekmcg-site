const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
// Fixture is an ordinary editable Studio production. No external renderer.
(async()=>{
 const url=process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783',browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  page.on('dialog',d=>d.accept());
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!/^(data:|blob:)/.test(r.url()))external.push(r.url());});
  const fixture=JSON.parse(await fs.readFile(process.env.LTK_SCENE_PROJECT,'utf8')),before=fixture.actors.find(a=>a.name==='Granny');
  await page.goto(url);
  const open=async doc=>{
    await page.locator('#project-file').setInputFiles({name:'Scene.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
  };
  await open(fixture);
  const plan=async()=>{if(!await page.locator('#production-workbench').isVisible())await page.getByRole('button',{name:'Production plan',exact:true}).click();};
  const edit=async name=>{
   await plan();const row=page.locator('.production-role').filter({has:page.getByLabel('Cast '+name,{exact:true})});
   await row.getByRole('button',{name:'Edit character composition',exact:true}).click();
   await page.locator('#human-workshop').waitFor({state:'visible'});
   await page.locator('#human-workshop').getByText('Local render · current',{exact:true}).waitFor();
  };
  await edit('Granny');
  const modal=page.locator('#human-workshop'),canvas=modal.locator('#human-preview'),pixels=()=>canvas.evaluate(c=>c.toDataURL());
  await modal.getByRole('button',{name:'Close-up',exact:true}).click();await page.waitForTimeout(350);
  const legacy=await pixels();
  await modal.getByRole('button',{name:'Cinematic artwork',exact:true}).click();
  await page.waitForFunction(v=>document.getElementById('human-preview').toDataURL()!==v,legacy);
  const cinema=await pixels();
  await modal.getByRole('button',{name:'Undo',exact:true}).click();await page.waitForFunction(v=>document.getElementById('human-preview').toDataURL()===v,legacy);
  await modal.getByRole('button',{name:'Redo',exact:true}).click();await page.waitForFunction(v=>document.getElementById('human-preview').toDataURL()===v,cinema);
  // Brush on the actual cheek, not an artificial visual overlay.
  await modal.getByRole('button',{name:'Paint details',exact:true}).click();
  await modal.locator('#human-surface-tools').waitFor({state:'visible'});
  await modal.locator('#human-brush').selectOption('texture');
  await modal.locator('#human-brush-color').fill('#6c382c');
  await modal.locator('#human-brush-size').fill('18');
  const spot=await page.evaluate(async doc=>{
   const {humanPreviewAnatomy}=await import('/human-character-painter.mjs');
   doc.appearance='cinematic';const c=document.getElementById('human-preview'),r=c.getBoundingClientRect(),s=Math.min(r.width/c.width,r.height/c.height);
   const a=humanPreviewAnatomy(doc,c,{closeup:true}).find(a=>a.id==='cheek_l');
   return [r.left+(r.width-c.width*s)/2+a.x*s,r.top+(r.height-c.height*s)/2+a.y*s];
  },before.chibiRig.meta.characterComposition);
  const pristine=await pixels();await page.mouse.move(...spot);await page.mouse.down();await page.mouse.move(spot[0]+8,spot[1]-5,{steps:6});await page.mouse.up();
  await page.waitForFunction(v=>document.getElementById('human-preview').toDataURL()!==v,pristine);
  const painted=await pixels();
  await modal.getByRole('button',{name:'Undo',exact:true}).click();await page.waitForFunction(v=>document.getElementById('human-preview').toDataURL()===v,pristine);
  await modal.getByRole('button',{name:'Redo',exact:true}).click();await page.waitForFunction(v=>document.getElementById('human-preview').toDataURL()===v,painted);
  if(process.env.LTK_CHARACTER_SCREENSHOT)await page.screenshot({path:process.env.LTK_CHARACTER_SCREENSHOT});
  await modal.getByRole('button',{name:'Apply to character',exact:true}).click();await modal.waitFor({state:'hidden',timeout:120000});
  // Save as a new portable production. Existing timings, roles and bespoke
  // performances must survive the change; no external service requests.
  const api=async request=>page.evaluate(async request=>{
    const {token}=await fetch('/api/status').then(r=>r.json());const res=await fetch('/api/lom',{method:'POST',headers:{'X-Studio-Token':token},body:JSON.stringify(request)});if(!res.ok)throw Error((await res.json()).error);return res.json();
  },request);
  const save=async()=>{
    await page.locator('#save').click();await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Saved locally · revision '));
    await page.locator('#lom-projects').click();const dialog=page.locator('#lom-browser');
    const [d]=await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'Export project copy'}).click()]);
    const doc=JSON.parse(await fs.readFile(await d.path(),'utf8'));await dialog.getByRole('button',{name:'Close',exact:true}).click();return doc;
  };
  let doc=await save(),granny=doc.actors.find(a=>a.name==='Granny');
  assert.equal(granny.id,before.id);
  assert.deepEqual(granny.chibiRig.clips,before.chibiRig.clips);
  assert.deepEqual(granny.chibiRig.manual,before.chibiRig.manual);
  assert.deepEqual(doc.lines,fixture.lines);assert.deepEqual(doc.shots,fixture.shots);
  const recipe=granny.chibiRig.meta.characterComposition,face=recipe.nodes.find(n=>n.id==='face');
  assert.equal(recipe.appearance,'cinematic');assert.equal(face.params.surface.head.length,1);
  const record=(await api({action:'list'})).projects.find(p=>p.title===doc.title&&p.kind==='Studio.Project');
  assert.ok(record);assert.equal((await api({action:'query',project:record.id,type:'Character.SurfaceStroke'})).total,1);
  assert.deepEqual((await api({action:'open',project:record.id})).document,doc);
  assert.notEqual(granny.art,before.art);
  assert.ok(granny.chibiRig.parts.find(p=>p.name==='head').variants.lift);
  const proof=await page.evaluate(async doc=>{
   const {compileHuman}=await import('/human-character-painter.mjs'),{humanSurfaceEdit}=await import('/human-character-graph.mjs');
   const a=compileHuman(doc),b=compileHuman(humanSurfaceEdit(doc,'head',null));
   const p=r=>r.rig.parts.find(p=>p.name==='head'),eye=r=>r.rig.parts.find(p=>p.name==='eye_r');
   const image=new Image();image.src=p(a).art;await image.decode();
   return {rest:p(a).art!==p(b).art,expression:p(a).variants.lift.art!==p(b).variants.lift.art,eyeUnchanged:eye(a).art===eye(b).art,hires:image.naturalWidth===p(a).w*2};
  },recipe);
  assert.deepEqual(proof,{rest:true,expression:true,eyeUnchanged:true,hires:true});
  await edit('Boy');await modal.getByRole('button',{name:'Cinematic artwork',exact:true}).click();
  await modal.getByText('Local render · current',{exact:true}).waitFor();
  await modal.getByRole('button',{name:'Apply to character',exact:true}).click();await modal.waitFor({state:'hidden',timeout:120000});
  doc=await save();
  assert.equal(doc.actors.find(a=>a.name==='Boy').chibiRig.meta.characterComposition.appearance,'cinematic');
  assert.deepEqual(doc.planning.casting,fixture.planning.casting);
  await open(doc);await edit('Granny');
  assert.equal(await modal.getByRole('button',{name:'Cinematic artwork',exact:true}).getAttribute('aria-pressed'),'true');
  await modal.getByRole('button',{name:'Close-up',exact:true}).click();
  await modal.getByText('Local render · current',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  if(process.env.LTK_CHARACTER_PROJECT)await fs.writeFile(process.env.LTK_CHARACTER_PROJECT,JSON.stringify(doc));
  console.log('Character surface: real UI comparison, paint on layer, undo/redo, high-density expressions, preservation of performances, two cast upgrades, save/reopen and no remote requests passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
