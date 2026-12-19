const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.LTK_STUDIO_URL||'http://127.0.0.1:18786');await page.locator('#lom-projects').waitFor();
    const source=JSON.parse(await fs.readFile(process.env.LTK_GRANNY_PROJECT,'utf8'));
    const api=async (request,route='lom')=>page.evaluate(async({request,route})=>{
      const {token}=await fetch('/api/status').then(r=>r.json());
      const res=await fetch('/api/'+route,{method:'POST',headers:{'X-Studio-Token':token},body:JSON.stringify(request)});
      const data=await res.json();return {ok:res.ok,data};
    },{request,route});
    await page.locator('#project-file').setInputFiles({name:'Granny source.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))});
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
    const sourceProject=(await api({action:'list'})).data.projects.find(x=>x.title===source.title);
    await page.locator('[data-tab="Nevaeh"]').click();
    await page.getByRole('button',{name:'Create and animate Scene 01'}).click();
    await page.getByRole('button',{name:'Create database production'}).waitFor({timeout:30000});
    const projectsBefore=(await api({action:'list'})).data.projects;
    assert.equal(projectsBefore.filter(x=>x.kind==='Studio.Project').length,1);
    const unauthorized=await api({lom:{action:'applyProgram'}},'nevaeh');assert.equal(unauthorized.ok,false);
    await page.getByRole('button',{name:'Create database production'}).click();
    await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Nevaeh created the evaluated database production'),{},{timeout:30000});
    const prod=(await api({action:'list'})).data.projects.find(x=>x.title.includes('Nevaeh Scene 01'));
    assert.ok(prod);assert.equal(prod.origin_project,sourceProject.id);
    const before=(await api({action:'open',project:prod.id})).data.document;
    assert.equal(before.shots.length,8);assert.equal(before.actors.length,2);
    assert.deepEqual((await api({action:'open',project:sourceProject.id})).data.document,source);
    const frames=await page.evaluate(async doc=>{
      const {stage,loadArt}=await import('/scene.mjs');await loadArt(doc);
      const c=document.createElement('canvas');c.width=640;c.height=360;
      return [0,9,11,15.4,19,24,26,28,29.5,32.5,35.5,38.5,40.5].map(t=>{stage(c,doc,t,null,false,true);return c.toDataURL();});
    },before);
    assert.equal(new Set(frames).size,13);
    // Actual visual object editor edits camera lens, then commits the identical review.
    await page.locator('#lom-projects').click();const dialog=page.locator('#lom-browser');
    await dialog.getByRole('button',{name:'Procedural composition'}).click();
    await dialog.getByLabel('coverage parameters').fill(JSON.stringify({lensScale:1.25,profile:'granny-opening'}));
    await dialog.getByRole('button',{name:'Preview node changes'}).click();
    await dialog.getByRole('button',{name:'Apply evaluated revision'}).waitFor();
    assert.equal((await api({action:'open',project:prod.id})).data.document.shots[0].focal,40);
    await dialog.getByRole('button',{name:'Apply evaluated revision'}).click();
    await dialog.getByText('Procedural production revision committed.').waitFor({timeout:30000});
    let after=(await api({action:'open',project:prod.id})).data.document;
    assert.equal(after.shots[0].focal,50);assert.deepEqual(after.actors,before.actors);
    await dialog.locator('summary').filter({hasText:'Lightek source'}).click();
    const src=dialog.getByLabel('Lightek source');await src.fill((await src.inputValue()).replace('"lensScale":1.25','"lensScale":1.5'));
    await dialog.getByRole('button',{name:'Preview Lightek source'}).click();
    await dialog.getByRole('button',{name:'Apply evaluated revision'}).click();
    await dialog.getByText('Procedural production revision committed.').waitFor({timeout:30000});
    after=(await api({action:'open',project:prod.id})).data.document;assert.equal(after.shots[0].focal,60);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({nevaehActualPreview:true,reviewedDatabaseCommit:true,privateSourceUnchanged:true,uniqueRenderedFrames:13,nodeLens:50,sourceLens:60,actorsPreserved:true,unauthorizedWriteRejected:true}));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
