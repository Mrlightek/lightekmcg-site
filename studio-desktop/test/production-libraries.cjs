// Run with Studio's local loopback worker; Chromium fake mic is a deterministic UI test input.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:850},acceptDownloads:true});let errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');
 const engine=await page.evaluate(async()=>{
 const m=await import('./music-session.mjs'),{defaultMastering,analyzeMaster}=await import('./music-mastering.mjs'),{performancePatches,chooseRecording,recordingBytes}=await import('./acoustic-performance.mjs');
 const s=m.emptySession();s.tempo=100;const v=m.newInstrumentTrack('violin-sustain'),h=m.newInstrumentTrack('horn-sustain');s.tracks.push(v,h);v.performance.notes=[m.newNote(72,0,1,.2),{...m.newNote(72,1,.5,.9),articulation:'violin-pizz'},m.newNote(72,2,1,.95)];h.performance.notes=[m.newNote(57,0,2,.8),m.newNote(60,2,1,.9)];v.pan=-.65;h.pan=.65;s.mastering={...defaultMastering(),enabled:true,limiter:true,ceiling:-2,normalize:true};
 const mix=await m.renderMusicSession(s),stats=analyzeMaster(mix),stemA=await m.renderMusicSession(s,{onlyTrack:v.id}),stemB=await m.renderMusicSession(s,{onlyTrack:h.id});
 let delta=0;for(let i=0;i<mix.length;i++)delta+=Math.abs(mix.getChannelData(0)[i]-mix.getChannelData(1)[i]);
 const wav=m.musicWav(mix,{bits:24}),dv=new DataView(await wav.blob.arrayBuffer());
 const hashes=await Promise.all(performancePatches.flatMap(p=>p.samples.filter(x=>x.pack).map(async x=>{const b=await recordingBytes(x),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(v=>v.toString(16).padStart(2,'0')).join('');return hash===x.sha256;})));
 return {patches:performancePatches.length,verified:hashes.filter(Boolean).length,stats,delta,a:analyzeMaster(stemA),b:analyzeMaster(stemB),bits:dv.getUint16(34,true),channels:dv.getUint16(22,true),rate:dv.getUint32(24,true)};
 }); console.log('ENGINE',engine);assert.equal(engine.verified,264);assert.equal(engine.patches,45);assert.equal(engine.bits,24);assert.equal(engine.channels,2);assert.equal(engine.rate,48000);assert.ok(engine.stats.peakDb<=-1.99&&engine.stats.peakDb>-50);assert.ok(engine.delta>10);assert.ok(engine.a.peakDb>-55&&engine.b.peakDb>-55);assert.equal(engine.stats.clippedSamples,0);
 await page.getByRole('button',{name:'Music & Audio',exact:true}).click({timeout:15000});
 await page.getByRole('button',{name:'Start from scratch',exact:true}).click();
 await page.getByLabel('Project name',{exact:true}).fill('Acoustic Session Proof');
 await page.getByRole('button',{name:'Create blank project'}).click();
 await page.getByText('Music & Audio Production',{exact:true}).waitFor({timeout:15000});
 await page.getByRole('button',{name:'Songs',exact:true}).click();
 await page.getByText("The King's Cold Gaze",{exact:true}).waitFor();
 await page.getByText("Weight of the Throne",{exact:true}).waitFor();
 await page.getByRole('button',{name:'Instruments',exact:true}).click();
 await page.locator('#music-instrument-patch').selectOption('violin-sustain');
 await page.getByRole('button',{name:'Add instrument track'}).click();await page.locator('.daw-editor').getByRole('button',{name:'Edit notes',exact:true}).click();
 await page.locator('[data-music-action="piano-cell"][data-pitch="60"][data-beat="0"]').click();
 await page.getByLabel('Note velocity',{exact:true}).fill('0.88');await page.getByLabel('Note velocity',{exact:true}).press('Tab');
 await page.locator('[data-music-field="note-articulation"]').selectOption('violin-pizz');
 assert.equal(await page.locator('[data-music-field="note-articulation"]').inputValue(),'violin-pizz');
 await page.getByRole('button',{name:'Duplicate bar'}).click();
 await page.locator('#music-instrument-patch').selectOption('horn-sustain');await page.getByRole('button',{name:'Add instrument track'}).click();await page.locator('.daw-editor').getByRole('button',{name:'Edit notes',exact:true}).click();
 await page.locator('[data-music-action="piano-cell"][data-pitch="57"][data-beat="0"]').click();
 await page.getByLabel('Note length (beats)',{exact:true}).fill('2');await page.getByLabel('Note length (beats)',{exact:true}).press('Tab');
 await page.getByRole('button',{name:'Master',exact:true}).click();
 await page.getByLabel('Enable mastering chain',{exact:true}).check();await page.getByLabel('Loudness normalize',{exact:true}).check();
 await page.getByRole('button',{name:'Analyze mastered mix'}).click();await page.locator('.master-meter').waitFor({timeout:20000});console.log('UI METERS',await page.locator('.master-meter').innerText());
 const d=page.waitForEvent('download');await page.locator('.daw-transport').getByRole('button',{name:'Export 24-bit stereo WAV',exact:true}).click();const wav=await d;const buf=fs.readFileSync(await wav.path());assert.equal(buf.readUInt16LE(34),24);
 await page.getByRole('button',{name:'Record microphone'}).click();await page.getByRole('button',{name:'Stop and keep recording'}).waitFor({timeout:15000});await page.waitForTimeout(1200);await page.getByRole('button',{name:'Stop and keep recording'}).click();await page.locator('.track-label').filter({hasText:'Recorded take'}).waitFor({timeout:15000});console.log('Fake microphone capture through actual UI recorded and added an audio track.');
 await page.getByRole('button',{name:'Songs',exact:true}).click();await page.locator('.label-masters article').filter({hasText:"The King's Cold Gaze"}).getByRole('button',{name:'Add to session',exact:true}).click();await page.locator('.track-label').filter({hasText:"The King's Cold Gaze"}).waitFor({timeout:25000});
 console.log('Actual music workspace, label, independent piano rolls, mastering, 24-bit WAV and recording passed.');
 await page.reload();await page.getByRole('button',{name:'Characters',exact:true}).click({timeout:15000});await page.getByRole('button',{name:'Create a character',exact:true}).click();await page.getByLabel('Project name',{exact:true}).fill('Kai Motion Proof');await page.getByRole('button',{name:'Create blank project'}).click();
 await page.getByRole('button',{name:'Use Kai library template'}).click();await page.getByRole('button',{name:'Create and rig character'}).click();
 await page.locator('[data-field="chibi-motion"]').selectOption('run');
 const motionDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Export selected motion'}).click();const motion=await motionDownload;const doc=JSON.parse(fs.readFileSync(await motion.path()));assert.equal(doc.name,'run');doc.name='run-variant';
 await page.locator('[data-field="chibi-import-motion"]').setInputFiles({name:'Run-Variant.ltkmotion',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.locator('[data-field="chibi-motion"] option[value="run-variant"]').waitFor({state:'attached'});
 await page.getByRole('button',{name:'Place animation at playhead'}).click();
 const dd=page.waitForEvent('download');await page.getByRole('button',{name:'Save reusable character'}).click();const saved=await dd;const actor=JSON.parse(fs.readFileSync(await saved.path()));assert.ok(actor.character.chibiRig.animations['run-variant']);assert.ok(actor.character.chibiRig.clips.some(c=>c.name==='run-variant'));
 console.log('Kai source creation, motion export/import, placement and reusable actor saved.');
 page.on('dialog',dialog=>dialog.accept());
 await page.locator('#project-file').setInputFiles(require('node:path').join(__dirname,'../web/assets/production/lightek-approved-opening.ltkstudio'));
 await page.getByRole('button',{name:'Save editable effects recipe'}).waitFor({timeout:15000});
 const ed=page.waitForEvent('download');await page.getByRole('button',{name:'Save editable effects recipe'}).click();const effect=JSON.parse(fs.readFileSync(await (await ed).path()));assert.equal(effect.format,'lightek.effects');assert.equal(effect.graphics.cards[0].kind,'guardian');effect.graphics.cards[0].heading='LIGHTEK TEST';
 await page.locator('[data-field="effects-import"]').setInputFiles({name:'Reusable-Effects.ltkvfx',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(effect))});
 await page.getByText('Editable effects recipe opened as a new scene',{exact:true}).waitFor({timeout:15000});
 assert.equal(await page.locator('[data-field="ident-heading"]').inputValue(),'LIGHTEK TEST');console.log('Actual editable effects recipe roundtrip passed.');assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
