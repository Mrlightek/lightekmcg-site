const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {chromium}=require('playwright');

function wav(seconds){
  const hz=24000,samples=Math.round(seconds*hz),bytes=Buffer.alloc(44+samples*2);
  bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);
  bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(hz,24);bytes.writeUInt32LE(hz*2,28);bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)bytes.writeInt16LE(Math.round(5000*Math.sin(2*Math.PI*220*i/hz)),44+i*2);
  return bytes;
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:850}});
  const errors=[],alignments=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.addInitScript(output=>{
      window.rackCalls=[];
      window.webkit={messageHandlers:{voiceRack:{postMessage:message=>{
        const pcm=atob(message.audio);
        const header=new DataView(Uint8Array.from(pcm.slice(0,44),ch=>ch.charCodeAt(0)).buffer);
        window.rackCalls.push({settings:message.settings,sourceHz:header.getUint32(24,true),samples:header.getUint32(40,true)/2});
        let audio=output;
        const plan=message.settings.beatPlan;
        if(plan){
          const frames=plan.leadFrames+plan.spans.reduce((sum,span)=>sum+span.frames,0);
          const bytes=new Uint8Array(44+frames*2);
          bytes.set(Uint8Array.from(pcm.slice(0,44),ch=>ch.charCodeAt(0)));
          const view=new DataView(bytes.buffer);
          view.setUint32(4,bytes.length-8,true);
          view.setUint32(40,frames*2,true);
          for(let i=plan.leadFrames;i<frames;i++)view.setInt16(44+i*2,5000*Math.sin(2*Math.PI*220*i/24000),true);
          let binary='';
          for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
          audio=btoa(binary);
        }
        window.lightekVoiceRackResult(message.request,{audio});
      }}}};
    },wav(1.6).toString('base64'));
    await page.route('**/api/status',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),rhubarb:true,customVoice:true}});
    });
    await page.route('**/api/voice',async route=>{
      const voice=route.request().postDataJSON();
      if(voice.reference)assert.match(voice.reference,/^data:audio\//);
      else assert.equal(voice.preset,'full');
      await route.fulfill({body:wav(2),contentType:'audio/wav'});
    });
    await page.route('**/api/lip-sync?*',async route=>{
      const raw=route.request().postDataBuffer(),seconds=(raw.length-44)/48000;
      alignments.push(seconds);
      await route.fulfill({json:{mouthCues:[{start:0,end:seconds/2,value:'D'},{start:seconds/2,end:seconds,value:'X'}]}});
    });
    await page.goto(process.env.LTK_STUDIO_URL||'http://127.0.0.1:18739/');
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    const native=key=>page.evaluate(key=>window.lightekNativeCommand(key),key);
    await native('sample');
    await page.getByText('Signed example opened',{exact:true}).waitFor();
    await native('voice');
    await page.getByLabel('Optional voice reference').setInputFiles({name:'ref.wav',mimeType:'audio/wav',buffer:wav(3)});
    await page.getByText('Voice reference loaded for this session',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Generate take',exact:true}).click();
    await page.getByText('Take ready · save project to keep it',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Voice effects & pitch stepper',exact:true}).click();
    const rack=page.getByRole('region',{name:'Audio Effects and Pitch Stepper',exact:true});
    await rack.getByRole('heading',{name:'Audio Effects & Pitch Stepper'}).waitFor();
    const edit=async(label,value)=>{
      const field=rack.getByLabel(label,{exact:true});await field.fill(value);await field.blur();
    };
    await edit('Warmth (dB)','3');
    await edit('Pitch (semitones)','2');
    await edit('Intonation range (%)','75');
    await edit('Playback rate','1.25');
    await rack.getByLabel('Automate pitch and rate').check();
    await rack.getByRole('button',{name:/^Step 2 /}).click();
    await edit('Step 2 pitch','4');
    await edit('Step 2 rate (%)','90');
    await rack.getByRole('button',{name:'Preview effects',exact:true}).click();
    await page.getByText('Auditioning voice effects',{exact:true}).waitFor();
    assert.deepEqual(alignments,[2]);
    await rack.getByRole('button',{name:'Render as new take',exact:true}).click();
    await page.getByText('Voice FX take ready',{exact:true}).waitFor();
    const readProject=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),native('save')]);
      return JSON.parse(await fs.readFile(await download.path(),'utf8'));
    };
    let document=await readProject();
    let line=document.lines[0],dry=line.takes[0],wet=line.takes[1];
    assert.equal(line.active,wet.id);
    assert.equal(wet.rackSource,dry.id);
    assert.equal(dry.duration,2);
    assert.equal(wet.duration,1.6);
    assert.equal(wet.cues[1].end,wet.duration);
    assert.deepEqual(alignments,[2,1.6]);
    const [call]=await page.evaluate(()=>window.rackCalls);
    assert.deepEqual([call.sourceHz,call.samples],[24000,48000]);
    assert.deepEqual(call.settings.steps[1],{pitch:4,rate:.9});
    assert.equal(call.settings.range,75);
    await rack.getByLabel('Apply rack to new Pocket TTS takes').check();
    await page.getByRole('button',{name:'Open in Voice',exact:true}).click();
    await page.getByLabel('Pocket TTS voice',{exact:true}).selectOption('full');
    await page.getByRole('button',{name:'Use built-in voice',exact:true}).click();
    await page.getByRole('button',{name:'Generate take',exact:true}).click();
    await page.getByText('Take ready · save project to keep it',{exact:true}).waitFor();
    document=await readProject();line=document.lines[0];
    assert.equal(line.takes.length,4);
    assert.equal(line.takes[3].rackSource,line.takes[2].id);
    assert.equal(line.active,line.takes[3].id);
    const levels=await page.evaluate(async document=>{
      const {makeMix}=await import('/sound.mjs');
      const wav=await makeMix({...document,music:false});
      const samples=new Int16Array((await wav.arrayBuffer()).slice(44));
      const line=document.lines[0],levels=[];
      for(const at of [line.start+.45,line.start+1.8]){
        let peak=0;
        for(let frame=Math.round(at*48000);frame<Math.round((at+.08)*48000);frame++){
          peak=Math.max(peak,Math.abs(samples[frame]));
        }
        levels.push(peak);
      }
      return levels;
    },document);
    assert.ok(levels[0]>300&&levels[1]===0,'The mix must use the shorter processed take.');
    await page.locator('#project-file').setInputFiles({name:'rack.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(document))});
    await page.getByText('Project opened',{exact:true}).waitFor();
    await native('voice-rack');
    assert.equal(await rack.getByLabel('Pitch (semitones)',{exact:true}).inputValue(),'2');
    document.bpm=120;
    document.lines[0].start=.2;
    await page.locator('#project-file').setInputFiles({name:'grid.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(document))});
    await page.getByText('Project opened',{exact:true}).waitFor();
    await native('voice-rack');
    await rack.getByLabel('Use beat grid').check();
    await rack.getByLabel('Grid steps',{exact:true}).selectOption('32');
    await rack.getByLabel('Scale lock',{exact:true}).selectOption('major');
    await edit('Phrase steps','16');
    await rack.getByText('120 BPM · 1/16 · Starts at 0.250 s · 2.000 s phrase').waitFor();
    const canvas=rack.getByLabel('Vocal MIDI grid',{exact:true});
    await canvas.scrollIntoViewIfNeeded();
    async function paint(from,to,y){
      const box=await canvas.boundingBox();
      const x=step=>box.x+57+(step+.5)*(box.width-57)/32;
      await page.mouse.move(x(from),box.y+y);
      await page.mouse.down();
      await page.mouse.move(x(to),box.y+y,{steps:6});
      await page.mouse.up();
    }
    const row=26+5.5*349/15; // E above the source tonic on the C-major grid.
    await paint(0,2,row);
    await rack.getByLabel('Paint tool').selectOption('sustain');
    await canvas.scrollIntoViewIfNeeded();
    await paint(0,3,row);
    await edit('Rate brush (%)','135');
    await canvas.scrollIntoViewIfNeeded();
    await paint(4,5,390);
    const initialScrub=await page.locator('#scrub').inputValue();
    await rack.getByRole('button',{name:'Preview effects',exact:true}).click();
    await page.getByText('Auditioning voice effects',{exact:true}).waitFor();
    await page.waitForFunction(initial=>document.querySelector('#scrub').value!==initial,initialScrub);
    await rack.getByRole('button',{name:'Render as new take',exact:true}).click();
    await page.getByText('Voice FX take ready',{exact:true}).waitFor();
    const beatCalls=await page.evaluate(()=>window.rackCalls.slice(-2));
    assert.equal(beatCalls.length,2);
    assert.deepEqual(beatCalls[0],beatCalls[1]);
    const {grid,beatPlan}=beatCalls[0].settings;
    assert.equal(grid.size,32);
    assert.deepEqual(grid.notes,[{at:0,length:4,pitch:4}]);
    assert.deepEqual(grid.rates.slice(4,6),[135,135]);
    assert.equal(beatPlan.leadFrames,1200);
    assert.equal(beatPlan.spans.length,16);
    assert.ok(beatPlan.spans.every(span=>span.frames===3000));
    assert.equal(beatPlan.spans.reduce((sum,span)=>sum+span.inputFrames,0),48000);
    assert.ok(beatPlan.spans[0].inputFrames<beatPlan.spans[6].inputFrames);
    assert.ok(beatPlan.spans[4].inputFrames>beatPlan.spans[6].inputFrames);
    const processed=await readProject();
    line=processed.lines[0];
    const beatTake=line.takes.at(-1);
    assert.equal(line.takes.length,5);
    assert.equal(beatTake.rackSource,line.takes[2].id);
    assert.equal(beatTake.duration,2.05);
    assert.equal(alignments.at(-1),2.05);
    assert.equal(beatTake.cues.at(-1).end,2.05);
    const [leadPeak,phrasePeak,tailPeak]=await page.evaluate(async project=>{
      const {makeMix}=await import('/sound.mjs');
      const wav=await makeMix({...project,music:false,lines:[project.lines[0]]});
      const samples=new Int16Array((await wav.arrayBuffer()).slice(44));
      return [[.21,.24],[.27,.31],[2.26,2.3]].map(([start,end])=>{
        let peak=0;
        for(let frame=Math.round(start*48000);frame<Math.round(end*48000);frame++){
          peak=Math.max(peak,Math.abs(samples[frame]));
        }
        return peak;
      });
    },processed);
    assert.equal(leadPeak,0);
    assert.ok(phrasePeak>300);
    assert.equal(tailPeak,0);
    await page.locator('#project-file').setInputFiles({name:'grid-reopen.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(processed))});
    await page.getByText('Project opened',{exact:true}).waitFor();
    await native('voice-rack');
    assert.equal(await rack.getByLabel('Grid steps',{exact:true}).inputValue(),'32');
    assert.equal(await rack.getByLabel('Scale lock',{exact:true}).inputValue(),'major');
    assert.deepEqual(errors,[]);
    console.log('Verified Voice FX, vocal grid editing and beat timing, dry take preservation, Pocket TTS automation, Rhubarb alignment, export mix, and project reopen.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
