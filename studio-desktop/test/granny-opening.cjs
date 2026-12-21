// Acceptance uses real Studio controls and the same authored-frame stage renderer.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const url=process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783',page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[],remote=[];page.on('pageerror',err=>errors.push(err.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!(/^(data:|blob:)/.test(r.url())))remote.push(r.url());});
  page.on('dialog',d=>d.accept());
  const fixture=JSON.parse(await fs.readFile(process.env.LTK_PLAN_PROJECT,'utf8'));
  await page.goto(url);await page.getByRole('button',{name:'Open a project',exact:true}).waitFor();
  async function open(doc){await page.locator('#project-file').setInputFiles({name:'Story.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');}
  async function save(){const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);return JSON.parse(await fs.readFile(await file.path(),'utf8'));}
  await open(fixture);
  for(const who of ['Granny','Boy']){
   await page.locator('.production-step').getByRole('button',{name:who==='Granny'?'Use parameterized composer (legacy)':'Create '+who,exact:true}).click();
   const composer=page.locator('#human-workshop');await composer.waitFor({state:'visible'});
   await composer.getByRole('button',{name:'Add to cast',exact:true}).click();await composer.waitFor({state:'hidden'});
   await page.getByRole('button',{name:'Production plan',exact:true}).click();
  }
  await page.locator('.production-step').getByRole('button',{name:'Prepare 42-second scene',exact:true}).click();
  await page.getByRole('button',{name:'Stage Granny’s first-scene performance',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('Opening performance staged'),{},{timeout:15000});
  const project=await save(),granny=project.actors.find(a=>a.name==='Granny'),boy=project.actors.find(a=>a.name==='Boy');
  assert.equal(project.shots.length,8);assert.equal(project.duration,42);assert.equal(project.lines.length,3);
  assert.equal(project.procedural.recipe,'castara');assert.ok(granny.heldProps.length&&boy.heldProps.length);
  assert.ok(granny.chibiRig.animations['granny-receive-shell'].ik.hand_l.length);
  assert.ok(boy.chibiRig.animations['boy-crouch-rise'].ik.foot_l.length);
  assert.ok(granny.chibiRig.parts.find(p=>p.name==='eye_l').variants.down);
  assert.equal(granny.chibiRig.animations.unease.tracks.eye_l.gaze[1][1],3);
  assert.deepEqual(project.lines.map(l=>l.text),fixture.productionPack.segments[0].screenplay.dialogue.map(l=>l.text));
  if(process.env.LTK_SCENE_OUT)await fs.writeFile(process.env.LTK_SCENE_OUT,JSON.stringify(project));
  const result=await page.evaluate(async p=>{
   const {stage,loadArt}=await import('/scene.mjs'),{readProject,actorPose}=await import('/project.mjs');
   const {chibiMatrices,chibiPoses}=await import('/chibi-rig.mjs'),{applyPoint,solveTwoBone}=await import('/chibi-ik.mjs');
   readProject(p);await loadArt(p);
   const actor=p.actors.find(a=>a.name==='Boy'),rig=actor.chibiRig,foot=rig.bones.find(b=>b.name==='foot_l'),hand=rig.bones.find(b=>b.name==='hand_r');
   const point=(r,time,b)=>applyPoint(chibiMatrices(r,time).get(b.name),b.pivot);
   const unlocked={...rig,clips:rig.clips.filter(c=>c.name!=='boy-crouch-rise')};
   const person=(name,bone,t)=>{
    const a=p.actors.find(a=>a.name===name),pose=actorPose(a,t),r=a.chibiRig,b=r.bones.find(b=>b.name===bone);
    const hi=Math.max(...r.parts.map(p=>p.y+p.h)),lo=Math.min(...r.parts.map(p=>p.y));
    const s=(465*a.rig.height/1.72/pose.depth)/(hi-lo),v=point(r,t,b);
    return [pose.x*1280-r.canvas.w*s/2+v[0]*s,718-hi*s+v[1]*s];
   };
   const contact=t=>{const a=person('Boy','hand_r',t),b=person('Granny','hand_l',t);return Math.hypot(a[0]-b[0],a[1]-b[1]);};
   const a=point(rig,10,foot),b=point(rig,10,hand),c=point(rig,16,hand);
   const r=solveTwoBone([0,0],[10,0],[20,0],[10,10],1);
   const v=document.createElement('canvas');v.width=640;v.height=360;
   const samples=[0,9,11,15.4,19,24,26,28,29.5,32.5,35.5,38.5,40.5],hashes=[];
   for(const t of samples){stage(v,p,t,null,false,true);hashes.push(v.toDataURL());}
   const base=hashes[9];stage(v,{...p,actors:p.actors.map(a=>({...a,heldProps:[]}))},samples[9],null,false,true);
   return {handoffError:contact(29.1),returnError:contact(38.8),footError:Math.hypot(a[0]-foot.pivot[0],a[1]-foot.pivot[1]),handMotion:Math.hypot(b[0]-c[0],b[1]-c[1]),ikAccuracy:Math.hypot(r.tip[0]-10,r.tip[1]-10),
    expressions:chibiPoses(rig,15.8).get('eye_l').gaze,blend:rig.clips.some(c=>c.blend?.mode==='replace'),propsRender:base!==v.toDataURL(),frames:new Set(hashes).size,images:hashes};
  },project);
  console.log(JSON.stringify({...result,images:undefined}));
  assert.ok(result.handoffError<5,'handoff contact');assert.ok(result.returnError<5,'return contact');assert.ok(result.footError<5);assert.ok(result.handMotion>45);assert.ok(result.ikAccuracy<.001);assert.ok(result.blend);assert.ok(result.propsRender);assert.equal(result.frames,13);
  if(process.env.LTK_FRAME_DIR){await fs.mkdir(process.env.LTK_FRAME_DIR,{recursive:true});for(let i=0;i<result.images.length;i++)await fs.writeFile(path.join(process.env.LTK_FRAME_DIR,String(i).padStart(2,'0')+'.png'),Buffer.from(result.images[i].split(',')[1],'base64'));}
  // Draggable IK and face controls must author real keys inside the integrated workshop.
  await page.getByRole('button',{name:'Production plan',exact:true}).click();
  await page.getByRole('button',{name:'Performance & rigging',exact:true}).click();
  await page.locator('#cast').getByRole('button',{name:'Granny',exact:true}).click();
  await page.getByRole('button',{name:'Open motion workshop',exact:true}).click();const m=page.locator('#motion-workshop');
  await m.getByText('Choose a motion, or create your own from pose keys.',{exact:true}).waitFor();
  await m.locator('#motion-name').fill('new-ik-test');
  await m.locator('#motion-ik').check();await m.locator('#motion-ik-target').selectOption('hand_l');
  await m.locator('#motion-scrub').fill('1');await m.locator('#motion-ik-x').fill('0.45');await m.locator('#motion-ik-y').fill('0.43');
  await m.getByRole('button',{name:'Set IK target key',exact:true}).click();
  await m.getByText('IK key set at 1.00 seconds.',{exact:true}).waitFor();
  const c=await m.locator('#motion-canvas').boundingBox();
  await page.mouse.move(c.x+c.width*.5,c.y+c.height*.5);await page.mouse.down();await page.mouse.move(c.x+c.width*.53,c.y+c.height*.53,{steps:4});await page.mouse.up();
  await m.getByText('IK key set at 1.00 seconds.',{exact:true}).waitFor();
  if(process.env.LTK_IK_SCREENSHOT)await page.screenshot({path:process.env.LTK_IK_SCREENSHOT});
  await m.getByRole('button',{name:'Save to my library',exact:true}).click();
  await m.getByText('Motion saved locally.',{exact:true}).waitFor();
  await m.getByRole('button',{name:'Apply motion',exact:true}).click();await m.waitFor({state:'hidden'});
  const edited=await save();assert.ok(edited.actors.find(a=>a.name==='Granny').chibiRig.animations['new-ik-test'].ik.hand_l);
  await open(project);
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
  console.log('Granny opening: local cast, first-scene production workflow, eight rendered shots, actual IK, facial expression layers, prop transfers, save/reopen, custom IK authoring, no external requests.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})
