const assert=require('node:assert/strict');
const {writeFile,readFile}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1536,height:1120},acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
    const file=process.env.LTK_LENS_PROJECT;
    await page.locator('#project-file').setInputFiles(file);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await page.locator('[data-mesh="close"]').click();
    const panel=page.locator('[data-third-eye]');
    const response=panel.locator('[data-scan-response]');
    const seek=async frame=>{
      await page.locator('#scrub').evaluate((input,value)=>{
        input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
      },frame);
      await panel.getByText(new RegExp((frame/24).toFixed(2)+' s')).first().waitFor();
    };
    const snapshot=async(name)=>{
      if(!process.env.LTK_TEST_OUTPUT)return;
      const readout=await response.innerText();
      const data=await page.locator('#viewport').evaluate(canvas=>canvas.toDataURL().split(',')[1]);
      await writeFile(join(process.env.LTK_TEST_OUTPUT,name+'.png'),Buffer.from(data,'base64'));
      await writeFile(join(process.env.LTK_TEST_OUTPUT,name+'.txt'),readout);
    };
    const yaw=async()=>Number((await response.innerText()).match(/Head yaw (-?\d+\.\d+)/)[1]);
    await seek(0);
    assert.match(await response.innerText(),/scanning/);
    assert.equal(await panel.locator('[data-scan-result]').count(),6);
    await snapshot('scanning');
    await seek(25);
    assert.match(await response.innerText(),/eyes redirecting · Moving maple · Motion/);
    assert.equal(await yaw(),0);
    await snapshot('eyes');
    await seek(48);
    assert.match(await response.innerText(),/tracking · Moving maple · Motion/);
    assert.ok(await yaw()>25);
    await snapshot('head');
    await seek(75);
    await snapshot('view');
    await seek(84);
    assert.match(await response.innerText(),/tracking · Moving maple · Motion/);
    assert.equal(await page.locator('#viewport').evaluate(canvas=>{
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=0;i<data.length;i+=4)if(data[i]||data[i+1]||data[i+2])return false;
      return true;
    }),true);
    await snapshot('blink');
    await seek(48);
    const repeated=await response.innerText();
    assert.deepEqual(repeated.match(/Head yaw.*$/)?.[0],'Head yaw 38.4° · eye yaw 10.8°');
    await page.locator('[data-scan-settings] > summary').click();
    await page.locator('[data-scan-controls=motion] > summary').click();
    const frequency=page.locator('[data-field="3d-scan-motion-frequency"]');
    await frequency.fill('4');await frequency.press('Tab');
    assert.equal(await frequency.inputValue(),'4');
    await panel.locator('[data-scan-result=motion]').getByText(/4 Hz/).waitFor();
    await page.locator('[data-field="3d-scan-respond"]').uncheck();
    assert.equal(await response.count(),0);
    const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
    const bundle=await readFile(await saved.path());
    const head=JSON.parse(bundle).stage3d.objects[0];
    assert.equal(head.thirdEye.lenses.motion.frequency,4);
    assert.equal(head.thirdEye.respond,false);
    assert.equal(head.blocking,undefined);
    assert.deepEqual(head.eyeState.gaze,[0,0]);
    await page.locator('#project-file').setInputFiles({name:'Saved-scan-study.ltkstudio',
      mimeType:'application/json',buffer:bundle});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    assert.deepEqual(errors,[]);
    console.log('Six lens controls, persisted settings, eye-first response, head turn, closed lids and repeatable scrub passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
