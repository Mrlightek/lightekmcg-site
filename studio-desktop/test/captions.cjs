const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');

(async()=>{
  const {importSRT,exportSRT,generateCaptions,activeCaptionWord}=await import('../web/captions.mjs');
  const ranges=[[0,24],[72,120]];
  let next=0;
  const uid=()=>String(++next);
  const raw='1\r\n00:00:00,750 --> 00:00:01,250\r\nAcross the cut.\r\n';
  const imported=importSRT(raw,ranges,uid,24);
  assert.deepEqual(imported.map(cue=>[cue.start,cue.length]),[[18,6],[72,6]]);
  assert.equal(exportSRT(imported,ranges,24),'1\r\n00:00:00,750 --> 00:00:01,000\r\nAcross the cut.\r\n\r\n'+
    '2\r\n00:00:01,000 --> 00:00:01,250\r\nAcross the cut.\r\n');
  assert.throws(()=>importSRT('1\n00:00:00,000 --> wrong\nHello',ranges,uid,24),/Invalid SRT/);
  const line={edit:{inFrame:6},utterance:{segments:[{start:0,syllables:[
    {word:'One',word_index:0,start:0,end:250},{word:'Two',word_index:1,start:250,end:550},
    {word:'Three',word_index:2,start:550,end:1000}
  ]}]}};
  const generated=generateCaptions([{start:72,length:18,text:'One Two Three',line}],[],uid,24)[0];
  assert.equal(generated.text,'Two Three');
  assert.equal(activeCaptionWord(generated,74),0);
  assert.equal(activeCaptionWord(generated,84),1);

  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(45000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const native=async name=>page.evaluate(name=>window.lightekNativeCommand(name),name);
    const button=name=>page.getByRole('button',{name,exact:true});
    const download=async trigger=>{
      const [file]=await Promise.all([page.waitForEvent('download',{timeout:90000}),trigger()]);
      return file.path();
    };
    const save=async()=>JSON.parse(await fs.readFile(await download(()=>native('save')),'utf8'));
    const open=async project=>{
      await page.locator('#project-file').setInputFiles({name:'Vertical.ltkstudio',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify(project))});
      await page.getByText('Project opened',{exact:true}).waitFor();
    };
    const scrub=async frame=>page.locator('#scrub').evaluate((slider,frame)=>{
      slider.value=frame;slider.dispatchEvent(new Event('input',{bubbles:true}));
    },frame);
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    await native('sample');
    await page.getByText('Signed example opened',{exact:true}).waitFor();
    const sample=await save();
    const {newBible,portableBible,validateBibleLibrary}=await import('../web/series-bible.mjs');
    const profile=newBible('vertical','Caption test','drama');
    const source={...sample,duration:6,timelineEdited:true,titles:[],music:false,
      seriesBibles:{active:'vertical',profiles:[profile],assets:{}},
      shots:[{id:'picture-a',name:'Opening',start:0,focal:35,target:'both',edit:{length:24,sourceLength:24,inFrame:0}},
        {id:'picture-b',name:'Second',start:3,focal:35,target:'both',edit:{length:48,sourceLength:48,inFrame:0}}],
      lines:[{id:'line',actor:'nevaeh',text:'That cut was quick.',start:3,plannedDuration:1,takes:[],active:null}]};
    await open(source);
    await native('captions');
    await button('Generate from dialogue').click();
    assert.equal(await page.locator('.clip.caption').count(),1);
    await scrub(0);
    await button('Add caption clip').click();
    await page.getByLabel('Caption text',{exact:true}).fill('VERTICAL CAPTION');
    await page.getByLabel('Caption text',{exact:true}).press('Tab');
    const endInput=page.getByLabel('Clip end (exclusive)',{exact:true});
    await endInput.fill('24');await endInput.press('Tab');
    await scrub(12);
    await button('Split at Playhead').click();
    assert.equal(await page.locator('.clip.caption').count(),3);
    await button('Duplicate Clip').click();
    assert.equal(await page.locator('.clip.caption').count(),4);
    await button('Remove Clip').click();
    assert.equal(await page.locator('.clip.caption').count(),3);
    const right=page.locator('.clip.caption').filter({hasText:'VERTICAL CAPTION'}).last();
    const box=await right.boundingBox(),track=await page.locator('.row.ruler .track').boundingBox();
    await button('Snap').click();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+track.width/6,box.y+box.height/2,{steps:5});
    await page.mouse.up();
    const moved=(await save()).captions.find(cue=>cue.text==='VERTICAL CAPTION'&&cue.inFrame===12);
    assert.equal(moved.start,36);
    const startInput=page.getByLabel('Clip start (frame)',{exact:true});
    await startInput.fill('12');await startInput.press('Tab');

    await page.getByLabel('Highlight',{exact:true}).selectOption('none');
    await page.getByLabel('Text color',{exact:true}).fill('#ff00ff');
    await page.getByLabel('Vertical position (%)',{exact:true}).last().fill('66');
    await page.getByLabel('Vertical position (%)',{exact:true}).last().press('Tab');
    await button('Save as Series default').click();
    const captioned=await save();
    assert.equal(captioned.seriesBibles.profiles[0].captionStyle.fill,'#ff00ff');
    assert.equal(captioned.seriesBibles.profiles[0].captionStyle.position,66);
    assert.deepEqual(captioned.shots,source.shots);
    assert.equal(captioned.captions.length,3);
    const portable=portableBible(captioned.seriesBibles,captioned.seriesBibles.profiles[0]);
    validateBibleLibrary({active:portable.profile.id,profiles:[portable.profile],assets:portable.assets});
    assert.equal(portable.profile.captionStyle.fill,'#ff00ff');
    await open(captioned);
    await native('captions');
    const srt=await fs.readFile(await download(()=>button('Export SRT').click()),'utf8');
    assert.match(srt,/00:00:01,000 --> 00:00:02,000\s+That cut was quick/);
    const mp4=await download(()=>native('export'));
    const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',mp4],{encoding:'utf8'}));
    assert.equal(+meta.streams[0].nb_frames,72);
    assert.equal(meta.streams[0].height,540);
    assert.ok(Math.abs(meta.streams[0].width/540-9/16)<.004);
    assert.equal(meta.streams[1].codec_name,'aac');
    const width=meta.streams[0].width,height=meta.streams[0].height;
    const pixels=execFileSync('ffmpeg',['-v','error','-ss','0.3','-i',mp4,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-']);
    let found=0,unsafe=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const offset=(y*width+x)*3;
      if(pixels[offset]>200&&pixels[offset+1]<65&&pixels[offset+2]>195){
        found++;
        if(y<.14*height||y>.83*height||x<.12*width||x>.88*width)unsafe++;
      }
    }
    assert.ok(found>40,'Expected magenta captions in delivered video');
    assert.equal(unsafe,0);
    await page.locator('#caption-file').setInputFiles({name:'Imported.srt',mimeType:'application/x-subrip',buffer:Buffer.from(raw)});
    await page.getByText('2 captions imported',{exact:true}).waitFor();
    assert.equal((await save()).captions.length,5);
    const {captionTrack}=await import('../web/timeline-edit.mjs');
    await open(captioned);
    await native('captions');
    const voice=page.locator('.clip.voice');
    await voice.click();
    const voiceStart=page.getByLabel('Clip start (frame)',{exact:true});
    const voiceEnd=page.getByLabel('Clip end (exclusive)',{exact:true});
    await voiceStart.fill('48');await voiceStart.press('Tab');
    let updated=await save();
    assert.equal(captionTrack(updated).find(cue=>cue.link).start,48);
    await voiceEnd.fill('64');await voiceEnd.press('Tab');
    updated=await save();
    assert.equal(captionTrack(updated).find(cue=>cue.link).length,16);
    await voiceEnd.fill('72');await voiceEnd.press('Tab');
    assert.equal(captionTrack(await save()).find(cue=>cue.link).length,24);
    await scrub(60);
    await button('Split at Playhead').click();
    updated=await save();
    const pieces=captionTrack(updated).filter(cue=>cue.link);
    assert.deepEqual(pieces.map(cue=>[cue.start,cue.length,cue.inFrame]),[[48,12,0],[60,12,12]]);
    assert.equal(new Set(pieces.map(cue=>cue.link.id)).size,2);
    const rightVoice=updated.lines.find(line=>line.start===2.5);
    await page.locator('.clip.caption[data-caption-linked]').last().click();
    const textInput=page.getByLabel('Caption text',{exact:true});
    await textInput.fill('My own timing');await textInput.press('Tab');
    await button('Detach from Dialogue').click();
    await page.locator('[data-nle-id="'+rightVoice.id+'"]').click();
    await voiceStart.fill('96');await voiceStart.press('Tab');
    updated=await save();
    const detached=captionTrack(updated).find(cue=>cue.text==='My own timing');
    assert.equal(detached.start,60);
    assert.equal(detached.link,undefined);
    await page.locator('[data-nle-id="'+rightVoice.id+'"]').click();
    await button('Remove Clip').click();
    assert.ok(captionTrack(await save()).some(cue=>cue.id===detached.id));
    await open(updated);
    assert.deepEqual((await save()).captions,updated.captions);
    assert.deepEqual(errors,[]);
    console.log('Verified caption CRUD, word timing, Series defaults, compacted SRT, portrait safe margins, and dialogue-linked move, trim, split, detach and reopen.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
