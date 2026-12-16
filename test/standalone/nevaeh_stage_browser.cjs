const {chromium}=require('playwright'),fs=require('fs');const root=require('path').resolve(__dirname,'../..');
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1540,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));let stage={lock_version:0,panels:[],active_key:null,content:null,productions:[{id:1,name:'Family Business — Episode 3'}]};const content={kind:'production',id:1,name:'Family Business — Episode 3',site_id:1,scene:{id:4,name:'The missing key',lock_version:3,script:'AMINA: Who took the key?\nBILAL: I thought you had it.',fps:24,frame_end:1440},scenes:[{id:4,name:'The missing key'},{id:5,name:'An unexpected guest'}],objects:[{id:11,name:'Amina',speaker:'Amina',character:true,type:'imported_asset',location:[-1,0,0],listener:12,takes:[{start:0,duration:2}]},{id:12,name:'Bilal',speaker:'Bilal',character:true,type:'imported_asset',location:[1,0,0],listener:11,takes:[{start:2,duration:2}]},{id:20,name:'Two-shot',type:'camera',location:[0,-5,1.8]},{id:30,name:'Workshop table',type:'cube',location:[0,2,0]}],operations:[{id:30,type:'voice_direction',status:'completed'}],rehearsal:{rehearsal_id:44,status:'ready',report:{status:'ready',corrections:[{name:'Amina',object_id:11,requires_walk_cycle:true,frames:[{frame:1,location:[-1,0,0]},{frame:144,location:[-2,1,0]}]}],unresolved:[]},links:[]},embed_url:'/dashboard/studio-broadcasting/workspace/4?site_id=1&workspace=3d'};let sends=[], blankStudio=false;
await page.route('https://nevaeh.test/**',async route=>{const path=new URL(route.request().url()).pathname;
if(path.startsWith('/nevaeh/')||path.startsWith('/lightek/')){const file=root+'/public'+path;return route.fulfill({contentType:path.endsWith('.js')?'application/javascript':path.endsWith('.webp')?'image/webp':'text/css',body:fs.readFileSync(file)});}
if(path==='/dashboard/nevaeh/stage/scenes'){
 const value=route.request().postDataJSON();
 if(value.production_id!=='1'||value.scene_name!=='An original scene'||!value.request_key) throw Error('Missing scene inputs');
 content.scene={id:9,name:value.scene_name,lock_version:0,script:'',fps:24,frame_end:240};
 content.scenes.push({id:9,name:value.scene_name});
 return route.fulfill({json:{production_id:1,scene_id:9}});
}
if(path==='/dashboard/nevaeh/stage/script/draft'){
 const value=route.request().postDataJSON();
 if(value.scene_id!==9||!value.direction.includes('Maya'))throw Error('Draft request lost the selected scene or brief');
 return route.fulfill({json:{scene_id:9,script:'INT. STUDIO - NIGHT\n\nMAYA waits.'}});
}
if(path==='/dashboard/nevaeh/stage/script'){const value=route.request().postDataJSON();content.scene.script=value.script;content.scene.lock_version++;return route.fulfill({json:{lock_version:content.scene.lock_version}});}
if(path==='/dashboard/nevaeh/stage'){
 if(route.request().method()==='PATCH'){
  const value=route.request().postDataJSON();stage.lock_version++;
  const studio={kind:'studio',site_id:1,studio_url:'/dashboard/studio-broadcasting?site_id=1',embed_url:'/dashboard/studio-broadcasting?site_id=1&nevaeh_embed=1'};
  if(value.operation==='open'){
   const p={...value.panel,key:value.panel.kind==='production'?'production:1':value.panel.kind,label:value.panel.kind==='production'?content.name:value.panel.kind==='studio'?'Media Studio':'Guide'};
   stage.panels=stage.panels.filter(x=>x.key!==p.key).concat(p);stage.active_key=p.key;
   stage.content=p.kind==='production'?content:p.kind==='studio'?studio:{kind:'embed',embed_url:'/dashboard/nevaeh/guide'};
  }else if(value.operation==='select'){
   stage.active_key=value.key;
   stage.content=value.key==='studio'?studio:content;
  }
 }
 return route.fulfill({json:stage});
}
if(path==='/dashboard/nevaeh/assistant')return route.fulfill({json:{state:'working',message:'Rehearsal work is ready for review.'}});
if(path==='/dashboard/nevaeh/state')return route.fulfill({json:{agents:[],memory:{categories:{Preferences:false},items:[]},actions:[],agent_workers:[],host_control:true,watchers:[],kernel:{language_models:1}}});
if(path==='/dashboard/nevaeh/ask'){const ask=route.request().postDataJSON();sends.push(ask);return route.fulfill({json:{text:ask.q==='/blender tools'?'Blender desktop tools.':'The rehearsal request is ready.',status:'ready',influences:[]}});}
if(path==='/dashboard/studio-broadcasting')return route.fulfill({contentType:'text/html',body:blankStudio?'':'<h1>Studio library</h1><a href="/dashboard/studio-broadcasting/workspace?site_id=1#/studio/9/create">Open character scene</a><a href="/studio/pipeline?site_id=1">Pipeline Hub</a>'});
if(path.startsWith('/dashboard/studio-')||path==='/dashboard/nevaeh/guide')return route.fulfill({contentType:'text/html',body:'<h1>Embedded workspace</h1>'});
return route.fulfill({contentType:'text/html',body:fs.readFileSync(root+'/app/views/dashboard/nevaeh_os/index.html.erb','utf8').replace('<%= csrf_meta_tags %>','<meta name="csrf-token" content="test">') .replace(/<%= render "(stage_scene_form|stage_script_assist)" %>/g,(_,name)=>fs.readFileSync(root+'/app/views/dashboard/nevaeh_os/_'+name+'.html.erb','utf8').replace(/<% Studio::Broadcasting[\s\S]*?<% end %>/,'<option value="1">Lightek Studio</option>'))});});
await page.goto('https://nevaeh.test/dashboard/nevaeh');await page.getByText('Connected',{exact:true}).waitFor();await page.waitForFunction(()=>{const image=document.querySelector('nevaeh-presence[mode=inline]').shadowRoot.querySelector('.avatar img');return image.complete&&image.naturalWidth===640;});await page.selectOption('#stage-production','1');await page.locator('.map-actor').first().waitFor();await page.screenshot({path:'/tmp/nevaeh-stage-desktop.png',fullPage:true});
await page.getByRole('button',{name:'Skip tour',exact:true}).click();
await page.getByRole('button',{name:'Blender Bridge',exact:true}).click();
await page.getByText('Blender desktop tools.',{exact:true}).waitFor();
if(sends[0]?.q!=='/blender tools')throw Error('Blender Bridge did not reach the desktop tool catalog');
if(await page.locator('#stage-embed iframe').count())throw Error('Opening the desktop tools opened the browser editor');
sends.length=0;
await page.getByRole('button',{name:'Script',exact:true}).click();await page.locator('#stage-script-text').fill('AMINA: We can work together.');await page.getByRole('button',{name:'Save script',exact:true}).click();await page.getByText('Script saved to Studio.').waitFor();if(content.scene.script!=='AMINA: We can work together.')throw Error('Script did not save');
await page.getByRole('button',{name:'Browser 3D editor',exact:true}).click();await page.locator('#stage-embed iframe').waitFor();await page.getByRole('button',{name:'Blocking & rehearsal',exact:true}).click();await page.getByRole('button',{name:'Rehearse scene',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#at').textContent.includes('rehearsal request'));if(!sends[0].q.startsWith('/produce rehearse '))throw Error('Missing rehearsal command');
await page.getByRole('button',{name:'New scene',exact:true}).click();
await page.getByLabel('Scene name',{exact:true}).fill('An original scene');
await page.getByRole('button',{name:'Create scene',exact:true}).click();
await page.getByText('Scene created. Write or draft the script below.').waitFor();
await page.getByText('Write with Nevaeh',{exact:true}).click();
await page.getByLabel('Scene brief or revision notes').fill('Maya hears a sound.');
await page.getByRole('button',{name:'Write a first draft'}).click();
await page.getByText('Draft ready to review.').waitFor();
if(await page.locator('#stage-script-text').inputValue())throw Error('The model overwrote the script editor before review');
await page.getByRole('button',{name:'Use this draft'}).click();
if(content.scene.script)throw Error('The draft was saved before explicit approval');
await page.getByRole('button',{name:'Save script',exact:true}).click();
await page.getByText('Script saved to Studio.').waitFor();
if(!content.scene.script.includes('MAYA waits.'))throw Error('The accepted draft was not saved');
await page.locator('#stage-open-studio').click();
const studioFrame=page.frameLocator('iframe[title="Lightek Studio"]');
await studioFrame.getByRole('heading',{name:'Studio library'}).waitFor();
await studioFrame.getByRole('link',{name:'Open character scene'}).click();
await studioFrame.getByRole('heading',{name:'Embedded workspace'}).waitFor();
const current=await page.evaluate(()=>window.NevaehStage.context());
if(current.path!=='/dashboard/studio-broadcasting/workspace/9'||current.studio_view!=='create'||!current.search.includes('site_id=1'))throw Error('Nevaeh lost the embedded Studio scene and view');
await page.locator('#work-tabs').getByRole('button',{name:'Family Business — Episode 3',exact:true}).click();
await page.locator('#stage-open-studio').click();
await studioFrame.getByRole('heading',{name:'Embedded workspace'}).waitFor();
await page.getByRole('button',{name:'Studio home',exact:true}).click();
await studioFrame.getByRole('heading',{name:'Studio library'}).waitFor();
const fullLink=await page.getByRole('link',{name:'Open Media Studio in a new tab',exact:true}).getAttribute('href');
if(!fullLink.endsWith('/dashboard/studio-broadcasting?site_id=1'))throw Error('Missing standalone Studio link');
await page.locator('#work-tabs').getByRole('button',{name:'Family Business — Episode 3',exact:true}).click();
await page.waitForFunction(()=>document.querySelector('#stage-title').textContent==='Family Business — Episode 3');
await page.goto('https://nevaeh.test/dashboard/nevaeh?studio=1');
await studioFrame.getByRole('heading',{name:'Studio library'}).waitFor();
if(stage.active_key!=='studio')throw Error('Dashboard Home deep link did not select Studio');
blankStudio=true;
await page.getByRole('button',{name:'Studio home',exact:true}).click();
await page.getByText('Media Studio did not load here.',{exact:false}).waitFor();
blankStudio=false;
await page.getByRole('button',{name:'Studio home',exact:true}).click();
await studioFrame.getByRole('heading',{name:'Studio library'}).waitFor();
await page.locator('#stage-studio-status').waitFor({state:'hidden'});


await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/nevaeh-stage-mobile.png',fullPage:true});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Mobile horizontal overflow');if(errors.length)throw Error(errors.join('\n'));console.log('PASS: scene creation, draft review, persistent script save, shared stage, 3D tools, rehearsal and responsive layout');
const dock=await browser.newPage();let opened=null;
await dock.route('https://nevaeh.test/**',async route=>{
 const path=new URL(route.request().url()).pathname;
 if(path==='/nevaeh/assets/nevaeh-character.webp')return route.fulfill({contentType:'image/webp',body:fs.readFileSync(root+'/public'+path)});
 if(path==='/nevaeh/presence.js')return route.fulfill({contentType:'application/javascript',body:fs.readFileSync(root+'/public/nevaeh/presence.js','utf8')});
 if(path==='/dashboard/nevaeh/assistant')return route.fulfill({json:{state:'working',message:'A real job is running.'}});
 if(path==='/dashboard/nevaeh/context'){const value=route.request().postDataJSON().page_context;if(value.path!=='/dashboard/servers')throw Error('Missing live page context');return route.fulfill({json:{page:{area:'Servers, applications & domains'},actions:[{title:'Inspect installed applications',example:'/ubuntu status'}],guide_url:'/dashboard/nevaeh/guide?topic=ubuntu'}});}
 if(path==='/dashboard/nevaeh/ask'){if(route.request().postDataJSON().page_context?.path!=='/dashboard/servers')throw Error('Assistant task lost the current page');return route.fulfill({json:{text:'Your task is ready.',action_id:99}});}
 if(path==='/dashboard/nevaeh/stage'){if(route.request().method()==='PATCH')opened=route.request().postDataJSON().panel;return route.fulfill({json:{lock_version:0}});}
 return route.fulfill({contentType:'text/html',body:'<meta name="csrf-token" content="test"><title>Servers</title><nevaeh-presence></nevaeh-presence><script src="/nevaeh/presence.js" defer></script>'});
});
await dock.goto('https://nevaeh.test/dashboard/servers?site_id=1');
await dock.getByRole('button',{name:'Open Nevaeh assistant',exact:true}).click();
await dock.waitForFunction(()=>{const image=document.querySelector('nevaeh-presence').shadowRoot.querySelector('.avatar img');return image.complete&&image.naturalWidth===640;});
if(await dock.getByRole('link',{name:'Media Studio',exact:true}).getAttribute('href')!=='/dashboard/nevaeh?studio=1')throw Error('Studio shortcut is missing');
if(await dock.getByRole('link',{name:'Character design & uploads'}).getAttribute('href')!=='/dashboard/nevaeh?character_design=1')throw Error('Character design shortcut is missing');
if(await dock.getByRole('link',{name:'Scripts & scenes'}).getAttribute('href')!=='/dashboard/nevaeh?new_scene=1')throw Error('Scene shortcut is missing');
await dock.getByText('Page tools',{exact:true}).click();
await dock.getByText('Servers, applications & domains',{exact:true}).waitFor();
await dock.getByRole('button',{name:'Inspect installed applications',exact:true}).waitFor();
await dock.getByRole('textbox',{name:'Ask Nevaeh'}).fill('susu.list');
await Promise.all([
 dock.waitForResponse(response=>response.url().endsWith('/dashboard/nevaeh/stage')&&response.request().method()==='PATCH'),
 dock.getByRole('button',{name:'Send',exact:true}).click()
]);
await dock.getByText('Your task is ready.').waitFor();if(opened?.id!==99)throw Error('Assistant did not pin the actual task');
await dock.evaluate(()=>window.dispatchEvent(new CustomEvent('nevaeh:status',{detail:{state:'listening'}})));
await dock.waitForFunction(()=>document.querySelector('nevaeh-presence').shadowRoot.querySelector('.avatar').classList.contains('listening'));
await dock.evaluate(()=>window.dispatchEvent(new CustomEvent('nevaeh:status',{detail:{state:'speaking'}})));
await dock.waitForFunction(()=>document.querySelector('nevaeh-presence').shadowRoot.querySelector('.avatar').classList.contains('speaking'));
if(await dock.locator('nevaeh-presence .shell').count())throw Error('Dock should use launch mode');
await dock.getByRole('button',{name:'Bring page into workspace'}).click();await dock.waitForURL('https://nevaeh.test/dashboard/nevaeh');
if(opened?.path!=='/dashboard/servers?site_id=1')throw Error('Page was not brought into workspace');
console.log('PASS: Dashboard assistant task receipt, reactive state and bring-page handoff');
await browser.close();})();
