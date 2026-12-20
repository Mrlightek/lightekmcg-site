const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.LTK_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{
  const p=await b.newPage({viewport:{width:1440,height:960}});p.setDefaultTimeout(90000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(process.env.LTK_STUDIO_URL);
  await p.waitForFunction(()=>typeof window.lightekNativeCommand==='function');
  await p.getByRole('button',{name:'Start from scratch',exact:true}).click();
  await p.evaluate(()=>window.lightekNativeCommand('stage3d'));
  const human=p.getByRole('button',{name:'Build anatomical character',exact:true});
  await human.waitFor();p.once('dialog',d=>d.accept('1'));await human.click();
  const contact=p.getByRole('button',{name:'Plant feet and bake body contacts',exact:true});
  await contact.waitFor();await contact.click();
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Contact bake complete'));
  const status=await p.locator('#status').textContent();assert.match(status,/maximum error/);
  await p.getByRole('button',{name:'Gentle smile',exact:true}).click();
  assert.deepEqual(errors,[]);
  console.log('Blank project → editable 15-target anatomy → full-body contact bake → key gentle smile; '+status);
 } finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
