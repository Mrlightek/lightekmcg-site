// Run with a local Studio worker; exercises the actual editor and sample engine.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ltk-caribbean-'));
 const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:850},acceptDownloads:true});let errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
 await page.goto(process.env.LTK_STUDIO_URL??'http://127.0.0.1:18783');


 page.on('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Music & Audio',exact:true}).click({timeout:15000});
 await page.getByRole('button',{name:'Start from scratch',exact:true}).click();
 await page.getByLabel('Project name',{exact:true}).fill('Midnight Mas');
 await page.getByRole('button',{name:'Create blank project'}).click();
 await page.getByRole('button',{name:'Productions',exact:true}).click();
 await page.getByRole('button',{name:'Load Midnight Mas · editable production'}).click({timeout:15000});
 await page.getByText('Midnight Mas · original editable 16-track production',{exact:true}).waitFor();
 assert.equal(await page.locator('.session-track').count(),16);
 const production=await page.evaluate(async()=>{
   const {midnightMas}=await import('./caribbean-production.mjs'),{sessionSeconds}=await import('./music-session.mjs'),{performancePatches}=await import('./acoustic-performance.mjs');
   const s=midnightMas();return {tracks:s.tracks.length,notes:s.tracks.reduce((a,t)=>a+t.performance.notes.length,0),seconds:sessionSeconds(s),patches:performancePatches.length};
 });console.log('PRODUCTION',production);

 const d=page.waitForEvent('download',{timeout:180000});await page.getByRole('button',{name:'Export 24-bit stereo WAV'}).click();const wav=await d;await wav.saveAs(path.join(tmp,'Midnight-Mas-Studio-Master.wav'));
 const b=fs.readFileSync(path.join(tmp,'Midnight-Mas-Studio-Master.wav'));assert.equal(b.readUInt16LE(34),24);assert.equal(b.readUInt16LE(22),2);assert.equal(b.readUInt32LE(24),48000);console.log('Master bytes',b.length);
 const d2=page.waitForEvent('download');await page.getByRole('button',{name:'Save reusable session'}).click();const saved=await d2;await saved.saveAs(path.join(tmp,'Midnight-Mas.ltkmusic'));
 const doc=JSON.parse(fs.readFileSync(path.join(tmp,'Midnight-Mas.ltkmusic')));assert.equal(doc.session.tracks.length,16);assert.equal(doc.session.markers.length,6);assert.ok(doc.session.tracks[0].performance.notes.length>70);assert.equal(doc.session.sources.length,0);
 const d3=page.waitForEvent('download');await page.getByRole('button',{name:'Save project',exact:true}).click();const p=await d3;await p.saveAs(path.join(tmp,'Midnight-Mas.ltkstudio'));const project=JSON.parse(fs.readFileSync(path.join(tmp,'Midnight-Mas.ltkstudio')));assert.equal(project.musicSession.tracks.length,16);
 console.log('Editable project and reusable session saved through Studio UI.');
 await page.getByRole('button',{name:'Sections',exact:true}).click();
 await page.getByRole('button',{name:/Main road · hook/}).click();await page.getByRole('button',{name:'Play section'}).click();await page.getByText('Playing section',{exact:true}).waitFor({timeout:120000});await page.getByRole('button',{name:'Stop',exact:true}).click();
 await page.locator('.session-track .track-label').filter({hasText:'Tenor steelpan'}).click();await page.getByRole('button',{name:'Mixer & FX',exact:true}).click();await page.getByLabel('Room reverb send',{exact:true}).fill('0.35');await page.getByLabel('Room reverb send',{exact:true}).press('Tab');
 assert.equal(await page.getByLabel('Room reverb send',{exact:true}).inputValue(),'0.35');
 await page.getByRole('button',{name:'Undo music edit'}).click();await page.locator('.session-track .track-label').filter({hasText:'Tenor steelpan'}).click();await page.getByRole('button',{name:'Mixer & FX',exact:true}).click();assert.equal(await page.getByLabel('Room reverb send',{exact:true}).inputValue(),'0.25');
 await page.getByRole('button',{name:'Redo music edit'}).click();await page.locator('.session-track .track-label').filter({hasText:'Tenor steelpan'}).click();await page.getByRole('button',{name:'Mixer & FX',exact:true}).click();assert.equal(await page.getByLabel('Room reverb send',{exact:true}).inputValue(),'0.35');
 await page.getByLabel('Automation beat',{exact:true}).fill('24');await page.getByLabel('Automation value',{exact:true}).fill('-2');await page.getByRole('button',{name:'Set automation point'}).click();assert.ok(await page.locator('.music-automation-points').innerText().then(x=>x.includes('24.00')));
 await page.screenshot({path:path.join(tmp,'Midnight-Mas-Studio.png')});
 assert.deepEqual(errors,[]);console.log('Section transport, effects editing, undo/redo and gain automation passed.');
 }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1)});
