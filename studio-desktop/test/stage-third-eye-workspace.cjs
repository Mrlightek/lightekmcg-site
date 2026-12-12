const assert=require('node:assert/strict');
const {writeFile}=require('node:fs/promises');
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
    await page.locator('#project-file').setInputFiles(process.env.LTK_THIRD_EYE_PROJECT);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project opened'));
    await page.evaluate(()=>window.lightekNativeCommand('mesh-edit'));
    await page.locator('[data-mesh="close"]').click();
    const panel=page.locator('[data-third-eye]');
    const seek=async frame=>{
      await page.locator('#scrub').evaluate((element,value)=>{
        element.value=value;element.dispatchEvent(new Event('input',{bubbles:true}));
      },frame);
      await panel.getByText(new RegExp((frame/24).toFixed(2)+' s')).first().waitFor();
    };
    const camera=page.locator('#viewport');
    const illuminated=()=>camera.evaluate(canvas=>{
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=0;i<data.length;i+=4)if(data[i]||data[i+1]||data[i+2])return true;
      return false;
    });
    const output=process.env.LTK_TEST_OUTPUT;
    const capture=async name=>{
      if(!output)return;
      const data=await camera.evaluate(canvas=>canvas.toDataURL().split(',')[1]);
      await writeFile(join(output,name+'.png'),Buffer.from(data,'base64'));
      await writeFile(join(output,name+'.txt'),await panel.innerText());
      if(name==='closed')await panel.screenshot({path:join(output,'closed-panel.png'),animations:'disabled'});
    };
    await seek(102);
    assert.equal(await illuminated(),true);
    await panel.getByText(/Clear center ray/).first().waitFor();
    await panel.getByText(/ready.*[1-9][0-9]* vertices · [1-9][0-9]* maps/).first().waitFor();
    await capture('open');
    await seek(121);
    assert.equal(await illuminated(),false);
    const middle=panel.getByRole('list',{name:'Spatial observations'}).locator('li').filter({hasText:'Middle maple'});
    assert.match(await middle.innerText(),/Occluded by Near maple/);
    assert.match(await middle.innerText(),/Last observed 4\.25 s/);
    const far=panel.getByRole('list',{name:'Spatial observations'}).locator('li').filter({hasText:'Far maple'});
    assert.doesNotMatch(await far.innerText(),/velocity 0\.00, 0\.00, 0\.00/);
    await capture('closed');
    await seek(137);
    assert.equal(await illuminated(),true);
    assert.match(await far.innerText(),/leaving view/);
    await capture('reopened');
    await seek(173);
    assert.equal(await illuminated(),true);
    await panel.getByText(/Outside visual field/).first().waitFor();
    await capture('production');
    assert.deepEqual(errors,[]);
    console.log('Third Eye remains active through blackout and external coverage, with movement, occlusion, memory, forecast and prepared maple assets.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
