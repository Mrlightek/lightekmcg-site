// End-to-end production acceptance using the actual Studio UI and renderer.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[],external=[];
  const url=process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783';
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!(/^(data:|blob:)/.test(r.url())))external.push(r.url());});
  const fixture=process.env.LTK_PLAN_PROJECT?JSON.parse(await fs.readFile(process.env.LTK_PLAN_PROJECT,'utf8')):await import('../web/project.mjs').then(({blankProject})=>({...blankProject({title:'Production acceptance',show:'Studio original'}),planning:{script:'Title: Production acceptance\n\nEXT. YARD - DUSK\n\n[[SHOT 0 ESTABLISH]]\nA quiet yard.\n\nGRANNY\nYou found it.\n\nBOY\nYes.',notes:'',casting:{}},productionPack:{kind:'production_template',title:'Granny’s Story',segments:[{name:'The silent shell',duration_seconds:42}]},showBible:{kind:'show_bible',title:'Granny’s Story',body:{characters:[{name:'BOY'},{name:'GRANNY'}]}}}));
  async function open(doc){await page.locator('#project-file').setInputFiles({name:'Story.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');}
  async function save(){const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);return JSON.parse(await fs.readFile(await file.path(),'utf8'));}
  const changed=async(id,prev)=>page.waitForFunction(([i,p])=>document.getElementById(i).toDataURL()!==p,[id,prev]);
  const pixels=id=>page.locator('#'+id).evaluate(c=>c.toDataURL());
  await page.goto(url);await page.getByRole('button',{name:'Open a project',exact:true}).waitFor();await open(fixture);
  await page.locator('.production-step').getByRole('button',{name:'Create Granny',exact:true}).click();
  const human=page.locator('#human-workshop');await human.waitFor({state:'visible'});
  await human.getByRole('button',{name:'Close-up',exact:true}).click();
  await human.locator('#human-feature').selectOption('nose');const before=await pixels('human-preview');
  await human.locator('#human-part-library').selectOption('slender');await changed('human-preview',before);
  await human.locator('#human-part-name').fill('Story bridge');await human.getByRole('button',{name:'Save part',exact:true}).click();
  await human.getByText('Anatomical part saved in the local library.',{exact:true}).waitFor();
  // Drop the selected shape and reapply the saved reusable component.
  const slender=await pixels('human-preview');
  await human.locator('#human-part-library').selectOption('broad');await changed('human-preview',slender);
  await human.locator('#human-part-library').selectOption({label:'Story bridge (saved)'});
  await page.waitForFunction(p=>document.getElementById('human-preview').toDataURL()===p,slender);
  await human.getByRole('button',{name:'Add to cast',exact:true}).click();await human.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Production plan',exact:true}).click();
  await page.locator('.production-step').getByRole('button',{name:'Create Boy',exact:true}).click();await human.waitFor({state:'visible'});
  assert.equal(await human.locator('#human-foundation').inputValue(),'child');
  await human.getByRole('button',{name:'Add to cast',exact:true}).click();await human.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Production plan',exact:true}).click();
  await page.locator('.production-step').getByRole('button',{name:'Prepare 42-second scene',exact:true}).click();
  await page.locator('.production-step').getByRole('button',{name:'Open set builder',exact:true}).click();
  // Open actual actor motion workshop from rig panel.
  await page.locator('#cast').getByRole('button',{name:'Granny',exact:true}).click();
  await page.getByRole('button',{name:'Open motion workshop',exact:true}).click();const motion=page.locator('#motion-workshop');await motion.waitFor({state:'visible'});
  await motion.getByText('Choose a motion, or create your own from pose keys.',{exact:true}).waitFor();
  await motion.locator('#motion-source').selectOption('actor:smile');await motion.getByRole('button',{name:'Load performance',exact:true}).click();
  await motion.getByRole('button',{name:'Full body / face',exact:true}).click();const neutral=await pixels('motion-canvas');
  await motion.locator('#motion-scrub').fill('1.2');await changed('motion-canvas',neutral);
  if(process.env.LTK_MOTION_SCREENSHOT)await page.screenshot({path:process.env.LTK_MOTION_SCREENSHOT});
  await motion.locator('#motion-name').fill('granny-smile-nod');
  await motion.locator('#motion-bone').selectOption('head');await motion.locator('#motion-rotate').fill('12');
  await motion.getByRole('button',{name:'Set pose key',exact:true}).click();
  await motion.getByRole('button',{name:'Save to my library',exact:true}).click();await motion.getByText('Motion saved locally.',{exact:true}).waitFor();
  await motion.getByRole('button',{name:'Apply motion',exact:true}).click();await motion.waitFor({state:'hidden'});
  assert.ok(await page.locator('.clip.animation').filter({hasText:'granny-smile-nod'}).count());
  // Apply a custom effect from the real stage and verify timeline and renderer.
  await page.locator('[data-mode="stage"]').click();
  await page.locator('#tabs [data-tab="Camera"]').click();
  await page.getByRole('button',{name:'Open graphics & effects workshop',exact:true}).click();
  const fx=page.locator('#effects-workshop');await fx.waitFor({state:'visible'});
  await fx.locator('#effect-source').selectOption('built:shockwave');await fx.getByRole('button',{name:'Load effect',exact:true}).click();
  await fx.locator('#effect-name').fill('Shell pulse');
  const initial=await pixels('effect-preview');await fx.locator('#effect-scrub').fill('1.15');await changed('effect-preview',initial);
  await fx.locator('#effect-key-scale').fill('0.9');
  await fx.getByRole('button',{name:'Set keys at playhead',exact:true}).click();
  await fx.getByRole('button',{name:'Save to my library',exact:true}).click();await fx.getByText('Custom effect saved locally.',{exact:true}).waitFor();
  if(process.env.LTK_EFFECT_SCREENSHOT)await page.screenshot({path:process.env.LTK_EFFECT_SCREENSHOT});
  await fx.getByRole('button',{name:'Apply to scene',exact:true}).click();await fx.waitFor({state:'hidden'});
  await page.locator('.clip[data-scene-effect]').filter({hasText:'Shell pulse'}).waitFor();
  const doc=await save(),granny=doc.actors.find(a=>a.name==='Granny'),boy=doc.actors.find(a=>a.name==='Boy');
  assert.equal(granny.chibiRig.meta.characterComposition.nodes.find(n=>n.id==='face').params.parts.nose,'slender');
  assert.equal(boy.chibiRig.meta.characterComposition.template,'child');
  assert.notEqual(granny.art,boy.art);
  assert.equal(granny.chibiRig.animations['granny-smile-nod'].tracks.head.rotate.find(r=>Math.abs(r[0]-1.2)<.005)[1],12);
  assert.ok(granny.chibiRig.clips.some(c=>c.name==='granny-smile-nod'));
  assert.equal(doc.effects[0].tracks.scale.find(r=>Math.abs(r[0]-1.15)<.005)[1],.9);
  const result=await page.evaluate(async doc=>{
    const {stage,loadArt}=await import('/scene.mjs');const {readProject}=await import('/project.mjs');const {chibiPoses,chibiArtSources,drawChibi}=await import('/chibi-rig.mjs');const {newHumanGraph,humanSetPart}=await import('/human-character-graph.mjs');const {compileHuman}=await import('/human-character-painter.mjs');
    readProject(doc);await loadArt(doc);const c=document.createElement('canvas');c.width=640;c.height=360;
    const at=doc.effects[0].start+1.15;stage(c,doc,at,null,false,true);const withFx=c.toDataURL();stage(c,{...doc,effects:[]},at,null,false,true);const without=c.toDataURL();
    const a=doc.actors[0],r=a.chibiRig,preview={...r,clips:[{name:'smile',start:0,duration:2.4}]};
    const shapes=chibiPoses(preview,1.2).get('mouth').shape;
    const man=compileHuman(newHumanGraph('man')),woman=compileHuman(newHumanGraph('adult'));
    return {effectRenders:withFx!==without,mouthShape:shapes,browMoves:chibiPoses(preview,1.2).get('brow_l').translate[1]!==0,
      distinctArt:man.art!==woman.art,distinctFoot:man.rig.parts.find(p=>p.name==='shin_l').art!==woman.rig.parts.find(p=>p.name==='shin_l').art,
      manBones:man.rig.bones.length};
  },doc);
  assert.deepEqual(result,{effectRenders:true,mouthShape:1,browMoves:true,distinctArt:true,distinctFoot:true,manBones:22});
  await open(doc);
  await page.getByRole('button',{name:'Camera cuts & framing',exact:true}).click();
  await page.locator('.clip[data-scene-effect]').filter({hasText:'Shell pulse'}).waitFor();
  await page.locator('.clip[data-scene-effect]').filter({hasText:'Shell pulse'}).click();await fx.waitFor({state:'visible'});
  assert.equal(await fx.locator('#effect-name').inputValue(),'Shell pulse');
  await fx.getByRole('button',{name:'Close',exact:true}).click();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('Production libraries: component replacement and catalog reuse; child cast; custom facial motion keys, local catalog, clip placement; authored VFX keys and stage delivery pixels, reopen/edit, and distinct adult foundations verified without external requests.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
