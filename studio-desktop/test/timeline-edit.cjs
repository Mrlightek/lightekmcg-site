const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');

function take(){
  const frames=4*24000;
  const wav=Buffer.alloc(44+frames*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);
  wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(frames*2,40);
  for(let i=0;i<frames;i++)wav.writeInt16LE(Math.round((i<frames/2?5000:12000)*Math.sin(i*Math.PI/60)),44+2*i);
  return {id:'tone',label:'Tone',alignment:'rhubarb',cues:[{start:0,end:2,value:'A'},{start:2,end:4,value:'D'}],
    duration:4,audio:'data:audio/wav;base64,'+wav.toString('base64')};
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const native=command=>page.evaluate(command=>window.lightekNativeCommand(command),command);
    const read=async()=>{
      const [file]=await Promise.all([page.waitForEvent('download'),native('save')]);
      return JSON.parse(await fs.readFile(await file.path(),'utf8'));
    };
    const open=async project=>{
      await page.locator('#project-file').setInputFiles({name:'edit.ltkstudio',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify(project))});
      await page.getByText('Project opened',{exact:true}).waitFor();
    };
    const scrub=at=>page.locator('#scrub').evaluate((slider,at)=>{
      slider.value=at;slider.dispatchEvent(new Event('input',{bubbles:true}));
    },at);
    const clips=kind=>page.locator(`[data-nle="${kind}"]`);
    const action=name=>page.getByRole('button',{name,exact:true});
    const setEnd=async end=>{
      const input=page.getByLabel('Clip end (exclusive)',{exact:true});
      await input.fill(String(end));await input.press('Enter');
    };
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    await native('sample');
    await page.getByText('Signed example opened',{exact:true}).waitFor();
    const sample=await read();
    const original=take();
    await open({...sample,duration:6,shots:[{...sample.shots[0],start:0}],
      lines:[{...sample.lines[0],start:1,takes:[original],active:original.id}],music:true});
    await clips('picture').first().click();
    await page.getByText('Timeline Clip Inspector',{exact:true}).waitFor();
    assert.equal(await clips('picture').first().getAttribute('aria-pressed'),'true');
    await setEnd(72);
    await scrub(24);
    await action('Split at Playhead').click();
    assert.equal(await clips('picture').count(),2);
    await page.keyboard.press('Backspace');
    assert.equal(await clips('picture').count(),1);
    await native('undo');
    assert.equal(await clips('picture').count(),2);
    await page.keyboard.press('Meta+z');
    assert.equal(await clips('picture').count(),1);
    await action('Redo').click();
    assert.equal(await clips('picture').count(),2);
    await page.keyboard.press('Meta+Shift+z');
    assert.equal(await clips('picture').count(),1);
    await scrub(48);
    assert.equal(await page.locator('#shot-label').textContent(),'Picture gap');
    await action('Add picture clip').click();
    assert.equal(await clips('picture').count(),2);
    await action('Undo').click();
    assert.equal(await clips('picture').count(),1);
    await native('redo');
    assert.equal(await clips('picture').count(),2);
    await clips('picture').last().click();
    await action('Remove Clip').click();
    assert.equal(await clips('picture').count(),1);

    await clips('voice').first().click();
    await scrub(72);
    await page.keyboard.press('Meta+b');
    assert.equal(await clips('voice').count(),2);
    const split=await read();
    assert.deepEqual(split.lines.map(line=>[line.start,line.edit]),[[1,{length:48,inFrame:0}],[3,{length:48,inFrame:48}]]);
    assert.equal(split.lines[1].takes[0].id,original.id);
    const poses=await page.evaluate(async ({split,sample})=>{
      const {speechPose}=await import('/mouth.mjs');
      const actor=split.actors.find(actor=>actor.id===split.lines[0].actor);
      return [speechPose(split,actor,3.4),speechPose({...sample,lines:[{...split.lines[0],edit:undefined}]},actor,3.4)];
    },{split,sample});
    assert.deepEqual(poses[0],poses[1]);
    await clips('voice').last().click();
    await scrub(12);
    await page.keyboard.press('Meta+d');
    assert.equal(await clips('voice').count(),3);
    const copy=await read();
    assert.equal(copy.lines.at(-1).edit.inFrame,48);
    assert.deepEqual(copy.lines.at(-1).takes[0].cues,original.cues);
    await action('Remove Clip').click();
    assert.equal(await clips('voice').count(),2);
    await clips('voice').last().click();
    // Trim the head by half a second, then move the resulting segment left.
    const track=await page.locator('.ruler .track').boundingBox();
    async function drag(locator,frames){
      const box=await locator.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
      await page.mouse.move(x,y);await page.mouse.down();
      const capacity=Number(await page.locator('#scrub').getAttribute('max'))+1;
      await page.mouse.move(x+track.width*frames/capacity,y,{steps:8});await page.mouse.up();
    }
    const snap=action('Snap');
    if(await snap.getAttribute('aria-pressed')==='true')await snap.click();
    await drag(clips('voice').last().locator('[data-trim=left]'),12);
    await drag(clips('voice').last().locator('[data-trim=right]'),-12);
    const beforeMove=await read();
    await drag(clips('voice').last(),-24);
    await native('undo');
    assert.deepEqual((await read()).lines,beforeMove.lines);
    await native('redo');
    assert.equal((await read()).lines.at(-1).start,2.5);

    await clips('music').first().click();
    await setEnd(48);
    await scrub(24);
    await page.keyboard.press('Meta+b');
    await page.keyboard.press('Backspace');
    assert.equal(await clips('music').count(),1);
    await drag(clips('music').first(),12);
    const music=await read();
    assert.deepEqual(music.scoreClips,[{id:'scene-score',start:12,length:24,inFrame:0}]);
    const levels=await page.evaluate(async project=>{
      const {makeMix}=await import('/sound.mjs');
      const wav=await makeMix({...project,lines:[]});
      const samples=new Int16Array((await wav.arrayBuffer()).slice(44));
      const peak=(a,b)=>Math.max(...samples.slice(a*48000,b*48000).map(Math.abs));
      return [peak(.1,.2),peak(.6,.7),peak(1.6,1.7)];
    },music);
    assert.equal(levels[0],0);
    assert.ok(levels[1]>100);
    assert.equal(levels[2],0);
    await scrub(60);
    await page.keyboard.press('Meta+d');
    const duplicatedScore=await read();
    assert.deepEqual(duplicatedScore.scoreClips.map(clip=>clip.start),[12,60]);
    await action('Remove Clip').click();
    await action('Add score clip').click();
    assert.equal(await clips('music').count(),2);
    await action('Remove Clip').click();
    await clips('music').first().click();
    await page.keyboard.press('Delete');
    assert.equal(await clips('music').count(),0);
    const final=await read();
    assert.deepEqual(final.lines.map(line=>[line.start,line.edit]),[[1,{length:48,inFrame:0}],[2.5,{length:24,inFrame:60}]]);
    assert.equal(final.timelineEdited,true);
    assert.deepEqual(final.scoreClips,[]);
    const {end,peaks}=await page.evaluate(async final=>{
      const {timelineEnd}=await import('/timeline-edit.mjs');
      const {makeMix}=await import('/sound.mjs');
      const end=timelineEnd(final);
      const mix=await makeMix({...final,lines:[final.lines[1]]});
      const samples=new Int16Array((await mix.arrayBuffer()).slice(44));
      const peak=(from,to)=>Math.max(...samples.slice(from*48000,to*48000).map(Math.abs));
      return {end,peaks:[peak(2,2.1),peak(2.6,2.7),peak(3.6,3.7)]};
    },final);
    assert.equal(end,84);
    assert.equal(peaks[0],0);
    assert.ok(peaks[1]>9000);
    assert.equal(peaks[2],0);

    await open(final);
    assert.equal(await clips('voice').count(),2);
    assert.equal(await action('Undo').isDisabled(),true);
    assert.equal(await action('Redo').isDisabled(),true);
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:120000}),native('export')]);
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_name','-of','json',await file.path()]));
    assert.deepEqual(probe.streams.map(stream=>stream.codec_name),['h264','aac']);
    assert.ok(Math.abs(Number(probe.format.duration)-3.5)<.06);

    const block={id:'linked',actor:sample.actors[0].id,text:'A linked line.',shot:'master',frames:72};
    await open({...sample,duration:6,music:false,storyboard:{start:0,blocks:[block]},
      shots:[{...sample.shots[0],id:'storyboard-shot-linked',start:0,target:'both',focal:35}],
      lines:[{...sample.lines[0],id:'storyboard-line-linked',actor:block.actor,text:block.text,start:0,
        plannedDuration:3,takes:[original],active:original.id}]});
    await clips('voice').first().click();
    await action('Remove Clip').click();
    const detached=await read();
    assert.equal(detached.storyboard.blocks[0].detached,true);
    assert.notEqual(detached.shots[0].id,'storyboard-shot-linked');
    assert.deepEqual(detached.lines,[]);
    await action('Undo').click();
    const restored=await read();
    assert.ok(!restored.storyboard.blocks[0].detached);
    assert.equal(restored.shots[0].id,'storyboard-shot-linked');
    assert.equal(restored.lines[0].id,'storyboard-line-linked');
    await native('redo');
    await native('storyboard');
    await action('Apply to timeline').click();
    assert.equal(await clips('voice').count(),0);
    assert.equal(await clips('picture').count(),1);
    await read();
    console.log('Scene clip undo and redo passed through the toolbar, keyboard and native command bridge.');

    // The leading, interior and trailing gaps contain no clips on any track.
    const base=sample.shots[0];
    await open({...final,music:false,shots:[
      {...base,id:'first',start:.5,edit:{length:12,inFrame:0,sourceLength:12}},
      {...base,id:'second',start:1.5,edit:{length:12,inFrame:0,sourceLength:12}}
    ],lines:[{...final.lines[0],start:1.5,edit:{length:12,inFrame:72}}],titles:[]});
    const [compact]=await Promise.all([page.waitForEvent('download',{timeout:120000}),native('export')]);
    const compactInfo=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','json',await compact.path()]));
    assert.ok(Math.abs(Number(compactInfo.format.duration)-1)<.06);
    const pcm=execFileSync('ffmpeg',['-v','error','-i',await compact.path(),'-map','0:a:0','-ar','48000','-f','s16le','-']);
    const peakAt=(a,b)=>{
      let peak=0;
      for(let at=Math.round(a*48000)*2;at<Math.round(b*48000)*2;at+=2)peak=Math.max(peak,Math.abs(pcm.readInt16LE(at)));
      return peak;
    };
    assert.ok(peakAt(.08,.35)<50);
    assert.ok(peakAt(.6,.85)>8000);

    assert.deepEqual(errors,[]);
    console.log('Picture, Dialogue and Score edits, native-style shortcuts, source timing, save/reopen and H.264/AAC export duration passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
