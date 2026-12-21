const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {chromium}=require('playwright');

(async()=>{
  const {sample,readProject}=await import('../web/project.mjs');
  const {newBible,newBibleCharacter,compileBibleScene}=await import('../web/series-bible.mjs');
  const {directorDraft,applyDirectorDraft}=await import('../web/storyboard-director.mjs');
  const {bindStoryboard,boardShotId}=await import('../web/storyboard.mjs');
  const {boardCamera}=await import('../web/storyboard-camera.mjs');
  const {planChunks,placementProblem}=await import('../web/chunk-render.mjs');
  const scene=sample();
  const profile=newBible('spoof','Nerd Gang','spoof');
  profile.characters=scene.actors.map(actor=>newBibleCharacter(actor.id+'-bible',actor));
  profile.style.lighting='Soft amber key and fill.';
  profile.style.negative='No flashes.';
  const master={id:'master',name:'Master shot',start:0,focal:35,target:'both'};
  const script='INT. WAITING ROOM - DAY\n\nNevaeh walks through the door.\n\nNEVAEH\nI signed it.\n\nHAVIC\nYou did what?\n\nNevaeh reacts.\n\nEXT. ROOFTOP - DAY\n\nHavic waits.';
  const project={...scene,duration:24,lines:[],shots:[master],
    planning:{script,notes:'',casting:{}},videoRender:{episodeId:'director',chunkSeconds:2,backend:'headless_blender',placed:[]},
    seriesBibles:{active:profile.id,profiles:[profile],assets:{}}};
  const options={mode:'script',source:'plan',approach:'tension'};
  const draft=directorDraft(project,options);
  assert.deepEqual(draft.blocks.map(block=>block.text).filter(Boolean),['I signed it.','You did what?']);
  assert.equal(draft.blocks[0].shot,'wide');
  assert.equal(draft.blocks[draft.blocks.length-1].shot,'reaction');
  assert.ok(draft.blocks.every(block=>block.frames>=48&&block.frames<=96&&block.director.focal<=50));
  assert.equal(draft.blocks[1].director.move,'snapLeft');
  assert.equal(draft.blocks[2].castTags.spoof[0],'nevaeh-bible');
  assert.ok(draft.blocks.every(block=>block.director.axis==='stage-front'));
  assert.deepEqual(directorDraft(project,options),draft);
  assert.ok(directorDraft(project,{...options,planScene:1}).blocks[0].action.includes('ROOFTOP'));
  const concept=directorDraft(project,{mode:'concept',source:'input',approach:'comedy',
    input:'Nevaeh falls from the ledge. Havic slams the door. Nevaeh reacts.'});
  assert.ok(concept.blocks[0].director.cues.includes('[PHYS: rigid_drop'));
  assert.ok(!concept.blocks[1].director.cues.includes('flash_hit'));
  let nextID=0;
  const board=applyDirectorDraft(project,draft,false,0,()=>String(++nextID));
  const bound={...project,storyboard:board,...bindStoryboard({...project,storyboard:board},24)};
  readProject(bound);
  assert.equal(bound.lines.length,2);
  assert.equal(bound.shots.length,board.blocks.length);
  assert.equal(bound.shots[1].move,'snapLeft');
  assert.equal(bound.shots[1].edit.length,board.blocks[1].frames);
  const renderedBlock=board.blocks[1];
  const prompt=compileBibleScene(project,renderedBlock,boardCamera(renderedBlock),2).prompt;
  assert.match(prompt,/Snap left/);
  assert.match(prompt,/Soft amber key/);
  const assetsOnly={...bound,actors:bound.actors.map(actor=>({...actor,art:'data:image/png;base64,AAAA'}))};
  const batch=await planChunks(assetsOnly,new Set([renderedBlock.id]),{id:()=>String(++nextID)});
  assert.ok(batch.jobs.every(job=>job.camera.move==='snapLeft'&&job.camera.directed));
  assert.equal(placementProblem(bound,batch.jobs[0]),null);
  const adjustedCamera={...bound,shots:bound.shots.map(shot=>shot.id===boardShotId(renderedBlock.id)?{...shot,focal:52}:shot)};
  assert.match(placementProblem(adjustedCamera,batch.jobs[0]),/already occupies/);
  const manual={...bound.shots[1],id:'manual'};
  const conflict={...bound,shots:bound.shots.map(shot=>shot.id===boardShotId(renderedBlock.id)?manual:shot)};
  assert.throws(()=>bindStoryboard(conflict,24),/overlaps an existing Picture/);
  const detached={...bound,storyboard:{...board,blocks:board.blocks.map((block,n)=>n===1?{...block,detached:true}:block)}};
  const alt=directorDraft(detached,{mode:'redirect',source:'board',approach:'drama'});
  assert.equal(alt.blocks[1],detached.storyboard.blocks[1]);
  assert.deepEqual(alt.blocks.map(({action,text,frames,id})=>[action,text,frames,id]),
    board.blocks.map(({action,text,frames,id})=>[action,text,frames,id]));
  const model={shots:draft.blocks.map(()=>({shot:'medium',move:'push',mood:'Keep steady.',action:'Discard this rewrite.'}))};
  assert.deepEqual(directorDraft(project,options,model).blocks.map(block=>block.text),draft.blocks.map(block=>block.text));
  assert.throws(()=>directorDraft(project,options,{shots:model.shots.map(shot=>({...shot,subject:'unknown'}))}),/invalid camera/);

  const browser=await chromium.launch({headless:true,executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:900}});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.webkit={messageHandlers:{storyboardModel:{postMessage({request,context}){
        window.__directorContext=context;
        setTimeout(()=>window.lightekStoryboardModelResult(request,{plan:{shots:context.beats.map(()=>({
          shot:'medium',move:'push',mood:'Coverage from the model.',action:'Model-suggested action.'
        }))}}),20);
      }}}};
    });
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    const native=command=>page.evaluate(command=>window.lightekNativeCommand(command),command);
    const save=async()=>{
      const [file]=await Promise.all([page.waitForEvent('download'),native('save')]);
      return JSON.parse(await fs.readFile(await file.path(),'utf8'));
    };
    await page.locator('#project-file').setInputFiles({name:'test.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.getByText('Project opened',{exact:true}).waitFor();
    await native('storyboard');
    await page.getByText('AI Director',{exact:true}).click();
    const button=name=>page.getByRole('button',{name,exact:true});
    await page.getByLabel('Director mode').selectOption('script');
    await page.getByLabel('Director source').selectOption('plan');
    await button('Generate shot list').click();
    assert.equal(await page.locator('#board-director-preview li').count(),5);
    await button('Apply to Storyboard').click();
    assert.equal((await save()).shots.length,1);
    await button('Apply to timeline').click();
    assert.equal((await save()).lines.length,2);
    await page.getByLabel('Director mode').selectOption('redirect');
    await page.getByLabel('Director source').selectOption('board');
    await page.getByLabel('Director engine').selectOption('model');
    await button('Generate shot list').click();
    await page.getByText(/Coverage from the model/).first().waitFor();
    assert.equal(await page.evaluate(()=>window.__directorContext.bible.name),'Nerd Gang');
    await button('Apply to Storyboard').click();
    const redirected=await save();
    assert.deepEqual(redirected.storyboard.blocks.map(block=>block.text),board.blocks.map(block=>block.text));
    assert.ok(redirected.storyboard.blocks.every(block=>block.director.move==='push'));
    assert.ok(!redirected.storyboard.blocks.some(block=>block.action==='Model-suggested action.'));
    await page.getByLabel('Director mode').selectOption('concept');
    await page.getByLabel('Director engine').selectOption('rules');
    await page.getByLabel('Director input').fill('Havic walks up to Nevaeh.');
    await button('Generate shot list').click();
    await button('Append Beats').click();
    assert.equal((await save()).storyboard.blocks.length,8);
    assert.deepEqual(errors,[]);
    console.log('Verified all three Director modes, locked Bible context, optional model bridge, timeline isolation, and chunk metadata.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
