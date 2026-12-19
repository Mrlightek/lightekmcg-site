const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');

async function main(){
  const out=process.env.LTK_TEST_OUTPUT;
  if(out)await fs.mkdir(out,{recursive:true});
  const size={width:1440,height:960};
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  const record=Boolean(out&&process.env.LTK_RECORD_WORKFLOW);
  const context=await browser.newContext({acceptDownloads:true,viewport:size,...(record?{recordVideo:{dir:out,size}}:{})});
  if(record)await context.addInitScript(()=>{
    const connect=AudioNode.prototype.connect;
    const capture=window.reelCapture={chunks:[]};
    AudioNode.prototype.connect=function(destination,...args){
      const result=connect.call(this,destination,...args);
      if(!(this.context instanceof AudioContext)||destination!==this.context.destination)return result;
      if(!capture.recorder){
        capture.tap=this.context.createMediaStreamDestination();
        capture.recorder=new MediaRecorder(capture.tap.stream);
        capture.offset=(Date.now()-performance.timeOrigin)/1000;
        capture.recorder.ondataavailable=event=>capture.chunks.push(event.data);
        capture.recorder.start(100);
      }
      if(capture.recorder.state==='recording')connect.call(this,capture.tap,...args);
      return result;
    };
  });
  const errors=[];
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept());
  const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const click=(name,scope)=>btn(name,scope).click();
  const text=(value)=>page.getByText(value,{exact:true});
  const shot=(name)=>page.locator('.canvas-shot').filter({has:text(name)});
  const field=(name,scope=page)=>scope.getByLabel(name,{exact:true});
  const apply=()=>click('Apply change');
  const screen=async name=>{if(out)await page.screenshot({path:path.join(out,name+'.png')});};
  async function save(button,name){
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:360000}),click(button)]);
    if(out&&name)await file.saveAs(path.join(out,name));
    return file.path();
  }
  try{
    const url=process.env.LTK_STUDIO_URL??'http://127.0.0.1:18907/';
    await page.goto(url);
    await text('Local workspace ready').waitFor();
    await click('Film & Television');
    await click('Preview A Kite for Morning');
    await btn('Pause scene').waitFor();
    if(record)await page.waitForTimeout(1000);
    await click('Pause scene');
    await click('Use A Kite for Morning');
    await click('Create editable production');
    assert.equal(await page.locator('#viewport').getAttribute('width'),'405');
    await screen('01-Storyboard');

    await shot('Abeni waits').click();
    await text('Dialogue · 1').click();
    const dialogueForm=page.locator('form[data-decision="canvas-dialogue"]').first();
    await dialogueForm.locator('[name=text]').fill('Mama said the wind always knows the way home.');
    await click('Preview line change',dialogueForm);await apply();
    const move=page.getByText('Camera movement',{exact:true});
    await move.click();
    await field('Movement').selectOption('push');
    await field('Move strength').fill('12');
    await click('Preview camera move');await apply();

    await shot('The string goes slack').click();
    const dialogue=page.getByText('Dialogue · 1',{exact:true});
    if(await dialogue.evaluate(el=>!el.parentElement.open))await dialogue.click();
    await dialogueForm.locator('[name=text]').fill('All right, Mama. I am letting go.');
    await click('Preview line change',dialogueForm);await apply();
    await shot('Closing credits').click();
    await text('Shot fades').click();
    await field('Fade out (seconds)').fill('0.70');
    await click('Preview shot fades');await apply();
    await click('Composition');
    await screen('02-Composition');

    await click('Performance');
    await click('Review recording plan');await apply();
    await text('2 of 2 lines have usable takes.').waitFor({timeout:65000});
    await click('Production cut');
    assert.equal(await field('Delivery frame').inputValue(),'portrait');
    await click('Create captions from takes');
    await page.getByText(/^[2-6] captions added$/).waitFor();
    await click('Undo');
    await click('Redo');
    await field('Score level (%)').fill('18');
    await click('Review score level');await apply();
    await screen('03-Production-Cut');

    const projectPath=await save('Save project','A-Kite-for-Morning.ltkstudio');
    const projectFile=await fs.readFile(projectPath);
    const project=JSON.parse(projectFile);
    assert.equal(project.deliveryFrame,'portrait');
    assert.equal(project.duration,24);
    assert.equal(project.shots.length,5);
    assert.ok(project.captions.length>=2);
    assert.equal(project.shots.at(-1).fadeOut,.7);
    assert.ok(project.lines.every(line=>line.takes[0]?.alignment==='rhubarb'&&line.takes[0].cues.length));
    assert.deepEqual([...new Set(project.captions.map(cue=>cue.link.id))],project.lines.map(line=>line.id));

    await page.locator('#project-file').setInputFiles({name:'A-Kite-for-Morning.ltkstudio',mimeType:'application/json',buffer:projectFile});
    await text('Project opened').waitFor();
    assert.deepEqual(JSON.parse(await fs.readFile(await save('Save project'))),project);
    await shot('Abeni waits').click();
    await click('Play scene');
    await btn('Pause scene').waitFor();
    await page.waitForTimeout(record?6300:500);
    await click('Pause scene');
    await screen('04-Reopened-Playback');

    const finished=await save('Export MP4','A-Kite-for-Morning.mp4');
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
      'format=duration:stream=codec_name,width,height,nb_frames,start_time,duration','-of','json',finished],{encoding:'utf8'}));
    assert.equal(Number(probe.format.duration),24);
    const picture=probe.streams.find(stream=>stream.codec_name==='h264');
    const audio=probe.streams.find(stream=>stream.codec_name==='aac');
    assert.ok(picture&&audio);
    assert.deepEqual([picture.width,picture.height,Number(picture.nb_frames)],[1080,1920,576]);
    assert.equal(Number(picture.start_time),0);
    assert.equal(Number(audio.start_time),0);
    assert.ok(Math.abs(Number(audio.duration)-Number(picture.duration))<.05);
    assert.deepEqual(errors,[]);
    const report={platform:process.platform,chromium:browser.version(),technical:probe,editableRoundTrip:true,
      shots:project.shots.map(shot=>({name:shot.name,start:shot.start,move:shot.move??'hold'})),
      dialogue:project.lines.map(line=>({text:line.text,start:line.start,alignment:line.takes[0].alignment,
        cues:line.takes[0].cues.length,duration:line.takes[0].duration})),captionCount:project.captions.length};
    if(out)await fs.writeFile(path.join(out,'Reel-Verification.json'),JSON.stringify(report,null,2)+'\n');
    if(record){
      const audio=await page.evaluate(async()=>{
        const capture=window.reelCapture;
        if(!capture.recorder)throw Error('No speaker audio was captured.');
        await new Promise(resolve=>{capture.recorder.addEventListener('stop',resolve,{once:true});capture.recorder.stop();});
        return {bytes:[...new Uint8Array(await new Blob(capture.chunks).arrayBuffer())],offset:capture.offset};
      });
      await fs.writeFile(path.join(out,'workflow-audio.webm'),Buffer.from(audio.bytes));
      await fs.writeFile(path.join(out,'workflow-offset.txt'),String(audio.offset));
    }
    console.log(JSON.stringify(report));
  }finally{await context.close();await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
