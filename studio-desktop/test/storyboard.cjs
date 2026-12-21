const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {chromium}=require('playwright');

function testWav(seconds){
  const samples=8000*seconds, wav=Buffer.alloc(44+samples*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);
  wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(samples*2,40);
  return wav;
}

(async()=>{
  const real=Boolean(process.env.LTK_STORYBOARD_REFERENCE);
  const browser=await chromium.launch({headless:true,executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1400,height:900}});
  page.setDefaultTimeout(120000);
  const errors=[],events=[];
  let firstFailure=true,holdVoice,voiceGate;
  if(!real)voiceGate=new Promise(resolve=>{holdVoice=resolve;});
  page.on('pageerror',err=>errors.push(err.message));
  try{
    if(!real)await page.route('**/api/status',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),customVoice:true,rhubarb:true}});
    });
    await page.route('**/api/voice',async route=>{
      const payload=route.request().postDataJSON();events.push('voice:'+payload.text);
      if(payload.text==='First line.'){
        assert.equal(payload.preset,'clear');
        assert.equal(payload.reference,undefined);
      }else{
        assert.match(payload.reference,/^data:audio\//);
        assert.equal(payload.preset,undefined);
      }
      if(!real&&payload.text==='First line.')await voiceGate;
      if(real)await route.continue();
      else await route.fulfill({contentType:'audio/wav',body:testWav(1)});
    });
    await page.route('**/api/lip-sync?*',async route=>{
      const text=new URL(route.request().url()).searchParams.get('transcript');events.push('align:'+text);
      if(!real&&text==='Second line.'&&firstFailure){
        firstFailure=false;await route.fulfill({status:400,json:{error:'Alignment failed. Retry the block.'}});
      }else if(real)await route.continue();
      else await route.fulfill({json:{mouthCues:[{start:0,end:.8,value:'D'},{start:.8,end:1,value:'X'}]}});
    });
    await page.goto(process.env.LTK_STUDIO_URL||'http://127.0.0.1:18739/');
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    await page.evaluate(()=>window.lightekNativeCommand('sample'));
    await page.getByText('Signed example opened',{exact:true}).waitFor();
    const exportProject=async()=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>window.lightekNativeCommand('save'))]);
      return JSON.parse(await fs.readFile(await download.path(),'utf8'));
    };
    // Use the real cast in a scene with an empty timeline and the default camera.
    const sample=await exportProject();
    const project={...sample,title:'Storyboard test',duration:16,lines:[],
      shots:[{id:'master',name:'Master shot',start:0,focal:35,target:'both'}]};
    const open=async document=>{
      await page.locator('#project-file').setInputFiles({name:'board.ltkstudio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(document))});
      await page.getByText('Project opened',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Director & Plan',exact:true}).click();
      await page.getByRole('button',{name:'Storyboard',exact:true}).click();
    };
    await open(project);
    for(let i=0;i<2;i++)await page.getByRole('button',{name:'Add scene block',exact:true}).click();
    const first=page.getByRole('article',{name:'Scene block 1',exact:true});
    const second=page.getByRole('article',{name:'Scene block 2',exact:true});
    await first.getByLabel('Dialogue').fill('First line.');
    await first.getByLabel('Duration (frames)').fill('144');
    await second.getByLabel('Character rig').selectOption('havic');
    await second.getByLabel('Camera shot').selectOption('close');
    await second.getByLabel('Dialogue').fill('Second line.');
    await second.getByLabel('Duration (frames)').fill('144');
    await page.getByRole('button',{name:'Apply to timeline',exact:true}).click();
    assert.equal(await page.locator('.clip.voice').count(),2);
    assert.equal(await page.locator('.clip.picture').count(),2);
    assert.equal(events.length,0);
    const reference=real?process.env.LTK_STORYBOARD_REFERENCE:
      {name:'voice.wav',mimeType:'audio/wav',buffer:testWav(4)};
    await first.getByLabel('Pocket TTS voice',{exact:true}).selectOption('clear');
    assert.equal(await second.getByLabel('Pocket TTS voice',{exact:true}).inputValue(),'full');
    await second.locator('input[type=file]').setInputFiles(reference);
    await second.getByText('Voice reference loaded',{exact:true}).waitFor();
    await second.getByRole('button',{name:'Use built-in voice',exact:true}).click();
    await second.getByLabel('Optional voice reference',{exact:true}).setInputFiles(reference);
    await first.getByRole('button',{name:'Queue dialogue',exact:true}).click();
    await second.getByRole('button',{name:'Queue dialogue',exact:true}).click();
    if(!real){
      await second.getByText('Queued for Pocket TTS',{exact:true}).waitFor();
      assert.deepEqual(events,['voice:First line.']);
      holdVoice();
    }
    await first.getByText('Pocket TTS and Rhubarb ready',{exact:true}).waitFor();
    if(!real){
      await second.getByText('Alignment failed. Retry the block.',{exact:true}).waitFor();
      await second.getByLabel('Duration (frames)').fill('12');
      await second.getByRole('button',{name:'Queue dialogue',exact:true}).click();
      await second.getByText(/The take is longer than this block/).waitFor();
      assert.equal(events.filter(event=>event==='align:Second line.').length,1);
      await second.getByLabel('Duration (frames)').fill('144');
      await second.getByRole('button',{name:'Queue dialogue',exact:true}).click();
    }
    await second.getByText('Pocket TTS and Rhubarb ready',{exact:true}).waitFor();
    assert.deepEqual(events.slice(0,4),['voice:First line.','align:First line.','voice:Second line.','align:Second line.']);
    const saved=await exportProject();
    assert.equal(saved.storyboard.blocks.length,2);
    assert.equal(saved.actors.find(actor=>actor.id==='nevaeh').voicePreset,'clear');
    assert.deepEqual(saved.shots.map(shot=>[shot.start,shot.focal,shot.target]),[[0,35,'both'],[6,85,'havic']]);
    assert.deepEqual(saved.lines.map(line=>[line.start,line.text]),[[0,'First line.'],[6,'Second line.']]);
    for(const line of saved.lines){
      assert.equal(line.takes.length,1);
      assert.equal(line.takes[0].id,line.active);
      assert.equal(line.takes[0].alignment,'rhubarb');
      assert.ok(line.takes[0].cues.length&&line.takes[0].audio.startsWith('data:audio/wav'));
    }
    await open(saved);
    await second.getByText('Pocket TTS and Rhubarb ready',{exact:true}).waitFor();
    await second.getByRole('button',{name:'Move earlier',exact:true}).click();
    await page.getByRole('button',{name:'Apply to timeline',exact:true}).click();
    await first.getByRole('button',{name:'Go to dialogue',exact:true}).click();
    await page.getByLabel('Selected take',{exact:true}).waitFor();
    assert.equal(await page.locator('#panel').getByLabel('Pocket TTS voice',{exact:true}).inputValue(),'full');
    const reordered=await exportProject();
    assert.deepEqual(reordered.lines.map(line=>[line.start,line.text]),[[0,'Second line.'],[6,'First line.']]);
    assert.deepEqual(reordered.lines.map(line=>line.active),saved.lines.map(line=>line.active).reverse());
    assert.deepEqual(errors,[]);
    console.log('Storyboard import, ordered cuts, serial synthesis and alignment, save/reopen, and take-preserving reorder passed.'+(real?' Real Pocket TTS and Rhubarb ran.':''));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
