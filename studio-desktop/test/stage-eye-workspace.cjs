const assert=require('node:assert/strict');
const {readFile,writeFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const source=JSON.parse(await readFile(process.env.LTK_EYE_PROJECT));
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1536,height:1080},acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    await page.locator('#project-file').setInputFiles(process.env.LTK_EYE_PROJECT);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    await page.locator('[data-tab="Camera"]').first().click();
    const field=key=>page.locator(`[data-field="${key}"]`);
    await field('3d-camera-viewpoint').selectOption('attached');
    const mode=field('3d-camera-eyeView');
    await mode.selectOption('binocular');
    await page.getByText('Shared gaze',{exact:true}).waitFor();
    await page.locator('summary').getByText('Left eye',{exact:true}).click();
    await field('3d-eye-leftFocus').fill('3.5');
    await field('3d-eye-leftFocus').press('Tab');
    assert.equal(Number(await field('3d-eye-leftFocus').inputValue()),3.5);
    await field('3d-eye-leftVisible').uncheck();
    assert.equal(await field('3d-eye-leftVisible').isChecked(),false);
    await page.getByRole('button',{name:'Blink both',exact:true}).click();
    await page.getByText('3 blink cues',{exact:true}).first().waitFor();
    await field('3d-camera-viewpoint').selectOption('production');
    await field('3d-camera-viewpoint').selectOption('attached');
    assert.equal(await mode.inputValue(),'binocular');
    assert.equal(Number(await field('3d-eye-leftFocus').inputValue()),3.5);

    const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const copy=await readFile(await saved.path());
    const document=JSON.parse(copy);
    assert.equal(document.shots[0].camera3d.attachment.eyeView,'binocular');
    const state=document.stage3d.objects.find(object=>object.id==='observing-head').eyeState;
    assert.equal(state.left.focus,3.5);
    assert.equal(state.left.visible,false);
    assert.equal(state.left.blinks[0].start,state.right.blinks[0].start);
    await page.locator('#project-file').setInputFiles({
      name:'Reopened.ltkstudio',mimeType:'application/json',buffer:copy
    });
    await page.waitForFunction(()=>window.document.querySelector('#status').textContent.includes('Project opened'));
    await page.locator('[data-tab="Camera"]').first().click();
    assert.equal(await mode.inputValue(),'binocular');
    assert.equal(Number(await field('3d-eye-leftFocus').inputValue()),3.5);

    const samples=await page.evaluate(async scene=>{
      const {cameraView,stage}=await import('/scene.mjs');
      const {eyeCameraViews}=await import('/stage-eye-state.mjs');
      const {prepareCameraDetail,observeCameraStage}=await import('/model-camera-detail.mjs');
      const canvas=document.createElement('canvas');
      canvas.width=960;canvas.height=540;
      const context=canvas.getContext('2d',{willReadFrequently:true});
      const frames=[];
      for(const time of [.5,1.35,2.35,3.3,3.65,3.78,5.04,5.96,6.6,7.5]){
        const view=cameraView(scene,time),eyes=eyeCameraViews(scene.stage3d,view);
        await prepareCameraDetail(scene.stage3d,view);
        stage(canvas,scene,time);
        const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
        let illuminated=0;
        for(let i=0;i<pixels.length;i+=4)if(pixels[i]+pixels[i+1]+pixels[i+2]>0)illuminated++;
        frames.push({time,illuminated,open:eyes?.map(eye=>eye.eye.open),
          observation:observeCameraStage(scene.stage3d,view),png:canvas.toDataURL().split(',')[1]});
      }
      return frames;
    },source);
    const [external,left,right,both,partial,closedLeft,closedBoth,closedRight,turned,returned]=samples;
    assert.deepEqual(left.open,[1]);
    assert.deepEqual(right.open,[1]);
    assert.ok(left.observation.horizontalFov!==right.observation.horizontalFov);
    assert.ok(both.observation.horizontalFov>left.observation.horizontalFov);
    assert.ok(partial.open[0]>0&&partial.open[0]<1&&partial.open[1]===1);
    assert.ok(partial.illuminated<both.illuminated);
    assert.deepEqual(closedLeft.open,[0,1]);
    assert.deepEqual(closedRight.open,[1,0]);
    assert.deepEqual(closedBoth.open,[0,0]);
    assert.equal(closedBoth.illuminated,0);
    assert.equal(closedBoth.observation.observations.some(row=>row.visible),false);
    assert.ok(closedLeft.illuminated>0&&closedRight.illuminated>0);
    assert.ok(both.observation.observations.some(row=>row.eyes.length===2));
    assert.notEqual(turned.png,both.png);
    assert.equal(external.observation.eyeView,undefined);
    assert.equal(returned.observation.eyeView,undefined);
    assert.deepEqual(errors,[]);
    if(process.env.LTK_TEST_OUTPUT)for(const [i,{png}] of samples.entries()){
      await writeFile(join(process.env.LTK_TEST_OUTPUT,`eye-frame-${i}.png`),Buffer.from(png,'base64'));
    }
    console.log('Camera controls, optical views, partial lid, independent blinks, full blackout and production switch passed.');
    console.log(both.observation.observations.map(({name,distance,active,eyes})=>({name,distance,active,eyes})));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
