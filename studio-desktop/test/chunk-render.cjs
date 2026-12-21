const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');

(async()=>{
  const {compilePhysics}=await import('../web/chunk-physics.mjs');
  const cast=[{actor:'nevaeh',name:'Nevaeh'},{actor:'havic',name:'Havic James'}];
  assert.equal(compilePhysics('No cues. [FX: flash_hit]',cast,72),undefined);
  assert.equal(compilePhysics('[PHYS: none]',cast,72),undefined);
  const cues=compilePhysics('[PHYS: collide @ .5 actor=Nevaeh with="Havic James" wind=0,1,0 preroll=4] [PHYS: none @ 2]',cast,72);
  assert.deepEqual(cues.map(({name,at,actor,partner,wind,preroll})=>({name,at,actor,partner,wind,preroll})),[
    {name:'collide',at:12,actor:0,partner:1,wind:[0,1,0],preroll:4},
    {name:'none',at:48,actor:-1,partner:-1,wind:[0,0,0],preroll:0}
  ]);
  assert.throws(()=>compilePhysics('[PHYS: bounce wind=0,21,0]',cast,72),/wind needs/);
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(30000);
    const native=key=>page.evaluate(key=>window.lightekNativeCommand(key),key);
    const button=name=>page.getByRole('button',{name,exact:true});
    const download=async trigger=>{
      const [file]=await Promise.all([page.waitForEvent('download'),trigger()]);
      return file.path();
    };
    const save=async()=>JSON.parse(await fs.readFile(await download(()=>native('save')),'utf8'));
    const open=async project=>{
      await page.locator('#project-file').setInputFiles({name:'Chunk.ltkstudio',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify(project))});
      await page.getByText('Project opened',{exact:true}).waitFor();
    };
    const scrub=at=>page.locator('#scrub').evaluate((slider,at)=>{
      slider.value=at;slider.dispatchEvent(new Event('input',{bubbles:true}));
    },at);
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    await native('sample');await page.getByText('Signed example opened',{exact:true}).waitFor();
    const sample=await save();
    await open({...sample,duration:4,music:false,lines:[],titles:[],
      shots:[{id:'master',name:'Master shot',start:0,focal:35,target:'both'},
        {id:'manual',name:'Authored insert',start:1.5,focal:60,target:'both'}]});
    await native('storyboard');
    await button('Add scene block').click();
    await page.getByLabel('Scene action').fill('The cast waits by the door. [FX: flash_hit @ .1 + .24] [BEAT: nevaeh @ .5 x=.55 scale=1.1] [PHYS: bounce @ .2 actor=Nevaeh preroll=3]');
    await page.getByLabel('Duration (frames)').fill('72');
    await page.getByLabel('Video backend',{exact:true}).selectOption('pluggable_ai_video');
    await page.getByLabel('Select block for render').check();
    await page.getByLabel('Batch render quality').selectOption('draft');
    await button('Queue Selected Blocks').click();
    await page.getByText('1 storyboard video chunks queued',{exact:true}).waitFor();
    await page.getByText('DRAFT',{exact:true}).waitFor();
    await page.getByLabel('Chunk quality').selectOption('final');
    await page.getByText('FINAL',{exact:true}).waitFor();
    const seconds=page.getByLabel('Seconds per chunk',{exact:true});
    await seconds.fill('1');await seconds.press('Enter');
    await button('Open Storyboard').click();
    await button('Queue Entire Storyboard').click();
    await page.getByText('3 storyboard video chunks queued',{exact:true}).waitFor();
    const jobs=page.locator('.chunk-job');
    await jobs.first().getByLabel('Chunk backend').selectOption('headless_blender');
    await jobs.first().getByText(/Physics queued/).waitFor();
    await jobs.first().getByRole('button',{name:'Cancel Chunk',exact:true}).click();
    await button('Clear Physics Cache').click();
    await page.getByText('Physics cache cleared',{exact:true}).waitFor();
    await page.getByLabel('Queued quality').selectOption('final');
    await jobs.nth(1).getByText('FINAL',{exact:true}).waitFor();
    await jobs.nth(1).getByLabel('Chunk quality').selectOption('draft');
    await jobs.nth(1).getByText('DRAFT',{exact:true}).waitFor();
    await button('Run Chunk Queue').click();
    await page.getByText(/Picture placed/).waitFor({timeout:12000});
    await page.getByText(/A Picture clip already occupies this range/).first().waitFor();
    assert.equal(await page.locator('.clip.picture.media').count(),1);
    assert.equal(await page.locator('[data-shot="manual"]').count(),2); // Bin and timeline.
    const draftProject=await save();
    const draftShot=draftProject.shots.find(shot=>shot.media);
    assert.equal(draftShot.media.quality,'draft');
    await jobs.filter({hasText:'Picture placed'}).getByRole('button',{name:'Promote to Final'}).click();
    const finalRow=jobs.last();
    await finalRow.getByText(/Picture placed/).waitFor();
    await finalRow.getByText('FINAL',{exact:true}).waitFor();
    const current=await save();
    const finalShot=current.shots.find(shot=>shot.media);
    assert.equal(finalShot.id,draftShot.id);
    assert.equal(finalShot.media.quality,'final');
    assert.notEqual(finalShot.media.id,draftShot.media.id);
    assert.deepEqual(finalShot.edit,draftShot.edit);
    assert.deepEqual(current.shots.find(shot=>shot.id==='manual'),draftProject.shots.find(shot=>shot.id==='manual'));
    const {placementProblem}=await import('../web/chunk-render.mjs');
    const block=draftProject.storyboard.blocks[0];
    const finalJob={episodeId:current.videoRender.episodeId,promotionOf:draftShot.media.id,blockId:block.id,startFrame:0,endFrame:24,
      startOffset:0,profileId:null,profileStamp:'{}',blockStamp:JSON.stringify([block.id,block.frames,block.text,block.action,block.actor,block.shot,block.castTags??{}])};
    assert.equal(placementProblem(draftProject,finalJob),null);
    const trimmed={...draftProject,shots:draftProject.shots.map(shot=>shot===draftShot?{...shot,edit:{...shot.edit,length:18}}:shot)};
    assert.match(placementProblem(trimmed,finalJob),/edited or removed/);
    const deleted={...draftProject,shots:draftProject.shots.filter(shot=>shot!==draftShot)};
    assert.match(placementProblem(deleted,finalJob),/edited or removed/);
    assert.equal(current.shots.find(shot=>shot.id==='manual').start,1.5);
    const media=current.shots.find(shot=>shot.media).media;
    assert.ok(media.generatedAudio);
    assert.deepEqual(media.overlays,[{name:'flash_hit',at:2,frames:6}]);
    assert.equal(media.frames,24);
    const rendered=await download(()=>finalRow.getByRole('button',{name:'Save Chunk MP4'}).click());
    const codecs=execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name','-of','csv=p=0',rendered],{encoding:'utf8'});
    assert.deepEqual(codecs.trim().split(/\s+/),['h264','aac']);
    await open(current);
    await scrub(3);
    const video=page.locator('#chunk-preview');
    await video.waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelector('#chunk-preview').readyState>=2);
    const proxyFX=page.locator('#chunk-effects');
    await proxyFX.waitFor({state:'visible'});
    assert.ok(await proxyFX.evaluate(canvas=>canvas.getContext('2d').getImageData(300,170,1,1).data[3])>120);
    await page.locator('.clip.picture.media').click();
    const overlays=page.getByLabel('Chunk FX overlays');
    await overlays.uncheck();
    await proxyFX.waitFor({state:'hidden'});
    const output=await download(()=>native('export'));
    const pcm=execFileSync('ffmpeg',['-v','error','-i',output,'-map','0:a:0','-ar','48000','-f','s16le','-']);
    const peak=(a,b)=>{
      let max=0;
      for(let i=a*96000;i<b*96000;i+=2)max=Math.max(max,Math.abs(pcm.readInt16LE(i)));
      return max;
    };
    assert.ok(peak(.2,.7)>200);
    assert.ok(peak(1.8,2.3)<50);
    const pixel=execFileSync('ffmpeg',['-v','error','-ss','0.2','-i',output,'-frames:v','1','-vf','crop=2:2:450:200,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-']);
    assert.ok(pixel[2]>150&&pixel[0]<40);
    assert.deepEqual(errors,[]);
    console.log('Verified Storyboard chunks, manual Picture protection, saved queue media, clip preview, and H.264/AAC export.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
