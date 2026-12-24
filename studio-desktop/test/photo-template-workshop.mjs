// Real Chromium + Studio's actual HTTP/LOM/managed native intake endpoint.
// A synthetic fixture avoids committing any private photograph.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),{createCanvas}=require('@napi-rs/canvas');
const tmp=mkdtempSync(join(tmpdir(),'ls-template-workshop-'));
const child=spawn(process.env.LIGHTEK_FILM_PYTHON??'python',['studio.py','--port','0','--no-browser','--workflow-store',join(tmp,'workflow.sqlite3')],{cwd:new URL('../',import.meta.url),env:{...process.env,LIGHTEK_OBJECT_DB:join(tmp,'objects.sqlite3'),LIGHTEK_CHUNK_DIR:join(tmp,'chunks')},stdio:['ignore','pipe','pipe']});
let browser;
try{
 const url=await new Promise((resolve,reject)=>{let data='';const timer=setTimeout(()=>reject(Error('Studio server startup timed out.')),30000);child.stdout.on('data',b=>{data+=b.toString();const match=data.match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timer);resolve(match[0]);}});child.once('exit',code=>{clearTimeout(timer);reject(Error('Studio exited '+code));});child.stderr.on('data',b=>process.stderr.write(b));});
 browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(90000);
 await page.goto(url,{waitUntil:'domcontentloaded'});
 // Exercise the production workshop using the same API as studio.mjs.
 await page.evaluate(async()=>{const {openPhotoTemplateWorkshop}=await import('/photo-template-workshop.mjs');const caps=await fetch('/api/status').then(r=>r.json());const send=async body=>{const r=await fetch('/api/lom',{method:'POST',headers:{'X-Studio-Token':caps.token},body:JSON.stringify(body)});const v=await r.json();if(!r.ok)throw Error(v.error);return v;};openPhotoTemplateWorkshop({nativeIntake:(photo,guide)=>send({action:'filmPhotoTemplateIntake',photo,guide}),library:request=>send({action:'photoTemplateLibrary',...request}),install:async(r,n)=>{window.acceptedTemplate={parts:r.rig.parts.length,name:n,receipt:r.receipt};}});});
 const modal=page.getByRole('dialog',{name:'Photo-to-template illustration'}),q=x=>modal.locator(x);
 await q('[data-library] button').filter({hasText:'Nia'}).click();await page.waitForFunction(()=>document.querySelector('[data-selected]').textContent.includes('Nia'));
 const c=createCanvas(320,480),g=c.getContext('2d');g.fillStyle='#445575';g.fillRect(0,0,320,480);const guide={silhouette:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]],samples:{}};
 ['skin_tone','hair_base','dress_primary','dress_accent','metal_gold','lip_tone'].forEach((slot,i)=>{const x=64+(i%3)*96,y=150+Math.floor(i/3)*170;g.fillStyle=['#b66d4a','#a7753e','#27242a','#bb965c','#c7a258','#a65457'][i];g.fillRect(x-20,y-20,40,40);guide.samples[slot]=[[x/319,y/479]];});
 await q('[data-photo]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:c.toBuffer('image/png')});
 await q('[data-guide]').setInputFiles({name:'guide.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(guide))});
 await q('[data-intake]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('OpenColorIO'));
 await q('[data-geometry]').check();await q('[data-palette]').check();const eye=q('[aria-label="eye scale"]');assert.equal(await q('[aria-label="leg length"]').isDisabled(),true);
 await eye.fill('1.75');await q('[data-render]').click();await q('[data-rig]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('editable parts'));
 await modal.getByText('Template metadata and versions',{exact:true}).click();await q('[data-library-name]').fill('Nia UI verified variant');await q('[data-save-template]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('Saved Nia UI verified variant'));
 await q('[data-search]').fill('UI verified');await q('[data-search-btn]').click();await q('[data-library] button').filter({hasText:'Nia UI verified variant'}).click();await page.waitForFunction(()=>document.querySelector('[data-selected]').textContent.includes('Nia UI verified variant'));assert.equal(await eye.inputValue(),'1.75');
 await q('[data-render]').click();await q('[data-rig]').click();await q('[data-install]').click();
 const outcome=await page.evaluate(()=>window.acceptedTemplate);assert.equal(outcome.parts,13);assert.equal(outcome.receipt.expressionVariants,16);assert.ok(outcome.receipt.unsupportedMorphs.includes('leg_length'));assert.equal(outcome.receipt.faceMorphs.mouth_size,1);
 console.log(JSON.stringify({actualBrowser:true,actualHTTPLOM:true,actualNativeIntake:true,thumbnailSearch:true,variantReopened:true,installedParts:outcome.parts}));
 if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(outcome.receipt,null,2));
}finally{if(browser)await browser.close();child.kill('SIGTERM');await new Promise(r=>{if(child.exitCode!==null)r();else{child.once('exit',r);setTimeout(()=>{child.kill('SIGKILL');r();},5000);}});rmSync(tmp,{recursive:true,force:true});}
