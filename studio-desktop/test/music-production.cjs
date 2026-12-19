const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const out=process.env.LTK_TEST_OUTPUT;
  const record=Boolean(out&&process.env.LTK_RECORD_WORKFLOW);
  if(out)await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:960},
    ...(record?{recordVideo:{dir:out,size:{width:1440,height:960}}}:{})});
  try{
    if(record)await context.addInitScript(()=>{
      window.musicCapture={chunks:[],started:0};
      const connect=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(destination,...options){
        const result=connect.call(this,destination,...options);
        const capture=window.musicCapture;
        if(destination===this.context.destination&&this.context instanceof AudioContext){
          if(!capture.recorder){
            const tap=this.context.createMediaStreamDestination();
            capture.tap=tap;
            capture.recorder=new MediaRecorder(tap.stream);
            capture.recorder.ondataavailable=event=>capture.chunks.push(event.data);
            capture.started=Date.now()-performance.timeOrigin;
            capture.recorder.start(100);
          }
          connect.call(this,capture.tap,...options);
        }
        return result;
      };
    });
    const page=await context.newPage(), errors=[], results={platform:process.platform,browser:browser.version()};
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    const btn=(name,root=page)=>root.getByRole('button',{name,exact:true});
    const click=name=>btn(name).click();
    const apply=()=>click('Apply change');
    const field=name=>page.getByLabel(name,{exact:true});
    const screenshot=async name=>{if(out)await page.screenshot({path:join(out,name)});};
    const save=async(name,button)=>{
      const [download]=await Promise.all([page.waitForEvent('download',{timeout:90000}),button.click()]);
      const contents=await fs.readFile(await download.path());
      if(out)await fs.writeFile(join(out,name),contents);
      return contents;
    };
    const title='Night Ferry to Moruga';
    const artist='Zaria Saint-Clair';
    const url=process.env.LTK_STUDIO_URL??'http://127.0.0.1:18889/';
    await page.goto(url);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    assert.equal(await page.locator('.starter-workflows button').count(),8);
    results.templates=await page.evaluate(async()=>{
      const {musicTemplates,arrangeTemplate}=await import('/lmmi-music-templates.mjs');
      return musicTemplates.map(template=>{
        const score=window.LightekMusicCore.validate(arrangeTemplate(template,template.title));
        return {id:template.id,bars:score.bars,instruments:score.tracks.length,sections:score.playlist.length};
      });
    });
    assert.equal(results.templates.length,16);
    await screenshot('W8-01-Launcher.png');
    await click('Music & Audio');
    await btn('Preview Soca').scrollIntoViewIfNeeded();
    await screenshot('W8-02-Templates.png');
    await click('Preview Soca');
    await page.waitForTimeout(record?3000:300);
    await click('Use Soca');
    await field('Project name').fill(title);
    await click('Create editable production');
    await page.getByRole('heading',{name:title}).waitFor();
    await screenshot('W8-03-Arrangement.png');
    const note=page.locator('[data-creative=music-note][aria-pressed=false]').first();
    const edited=await note.getAttribute('value');
    await note.click();
    const changedNote=()=>page.evaluate(value=>[...document.querySelectorAll('[data-creative=music-note]')]
      .find(button=>button.value===value)?.getAttribute('aria-pressed'),edited);
    assert.equal(await changedNote(),'true');
    await screenshot('W8-04-Piano-Roll.png');
    await click('Artist');
    const profile={
      'Artist name':artist,'Genres':'Soca, electronic, cinematic',
      'Artistic identity':'A fictional Trinidadian producer who turns coastal night work and ferry rhythms into dance music.',
      'Character reference':'Zaria is a south-coast bandleader with close-cropped coils, sea-glass earrings and a quiet gaze.',
      'Wardrobe':'Midnight-blue boiler suit, reflective coral piping and sea-glass earrings.',
      'Performance character':'Understated between phrases, buoyant staccato hooks and syncopated crowd calls.',
      'Low MIDI note':'53','High MIDI note':'76'
    };
    for(const [name,value] of Object.entries(profile))await field(name).fill(value);
    await click('Save artist identity');
    await click('Coral');
    await screenshot('W8-05-Artist-and-Artwork.png');
    const artwork=await save('Night-Ferry-to-Moruga-Cover.svg',btn('Export album artwork'));
    assert.match(artwork.toString(),/Zaria Saint-Clair/);
    await save('Zaria-Saint-Clair.ltkartist',btn('Export artist identity'));
    await click('Mix');
    await screenshot('W8-06-Mixer.png');
    await click('Play arrangement');
    await page.waitForTimeout(record?5000:300);
    await click('Stop music');
    const original=await save('Night-Ferry-to-Moruga-Instrumental.wav',btn('Export mix WAV'));
    const stem=await save('Night-Ferry-to-Moruga-Lead-Stem.wav',btn('Export stem',page.locator('.music-mixer section').filter({hasText:'Carnival lead'})));
    const midi=await save('Night-Ferry-to-Moruga.mid',btn('Export MIDI'));
    assert.equal(midi.subarray(0,4).toString(),'MThd');
    await click('Fork arrangement');await apply();
    await click('Arrange');
    const blocks=page.locator('.music-ruler [draggable=true]');
    const first=await blocks.first().getAttribute('value');
    const third=await blocks.nth(2).getAttribute('value');
    await blocks.first().dragTo(blocks.nth(2));
    assert.equal(await blocks.nth(2).getAttribute('value'),first);
    assert.notEqual(await blocks.nth(2).getAttribute('value'),third);
    await field('Pattern source').selectOption({label:'Lift'});
    await click('Connect');
    assert.equal(await blocks.first().textContent(),'Lift');
    await click('Mix');
    const lead=page.locator('.music-mixer section').filter({hasText:'Carnival lead'});
    await lead.getByLabel('Echo',{exact:true}).fill('.25');
    await btn('Apply mix',lead).click();
    await click('Play arrangement');
    await page.waitForTimeout(record?4000:300);
    await click('Stop music');
    const alternative=await save('Night-Ferry-to-Moruga-Alternate.wav',btn('Export mix WAV'));
    const arrangement=field('Arrangement');
    await arrangement.selectOption({label:title});
    await click('Create soundtrack variation');await apply();
    await click('Arrange');
    await screenshot('W8-07-Soundtrack-Branch.png');
    await click('Play arrangement');
    await page.waitForTimeout(record?5000:300);
    await click('Stop music');
    const soundtrack=await save('Night-Ferry-to-Moruga-Soundtrack.wav',btn('Export mix WAV'));
    const file=await save('Night-Ferry-to-Moruga.ltkstudio',btn('Save project'));
    const document=JSON.parse(file);
    assert.equal(document.musicProduction.artist.name,artist);
    assert.equal(document.musicProduction.arrangements.length,3);
    assert.equal(document.musicProduction.arrangements[0].score.playlist[0].id,first);
    assert.equal(document.musicProduction.arrangements[1].score.playlist[2].id,first);
    assert.equal(document.musicProduction.arrangements[2].parent,document.musicProduction.arrangements[0].id);
    assert.ok(!original.equals(alternative));
    assert.ok(soundtrack.length>original.length);
    const durations=[original,alternative,soundtrack,stem].map(wav=>{
      assert.equal(wav.subarray(0,4).toString(),'RIFF');
      assert.equal(wav.readUInt32LE(24),48000);
      assert.equal(wav.readUInt16LE(22),2);
      assert.ok(wav.length>120*192000);
      return (wav.length-44)/192000;
    });
    assert.equal(durations[0],durations[3]);
    results.seconds=Object.fromEntries(['original','alternative','soundtrack','leadStem'].map((name,i)=>[name,durations[i]]));
    await page.locator('#project-file').setInputFiles({name:'Night-Ferry-to-Moruga.ltkstudio',mimeType:'application/json',buffer:file});
    await page.getByRole('heading',{name:title}).waitFor();
    assert.equal(await arrangement.locator('option').count(),3);
    results.reopened=true;
    await screenshot('W8-08-Reopened-Project.png');
    if(record){
      const audio=await page.evaluate(async()=>{
        const capture=window.musicCapture;
        if(!capture.recorder)throw Error('Playback was not captured.');
        await new Promise(resolve=>{capture.recorder.addEventListener('stop',resolve,{once:true});capture.recorder.stop();});
        const blob=new Blob(capture.chunks,{type:capture.recorder.mimeType});
        return {bytes:[...new Uint8Array(await blob.arrayBuffer())],offset:capture.started/1000};
      });
      await fs.writeFile(join(out,'w8-workflow-audio.webm'),Buffer.from(audio.bytes));
      await fs.writeFile(join(out,'w8-workflow-offset.txt'),String(audio.offset));
    }
    const reuse=await browser.newPage();
    reuse.on('pageerror',error=>errors.push(error.message));
    await reuse.goto(url);
    await btn('Film & Television',reuse).click();
    await btn('Start from scratch',reuse).click();
    await reuse.getByLabel('Project name',{exact:true}).fill('Night Ferry Picture Test');
    await btn('Create blank project',reuse).click();
    await btn('Production cut',reuse).click();
    await reuse.getByLabel('Reuse editable W8 soundtrack',{exact:true}).setInputFiles({
      name:'Night-Ferry-to-Moruga.ltkstudio',mimeType:'application/json',buffer:file});
    await reuse.getByText('Score · Soundtrack 3',{exact:true}).waitFor();
    const [filmDownload]=await Promise.all([reuse.waitForEvent('download'),btn('Save project',reuse).click()]);
    const film=JSON.parse(await fs.readFile(await filmDownload.path()));
    assert.equal(film.creator.objective,'animation');
    assert.equal(film.musicProduction.active,document.musicProduction.active);
    const hasFilmAudio=await reuse.evaluate(async project=>{
      const {makeMix}=await import('/sound.mjs');
      const wav=await makeMix(project,0,12);
      return new Int16Array(await wav.arrayBuffer(),44).some(sample=>sample!==0);
    },film);
    assert.equal(hasFilmAudio,true);
    results.editableFilmScore=true;
    if(out)await reuse.screenshot({path:join(out,'W8-09-Editable-Film-Score.png')});
    await reuse.close();
    assert.deepEqual(errors,[]);
    results.pageErrors=errors;
    if(out)await fs.writeFile(join(out,'W8-Test-Results.json'),JSON.stringify(results,null,2)+'\n');
    console.log(JSON.stringify(results));
  }finally{await context.close();await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
