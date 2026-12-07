/* Run against a local Studio server with Playwright and Chromium. */
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {chromium}=require('playwright');

function skinnedFixture(){
  const chunks=[],accessors=[],bufferViews=[];
  let bytes=0;
  function add(values,componentType,type,width){
    const padded=Buffer.alloc(Math.ceil(values.length*(componentType===5121?1:4)/4)*4);
    values.forEach((value,i)=>componentType===5121?padded.writeUInt8(value,i):padded.writeFloatLE(value,4*i));
    bufferViews.push({buffer:0,byteOffset:bytes,byteLength:padded.length});bytes+=padded.length;chunks.push(padded);
    accessors.push({bufferView:bufferViews.length-1,componentType,count:values.length/width,type});
    return accessors.length-1;
  }
  const points=add([-.5,0,0,.5,0,0,0,1,0],5126,'VEC3',3);
  const joints=add([0,0,0,0,0,0,0,0,1,0,0,0],5121,'VEC4',4);
  const weights=add([1,0,0,0,1,0,0,0,1,0,0,0],5126,'VEC4',4);
  const times=add([0,1,2],5126,'SCALAR',1);
  const poses=add([0,0,0,.8,0,0,0,0,0],5126,'VEC3',3);
  const json={asset:{version:'2.0'},scenes:[{nodes:[0,2]}],scene:0,buffers:[{byteLength:bytes}],accessors,bufferViews,
    nodes:[{name:'Root',children:[1]},{name:'Tip'},{mesh:0,skin:0}],skins:[{joints:[0,1]}],
    meshes:[{primitives:[{attributes:{POSITION:points,JOINTS_0:joints,WEIGHTS_0:weights}}]}],
    animations:[{name:'Bend',samplers:[{input:times,output:poses}],channels:[{sampler:0,target:{node:1,path:'translation'}}]}]};
  const content=Buffer.from(JSON.stringify(json));
  const header=Buffer.alloc(20),binHeader=Buffer.alloc(8),jsonLength=Math.ceil(content.length/4)*4;
  const padded=Buffer.alloc(jsonLength,32);content.copy(padded);
  header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+jsonLength+bytes,8);
  header.writeUInt32LE(jsonLength,12);header.writeUInt32LE(0x4e4f534a,16);
  binHeader.writeUInt32LE(bytes);binHeader.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,padded,binHeader,...chunks]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1500,height:960}});
  const errors=[],out=process.env.LTK_TEST_OUTPUT??'/tmp';
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18769/');
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const native=command=>page.evaluate(key=>window.lightekNativeCommand(key),command);
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const field=name=>page.getByLabel(name,{exact:true});
    const edit=async (name,value)=>{
      await field(name).fill(String(value));
      if(await field(name).getAttribute('data-min')!==null)await field(name).press('Enter');
      else await field(name).evaluate(el=>el.dispatchEvent(new Event('change',{bubbles:true})));
    };
    const frame=async index=>{
      await page.locator('#scrub').evaluate((el,i)=>{el.value=i;el.dispatchEvent(new Event('input',{bubbles:true}));},index);
      return page.locator('#viewport').evaluate(el=>el.toDataURL());
    };
    const save=async (trigger,name)=>{
      const [download]=await Promise.all([page.waitForEvent('download'),trigger()]);
      await download.saveAs(out+'/'+name);
      return out+'/'+name;
    };
    await edit('Scene length (seconds)',2);
    await native('stage3d');
    await click('Activate 3D stage');
    await page.locator('#glb-file').setInputFiles({name:'Bendy.glb',mimeType:'model/gltf-binary',buffer:skinnedFixture()});
    await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Bendy imported'));
    assert.equal(await field('Animation clip').inputValue(),'0');
    const bindFrame=await frame(0);
    assert.ok(await frame(23)!==bindFrame,await page.locator('#status').textContent());
    assert.equal(await field('Pose joint').locator('option').count(),2);
    await field('Pose joint').selectOption('1');
    await edit('Joint roll (°)',34);
    await field('Shading model').selectOption('skin');
    await field('Gobo').selectOption('window');
    await field('Cast shadows').check();
    await edit('Volume density (%)',35);
    await edit('Storm intensity (%)',65);
    const dry=await frame(12);
    await field('Volume precipitation').selectOption('rain');
    assert.ok(await frame(12)!==dry,await page.locator('#status').textContent());
    await edit('Bloom (%)',30);
    await edit('Lens streak (%)',22);
    await field('Power').selectOption('aura');
    await click('Cue power at playhead');
    await click('Build Rooftop');
    await click('Add 3D sign');
    await edit('Sign lettering','Nerd Gang | Dailies');
    await field('Typeface').selectOption('serif');
    await edit('Tracking',5);
    const png=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=8;
      const p=c.getContext('2d');p.fillStyle='#fd5730';p.fillRect(1,0,6,8);
      return c.toDataURL().split(',')[1];
    });
    await click('Base color map');
    await page.locator('#material-file').setInputFiles({name:'paint.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.waitForFunction(()=>document.querySelector('[data-action="3d-unmap-baseMap"]'));
    await field('Performer').check();
    await click('Arc formation');
    await field('First performer').selectOption({label:'Bendy'});
    await field('Second performer').selectOption({label:'Sign'});
    assert.match(await page.locator('#panel').textContent(),/180°|on the axis/);
    await frame(0);
    await click('Jump with collisions');
    await field('Glowing trail').check();
    const contact=await save(()=>click('Export six-angle dailies'),'dailies.png');
    assert.equal((await readFile(contact)).readUInt32BE(16),1440);
    await native('camera');
    await field('Camera rig').selectOption('crane');
    await edit('Aperture (f-stop)',2.8);
    await edit('Focus at cut out (m)',4.5);
    const scene=await save(()=>native('save'),'Parity.ltkstudio');
    const data=JSON.parse(await readFile(scene));
    assert.equal(data.stage3d.objects[0].rig.skins[0].joints.length,2);
    assert.equal(data.stage3d.objects.at(-1).motion.trail,true);
    assert.equal(data.stage3d.objects.at(-1).typography.tracking,5);
    assert.equal(data.shots[0].camera3d.grip,'crane');
    await frame(0);
    const reference=await frame(0);
    await page.locator('#project-file').setInputFiles(scene);
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Project opened');
    assert.equal(await frame(0),reference);
    assert.equal(await page.locator('#status.failure').count(),0);
    await native('render-queue');
    await field('Output format').selectOption('exr');
    await edit('End frame (exclusive)',2);
    await click('Queue render');
    await page.getByText('0.00–0.08 s · 540p · EXR · queued',{exact:true}).waitFor();
    const archive=await save(()=>click('Run render queue'),'Parity-EXR.zip');
    assert.equal((await readFile(archive)).subarray(0,4).toString('hex'),'504b0304');
    await page.getByText('0.00–0.08 s · 540p · EXR · done',{exact:true}).waitFor();
    await field('Output format').selectOption('mp4');
    await field('Render source').selectOption('dailies');
    await edit('End frame (exclusive)',8);
    await click('Queue render');
    await page.getByText('0.00–0.33 s · 540p · queued',{exact:true}).waitFor();
    await page.reload();
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    await native('render-queue');
    await page.getByText('0.00–0.33 s · 540p · queued',{exact:true}).waitFor();
    await save(()=>click('Run render queue'),'Dailies.mp4');
    await page.getByText('0.00–0.33 s · 540p · done',{exact:true}).waitFor();

    await native('production-catalog');
    await field('Bible template').selectOption('0');
    await click('Use bible template');
    assert.equal(await field('Bible title').inputValue(),'Base Show Bible');
    const bible=await save(()=>click('Save show bible'),'Show.ltkbible');
    assert.equal(JSON.parse(await readFile(bible)).kind,'show_bible');
    await field('Production template').selectOption('0');
    await click('Use production template');
    await edit('Scene brief','Cold open proof from the parity test');
    await click('Build editable production reels');
    assert.equal(await field('Production reel').locator('option').count(),2);
    await click('Open production reel');
    await native('render-queue');
    const otio=await save(()=>click('Export OpenTimelineIO'),'Reel.otio');
    assert.equal(JSON.parse(await readFile(otio)).tracks.children.length,2);
    const edl=await save(()=>click('Export CMX 3600 EDL'),'Reel.edl');
    assert.match(await readFile(edl,'utf8'),/FCM: NON-DROP FRAME/);
    const xml=await save(()=>click('Export Final Cut Pro 7 XML'),'Reel.xml');
    assert.match(await readFile(xml,'utf8'),/<xmeml version="5">/);
    await page.locator('#editorial-file').setInputFiles(otio);
    await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Editorial cut applied'));
    const remix=await save(()=>native('save'),'Editorial-Roundtrip.ltkcut');
    assert.equal(JSON.parse(await readFile(remix)).clips.length,7);

    const layered=JSON.parse(await readFile(otio));
    const picture=layered.tracks.children[0], mix=layered.tracks.children[1];
    const upper=JSON.parse(JSON.stringify(picture.children[1]));
    upper.name='Editorial insert';
    upper.source_range.duration.value=6;
    layered.tracks.children.push({...picture,name:'Inserts',children:[upper]});
    const accent=JSON.parse(JSON.stringify(mix.children[0]));
    accent.source_range.duration.value=6;
    layered.tracks.children.push({...mix,name:'Accent',children:[accent]});
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#editorial-file').setInputFiles({
      name:'Multitrack.otio',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(layered))
    });
    await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Editorial cut applied'));
    const multiCut=await save(()=>native('save'),'Editorial-Multitrack.ltkcut');
    const multitrack=JSON.parse(await readFile(multiCut));
    assert.equal(multitrack.editorial.tracks.length,4);
    assert.equal(multitrack.clips[0].name,'Editorial insert');
    assert.equal(multitrack.clips[0].outFrame-multitrack.clips[0].inFrame,6);
    await native('render-queue');
    const multiOtio=await save(()=>click('Export OpenTimelineIO'),'Editorial-Multitrack.otio');
    assert.equal(JSON.parse(await readFile(multiOtio)).tracks.children.length,4);
    const multiXml=await save(()=>click('Export Final Cut Pro 7 XML'),'Editorial-Multitrack.xml');
    const fromXml=await page.evaluate(async ({xml,sequence})=>{
      const {importEditorial}=await import('/production.mjs');
      let index=0;
      return importEditorial(xml,'xml',sequence,()=>String(++index)).editorial.tracks.map(track=>[track.name,track.kind,track.clips.length]);
    },{xml:await readFile(multiXml,'utf8'),sequence:multitrack});
    assert.deepEqual(fromXml,[['Picture','Video',7],['Inserts','Video',1],['Scene mix','Audio',7],['Accent','Audio',1]]);

    const channels=await page.evaluate(async ({xml,original})=>{
      const {importEditorial}=await import('/production.mjs');
      const {sequenceAudioPositions}=await import('/sequence.mjs');
      const {editorialWaveChunks}=await import('/sound.mjs');
      const scene={duration:1,lines:[],use3D:true,stage3d:{storm:{kind:'lightning',strength:100,start:0}}};
      const clip={scene,inFrame:0,outFrame:24};
      const positions=[{clip,start:0,end:24}];
      const sizes=[];
      for await(const chunk of editorialWaveChunks(positions,0,24,.5))sizes.push(chunk.size);
      let number=0;
      const parsed=importEditorial(xml,'xml',original,()=>String(++number));
      return {sizes,xmlTracks:parsed.editorial.tracks.length,
        fallback:sequenceAudioPositions({clips:[clip]}).length};
    },{xml:await readFile(xml,'utf8'),original:JSON.parse(await readFile(remix))});
    assert.deepEqual(channels,{sizes:[48000,96000],xmlTracks:2,fallback:1});
    await field('Render source').selectOption('sequence');
    await edit('End frame (exclusive)',8);
    await click('Queue render');
    const multiVideo=await save(()=>click('Run render queue'),'Editorial-Multitrack.mp4');
    assert.equal((await readFile(multiVideo)).subarray(4,8).toString(),'ftyp');
    if(await page.locator('button[data-tab="Sequence"]').isHidden())await page.locator('[data-mode="editorial"]').click();
    await page.locator('button[data-tab="Sequence"]').click();
    await page.locator('[data-editorial-track="3"][data-editorial-clip="0"]').click();
    await edit('Record start frame',12);
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Unsaved sequence changes');
    assert.equal(await field('Record end frame').inputValue(),'18');
    await click('Add audio track');
    await page.waitForFunction(()=>document.querySelector('select[data-field="track-select"]').options.length===5);
    await click('Insert selected scene at playhead');
    await field('Track clip').waitFor();
    const edited=await save(()=>native('save'),'Editorial-Track-Edits.ltkcut');
    const applied=JSON.parse(await readFile(edited));
    assert.equal(applied.editorial.tracks[3].clips[0].start,12);
    assert.equal(applied.editorial.tracks[4].clips.length,1);
    await page.locator('#project-file').setInputFiles(edited);
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Sequence opened');
    assert.equal(await field('Editorial track').locator('option').count(),5);

    await native('plan-refresh');
    await page.locator('#plan-script').fill('Title: Proof\n\nINT. STAGE - DAY\n\nStart on the empty room.\n\n'+
      '[[WORLD courtyard]]\n[[BLOCK 0 "Lead" -1 0 0]]\n[[BLOCK 1.5 "Lead" 1 0 0]]\n'+
      '[[SHOT 0 TOP]]\n[[GRIP 0 steadicam 2 0 -1]]\n[[FOCUS 0 2.8 4 7]]\n[[POWER 1 "Lead" impact 1]]\n[[STORM 1 45 8]]');
    const blocked=await save(()=>click('Block selected scene'),'Script.ltkstudio');
    const script=JSON.parse(await readFile(blocked));
    const lead=script.stage3d.objects.find(o=>o.name==='Lead');
    assert.equal(lead.blocking.length,2);
    assert.equal(lead.power.kind,'impact');
    assert.equal(script.shots[0].camera3d.grip,'steadicam');
    assert.equal(script.stage3d.storm.strength,45);
    assert.match(script.planning.notes,/Start on the empty room/);
    assert.deepEqual(errors,[]);
    console.log('Verified 3D production, queue persistence, MP4 and EXR, production catalog, editorial exports, and screenplay staging.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
