const {chromium}=require('playwright');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const web=path.resolve(__dirname,'../web');
const artifacts=process.env.LIGHTEK_UI_EVIDENCE||fs.mkdtempSync(path.join(os.tmpdir(),'look-cast-'));
const contentType={'.mjs':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.webp':'image/webp','.json':'application/json'};
const server=http.createServer((req,res)=>{const pathname=new URL(req.url,'http://127.0.0.1').pathname;
const f=pathname==='/__look_cast_test.html'?path.resolve(__dirname,'look-cast-fixture.html'):path.resolve(web,'.'+pathname);
if(f!==path.resolve(__dirname,'look-cast-fixture.html')&&!f.startsWith(web+path.sep)){res.writeHead(403).end();return;}
if(!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404).end();return;}
res.writeHead(200,{'Content-Type':contentType[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);});

(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const b=await chromium.launch({...(process.env.LIGHTEK_BROWSER_BINARY?{executablePath:process.env.LIGHTEK_BROWSER_BINARY}:{}),args:['--no-sandbox']});const p=await b.newPage({viewport:{width:1440,height:900}});p.on('pageerror',e=>console.log('PAGE ERROR',e.message));p.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text())});
await p.goto('http://127.0.0.1:'+server.address().port+'/__look_cast_test.html');await p.waitForFunction(()=>window.ready,{timeout:10000});
assert(await p.locator('[data-empty-viewport]').isVisible());assert.equal(await p.locator('[data-name]').textContent(),'');assert.equal(await p.locator('[data-inspector]').count(),3);assert(await p.getByText('+ New Character',{exact:true}).isVisible());await p.locator('[data-workshop]').screenshot({path:path.join(artifacts,'look-cast-empty.png')});
await p.locator('[data-empty-viewport] [data-task=generatePreview]').click();
assert(await p.locator('[data-generate]').isVisible());assert(!await p.locator('[data-composer]').isVisible());
await p.locator('[data-prompt]').fill('Synthetic fixture');await p.locator('[data-generate]').click();await p.waitForSelector('[data-canvas-status].lc-error');
assert.match(await p.locator('[data-canvas-message]').textContent(),/timed out/);
await p.locator('[data-view-log]').click();assert.match(await p.locator('[data-canvas-log]').textContent(),/HTTP 504.*text\/html/);await p.locator('[data-workshop]').screenshot({path:path.join(artifacts,'look-cast-error.png')});
await p.locator('[data-inspector="Build / Rig"]').click();assert(await p.locator('[data-build-tool]').isVisible());assert(!await p.locator('[data-generate]').isVisible());
await p.locator('[data-build-tool]').selectOption('human');assert(await p.locator('[data-composer]').isVisible());assert(!await p.locator('[data-volume]').isVisible());
await p.getByText('+ New Character',{exact:true}).click();assert(await p.locator('[data-empty-viewport]').isVisible());
const data=await p.evaluateHandle(async()=>{const canvas=document.createElement('canvas');canvas.width=128;canvas.height=160;const g=canvas.getContext('2d');g.fillStyle='#dfdfdf';g.fillRect(0,0,128,160);g.fillStyle='#334455';g.fillRect(32,30,64,100);const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));const dt=new DataTransfer();dt.items.add(new File([blob],'synthetic.png',{type:'image/png'}));return dt;});
await p.locator('.lc-stage').dispatchEvent('drop',{dataTransfer:data});
await p.waitForFunction(()=>document.querySelector('[data-empty-viewport]').hidden);
assert.match(await p.locator('[data-badge]').textContent(),/REFERENCE/);
await p.getByText('+ New Character',{exact:true}).click();assert(await p.locator('[data-empty-viewport]').isVisible());
await p.evaluate(()=>window.fixtureMode='success');
await p.locator('[data-empty-viewport] [data-task=generatePreview]').click();
await p.locator('[data-prompt]').fill('Synthetic success fixture');
await p.locator('[data-generate]').click();
await p.waitForFunction(()=>document.querySelector('[data-info]').textContent.includes('Verified PNG receipt'));
const req=await p.evaluate(()=>window.lastRequest);
assert.equal(req.mode,'manual');assert.equal(req.confirmed,true);assert.equal(req.consent,'local-review-once');
assert.equal(req.steps,4);assert.equal(req.size,'256x320');
assert(await p.locator('[data-result]').isVisible());
assert.match(await p.locator('[data-info]').textContent(),/300 MiB peak RSS/);
console.log('PASS synthetic verified receipt UI and explicit manual request metadata (not real inference)');
console.log('PASS synthetic reference drag/drop and reset');
console.log('PASS empty viewport, 3 inspector tabs, isolated build tools, HTML 504 canvas error, View Log, reset');await b.close();server.close()})().catch(e=>{console.error(e);server.close();process.exit(1)})
