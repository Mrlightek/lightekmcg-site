const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');
const {originals,arrangeOriginal}=require('./fixtures/w8-originals.cjs');

const out=process.env.LTK_TEST_OUTPUT;
const record=Boolean(out&&process.env.LTK_RECORD_WORKFLOW);
const url=process.env.LTK_STUDIO_URL??'http://127.0.0.1:18896/';
const buttons=(page,name)=>page.getByRole('button',{name,exact:true});

async function captureAudio(context){
  await context.addInitScript(()=>{
    const original=AudioNode.prototype.connect;
    {
      window.w8Audio={chunks:[]};
      AudioNode.prototype.connect=function(destination,...options){
        const result=original.call(this,destination,...options);
        if(destination!==this.context.destination||!(this.context instanceof AudioContext))return result;
        const capture=window.w8Audio;
        if(!capture.recorder){
          capture.tap=this.context.createMediaStreamDestination();
          capture.recorder=new MediaRecorder(capture.tap.stream);
          capture.recorder.ondataavailable=event=>capture.chunks.push(event.data);
          capture.offset=(Date.now()-performance.timeOrigin)/1000;
          capture.recorder.start(120);
        }
        original.call(this,capture.tap,...options);
        return result;
      };
    }
  });
}

async function save(context,button,path){
  const [download]=await Promise.all([context.waitForEvent('download',{timeout:120000}),button.click()]);
  if(path)await download.saveAs(path);
  return download.path();
}
async function wavHeader(path){
  const file=await fs.open(path);
  try{
    const {buffer}=await file.read(Buffer.alloc(44),0,44,0);
    assert.equal(buffer.subarray(0,4).toString(),'RIFF');
    assert.equal(buffer.readUInt16LE(22),2);
    assert.equal(buffer.readUInt32LE(24),48000);
    return buffer.readUInt32LE(40)/192000;
  }finally{await file.close();}
}

async function produce(browser,song){
  const directory=out&&join(out,song.style);
  if(directory)await fs.mkdir(directory,{recursive:true});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:960},
    ...(record?{recordVideo:{dir:directory,size:{width:1440,height:960}}}:{})});
  const errors=[];
  try{
    if(record)await captureAudio(context);
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    const click=name=>buttons(page,name).click();
    const wait=text=>page.getByText(text,{exact:true}).waitFor();
    const field=(name,root=page)=>root.getByLabel(name,{exact:true});
    const fileName=song.title.replaceAll(' ','-');
    const file=async(suffix,button)=>save(page,button,directory&&join(directory,fileName+suffix));
    const screen=async(name)=>{if(directory)await page.screenshot({path:join(directory,name)});};
    await page.goto(url);
    await wait('Local workspace ready');
    await click('Music & Audio');
    await click('Use '+song.genre);
    await field('Project name').fill(song.title);
    await click('Create editable production');
    await page.getByRole('heading',{name:song.title}).waitFor();
    const seeded=JSON.parse(await fs.readFile(await file('-seed.ltkstudio',buttons(page,'Save project'))));
    // Seed the authored score through the regular document-open path. All mix, instrument,
    // automation, drum and arrangement edits below use the visible Studio controls.
    const arrangement=seeded.musicProduction.arrangements[0];
    arrangeOriginal(arrangement.score,song);
    const open=async(data,name)=>page.locator('#project-file').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await open(seeded,fileName+'-composition.ltkstudio');
    await buttons(page,song.labels[0]).waitFor();
    await click(song.labels[2]);
    await field('Piano roll instrument').selectOption(song.drums);
    const step=page.locator('.music-piano [aria-pressed=false]').first();
    const added=await step.getAttribute('value');
    await step.click();
    assert.equal(await page.locator('.music-piano [aria-pressed=true]').evaluateAll(
      (notes,value)=>notes.some(note=>note.value===value),added),true);
    if(song.style==='rap'){
      await field('Instrument source').selectOption('clap');
      await click('Connect instrument');
    }
    await field('Piano roll instrument').selectOption('lead');
    const note=page.locator('.music-piano [aria-pressed=false]').nth(25);
    const noteValue=await note.getAttribute('value');
    await note.click();
    assert.equal(await page.locator('.music-piano [aria-pressed=true]').evaluateAll(
      (notes,value)=>notes.some(item=>item.value===value),noteValue),true);
    await field('Instrument source').selectOption(song.style==='rnb'?'keys':'lead');
    await click('Connect instrument');
    await screen('01-Arrangement.png');
    await click('Mix');
    const lead=page.locator('.music-mixer>section').filter({has:page.getByRole('heading',{name:arrangement.score.tracks.find(t=>t.id==='lead').name,exact:true})});
    await field('Pan',lead).fill(String(song.pan.lead));
    await buttons(lead,'Apply mix').click();
    const groups=page.getByText('Mix groups',{exact:true});
    await groups.click();
    await field('New group name').fill('Music bed');
    await click('Add group');
    for(const track of ['keys','pad']){
      const heading=page.getByRole('heading',{name:arrangement.score.tracks.find(item=>item.id===track).name,exact:true});
      const channel=page.locator('.music-mixer>section').filter({has:heading});
      await field('Channel output',channel).selectOption({label:'Music bed'});
      await buttons(channel,'Connect output').click();
    }
    await lead.getByText('Effects',{exact:true}).click();
    await field('Insert effect',lead).selectOption('delay');
    await buttons(lead,'Add effect').click();
    await field('Wet mix',lead).fill(song.style==='rnb'?'.18':'.12');
    await field('Delay · seconds',lead).fill(song.style==='rap'?'.32':'.24');
    await buttons(lead,'Apply effect').click();
    await lead.getByText('Automation',{exact:true}).click();
    await field('Automate',lead).selectOption('pan');
    await field('Automation beat',lead).fill('32');
    await field('Automation value',lead).fill('.55');
    await buttons(lead,'Write point').click();
    await field('Automate',lead).selectOption('pan');
    await field('Automation beat',lead).fill('112');
    await field('Automation value',lead).fill('-.32');
    await buttons(lead,'Write point').click();
    const master=page.getByRole('region',{name:'Master output'});
    await master.getByText('Effects',{exact:true}).click();
    await field('Insert effect',master).selectOption('compressor');
    await buttons(master,'Add effect').click();
    await field('Threshold · dB',master).fill(song.style==='rnb'?'-20':'-16');
    await field('Ratio',master).fill('2');
    await buttons(master,'Apply effect').click();
    await field('Sample peak ceiling (dBFS)',master).fill('-1.2');
    await field('Normalize mix to ceiling',master).check();
    await buttons(master,'Apply master').click();
    await screen('02-Mixing-and-Mastering.png');
    await click('Artist');
    for(const [label,value] of Object.entries({
      'Artist name':song.artist,Genres:song.genre,'Artistic identity':song.profile,
      'Character reference':'Original instrumental performer',
      'Wardrobe':'Performance wardrobe selected during visual development',
      'Performance character':song.profile,'Low MIDI note':'48','High MIDI note':'78'
    }))await field(label).fill(value);
    await click('Save artist identity');
    await click('Arrange');
    await click(song.labels[2]);
    await click('Play arrangement');
    if(record)await page.waitForFunction(()=>window.w8Audio.recorder,{},{timeout:30000});
    await page.waitForTimeout(record?5500:300);
    await click('Stop music');
    const masterPath=await file('-Master.wav',buttons(page,'Export mix WAV'));
    const seconds=await wavHeader(masterPath);
    assert.ok(seconds>150);
    const midi=await file('.mid',buttons(page,'Export MIDI'));
    assert.equal((await fs.readFile(midi)).subarray(0,4).toString(),'MThd');
    await click('Mix');
    const stems=[];
    if(out)for(const [index,track] of arrangement.score.tracks.entries()){
      const suffix='-Stem-'+String(index+1).padStart(2,'0')+'-'+track.id+'.wav';
      const name=page.getByRole('heading',{name:track.name,exact:true});
      const path=await file(suffix,buttons(page.locator('.music-mixer>section').filter({has:name}),'Export stem'));
      assert.equal(await wavHeader(path),seconds);
      stems.push(fileName+suffix);
    }
    const project=JSON.parse(await fs.readFile(await file('.ltkstudio',buttons(page,'Save project'))));
    const mix=project.musicProduction.arrangements[0];
    assert.deepEqual(mix.mastering,{ceiling:-1.2,normalize:true});
    assert.equal(mix.score.mixer.master.effects[0].kind,'compressor');
    assert.equal(mix.score.tracks.find(track=>track.id==='keys').bus_id,mix.score.mixer.buses[0].id);
    assert.equal(mix.score.automation[0].points.length,2);
    await open(project,fileName+'.ltkstudio');
    await buttons(page,song.labels[0]).waitFor();
    await click('Mix');
    await field('Normalize mix to ceiling',master).waitFor();
    assert.ok(await field('Normalize mix to ceiling',master).isChecked());
    await screen('03-Reopened-Session.png');
    if(record){
      const audio=await page.evaluate(async()=>{
        const capture=window.w8Audio;
        await new Promise(resolve=>{capture.recorder.addEventListener('stop',resolve,{once:true});capture.recorder.stop();});
        const blob=new Blob(capture.chunks,{type:capture.recorder.mimeType});
        return {bytes:[...new Uint8Array(await blob.arrayBuffer())],offset:capture.offset};
      });
      await fs.writeFile(join(directory,'audio.webm'),Buffer.from(audio.bytes));
      await fs.writeFile(join(directory,'offset.txt'),String(audio.offset));
    }
    assert.deepEqual(errors,[]);
    console.log(song.title+' rendered '+seconds.toFixed(2)+' seconds with '+stems.length+' stems');
    return {project,seconds,stems};
  }finally{await context.close();}
}

async function albumAndPicture(browser,productions){
  const page=await browser.newPage();
  try{
    const click=name=>buttons(page,name).click();
    const label=name=>page.getByLabel(name,{exact:true});
    const projectFile=(project,name)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.goto(url);
    await click('Music & Audio');
    await click('Use Album / EP');
    await label('Project name').fill('Streetlights to Sunrise');
    await click('Create editable production');
    await click('Album');
    for(const {project} of productions){
      await label('Add an editable production').setInputFiles(projectFile(project,project.title+'.ltkstudio'));
      await buttons(page,project.title).waitFor();
    }
    await label('Move current track').selectOption('up');
    await click('Move track');
    const album=JSON.parse(await fs.readFile(await save(page,buttons(page,'Save project'))));
    const order=album.musicProduction.arrangements.map(item=>item.label);
    assert.equal(order.indexOf('Blue Hour Room Four')+1,order.indexOf('Last Band on the Road'));
    for(const draft of ['Streetlights to Sunrise','Second track','Final track']){
      await click(draft);
      await click('Remove selected track');
      await click('Apply change');
    }
    assert.equal(await page.getByRole('listitem').filter({has:page.getByRole('button',{pressed:true})}).count(),1);
    if(out)await page.screenshot({path:join(out,'W8-Album-Sequence.png')});
    const saved=JSON.parse(await fs.readFile(await save(page,buttons(page,'Save project'),out&&join(out,'Streetlights-to-Sunrise.ltkstudio'))));
    assert.equal(saved.musicProduction.arrangements.length,3);
    await page.locator('#project-file').setInputFiles(projectFile(productions[1].project,'Last-Band-on-the-Road.ltkstudio'));
    await click('Create soundtrack variation');
    await click('Apply change');
    const soundtrack=await save(page,buttons(page,'Export mix WAV'),out&&join(out,'Last-Band-on-the-Road-Soundtrack.wav'));
    const project=await save(page,buttons(page,'Save project'),out&&join(out,'Last-Band-on-the-Road-Soundtrack.ltkstudio'));
    const duration=await wavHeader(soundtrack);
    assert.ok(duration>productions[1].seconds);
    const score=JSON.parse(await fs.readFile(project)).musicProduction;
    assert.equal(score.arrangements.length,2);
    return {albumTracks:saved.musicProduction.arrangements.map(item=>item.label),soundtrackSeconds:duration};
  }finally{await page.close();}
}

(async()=>{
  if(out)await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const productions=[];
    for(const song of originals)productions.push(await produce(browser,song));
    const extra=await albumAndPicture(browser,productions);
    const report={platform:process.platform,browser:browser.version(),tracks:productions.map(({project,seconds,stems})=>
      ({title:project.title,seconds,channels:2,sampleRate:48000,stems})),...extra};
    if(out)await fs.writeFile(join(out,'W8-Production-Verification.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
