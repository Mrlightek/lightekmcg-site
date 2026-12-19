// Run against the local Studio worker with an isolated music library.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:850},acceptDownloads:true});let errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
 await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');


 page.on('dialog',d=>d.accept());
 const zero=await page.evaluate(async()=>{const {bouncePatternSource}=await import('./sound.mjs');const {emptyPattern}=await import('./score.mjs');const {sample}=await import('./project.mjs');const p=sample();p.scorePattern=emptyPattern();const b=await bouncePatternSource(p,1);const a=new Uint8Array(await b.arrayBuffer());return a.subarray(44).every(v=>v===0)});assert.equal(zero,true,'Legacy beat bounce must not leak picture-score notes');

 await page.getByRole('button',{name:'Music & Audio',exact:true}).click({timeout:15000});
 await page.getByRole('button',{name:'Start from scratch',exact:true}).click();
 await page.getByLabel('Project name',{exact:true}).fill('Rhythm proof');
 await page.getByRole('button',{name:'Create blank project'}).click();
 await page.getByText('Music & Audio Production',{exact:true}).waitFor();
 assert.equal(await page.locator('.piano-grid').count(),0);
 assert.equal(await page.locator('.session-track').count(),0);
 await page.getByRole('button',{name:'Make a beat',exact:true}).click();
 await page.locator('.rhythm-studio').waitFor();
 assert.equal(await page.locator('.rhythm-pad[aria-pressed=true]').count(),0);
 assert.equal(await page.locator('.piano-grid').count(),0);
 await page.getByRole('button',{name:'Deep drum hit 1',exact:true}).click();
 assert.equal(await page.locator('.rhythm-pad[aria-pressed=true]').count(),1);
 await page.getByLabel('Starter rhythm',{exact:true}).selectOption('soca');
 await page.getByRole('button',{name:/Preview rhythm/}).click();
 await page.getByText('Rhythm preview playing',{exact:true}).waitFor({timeout:30000});
 assert.equal(await page.locator('.session-track').count(),0);
 await page.locator('.rhythm-pad.current-step').first().waitFor({timeout:10000});
 await page.getByRole('button',{name:'Snare hit 2',exact:true}).click();
 await page.getByText('Rhythm preview playing',{exact:true}).waitFor({timeout:30000});
 await page.getByRole('button',{name:'Stop preview',exact:true}).click();
 await page.getByRole('button',{name:'Clear all hits',exact:true}).click();assert.equal(await page.locator('.rhythm-pad[aria-pressed=true]').count(),0);
 await page.getByLabel('Starter rhythm',{exact:true}).selectOption('dancehall');
 await page.getByLabel('Repeat bars',{exact:true}).fill('2');await page.getByLabel('Repeat bars',{exact:true}).press('Tab');
 await page.getByRole('button',{name:'Add rhythm to song',exact:true}).click();
 await page.getByText('Editable rhythm added to song — no audio bounce needed',{exact:true}).waitFor();
 assert.equal(await page.locator('.session-track').count(),1);
 assert.equal(await page.locator('.daw-rhythm-region').count(),1);
 const d=page.waitForEvent('download');await page.getByRole('button',{name:'Save project',exact:true}).click();const project=JSON.parse(fs.readFileSync(await (await d).path()));
 assert.equal(project.scoreNotes.length,0);assert.equal(project.music,false);assert.equal(project.musicSession.tracks[0].performance,undefined);assert.ok(project.musicSession.tracks[0].rhythm);assert.equal(project.musicSession.sources.length,0);
 const w=page.waitForEvent('download');await page.getByRole('button',{name:'Export 24-bit stereo WAV',exact:true}).click();const audio=fs.readFileSync(await (await w).path());assert.equal(audio.readUInt16LE(34),24);assert.ok(audio.subarray(44).some(v=>v!==0));
 await page.getByRole('button',{name:'Clear all hits',exact:true}).click();
 assert.equal(await page.locator('.rhythm-pad[aria-pressed=true]').count(),0);
 await page.getByRole('button',{name:'New beat',exact:true}).click();
 await page.getByRole('button',{name:'Samples & stems',exact:true}).click();
 const sample=page.locator('.label-masters article').filter({hasText:'Midnight Mas — Tenor pan solo bar'});
 await sample.getByRole('button',{name:'Use in rhythm',exact:true}).click();
 await page.locator('select[data-rhythm-field="patch"] option[value="custom"]').waitFor({state:'attached'});
 await page.locator('.rhythm-row').last().locator('.rhythm-pad').first().click();
 await page.getByRole('button',{name:/Preview rhythm/}).click();await page.getByText('Rhythm preview playing',{exact:true}).waitFor({timeout:30000});
 await page.getByRole('button',{name:'Stop preview',exact:true}).click();
 assert.deepEqual(errors,[]);console.log('Blank project silent, live audition, preview without a track, edit while previewing, cleared beat, editable rhythm-only track, 24-bit render, local sample rhythm passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
