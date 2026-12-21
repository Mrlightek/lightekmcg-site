// Run against Studio's local server and an isolated LIGHTEK_MUSIC_LIBRARY.
// Native Big Sur audio hardware still requires physical testing.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:850},acceptDownloads:true});let errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
 await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');


 page.on('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Music & Audio',exact:true}).click({timeout:15000});
 await page.getByRole('button',{name:'Start from scratch',exact:true}).click();
 await page.getByLabel('Project name',{exact:true}).fill('DAW UX test');
 await page.getByRole('button',{name:'Create blank project'}).click();
 await page.getByText('Music & Audio Production',{exact:true}).waitFor();
 assert.equal(await page.locator('.workspace.music-mode .timeline').isVisible(),false);
 assert.equal(await page.locator('.piano-grid').count(),0);
 await page.getByRole('button',{name:'Add audio track'}).click();
 await page.getByLabel('Track name',{exact:true}).fill('Audio recording');await page.getByLabel('Track name',{exact:true}).press('Tab');
 assert.equal(await page.locator('.piano-grid').count(),0);
 await page.getByRole('button',{name:'Add audio track'}).click();
 await page.locator('#music-instrument-patch').selectOption('tenor-pan');
 await page.getByRole('button',{name:'Assign to selected track'}).click();
 await page.locator('.daw-keyboard').waitFor();assert.equal(await page.locator('.piano-grid').count(),0);
 await page.evaluate(()=>{window.liveStartCount=0;const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){window.liveStartCount++;return start.apply(this,args);};});
 await page.getByRole('button',{name:'Step record'}).click();
 await page.locator('[data-live-pitch="60"]').click();
 await page.waitForTimeout(750);
 await page.keyboard.down('d');await page.waitForTimeout(200);await page.keyboard.up('d');
 const saved=page.waitForEvent('download');await page.getByRole('button',{name:'Save project',exact:true}).click();const result=await saved;const doc=JSON.parse(fs.readFileSync(await result.path()));assert.equal(doc.musicSession.tracks[0].performance,undefined);assert.ok(doc.musicSession.tracks[1].performance.notes.length>=2);
 
 assert.ok(await page.evaluate(()=>window.liveStartCount)>=2);
 await page.getByRole('button',{name:'Songs',exact:true}).click();
 await page.getByText('Midnight Mas',{exact:true}).waitFor();
 const item=page.locator('.label-masters article').filter({hasText:"The King's Cold Gaze"});
 await item.getByRole('button',{name:'Extract samples'}).click();
 await page.getByLabel('Source out (s)',{exact:true}).waitFor();
 await page.getByLabel('Source out (s)',{exact:true}).fill('1.6');await page.getByLabel('Source out (s)',{exact:true}).press('Tab');
 await page.locator('#music-extraction').selectOption('bass');
 await page.getByRole('button',{name:'Save extracted sample'}).click();
 await page.getByText('The Kings Cold Gaze Bass-band excerpt.wav',{exact:true}).waitFor({timeout:60000});
 const sample=page.locator('.label-masters article').filter({hasText:'The Kings Cold Gaze Bass-band excerpt.wav'});
 await sample.getByRole('button',{name:'Make instrument'}).click();await page.locator('.daw-keyboard').waitFor();
 await page.getByRole('button',{name:'Productions',exact:true}).click();
 await page.getByRole('button',{name:'Load Midnight Mas · editable production'}).click();
 await page.getByText('Midnight Mas · original editable 16-track production',{exact:true}).waitFor();
 assert.equal(await page.locator('.session-track').count(),16);
 await page.getByRole('button',{name:'Add audio track'}).click();assert.equal(await page.locator('.session-track').count(),17);
 await page.locator('.session-track .track-label').filter({hasText:'Tenor steelpan'}).click();
 await page.getByRole('button',{name:'Save track to library',exact:true}).click();
 await page.getByText('Midnight Mas Tenor steelpan  lead solo.wav',{exact:true}).waitFor({timeout:120000});
 
 await page.getByRole('button',{name:'Mixer & FX'}).click();
 await page.locator('.daw-mixer-strip').first().waitFor();
 
 assert.deepEqual(errors,[]);console.log('Dedicated DAW, plain audio track, assigned instrument, step keys, extraction, playable sample, 17 tracks, isolated original stem and mixer passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
