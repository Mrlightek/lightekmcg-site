const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const routes=[];
    await page.route('**/api/chunks/busy',async route=>{
      routes.push('busy');
      if(routes.length<=2)await route.fulfill({json:{busy:true}});
      else await route.fulfill({json:{busy:false}});
    });
    await page.addInitScript(()=>{
      window.cloudCalls=[];const jobs=[];
      window.webkit={messageHandlers:{lightekCloud:{postMessage(data){
        window.cloudCalls.push(data);
        let result={};
        if(data.operation==='settings')result={origins:{production:'https://studio.example',staging:'',local:'http://localhost:3000'},recent:['mp4']};
        if(data.operation==='outbox')result={account:'42',jobs};
        if(data.operation==='enqueue')jobs.push({id:'local',kind:data.kind,status:'queued',label:data.title,note:''});
        if(data.operation==='sync'){
          jobs[0].status='complete';
          result={jobs};
        }
        queueMicrotask(()=>window.lightekCloudResult(data.request,result));
      }}}};
    });
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.cloudCalls),[]);
    assert.equal(await page.locator('script[src*="cloud"]').count(),0);
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Cloud').click();
    await page.getByText('Account 42 · https://studio.example',{exact:true}).waitFor();
    await button('Feed').click();
    await page.getByText('Cloud browsing resumes after playback or rendering stops.').waitFor();
    assert.ok(!(await page.evaluate(()=>window.cloudCalls)).some(call=>call.operation==='open'));
    await page.getByText('Queue an action',{exact:true}).click();
    await page.getByLabel('Action',{exact:true}).selectOption('media');
    await page.getByLabel('Media',{exact:true}).selectOption('mp4');
    await page.getByLabel('Title',{exact:true}).fill('Episode 1');
    await button('Queue action').click();
    await page.getByText('Actions stay queued while playback or rendering is active.').waitFor();
    assert.ok(!(await page.evaluate(()=>window.cloudCalls)).some(call=>call.operation==='sync'));
    await button('Sync now').click();
    await page.getByText('media · complete',{exact:true}).waitFor();
    await button('Messages').click();
    const calls=await page.evaluate(()=>window.cloudCalls);
    assert.equal(calls.find(call=>call.operation==='enqueue').recent,'mp4');
    assert.equal(calls.filter(call=>call.operation==='open')[0].module,'messages');
    await button('Close').click();
    await page.locator('#cloud-workspaces').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('Verified lazy Cloud Workspaces, render guards, deferred media publication, and outbox sync UI.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
