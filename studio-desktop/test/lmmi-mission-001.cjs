/* Run with the Studio worker, Rhubarb, FFmpeg and the local system voice available. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function tapeTear(){
  const rate=24000,length=rate*.75;
  const wave=Buffer.alloc(44+length*2);
  wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);
  wave.write('WAVEfmt ',8);wave.writeUInt32LE(16,16);
  wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);
  wave.writeUInt32LE(rate,24);wave.writeUInt32LE(rate*2,28);
  wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);
  wave.write('data',36);wave.writeUInt32LE(length*2,40);
  let seed=1234,prior=0;
  for(let i=0;i<length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const t=i/rate, noise=seed/2**31-1;
    const envelope=Math.min(1,t*100)*Math.exp(-4*t)*(0.25+0.75*Math.sin(42*t)**4);
    wave.writeInt16LE(Math.round(19000*(noise-prior)*.5*envelope),44+2*i);
    prior=noise;
  }
  return wave;
}

(async()=>{
  const {productionDraft}=await import('../web/lmmi.mjs');
  const {sample,blankProject,activeTake,fps}=await import('../web/project.mjs');
  const {neutralLight,standardPractical}=await import('../web/cinematography.mjs');
  const {readSequence,sequenceAudioPositions}=await import('../web/sequence.mjs');
  const {parseScreenplay}=await import('../web/screenplay.mjs');
  const out=process.env.LTK_TEST_OUTPUT;
  assert.ok(out,'Set LTK_TEST_OUTPUT to a directory for the editable files and render.');
  await fs.mkdir(out,{recursive:true});
  const filename=name=>path.join(out,name);
  const script=await fs.readFile(path.join(__dirname,'fixtures/signed-mission-001.fountain'),'utf8');
  const project=sample();
  project.planning={script,notes:'',casting:{}};
  project.shots[0].lighting={cast:{
    nevaeh:{...neutralLight,key:40,fill:20}, havic:{...neutralLight,key:34,fill:22,side:'right'}
  },practical:standardPractical};
  for(const actor of project.actors){
    actor.art='data:image/webp;base64,'+(await fs.readFile(path.join(__dirname,'../web',actor.art))).toString('base64');
  }
  const expected=parseScreenplay(script).scenes[0].dialogue.map(item=>item.text);
  const original=JSON.stringify(project);
  const draft=productionDraft(project,{sceneIndex:0,seconds:20,id:()=>crypto.randomUUID()});
  assert.equal(JSON.stringify(project),original);
  assert.equal(draft.scene.storyboard.blocks.reduce((sum,block)=>sum+block.frames,0),480);
  assert.deepEqual(draft.scene.lines.map(line=>line.text),expected);
  assert.throws(()=>productionDraft(project,{sceneIndex:0,seconds:5}),/needs at least/);
  assert.throws(()=>productionDraft(project,{sceneIndex:1,seconds:20}),/Choose a Fountain scene/);

  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    page.on('dialog',dialog=>dialog.accept());
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const native=command=>page.evaluate(key=>window.lightekNativeCommand(key),command);
    const button=name=>page.getByRole('button',{name,exact:true});
    const waitStatus=async (name,timeout=30000)=>{
      await page.waitForFunction(name=>{
        const status=document.getElementById('status');
        if(status?.classList.contains('failure'))throw new Error(status.textContent);
        return status?.textContent===name;
      },name,{timeout});
    };
    const save=async (name,command,timeout=30000)=>{
      const [file]=await Promise.all([page.waitForEvent('download',{timeout}),native(command)]);
      await file.saveAs(filename(name));
    };
    const open=(name,document)=>page.locator('#project-file').setInputFiles({
      name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(document))
    });
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783/');
    await waitStatus('Local workspace ready');
    await open('Signed.ltkstudio',project);
    await waitStatus('Project opened');
    await native('nevaeh');
    await button('Draft production from screenplay').click();
    await waitStatus('Production draft ready for review');
    await button('Apply draft').click();
    await waitStatus('Nevaeh draft applied to the scene');
    const dialogueStarted=performance.now();
    await button('Generate aligned dialogue with system voices').click();
    await waitStatus('Production dialogue aligned',120000);
    const dialogueMilliseconds=Math.round(performance.now()-dialogueStarted);
    await save('Signed-Mission-001.ltkstudio','save');
    const saved=await fs.readFile(filename('Signed-Mission-001.ltkstudio'));
    const scene=JSON.parse(saved);
    assert.deepEqual(scene.lines.map(line=>line.text),expected);
    assert.ok(scene.lines.every(line=>{
      const take=activeTake(line);
      return line.direction?.look==='notice'&&take.alignment==='rhubarb'
        &&take.cues.some(cue=>['C','D','E','F','G','H'].includes(cue.value));
    }));
    assert.ok(scene.shots.length>2&&scene.shots.some(shot=>shot.move==='push'));
    assert.ok(scene.shots.every(shot=>shot.lighting?.practical));
    await page.locator('#project-file').setInputFiles(filename('Signed-Mission-001.ltkstudio'));
    await waitStatus('Project opened');

    const wave=tapeTear();
    await fs.writeFile(filename('Signed-Tape-Tear.wav'),wave);
    const foley=blankProject({title:'Signed tape tear'});
    foley.duration=1;
    foley.actors=[scene.actors[0]];
    foley.lines=[{id:'tape',actor:foley.actors[0].id,start:0,text:'Tape tear',active:'tape-take',
      takes:[{id:'tape-take',label:'Procedural tape tear',duration:.75,cues:[],
        audio:'data:audio/wav;base64,'+wave.toString('base64')}]}];
    const frameCount=20*fps;
    const cut=readSequence({format:'lightek.sequence',version:1,title:'Signed Mission 001',
      clips:[{id:'signed',name:'Signed',scene,inFrame:0,outFrame:frameCount}],
      editorial:{sources:[
        {mediaName:'Signed-Mission-001.ltkstudio',scene},
        {mediaName:'Signed-Dialogue.ltkstudio',scene:{...scene,music:false}},
        {mediaName:'Signed-Score.ltkstudio',scene:{...scene,lines:[]}},
        {mediaName:'Signed-Tape-Tear.wav',scene:foley}
      ],tracks:[
        {kind:'Video',name:'Picture',clips:[{source:0,name:'Signed',inFrame:0,start:0,end:frameCount}]},
        {kind:'Audio',name:'Dialogue',clips:[{source:1,name:'Dialogue',inFrame:0,start:0,end:frameCount}]},
        {kind:'Audio',name:'Score',clips:[{source:2,name:'Score',inFrame:0,start:0,end:frameCount}]},
        {kind:'Audio',name:'Sound effects',clips:[{source:3,name:'Tape tear',inFrame:0,start:4,end:4+fps}]}
      ]}});
    assert.equal(sequenceAudioPositions(cut).length,3);
    await open('Signed-Mission-001.ltkcut',cut);
    await waitStatus('Sequence opened');
    await save('Signed-Mission-001.ltkcut','save');
    await page.locator('#project-file').setInputFiles(filename('Signed-Mission-001.ltkcut'));
    await waitStatus('Sequence opened');
    const exportStarted=performance.now();
    await save('Signed-Mission-001.mp4','export',240000);
    const exportMilliseconds=Math.round(performance.now()-exportStarted);

    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',
      filename('Signed-Mission-001.mp4')],{encoding:'utf8'}));
    const video=probe.streams.find(stream=>stream.codec_type==='video');
    const audio=probe.streams.find(stream=>stream.codec_type==='audio');
    assert.equal(Number(video.nb_frames),frameCount);
    assert.equal(video.avg_frame_rate,'24/1');
    assert.equal(video.codec_name,'h264');
    assert.equal(audio.codec_name,'aac');
    assert.ok(Math.abs(Number(probe.format.duration)-20)<.05);
    assert.deepEqual(errors,[]);
    const evidence={environment:{platform:process.platform,arch:process.arch,browser:browser.version()},
      wallClockMilliseconds:{dialogue:dialogueMilliseconds,export:exportMilliseconds},
      originalDialogue:expected,cast:scene.actors.map(actor=>actor.name),art:'Studio sample stand-ins (Nia and Carter)',
      shots:scene.shots.map(({name,start,move})=>({name,start,move})),
      dialogue:scene.lines.map(line=>{const take=activeTake(line);return {
        actor:line.actor,start:line.start,duration:take.duration,alignment:take.alignment,mouthCues:take.cues.length
      };}),audioTracks:cut.editorial.tracks.filter(track=>track.kind==='Audio').map(track=>track.name),
      projectSHA256:sha(saved),screenplaySHA256:sha(script),videoSHA256:sha(await fs.readFile(filename('Signed-Mission-001.mp4'))),
      probe};
    await fs.writeFile(filename('Mission-001-Evidence.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log('Studio UI draft, real Rhubarb dialogue, project save/reopen, editorial stems and 480-frame H.264/AAC export passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
