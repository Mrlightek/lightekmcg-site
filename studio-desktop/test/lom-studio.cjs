const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),crypto=require('node:crypto');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 const url=process.env.LTK_STUDIO_URL||'http://127.0.0.1:18786';
 try{
  const page=await b.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const fixture=JSON.parse(await fs.readFile(process.env.LTK_GRANNY_PROJECT,'utf8'));
  await page.goto(url);await page.locator('#lom-projects').waitFor();
  const file=page.locator('#project-file');await file.setInputFiles({name:'Granny.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
  const api=async request=>page.evaluate(async request=>{
    const {token}=await fetch('/api/status').then(r=>r.json());
    const response=await fetch('/api/lom',{method:'POST',headers:{'X-Studio-Token':token},body:JSON.stringify(request)});
    if(!response.ok)throw Error((await response.json()).error);return response.json();
  },request);
  let list=await api({action:'list'}),p=list.projects.find(x=>x.title===fixture.title);
  assert.ok(p);let restored=await api({action:'open',project:p.id});
  assert.deepEqual(restored.document,fixture);
  const samples=[0,9,11,15.4,19,24,26,28,29.5,32.5,35.5,38.5,40.5];
  const frames=await page.evaluate(async ({a,b,samples})=>{
    const {stage,loadArt}=await import('/scene.mjs');
    async function draw(project){
      await loadArt(project);
      const cv=document.createElement('canvas');cv.width=640;cv.height=360;
      return samples.map(t=>{stage(cv,project,t,null,false,true);return cv.toDataURL();});
    }
    return [await draw(a),await draw(b)];
  },{a:fixture,b:restored.document,samples});
  assert.deepEqual(frames[0],frames[1]);assert.equal(new Set(frames[0]).size,13);
  await page.locator('#lom-projects').click();const dialog=page.locator('#lom-browser');await dialog.waitFor({state:'visible'});
  await dialog.getByLabel('Object type').selectOption('Camera.Shot');
  await dialog.getByRole('button',{name:'The silent bay Camera.Shot',exact:false}).click();
  const field=dialog.getByLabel('focal',{exact:true});await field.fill('49');await field.blur();
  await dialog.getByRole('button',{name:'Apply object changes'}).click();
  await dialog.getByText('Object changes committed to the production.').waitFor();
  restored=await api({action:'open',project:p.id});assert.equal(restored.document.shots[0].focal,49);
  assert.deepEqual(restored.document.actors,fixture.actors);
  await dialog.getByRole('button',{name:'Back to objects'}).click();
  await dialog.getByRole('button',{name:'Undo revision'}).click();await dialog.getByText('Previous revision restored.').waitFor();
  assert.deepEqual((await api({action:'open',project:p.id})).document,fixture);
  await dialog.getByRole('button',{name:'Redo revision'}).click();await dialog.getByText('Revision reapplied.').waitFor();
  assert.equal((await api({action:'open',project:p.id})).document.shots[0].focal,49);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.reload();await page.locator('#lom-projects').click();
  await dialog.getByRole('button',{name:'Open production',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
  await page.locator('#lom-projects').click();
  const [download]=await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'Export project copy'}).click()]);
  const doc=JSON.parse(await fs.readFile(await download.path(),'utf8'));assert.equal(doc.shots[0].focal,49);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({pixelIdenticalFrames:13,cameraObjectEdit:49,unrelatedCastPreserved:true,undo:true,redo:true,reopen:true,portableCopy:true,frameHash:crypto.createHash('sha256').update(frames[0].join('')).digest('hex'),stats:await api({action:'stats'})}));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
