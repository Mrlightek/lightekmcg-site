/* Persistent, permission-scoped graphical work stage. Saved resources stay authoritative. */
(()=>{const $=id=>document.getElementById(id);let state=null,view='stage',goals={},selected=null,busy=false;let openingStudio=false;const drafts=new Map();const suggestions=new Map(), directions=new Map();let drafting=false, creating=false, sceneRequest=null;const launch=new URLSearchParams(location.search);let openSceneOnLoad=launch.get('new_scene')==='1',openStudioOnLoad=launch.get('studio')==='1';
const node=(tag,text,cls)=>{const item=document.createElement(tag);if(text!==undefined)item.textContent=text;if(cls)item.className=cls;return item;};
const presence=(state,message)=>window.dispatchEvent(new CustomEvent('nevaeh:status',{detail:{state,message}}));
function notice(message){$('stage-notice').textContent=message||'';}
async function update(data){if(!state)return false;try{state=await api('/stage','PATCH',{lock_version:state.lock_version,...data});goals={};selected=null;render();return true;}catch(error){notice(error.message);await refresh();return false;}}
async function open(panel){return update({operation:'open',panel});}
async function refresh(){try{const next=await api('/stage');const changed=state?.active_key!==next.active_key||state?.content?.scene?.id!==next.content?.scene?.id;state=next;if(changed){goals={};selected=null;}render();if(openStudioOnLoad){openStudioOnLoad=false;await openStudio();}if(openSceneOnLoad){openSceneOnLoad=false;$('stage-new-scene')?.click();}}catch(error){notice(error.message);}}
function button(text,handler,cls='btn'){const element=node('button',text,cls);element.type='button';element.onclick=handler;return element;}
function selectView(name){view=name;renderView();}
function render(){
 const tabs=$('work-tabs');tabs.replaceChildren();for(const panel of state.panels){const group=node('div',undefined,'work-tab');const tab=button(panel.label,()=>update({operation:'select',key:panel.key}));tab.classList.toggle('active',state.active_key===panel.key);tab.setAttribute('aria-pressed',String(state.active_key===panel.key));const close=button('×',()=>update({operation:'close',key:panel.key}),'tab-close');close.setAttribute('aria-label','Close '+panel.label);group.append(tab,close);tabs.append(group);}
 const picker=$('stage-production');const prior=picker.value;picker.replaceChildren(new Option('Open a production…',''));for(const production of state.productions)picker.add(new Option(production.name,production.id));picker.value=state.content?.kind==='production'?state.content.id:prior;
 for(const frame of $('stage-embed').querySelectorAll('iframe'))if(!state.panels.some(panel=>panel.key===frame.dataset.panel))frame.remove();
 const content=state.content;const production=content?.kind==='production';$('scene-controls').hidden=!production;$('stage-views').hidden=!production;
 $('stage-title').textContent=production?content.name:state.panels.find(row=>row.key===state.active_key)?.label||'Your work, together';
 if(production){const scenes=$('stage-scene');scenes.replaceChildren();for(const scene of content.scenes)scenes.add(new Option(scene.name,scene.id));scenes.value=content.scene.id;renderMap(content);renderScript(content);renderTasks(content.operations,content.worker_steps);renderRehearsal(content.rehearsal);}
 renderView();
}
function renderView(){for(const id of ['stage-home','stage-map','stage-script','stage-tasks','stage-embed','stage-result'])$(id).hidden=true;for(const tab of document.querySelectorAll('[data-stage-view]')){tab.classList.toggle('active',tab.dataset.stageView===view);tab.setAttribute('aria-pressed',String(tab.dataset.stageView===view));}
 const content=state?.content;
 if(!content){$('stage-home').hidden=false;return;}
 if(content.kind==='production'){
  if(view==='stage'){$('stage-map').hidden=false;return;}
  if(view==='script'){$('stage-script').hidden=false;return;}
  if(view==='tasks'){$('stage-tasks').hidden=false;return;}
  embed(content.embed_url);return;
 }
 if(content.kind==='studio'){embed(content.embed_url,true);return;}
 if(content.kind==='embed'){embed(content.embed_url);return;}
 const root=$('stage-result');root.hidden=false;if(content.kind==='workforce'){window.NevaehWorkforce?.mount(root);return;}root.replaceChildren();
 if(content.kind==='workers'){root.append(node('h3','Assigned tasks'),button('Workforce & goals',()=>open({kind:'workforce'})));for(const worker of content.workers){const row=node('article',undefined,'stage-task');row.append(node('strong',worker.name),node('p',worker.agent+' · '+(worker.enabled?(worker.status||'Ready'):'Paused')),button('Run',()=>sendCommand('/agent run '+worker.id)),button('Pause',()=>sendCommand('/agent pause '+worker.id)),button('Delete',()=>sendCommand('/delete agent_workers '+worker.id)));root.append(row);}if(!content.workers.length)root.append(node('p','Delegate a task to create your first worker.'));}
 else if(content.kind==='action'){const receipt=content.receipt;let leaf=receipt;while(leaf.downstream)leaf=leaf.downstream;const data=leaf.result||{};root.append(node('h3','Task #'+receipt.id+' · '+receipt.status));root.append(node('p',data.text||receipt.error||'Execution receipt'));if(data.production_id)root.append(button('Bring production to stage',()=>open({kind:'production',id:data.production_id})));for(const link of data.links||[]){if(typeof link.url==='string'&&/^\/(dashboard\/|rails\/active_storage\/)/.test(link.url)){if(link.url.startsWith('/dashboard/'))root.append(button(link.label||'Open application',()=>open({kind:'page',path:link.url,label:link.label||'Application'})));else if(/watch|preview|master|video/i.test(link.label||'')){const video=node('video');video.controls=true;video.preload='metadata';video.src=link.url;root.append(video);}else{const anchor=node('a',link.label||'Review output','guide-launch');anchor.href=link.url;root.append(anchor);}}}const rows=data.groups||data.records||data.rows;if(Array.isArray(rows)){for(const item of rows.slice(0,100)){const card=node('article',undefined,'stage-task');card.append(node('strong',item.name||item.title||('Record #'+(item.id||''))));for(const[key,value]of Object.entries(item).slice(0,8))card.append(node('p',key+': '+(typeof value==='object'?JSON.stringify(value):String(value))));root.append(card);}}const details=node('details');details.append(node('summary','Execution evidence'),node('pre',JSON.stringify(receipt,null,2)));root.append(details);}
}
function activeFrame(){
 return [...$('stage-embed').querySelectorAll('iframe')].find(frame=>frame.dataset.panel===state?.active_key&&!frame.hidden);
}
const studioLocation=path=>/^\/(?:dashboard\/(?:studio-broadcasting|studio|live|rooms)|studio\/(?:pipeline|animation))(?:\/|$)/.test(path);
function frameLocation(frame){
 try{
  const url=new URL(frame.contentWindow.location.href);
  if(url.origin===location.origin&&studioLocation(url.pathname))return url;
 }catch{ /* A Studio link may open a workspace on another domain. */ }
}
function fullStudioLink(frame, fallback){
 const link=$('stage-studio-full');
 if(!link)return;
 const current=frameLocation(frame)||new URL(fallback,location.origin);
 current.searchParams.delete('nevaeh_embed');
 link.href=current.href;
}
function studioFrameStatus(frame, message) {
 frame.dataset.studioStatus=message;
 if(frame!==activeFrame())return;
 const status=$('stage-studio-status');
 status.textContent=message;
 status.hidden=!message;
}
function loadStudioFrame(frame, url) {
 studioFrameStatus(frame,'Loading Media Studio…');
 fullStudioLink(frame,url);
 frame.src=url;
}
function embed(url,studio=false){
 const root=$('stage-embed');
 root.hidden=false;
 const tools=$('stage-studio-tools');
 if(tools)tools.hidden=!studio;
 $('stage-studio-status').hidden=true;
 for(const old of root.querySelectorAll('iframe'))old.hidden=old.dataset.panel!==state.active_key;
 let frame=activeFrame();
 if(!frame){
  frame=node('iframe');frame.dataset.panel=state.active_key;frame.title=studio?'Lightek Studio':'Shared application work';frame.allow='camera; microphone';
  frame.addEventListener('load',()=>{
   const current=frameLocation(frame);
   if(current&&(studio||url.includes('nevaeh_embed=1'))){
    const document=frame.contentDocument;
    document?.documentElement.setAttribute('data-nevaeh-studio','');
    if(studio)document?.addEventListener('click',event=>{
     const link=event.target.closest?.('a[href]');
     if(!link||link.target||link.hasAttribute('download'))return;
     const destination=new URL(link.href,current);
     if(['http:','https:'].includes(destination.protocol)&&destination.origin!==current.origin){
      link.target='_blank';
      link.relList.add('noopener');
     }
    },{capture:true});
   }
   if(studio){
    const visibleDocument=current && frame.contentDocument?.body;
    studioFrameStatus(frame,visibleDocument?.textContent.trim()?'':'Media Studio did not load here. Try Studio home or open Media Studio in a new tab.');
    if(frame===activeFrame())fullStudioLink(frame,url);
   }
  });
  root.append(frame);
 }
 frame.hidden=false;
 if(studio){
  if(frame.getAttribute('src')!==url)loadStudioFrame(frame,url);
  else{
   studioFrameStatus(frame,frame.dataset.studioStatus||'');
   fullStudioLink(frame,url);
  }
 }else if(frame.getAttribute('src')!==url)frame.src=url;
}
async function openStudio(){
 if(!state||openingStudio)return;
 openingStudio=true;
 notice('Opening Studio…');
 try{
  const existing=state.panels.find(panel=>panel.kind==='studio'&&!panel.unavailable);
  const site=state.content?.site_id;
  const opened=existing
   ? state.active_key===existing.key||await update({operation:'select',key:existing.key})
   : await open({kind:'studio',...(site?{site_id:site}:{})});
  if(opened)notice('');
 }finally{
  openingStudio=false;
 }
}

function takePageContext(){
 const content=state?.content, frame=activeFrame(), embedded=frame&&!$('stage-embed').hidden&&frameLocation(frame);
 const url=embedded||new URL(content?.embed_url||location.href,location.origin);
 if(!/^\/(dashboard|employee)(\/|$)/.test(url.pathname)&&!studioLocation(url.pathname))return;
 const query=new URLSearchParams();
 for(const key of ['site_id','scene_id','project_id']){
  const value=url.searchParams.get(key);
  if(/^[1-9][0-9]{0,17}$/.test(value||''))query.set(key,value);
 }
 let path=url.pathname, studioView;
 if(/^\/dashboard\/studio-broadcasting\/workspace(?:\/|$)/.test(path)){
  const current=/^#\/studio\/([1-9][0-9]{0,17})\/(create|timeline|library|publish)(?:$|[/?])/.exec(url.hash);
  if(current){
   path='/dashboard/studio-broadcasting/workspace/'+current[1];
   query.set('scene_id',current[1]);
   studioView=current[2];
  }else{
   const sceneId=/^\/dashboard\/studio-broadcasting\/workspace\/([1-9][0-9]{0,17})\/?$/.exec(path)?.[1];
   const scene=sceneId||(!embedded&&content?.scene?.id);
   if(scene)query.set('scene_id',scene);
   const views={create:'create',ai:'create',stage:'create',workflows:'create',cast:'create',timeline:'timeline',edit:'timeline',
    color:'timeline',media:'library',library:'library',publish:'publish',deliver:'publish'};
   const viewName=views[url.searchParams.get('workspace')];
   if(typeof viewName==='string')studioView=viewName;
  }
 }
 return {path,search:query.toString()?'?'+query.toString():'',title:$('stage-title').textContent,...(studioView?{studio_view:studioView}:{})};
}

function renderScript(content){const key=String(content.scene.id);const draft=drafts.get(key);const text=draft?draft.text:content.scene.script;if($('stage-script-text').value!==text)$('stage-script-text').value=text;$('stage-script-text').dataset.scene=key;$('stage-script-status').textContent=draft?'Unsaved local draft':'Saved scene script';
 const direction=$('stage-script-direction'),result=$('stage-draft-result');
 if(!direction||!result)return;
 if(direction.dataset.scene!==key){direction.value=directions.get(key)||'';direction.dataset.scene=key;}
 const suggestion=suggestions.get(key);
 $('stage-draft-review').hidden=!suggestion;
 result.value=suggestion?.script||'';
}
function renderTasks(rows,steps){const root=$('stage-tasks');root.replaceChildren(node('h3','Production work'));if(steps){const flow=node('div',undefined,'stage-worker-flow');for(const[name,step]of Object.entries(steps)){const card=node('article',undefined,'stage-worker-step');card.append(node('strong',name),node('p',step.agent||'Nevaeh worker'),node('span',step.status));flow.append(card);}root.append(flow);}for(const row of rows){const card=node('article',undefined,'stage-task');card.append(node('strong',row.type+' #'+row.id),node('span',row.status),node('p',row.error||''));root.append(card);}if(!rows.length)root.append(node('p','No operations have been submitted for this scene.'));}
function renderRehearsal(value){const root=$('rehearsal-result'),signature=JSON.stringify(value||null);if(root.dataset.signature===signature)return;root.dataset.signature=signature;root.replaceChildren();if(!value){root.append(node('p','Rehearse to propose and check blocking. Your saved scene changes only when you apply a ready result.'));return;}root.append(node('strong','Rehearsal #'+value.rehearsal_id+' · '+value.status));if(value.error)root.append(node('p',value.error));if(value.stale)root.append(node('p','The scene changed after this preview. Rehearse the current version before applying corrections.','stage-warning'));for(const link of value.links||[]){if(!/^\/rails\/active_storage\//.test(link.url))continue;const video=node('video');video.controls=true;video.preload='metadata';video.src=link.url;root.append(video);}for(const error of value.report?.unresolved||[])root.append(node('p',error,'stage-warning'));const list=node('ul');for(const row of value.report?.corrections||[])list.append(node('li',row.name+' · '+row.frames.length+' path points'+(row.requires_walk_cycle?' · pair with a walking motion in Studio':'')));root.append(list);if(value.status==='ready'&&!value.applied)root.append(button('Apply verified blocking',()=>sendCommand('/produce rehearsal_apply '+value.rehearsal_id),'btn primary'));if(value.applied)root.append(node('p','Blocking applied to the saved scene.'));}
function renderMap(content){const svg=$('blocking-map');svg.replaceChildren();const focus=content.objects.filter(row=>row.character||row.type==='camera');const extent=Math.min(16,Math.max(6,...focus.flatMap(row=>[Math.abs(Number(row.location[0])||0)+2,Math.abs(Number(row.location[1])||0)+2])));svg.setAttribute('viewBox',[-extent,-extent,extent*2,extent*2].join(' '));const ns='http://www.w3.org/2000/svg';const make=(type,attrs)=>{const item=document.createElementNS(ns,type);for(const [key,value]of Object.entries(attrs))item.setAttribute(key,value);svg.append(item);return item;};for(let n=-16;n<=16;n++){make('line',{x1:n,y1:-16,x2:n,y2:16,class:'map-grid'});make('line',{x1:-16,y1:n,x2:16,y2:n,class:'map-grid'});}const actors=content.objects.filter(item=>item.character);for(const object of content.objects){const x=Number(object.location[0])||0,y=Number(object.location[1])||0;if(Math.abs(x)>16||Math.abs(y)>16)continue;const radius=object.character?.45:object.type==='camera'?.3:.18;const circle=make('circle',{cx:x,cy:-y,r:radius,class:object.character?'map-actor':object.type==='camera'?'map-camera':'map-prop','data-object':object.id});const title=document.createElementNS(ns,'title');title.textContent=object.name;circle.append(title);if(object.character){const ring=make('circle',{cx:x,cy:-y,r:.9,class:'map-personal'});ring.style.pointerEvents='none';const text=make('text',{x:x+.55,y:-y+.1,class:'map-name'});text.textContent=object.speaker||object.name;circle.onpointerdown=event=>{selected=object.id;svg.setPointerCapture(event.pointerId);event.preventDefault();notice('Propose an XY goal for '+object.name+'; Rehearse checks the route.');};}if(object.listener){const target=content.objects.find(row=>row.id===object.listener);if(target)make('line',{x1:x,y1:-y,x2:Number(target.location[0])||0,y2:-(Number(target.location[1])||0),class:'map-gaze'});}}
 for(const row of content.rehearsal?.report?.corrections||[]){make('polyline',{points:row.frames.map(frame=>frame.location[0]+','+(-frame.location[1])).join(' '),class:'map-path'});}for(const[id,point]of Object.entries(goals)){make('circle',{cx:point[0],cy:-point[1],r:.5,class:'map-goal'});}
 svg.onpointermove=event=>{if(selected===null||!svg.hasPointerCapture(event.pointerId))return;const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;const local=p.matrixTransform(svg.getScreenCTM().inverse());goals[String(selected)]=[Math.max(-16,Math.min(16,Math.round(local.x*2)/2)),Math.max(-16,Math.min(16,Math.round(-local.y*2)/2))];renderMap(content);};svg.onpointerup=event=>{if(svg.hasPointerCapture(event.pointerId))svg.releasePointerCapture(event.pointerId);selected=null;};$('map-count').textContent=actors.length+' characters · XY floor plan · metres';svg.hidden=!actors.length&&Boolean(content.previews?.length);let previews=$('stage-map').querySelector('.stage-media-previews');if(!previews){previews=node('div',undefined,'stage-media-previews');$('stage-map').insertBefore(previews,$('rehearsal-result'));}const urls=(content.previews||[]).map(row=>row.url);for(const video of previews.querySelectorAll('video'))if(!urls.includes(video.getAttribute('src')))video.remove();for(const media of content.previews||[]){if(![...previews.querySelectorAll('video')].some(video=>video.getAttribute('src')===media.url)){const video=node('video');video.controls=true;video.preload='metadata';video.src=media.url;previews.append(video);}}previews.hidden=Boolean(actors.length);
}
$('stage-production').onchange=event=>{if(event.target.value)open({kind:'production',id:Number(event.target.value)});};$('stage-scene').onchange=event=>update({operation:'select',key:state.active_key,scene_id:Number(event.target.value)});
for(const tab of document.querySelectorAll('[data-stage-view]'))tab.onclick=()=>selectView(tab.dataset.stageView);
for(const link of document.querySelectorAll('[data-stage-kind]'))link.onclick=()=>open({kind:link.dataset.stageKind});
$('stage-refresh').onclick=refresh;
$('stage-studio').onclick=openStudio;
if($('stage-open-studio'))$('stage-open-studio').onclick=openStudio;
if($('stage-studio-home'))$('stage-studio-home').onclick=()=>{
 const frame=activeFrame(),url=state?.content?.embed_url;
 if(!frame||!url)return;
 const current=frameLocation(frame);
 const home=new URL(url,location.origin),site=current?.searchParams.get('site_id');
 if(/^[1-9][0-9]{0,17}$/.test(site||''))home.searchParams.set('site_id',site);
 studioFrameStatus(frame,'Loading Media Studio…');
 frame.contentWindow.location.href=home.href;
};
if($('stage-studio-full'))$('stage-studio-full').onclick=()=>fullStudioLink(activeFrame(),state.content.embed_url);
$('stage-rehearse').onclick=()=>{const content=state?.content;if(content?.kind!=='production')return;presence('working','Preparing a rehearsal request…');sendCommand('/produce rehearse '+JSON.stringify({production_id:content.id,scene_id:content.scene.id,goals}));};
$('stage-script-text').oninput=event=>{const content=state?.content;if(content?.kind!=='production')return;const key=String(content.scene.id),prior=drafts.get(key);drafts.set(key,{text:event.target.value,version:prior?.version??content.scene.lock_version});$('stage-script-status').textContent='Unsaved local draft';};
$('stage-save-script').onclick=async()=>{
 const content=state?.content,key=String(content?.scene?.id),draft=drafts.get(key);
 if(!draft||$('stage-save-script').disabled)return;
 $('stage-save-script').disabled=true;
 try{
  const saved=await api('/stage/script','PATCH',{production_id:content.id,scene_id:content.scene.id,lock_version:draft.version,script:draft.text});
  const current=drafts.get(key);
  if(current===draft)drafts.delete(key);
  else if(current)drafts.set(key,{...current,version:saved.lock_version});
  await refresh();notice('Script saved to Studio.');
 }catch(error){notice(error.message);}
 finally{$('stage-save-script').disabled=false;}
};
$('stage-discard-script').onclick=()=>{if(state?.content?.scene)drafts.delete(String(state.content.scene.id));render();};
function sceneRequestKey(){
 return crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,'0')).join('');
}
const sceneDialog=$('stage-scene-dialog');
if(sceneDialog){
 const target=$('stage-scene-target'), form=$('stage-create-scene'), status=$('stage-create-scene-status');
 const fields=$('stage-new-production-fields');
 function targetChanged(){
  fields.hidden=Boolean(target.value);
  $('stage-new-production-name').required=!target.value;
  const siteField=$('stage-new-production-site');
  const needsWorkspace=!target.value&&!siteField.options.length;
  siteField.required=!target.value;
  siteField.disabled=needsWorkspace;
  $('stage-scene-studio-setup').hidden=!needsWorkspace;
  form.querySelector('[type="submit"]').disabled=needsWorkspace;
  status.textContent=needsWorkspace?'Set up a Studio workspace to create a production.':'';
 }
 $('stage-new-scene').onclick=()=>{
  if(!state||sceneDialog.open)return;
  form.reset();
  target.replaceChildren(new Option('New production',''));
  for(const production of state.productions)target.add(new Option(production.name,production.id));
  target.value=state.content?.kind==='production'?String(state.content.id):'';
  if(state.content?.site_id)$('stage-new-production-site').value=String(state.content.site_id);
  if(!$('stage-new-production-site').value)$('stage-new-production-site').selectedIndex=0;
  targetChanged();sceneDialog.showModal();
 };
 target.onchange=targetChanged;
 $('stage-cancel-create').onclick=()=>{if(!creating)sceneDialog.close();};
 form.onsubmit=async event=>{
  event.preventDefault();if(creating)return;
  const values={scene_name:$('stage-new-scene-name').value.trim()};
  if(target.value)values.production_id=target.value;
  else{values.site_id=$('stage-new-production-site').value;values.production_name=$('stage-new-production-name').value.trim();}
  const fingerprint=JSON.stringify(values);
  if(sceneRequest?.fingerprint!==fingerprint)sceneRequest={fingerprint,key:sceneRequestKey()};
  const submit=form.querySelector('button[type=submit]');
  creating=true;submit.disabled=true;status.textContent='Creating scene…';
  try{
   const created=await api('/stage/scenes','POST',{...values,request_key:sceneRequest.key});
   sceneRequest=null;sceneDialog.close();
   view='script';
   if(await open({kind:'production',id:created.production_id,scene_id:created.scene_id}))notice('Scene created. Write or draft the script below.');
   else notice('Scene created. Open its production and choose the new scene to continue.');
  }catch(error){status.textContent=error.message;}
  finally{creating=false;submit.disabled=false;}
 };
}
const draftForm=$('stage-script-draft');
if(draftForm){
 const status=$('stage-draft-status'),direction=$('stage-script-direction');
 direction.oninput=()=>directions.set(direction.dataset.scene,direction.value);
 draftForm.onsubmit=async event=>{
  event.preventDefault();const content=state?.content;
  if(drafting||content?.kind!=='production')return;
  const key=String(content.scene.id),baseVersion=drafts.get(key)?.version??content.scene.lock_version;
  const payload={production_id:content.id,scene_id:content.scene.id,direction:direction.value.trim()};
  if(event.submitter?.value==='revise'){
   payload.script=$('stage-script-text').value;
   if(!payload.script.trim()){status.textContent='Write a scene or load a draft before requesting a revision.';return;}
  }
  drafting=true;status.textContent='Nevaeh is drafting…';
  for(const button of draftForm.querySelectorAll('button'))button.disabled=true;
  try{
   const reply=await api('/stage/script/draft','POST',payload);
   if(String(reply.scene_id)!==key)throw Error('The draft belongs to another scene.');
   suggestions.set(key,{...reply,baseVersion});
   if(String(state?.content?.scene?.id)===key){renderScript(state.content);status.textContent='Draft ready to review.';}
   else status.textContent='Draft ready in the scene where you requested it.';
  }catch(error){status.textContent=error.message;}
  finally{drafting=false;for(const button of draftForm.querySelectorAll('button'))button.disabled=false;}
 };
 $('stage-use-draft').onclick=()=>{
  const content=state?.content,key=String(content?.scene?.id),suggestion=suggestions.get(key);
  if(!suggestion)return;
  if(suggestion.baseVersion!==content.scene.lock_version){
   status.textContent='The saved scene changed after this draft started. Copy any lines you want to keep, or request a fresh draft.';
   return;
  }
  drafts.set(key,{text:suggestion.script,version:suggestion.baseVersion});
  suggestions.delete(key);renderScript(content);status.textContent='Draft loaded in the editor. Save script to keep it in Studio.';
 };
}
window.NevaehStage={open,refresh,context:takePageContext,async receipt(receipt){if(receipt.result?.goal_id){await open({kind:'workforce'});window.NevaehWorkforce?.refresh();return;}let leaf=receipt;while(leaf.downstream)leaf=leaf.downstream;const data=leaf.result||{};if(data.production_id){if(state?.content?.kind==='production'&&state.content.id===data.production_id){await refresh();return;}await open({kind:'production',id:data.production_id,scene_id:data.scene_id});}else if(receipt.id&&!state?.content)await open({kind:'action',id:receipt.id});},presence};
refresh();setInterval(()=>{if(!document.hidden&&!busy)refresh();},10000);
})();
