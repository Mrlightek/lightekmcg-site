// Run against local Studio server with LIGHTEK_MUSIC_LIBRARY set to a disposable folder.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
const wave=()=>{const frames=96000,b=Buffer.alloc(44+frames*4);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(192000,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(frames*4,40);for(let i=0;i<frames;i++){b.writeInt16LE(Math.round(Math.sin(i*Math.PI*220/24000)*9000),44+i*4);b.writeInt16LE(Math.round(Math.sin(i*Math.PI*330/24000)*6000),46+i*4);}return b;};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:850},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');
  await page.getByRole('button',{name:'Music & Audio',exact:true}).click();await page.getByRole('button',{name:'Start from scratch',exact:true}).click();
  await page.getByLabel('Project name',{exact:true}).fill('Music workshop test');await page.getByRole('button',{name:'Create blank project'}).click();
  await page.getByText('Music & Audio Production',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Songs',exact:true}).click();
  await page.locator('[data-label-import]').setInputFiles({name:'Test workshop stereo.wav',mimeType:'audio/wav',buffer:wave()});
  const master=page.locator('.label-masters article').filter({hasText:'Test workshop stereo.wav'});await master.getByRole('button',{name:'Add to session'}).click();
  await page.getByLabel('Source out (s)',{exact:true}).fill('1');await page.getByLabel('Source out (s)',{exact:true}).press('Tab');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Export stereo WAV'}).click()]);
  const b=await fs.readFile(await download.path());assert.equal(b.readUInt16LE(22),2);assert.equal(b.readUInt32LE(24),48000);assert.equal(b.length,192044);assert.ok(b.subarray(44).some(v=>v!==0));
  await page.getByRole('button',{name:'Use region in beat sampler'}).click();
  await page.getByRole('button',{name:'Beat sequencer',exact:true}).click();
  await page.locator('[data-score-instrument="kick"] option[value="user-kick"]').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-score-instrument="kick"]').inputValue(),'user-kick');
  await page.getByRole('button',{name:'Audio & samples',exact:true}).click();
  await page.getByRole('button',{name:'Save region to sample library'}).click();await page.getByText('Test workshop stereo-Sample.wav',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Beat sequencer',exact:true}).click();
  await page.locator('[data-channel="kick"][data-beat-step="0"]').click();
  await page.locator('[data-score-level="keys"]').evaluate(el=>{el.value=0;el.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.locator('#session-pattern-bars').fill('1');await page.getByRole('button',{name:'Render beat to track'}).click();
  await page.locator('.track-label').filter({hasText:'Pattern 1 bars.wav'}).waitFor();
  assert.deepEqual(errors,[]);console.log('Native Music workshop: import, library playback, edit, stereo WAV, sampler and reusable sample passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
