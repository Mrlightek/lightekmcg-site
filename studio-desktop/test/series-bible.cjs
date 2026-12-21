const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');

function wave(seconds){
  const hz=24000,frames=hz*seconds,buffer=Buffer.alloc(44+frames*2);
  buffer.write('RIFF');buffer.writeUInt32LE(buffer.length-8,4);
  buffer.write('WAVEfmt ',8);buffer.writeUInt32LE(16,16);
  buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);
  buffer.writeUInt32LE(hz,24);buffer.writeUInt32LE(hz*2,28);
  buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);
  buffer.writeUInt32LE(frames*2,40);
  for(let i=0;i<frames;i++)buffer.writeInt16LE(Math.round(4000*Math.sin(i*Math.PI/60)),44+2*i);
  return buffer;
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,
      permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage(),errors=[],requests=[];
    page.setDefaultTimeout(12000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.bibleRack=[];
      window.webkit={messageHandlers:{voiceRack:{postMessage(message){
        window.bibleRack.push(message.settings);
        window.lightekVoiceRackResult(message.request,{audio:message.audio});
      }}}};
    });
    await page.route('**/api/status',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),customVoice:true,rhubarb:true}});
    });
    await page.route('**/api/voice',route=>{
      requests.push(route.request().postDataJSON());
      return route.fulfill({contentType:'audio/wav',body:wave(1)});
    });
    await page.route('**/api/lip-sync?*',route=>route.fulfill({json:{mouthCues:[{start:0,end:1,value:'D'}]}}));
    const native=command=>page.evaluate(command=>window.lightekNativeCommand(command),command);
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const label=name=>page.getByLabel(name,{exact:true});
    const edit=async(name,value)=>{
      await label(name).fill(value);await label(name).press('Tab');
    };
    const download=async trigger=>{
      const [file]=await Promise.all([page.waitForEvent('download'),trigger()]);
      return file.path();
    };
    const save=async()=>JSON.parse(await fs.readFile(await download(()=>native('save')),'utf8'));
    const load=(selector,name,value)=>page.locator(selector).setInputFiles({name,mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(value))});
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    await native('sample');
    await page.getByText('Signed example opened',{exact:true}).waitFor();
    const sample=await save();
    await load('#project-file','Series.ltkstudio',{...sample,lines:[],shots:[{id:'master',name:'Master shot',start:0,focal:35,target:'both'}]});
    await page.getByText('Project opened',{exact:true}).waitFor();
    await native('series-bible');
    await click('Create Show Profile');
    assert.equal(await label('Render style').isDisabled(),true);
    await click('Unlock Series Style');
    await edit('Show name','Quiet Hours');
    await edit('Negative constraints','No neon costumes or toon shading.');
    assert.equal(await label('Aspect ratio').inputValue(),'9:16');
    await click('Lock Series Style');
    await click('Add Selected Cast Member');
    await edit('Name','Nevaeh Prime');
    await edit('Signature wardrobe','Charcoal pinstripe coat');
    await edit('Comedic / dramatic timing','Hold a quiet beat before replying.');
    const photo=await fs.readFile('studio-desktop/web/assets/nia.webp');
    const image={name:'portrait.webp',mimeType:'image/webp',buffer:photo};
    await label('Front Full-Body').setInputFiles(image);
    await page.getByAltText('Front Full-Body',{exact:true}).waitFor();
    await label('Side / 3-Quarter Full-Body').setInputFiles(image);
    await page.getByAltText('Side / 3-Quarter Full-Body',{exact:true}).waitFor();
    await label('Close-Up Portrait').setInputFiles(image);
    await page.getByAltText('Close-Up Portrait',{exact:true}).waitFor();
    await click('Assemble Character Sheet');
    await page.getByAltText('Multi-View Character Sheet',{exact:true}).waitFor();
    await label('Bible Pocket TTS voice').selectOption('full');
    await edit('Warmth (dB)','3');
    await label('Saved custom voice reference').setInputFiles({name:'voice.wav',mimeType:'audio/wav',buffer:wave(4)});
    await page.getByRole('button',{name:'Remove Saved Voice Reference',exact:true}).waitFor();
    await click('Lock Character Design');
    assert.equal(await label('Signature wardrobe').isDisabled(),true);
    const portable=JSON.parse(await fs.readFile(await download(()=>click('Export Show Profile')),'utf8'));
    assert.equal(portable.profile.name,'Quiet Hours');
    assert.equal(Object.keys(portable.assets).length,5);
    await click('Autotrace Close-Up Rig');
    await page.getByText('Close-up linked to the cast rig',{exact:true}).waitFor();
    const traced=await save();
    assert.ok(traced.actors[0].portraitTrace);
    assert.equal(traced.seriesBibles.profiles[0].characters[0].rigSource,portable.profile.characters[0].views.close);

    await native('storyboard');
    await click('Add scene block');
    await label('Scene action').fill('Nevaeh pauses beside the door.');
    await label('Dialogue').fill('I heard that.');
    await label('Nevaeh Prime').check();
    await label('Camera shot').selectOption('close');
    await click('Copy Prompt');
    const prompt=await page.evaluate(()=>navigator.clipboard.readText());
    for(const token of ['Quiet Hours','9:16','Charcoal pinstripe coat','beside the door','Close-up','I heard that.'])assert.ok(prompt.includes(token),prompt);
    assert.match(prompt,/No neon costumes or toon shading/);
    const pack=await download(()=>click('Export Reference Pack'));
    const contents=execFileSync('unzip',['-Z1',pack],{encoding:'utf8'});
    const manifest=JSON.parse(execFileSync('unzip',['-p',pack,'manifest.json'],{encoding:'utf8'}));
    assert.equal(manifest.series.style.aspect,'9:16');
    assert.equal(manifest.cast.length,1);
    assert.match(contents,/\/sheet\.png/);
    assert.doesNotMatch(contents,/voice\.wav/);

    await click('Queue dialogue');
    await page.getByText('Pocket TTS and Rhubarb ready',{exact:true}).waitFor();
    assert.match(requests[0].reference,/^data:audio\/wav;base64,/);
    assert.equal((await page.evaluate(()=>window.bibleRack))[0].warmth,3);
    await native('series-bible');
    await label('New profile preset').selectOption('spoof');
    await click('Create Show Profile');
    await native('storyboard');
    assert.equal(await label('Nevaeh Prime').count(),0);
    await click('Copy Prompt');
    const second=await page.evaluate(()=>navigator.clipboard.readText());
    assert.match(second,/Stylized 3D Animated Comedy \/ Spoof/);
    assert.doesNotMatch(second,/pinstripe|No neon|Quiet Hours/);
    const document=await save();
    await load('#project-file','Saved.ltkstudio',document);
    await page.getByText('Project opened',{exact:true}).waitFor();
    await native('series-bible');
    await label('Series / Show Profile').selectOption(portable.profile.id);
    await native('storyboard');
    assert.equal(await label('Nevaeh Prime').isChecked(),true);

    await save();
    await native('new');
    await page.getByText('New project · empty stage',{exact:true}).waitFor();
    await native('series-bible');
    await load('#show-profile-file','Quiet-Hours.ltkshow',portable);
    await page.getByText('Show profile imported',{exact:true}).waitFor();
    await native('storyboard');
    await click('Add scene block');
    await label('Nevaeh Prime').check();
    await click('Place Tagged Cast');
    await page.getByText('Tagged cast placed on Stage',{exact:true}).waitFor();
    const placed=await save();
    assert.equal(placed.actors[0].name,'Nevaeh Prime');
    assert.equal(placed.seriesBibles.profiles[0].characters[0].actor,placed.actors[0].id);
    assert.deepEqual(errors,[]);
    console.log('Verified series isolation, locked references, portrait tracing, saved voice and EQ, Storyboard prompts, ZIP packing and cross-episode cast placement.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
