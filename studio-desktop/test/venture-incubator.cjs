/* Exercise all five stages against Studio's local worker with a stubbed network bridge. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LTK_CHROMIUM,args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:920}});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.LTK_STUDIO_URL);
    await page.getByText('Local workspace ready',{exact:true}).waitFor();
    await page.evaluate(()=>window.lightekNativeCommand('university'));
    const defaultView=page.getByRole('dialog',{name:'Lightek University Venture Incubator'});
    await defaultView.getByRole('heading',{name:'Venture Incubator'}).waitFor();
    await defaultView.getByRole('button',{name:'Lock Venture',exact:true}).waitFor();
    assert.equal(await defaultView.getByText('Engine Telemetry',{exact:true}).count(),0);
    await defaultView.getByRole('button',{name:'Back to Studio'}).click();
    await page.evaluate(async()=>{
      const {mountIncubator}=await import('/university-incubator.mjs');
      const token=(await fetch('/api/status').then(r=>r.json())).token;
      const root=document.createElement('section');
      root.id='test-incubator';
      document.body.append(root);
      window.__launchHealth=false;window.__cloudOps=[];
      const digest='a'.repeat(64), checksum='AAAAAAAAAAAAAAAAAAAAAA==';
      const rules={rules_version:2,money_rules:{creator_subscription:'offer_enabled',
        infrastructure_fee:'no_verified_plan',monthly_card_balance_load:'unavailable',susu_ledger:'no_settled_contribution'}};
      const client=mountIncubator(root,{
        request:async(name,data={})=>{
          const r=await fetch('/api/incubator/'+name,{method:'POST',headers:{'X-Studio-Token':token},body:JSON.stringify(data)});
          const body=await r.json(); if(!r.ok)throw new Error(body.error);return body;
        },
        cloud:async(name,input)=>{
          window.__cloudOps.push(name);
          if(name==='ventureVerifyAccount')return {account:'44',siteId:'28',originDigest:digest};
          if(name==='fileProof')return {sha256:digest,checksum};
          if(name==='open')return {};
          if(input.phase==='drop')return {checks:{cut:true,bundle:true},posts:{cut:'84',bundle:'85'}};
          if(input.phase==='operations')return {checks:{creator_card:true,susu:true,accounting:true},...rules};
          return {host:'venture.example.test',...rules,checks:{cut:true,bundle:true,creator_card:true,susu:true,
            accounting:true,storefront:true,infrastructure:true,health:window.__launchHealth}};
        },
        bible:async()=>({sha256:digest,file:new Blob(['test']),name:'test.ltkshow'}),
        saveProject:async()=>true,render:async save=>save(240),download:async()=>true,go:()=>{}
      });
      await client.open();
    });
    const area=page.locator('#test-incubator');
    const press=name=>area.getByRole('button',{name,exact:true}).click();
    await area.locator('[data-input=title]').fill('Nerd Gang');
    await press('Start in Local Studio');
    await press('Open Required Fix');
    await area.getByText(/should\/shot-and-render/).waitFor();
    await press('Export Render Pass');
    await area.getByText('Local render saved.',{exact:false}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__cloudOps),['fileProof']);
    await press('Connect to Lightek');
    await press('Package Show Drop');
    await press('Verify Routed Drop');
    await press('Verify Business Setup');
    await area.getByText('4 of 5 checkpoints',{exact:true}).waitFor();
    await area.getByRole('button',{name:/Wire Creator Cards, Susu & Accounting/}).click();
    await area.getByText('No verified paid plan for this site',{exact:true}).waitFor();
    await area.getByText('Unavailable on this network connection',{exact:true}).waitFor();
    await area.getByRole('button',{name:/Verify Infrastructure & Go Live/}).click();
    await press('Verify & Go Live');
    await area.getByText('Still needed · Public site health check',{exact:true}).waitFor();
    assert.equal(await area.getByText(/Graduated/).count(),0);
    await page.evaluate(()=>{window.__launchHealth=true;});
    await press('Verify & Go Live');
    await area.getByText('Graduated · Last verified live',{exact:true}).waitFor();
    await press('Open venture.example.test');
    await area.getByText('Verified live on Lightek.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__cloudOps.at(-1)),'ventureOpenSite');
    page.once('dialog',dialog=>dialog.accept());
    await press('Restore Stage Snapshot');
    await area.getByText('4 of 5 checkpoints',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Five-stage Incubator, real local checkpoints, service gates, and rollback passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
