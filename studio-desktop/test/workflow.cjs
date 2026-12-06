/* Run with an available Playwright installation. See the Studio README. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

(async()=>{
  const output = process.env.LTK_TEST_OUTPUT || '/tmp';
  const browser = await chromium.launch({headless:true,executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  const page = await browser.newPage({viewport:{width:1440,height:880},acceptDownloads:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(process.env.LTK_STUDIO_URL || 'http://127.0.0.1:18739/');
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Local workspace ready');
    assert.equal(await page.locator('#shot-label').textContent(),'Waiting room · 35 mm');
    await page.getByRole('button',{name:'Framing guides'}).click();
    assert.equal(await page.locator('#framing-guides').isVisible(),true);
    await page.getByRole('button',{name:'Framing guides'}).click();
    await page.getByRole('button',{name:'Next cut'}).click();
    assert.equal(await page.locator('#scrub').inputValue(),'144');
    assert.equal(await page.locator('.clip.picture.on-air').textContent(),'Nevaeh close-up');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#scrub').inputValue(),'145');
    await page.getByRole('button',{name:'Previous cut'}).click();
    assert.equal(await page.locator('#scrub').inputValue(),'144');
    await page.getByRole('button',{name:'Previous cut'}).click();
    assert.equal(await page.locator('#scrub').inputValue(),'0');
    const ruler = await page.locator('.ruler .track').boundingBox();
    await page.mouse.move(ruler.x+ruler.width*.1,ruler.y+10);
    await page.mouse.down();
    await page.mouse.move(ruler.x+ruler.width*.25,ruler.y+10);
    await page.mouse.up();
    assert.equal(await page.locator('#scrub').inputValue(),'120');
    await page.getByRole('button',{name:'Previous cut'}).click();
    await page.locator('#tabs [data-tab=Set]').click();
    const preview = () => page.locator('#viewport').evaluate(canvas => canvas.toDataURL());
    const leatherLounge = await preview();
    await page.getByLabel('Upholstery').selectOption('VELVET');
    const velvetLounge = await preview();
    assert.notEqual(velvetLounge,leatherLounge);
    await page.getByLabel('Style',{exact:true}).selectOption('DINING');
    const absoluteChair = await preview();
    assert.notEqual(absoluteChair,velvetLounge);
    await page.getByLabel('Place relative to').selectOption('floor');
    assert.equal(await preview(),absoluteChair);
    await page.getByLabel('Place relative to').selectOption('doorway');
    assert.equal(await preview(),absoluteChair);
    await page.getByLabel('Place relative to').selectOption('planter');
    assert.equal(await preview(),absoluteChair);
    await page.getByLabel('Planter horizontal position').fill('0.22');
    await page.getByLabel('Planter horizontal position').press('Tab');
    const shifted = await preview();
    assert.notEqual(shifted,absoluteChair);
    await page.getByLabel('Place relative to').selectOption('');
    assert.equal(await preview(),shifted);
    assert.ok(Math.abs(Number(await page.getByLabel('Horizontal position',{exact:true}).inputValue())-(.71+.22-203/1280))<1e-10);
    await page.getByLabel('Place relative to').selectOption('floor');
    assert.equal(await preview(),shifted);
    await page.getByLabel('Depth offset').fill('0.15');
    await page.getByLabel('Depth offset').press('Tab');
    assert.notEqual(await preview(),shifted);
    const grounds=new Set([await preview()]);
    for(const surface of ['grass','dirt','sand','road']){
      await page.getByLabel('Ground surface').selectOption(surface);
      grounds.add(await preview());
    }
    assert.equal(grounds.size,5);
    assert.equal(await page.getByLabel('Place relative to').inputValue(),'floor');
    assert.equal(await page.getByRole('option',{name:'Doorway'}).count(),0);
    await page.getByLabel('Road width (%)').fill('52');
    await page.getByLabel('Road width (%)').press('Tab');
    await page.getByLabel('Surface color').fill('#3d454d');
    await page.getByLabel('Surface color').dispatchEvent('change');
    await page.locator('#tabs [data-tab=Rig]').click();
    await page.getByLabel('Show skeleton').check();
    await page.getByLabel('Head angle (°)').fill('7');
    await page.getByLabel('Head angle (°)').press('Tab');
    await page.locator('#tabs [data-tab=Camera]').click();
    await page.getByLabel('Lens',{exact:true}).selectOption('50');
    assert.equal(await page.locator('#shot-label').textContent(),'Waiting room · 50 mm');
    await page.getByLabel('Camera move').selectOption('push');
    await page.getByLabel('Move amount (%)').fill('16');
    await page.getByLabel('Move amount (%)').press('Tab');
    await page.getByLabel('Frame X (%)').fill('2');
    await page.getByLabel('Frame X (%)').press('Tab');
    await page.locator('#tabs [data-tab=Voice]').click();
    for(let i=0;i<4;i++){
      await page.getByLabel('Line',{exact:true}).selectOption({index:i});
      await page.getByRole('button',{name:'Generate take'}).click();
      await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Take ready'));
    }
    if(process.env.LTK_REQUIRE_RHUBARB){
      await page.getByLabel('Line',{exact:true}).selectOption({index:0});
      await page.getByRole('button',{name:'Align selected take'}).click();
      await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Lip sync aligned'));
    }
    await page.getByLabel('Line',{exact:true}).selectOption({index:0});
    await page.getByLabel('Mouth timing (ms)').fill('-120');
    await page.getByLabel('Mouth timing (ms)').press('Tab');
    const lanesWidth = await page.locator('#lanes').evaluate(el=>el.getBoundingClientRect().width);
    const zoom = page.getByLabel('Timeline zoom');
    const setZoom = value=>zoom.evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
    await setZoom('2');
    assert.ok(await page.locator('#lanes').evaluate(el=>el.getBoundingClientRect().width)>lanesWidth*1.9);
    await setZoom('1');
    await page.getByRole('button',{name:'Snap',exact:true}).click();
    const track=await page.locator('.ruler .track').boundingBox();
    const dragBy=async(locator,seconds)=>{
      const box=await locator.boundingBox(),x=box.x+box.width*.5,y=box.y+box.height*.5;
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(x+track.width*seconds/20,y,{steps:6});await page.mouse.up();
    };
    await dragBy(page.locator('.clip[data-line=opening]'),.5);
    assert.equal(await page.getByLabel('Start (seconds)').inputValue(),'2.5');
    await dragBy(page.locator('.clip[data-shot=nevaeh-shot] .trim-handle'),.5);
    assert.equal(await page.getByLabel('Cut in (seconds)').inputValue(),'6.5');
    await page.locator('#tabs [data-tab=Music]').click();
    await page.getByLabel('Beat preset').selectOption('boom-bap');
    assert.equal(await page.getByRole('button',{name:'Kick step 1',exact:true}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'C2 step 2',exact:true}).click();
    await page.getByRole('button',{name:'Pattern on bar 2',exact:true}).click();
    await page.getByRole('button',{name:'Loop beat',exact:true}).click();
    await page.locator('.step.current-step').first().waitFor();
    await page.getByRole('button',{name:'Stop beat',exact:true}).click();
    await page.getByLabel('Tempo (BPM)').fill('82');
    await page.getByLabel('Tempo (BPM)').press('Tab');
    await page.getByLabel('4-bar pattern · MIDI note numbers').fill('50 55 58 62 45 52 55 59 43 50 53 57 46 53 57 60');
    await page.getByLabel('4-bar pattern · MIDI note numbers').press('Tab');
    const startFrame = Number(await page.locator('#scrub').inputValue());
    await page.getByRole('button',{name:'Play with picture',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('play').getAttribute('aria-label')==='Pause');
    await page.waitForFunction(from=>Number(document.getElementById('scrub').value)>=from+6,startFrame);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    const [saved]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save project'}).click()]);
    const savedPath=path.join(output,'Signed.ltkstudio');
    await saved.saveAs(savedPath);
    const json=JSON.parse(await fs.readFile(savedPath,'utf8'));
    assert.equal(json.version,1);
    assert.equal(json.chair.finish,'VELVET');
    assert.equal(json.chair.style,'DINING');
    assert.equal(json.chair.attachment.target,'floor');
    assert.equal(json.chair.attachment.offsetDepth,.15);
    assert.deepEqual(json.ground,{surface:'road',roadWidth:52,color:'#3d454d'});
    assert.equal(json.planter.x,.22);
    assert.ok(Math.abs(json.chair.attachment.offsetX-(.71+.22-203/1280-.5))<1e-10);
    assert.equal(json.actors[0].rig.headAngle,7);
    assert.equal(json.shots[0].focal,50);
    assert.equal(json.shots[0].move,'push');
    assert.equal(json.shots[0].moveAmount,16);
    assert.equal(json.shots[0].frameX,2);
    assert.equal(json.shots[1].start,6.5);
    assert.equal(json.lines[0].start,2.5);
    assert.deepEqual(json.scorePattern.steps.kick,[0,3,8,10]);
    assert.deepEqual(json.scorePattern.skipBars,[1]);
    assert.ok(json.scorePattern.bass.some(note=>note.step===1&&note.pitch===36));
    assert.equal(json.bpm,82);
    assert.equal(json.scoreNotes[0],50);
    assert.ok(json.lines.every(l=>l.takes[0].cues.length>0));
    assert.equal(json.lines[0].takes[0].lipOffset,-120);
    if(process.env.LTK_REQUIRE_RHUBARB){
      assert.ok(json.lines.every(l=>l.takes[0].alignment==='rhubarb'));
      assert.ok(json.lines.every(l=>new Set(l.takes[0].cues.map(c=>c.value)).size>=4));
    }
    await page.locator('#project-file').setInputFiles(savedPath);
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Project opened');
    assert.equal(await page.getByLabel('Camera move').inputValue(),'push');
    await page.screenshot({path:path.join(output,'Lightek-Studio-Desktop.jpg'),type:'jpeg',quality:91});
    await page.locator('#tabs [data-tab=Set]').click();
    assert.equal(await page.getByLabel('Place relative to').inputValue(),'floor');
    assert.equal(await page.getByLabel('Depth offset').inputValue(),'0.15');
    assert.equal(await page.getByLabel('Ground surface').inputValue(),'road');
    assert.equal(await page.getByLabel('Road width (%)').inputValue(),'52');
    await page.evaluate(()=>window.lightekNativeCommand('camera'));
    assert.equal(await page.getByLabel('Camera move').inputValue(),'push');
    await page.evaluate(()=>window.lightekSetPreferences({showGuides:true,snapTimeline:false,exportHeight:720}));
    assert.equal(await page.locator('#framing-guides').isVisible(),true);
    assert.equal(await page.getByRole('button',{name:'Snap',exact:true}).getAttribute('aria-pressed'),'false');
    const [movie]=await Promise.all([page.waitForEvent('download',{timeout:180000}),page.getByRole('button',{name:'Export MP4'}).click()]);
    await movie.saveAs(path.join(output,'Lightek-Studio-Signed-Proof.mp4'));
    if(process.env.LTK_BLEND_FIXTURE){
      await page.locator('#blend-file').setInputFiles(process.env.LTK_BLEND_FIXTURE);
      await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Imported '),null,{timeout:120000});
      assert.match(await page.locator('#panel').textContent(),/24\.0 mm/);
      const [migration]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save project'}).click()]);
      await migration.saveAs(path.join(output,'Migrated.ltkstudio'));
      const migrated=JSON.parse(await fs.readFile(path.join(output,'Migrated.ltkstudio'),'utf8'));
      assert.ok(migrated.blend.objects.length>100);
      assert.equal(migrated.shots[0].focal,24);
      console.log('Legacy .blend imported with',migrated.blend.objects.length,'objects.');
    }
    await page.evaluate(()=>window.lightekNativeCommand('new'));
    assert.equal(await page.locator('#title').textContent(),'Untitled');
    assert.equal(await page.locator('.clip.voice').count(),0);
    await page.evaluate(()=>window.lightekNativeCommand('add-line'));
    assert.equal(await page.locator('.clip.voice').count(),1);
    await page.evaluate(()=>window.lightekNativeCommand('plan-new'));
    assert.match(await page.getByLabel('Fountain screenplay').inputValue(),/^Title:/);
    const fountain=[
      'Title: Nerd Gang','', 'INT. WAITING ROOM - EVENING','', 'NEVAEH','Please take a seat.','',
      'EXT. STAIRWELL - NIGHT','', '[[SHOT 0 WIDE]]','', 'GUEST (O.S.)', '(quietly)','We have to talk.','',
      '[[SHOT 3 PUSH_A]]','', 'HAVIC','I know.',''
    ].join('\n');
    await page.locator('#screenplay-file').setInputFiles({name:'Signed.fountain',mimeType:'text/plain',
      buffer:Buffer.from('\ufeff'+fountain.replaceAll('\n','\r\n'))});
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Fountain screenplay imported');
    assert.equal(await page.getByLabel('Fountain screenplay').inputValue(),fountain);
    await page.getByLabel('Screenplay scene').selectOption('1');
    await page.evaluate(()=>window.lightekNativeCommand('plan-focus'));
    assert.equal(await page.locator('#plan-script').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),
      'EXT. STAIRWELL - NIGHT');
    await page.evaluate(()=>window.lightekNativeCommand('plan-block'));
    assert.match(await page.getByRole('status').textContent(),/Assign GUEST/);
    await page.getByLabel(/Cast role .*GUEST/).selectOption('nevaeh');
    await page.evaluate(()=>window.lightekNativeCommand('plan-notes'));
    await page.getByLabel('Production notes').fill('Keep the turn on the last line.');
    const fountainSave=page.waitForEvent('download');
    await page.evaluate(()=>window.lightekNativeCommand('plan-export'));
    const fountainFile=await fountainSave;
    await fountainFile.saveAs(path.join(output,'Signed.fountain'));
    assert.equal(await fs.readFile(path.join(output,'Signed.fountain'),'utf8'),fountain);
    const sceneSave=page.waitForEvent('download');
    await page.evaluate(()=>window.lightekNativeCommand('plan-block'));
    const sceneFile=await sceneSave;
    const scenePath=path.join(output,'Signed-Blocked-Scene.ltkstudio');
    await sceneFile.saveAs(scenePath);
    const blocked=JSON.parse(await fs.readFile(scenePath,'utf8'));
    assert.equal(blocked.scene,'EXT. STAIRWELL - NIGHT');
    assert.deepEqual(blocked.lines.map(line=>[line.actor,line.text]),[['nevaeh','We have to talk.'],['havic','I know.']]);
    assert.equal(blocked.shots[1].move,'push');
    assert.equal(blocked.shots[1].start,3);
    assert.equal(blocked.planning.notes,'Keep the turn on the last line.');
    assert.equal(await page.locator('#title').textContent(),'Untitled');
    assert.equal(await page.locator('.clip.voice').count(),1);
    await page.locator('#project-file').setInputFiles(scenePath);
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Project opened');
    assert.equal(await page.locator('.clip.voice').count(),2);
    assert.deepEqual(errors,[]);
    console.log('Edited rig, chair, and lens. Generated four takes. Played, saved, reopened, and exported the 20-second cut.');
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
