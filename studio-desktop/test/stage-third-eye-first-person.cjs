const assert=require('node:assert/strict');
const {join}=require('node:path');
const {readFile}=require('node:fs/promises');
const {chromium}=require('playwright');

(async()=>{
  const directory=process.env.LTK_FIRST_PERSON_PROJECTS;
  const file=profile=>join(directory,'Lightek-Third-Eye-'+profile+'.ltkstudio');
  const [reactive,anticipatory]=await Promise.all(['Reactive','Anticipatory'].map(async name=>JSON.parse(await readFile(file(name)))));
  const geometry=project=>project.stage3d.objects.map(({thirdEye,...object})=>object);
  assert.deepEqual(geometry(reactive),geometry(anticipatory));
  assert.deepEqual(reactive.shots,anticipatory.shots);
  assert.equal(reactive.shots.length,1);
  assert.equal(reactive.shots[0].camera3d.attachment.eyeView,'binocular');

  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1536,height:1080}});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const toggle=page.locator('#attention-diagnostics'),overlay=page.locator('#attention-readout');
    const event=overlay.locator('#attention-event'),response=overlay.locator('#attention-response');
    const detail=overlay.locator('#attention-detail');
    const monitor=page.locator('.monitor').first(),canvas=page.locator('#viewport');
    const seek=frame=>page.locator('#scrub').evaluate((element,value)=>{
      element.value=value;element.dispatchEvent(new Event('input',{bubbles:true}));
    },frame);
    const capture=async label=>{
      if(process.env.LTK_TEST_OUTPUT)await monitor.screenshot({path:join(process.env.LTK_TEST_OUTPUT,label+'.png')});
    };
    const black=()=>canvas.evaluate(element=>{
      const pixels=element.getContext('2d').getImageData(0,0,element.width,element.height).data;
      for(let i=0;i<pixels.length;i+=4)if(pixels[i]||pixels[i+1]||pixels[i+2])return false;
      return true;
    });
    await page.locator('#project-file').setInputFiles(file('Reactive'));
    await toggle.waitFor();
    assert.equal(await overlay.isVisible(),false);
    await toggle.click();
    await overlay.waitFor();
    assert.match(await event.textContent(),/Scanning/);
    await capture('center');
    await seek(24);
    assert.match(await event.textContent(),/Predictive · Passing maple/);
    assert.match(await response.textContent(),/scanning · eye yaw 0\.0° · head yaw 0\.0°/);
    await capture('reactive-early');
    await seek(33);
    assert.match(await event.textContent(),/Motion · Passing maple/);
    assert.match(await response.textContent(),/eyes redirecting.*head yaw 0\.0°/);
    await capture('first-response');
    await seek(44);
    await page.waitForFunction(()=>document.querySelector('#attention-detail').textContent==='Eye detail · Medium');
    const medium=await detail.textContent();
    await capture('reactive-track');
    await seek(86);
    assert.equal(await black(),true);
    assert.match(await event.textContent(),/Motion · Passing maple/);
    assert.match(await detail.textContent(),/outside the open eye view/);
    await capture('blink');
    await seek(120);
    await page.waitForFunction(()=>document.querySelector('#attention-detail').textContent==='Eye detail · High vein region');
    assert.notEqual(await detail.textContent(),medium);
    await capture('close-detail');
    await toggle.click();
    assert.equal(await overlay.isVisible(),false);

    await page.locator('#project-file').setInputFiles(file('Anticipatory'));
    await page.waitForFunction(()=>document.querySelector('#title').textContent.includes('Anticipatory'));
    await toggle.click();
    await seek(24);
    assert.match(await event.textContent(),/Predictive · Passing maple/);
    assert.match(await response.textContent(),/eyes redirecting.*head yaw 0\.0°/);
    await capture('anticipatory-early');
    await seek(38);
    assert.match(await response.textContent(),/tracking/);
    assert.match(await event.textContent(),/Predictive · Passing maple/);
    await capture('anticipatory-track');

    await page.locator('[data-tab="Camera"]').first().click();
    const viewpoint=page.locator('[data-field="3d-camera-viewpoint"]');
    await viewpoint.selectOption('production');
    assert.equal(await overlay.isVisible(),false);
    assert.equal(await toggle.isVisible(),false);
    await viewpoint.selectOption('attached');
    assert.equal(await page.locator('[data-field="3d-camera-eyeView"]').inputValue(),'binocular');
    assert.equal(await overlay.isVisible(),true);
    assert.deepEqual(errors,[]);
    console.log('Binocular A/B, earlier predictive response, staged head turn, blink blackout, detail changes, diagnostics and production inspection passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
