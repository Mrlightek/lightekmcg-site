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
        window.lightekVoiceRackResult(message.request,{audio:output});
      }}}};
    },wav(1.6).toString('base64'));
    await page.route('**/api/status',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),rhubarb:true,customVoice:true}});
    });
    await page.route('**/api/voice',async route=>{
      assert.match(route.request().postDataJSON().reference,/^data:audio\//);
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
    assert.deepEqual(errors,[]);
    console.log('Verified Voice FX settings, rack bridge, dry/processed take preservation, Pocket TTS automation, Rhubarb timing, and project reopen.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
