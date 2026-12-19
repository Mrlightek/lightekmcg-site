/* Nevaeh's visible presence follows real interaction and task states. */
(()=>{if(customElements.get('nevaeh-presence'))return;
const portrait='<img class="portrait-base" src="/nevaeh/assets/nevaeh-character.webp" alt="" width="640" height="700" decoding="async" draggable="false"><svg class="mouth-rig" viewBox="0 0 640 700" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><defs><radialGradient id="mouth-feather"><stop offset="0.68" stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient><mask id="mouth-mask"><ellipse cx="309" cy="313" rx="55" ry="43" fill="url(#mouth-feather)"/></mask></defs><image class="mouth-open" href="/nevaeh/assets/nevaeh-speaking-mouth.webp" width="640" height="700" opacity="0" mask="url(#mouth-mask)"/></svg>';
const portraitMarkup=slot=>portrait.replaceAll('mouth-feather','mouth-feather-'+slot).replaceAll('mouth-mask','mouth-mask-'+slot);
const renderReplyText=(node,result)=>{
 const text=result.text;
 const documented=result.status==='grounded'&&result.sources?.some(source=>source.path?.startsWith('docs/studio/'));
 if(!documented||typeof text!=='string'){
  node.textContent=text;
 }else{
  const content=document.createDocumentFragment();
  let position=0;
  for(const match of text.matchAll(/\*\*([^*\n]+)\*\*/g)){
   content.append(text.slice(position,match.index));
   const emphasis=document.createElement('strong');
   emphasis.textContent=match[1];
   content.append(emphasis);
   position=match.index+match[0].length;
  }
  content.append(text.slice(position));
  node.replaceChildren(content);
 }
 // Only native mission receipts may render an internal experiment link.
 // Do not convert arbitrary generated text or URLs to navigable HTML.
 const mission=result.brain_result;
 const path=mission?.experiment_path;
 if(result.provider==='native'&&['candidate_prepared','awaiting_sandbox','evaluated_candidate','not_accepted'].includes(result.status)&&
    Number.isSafeInteger(mission?.coding_session_id)&&mission.coding_session_id>0&&
    path==='/dashboard/nevaeh/coding/sessions/'+mission.coding_session_id){
  const link=document.createElement('a');
  link.className='experiment-link';
  link.href=path;
  link.textContent='Open experiment #'+mission.coding_session_id+' in AI Coder ↗';
  node.append(document.createElement('br'),link);
 }
 const review=result.brain_result;
 const safeId=value=>Number.isSafeInteger(value)&&value>0;
 let reviewLabel=null,expected=null;
 if(result.provider==='native'&&result.status==='cloud_action_review'&&safeId(review?.operation_id)){
  expected='/dashboard/infrastructure/cloud#cloud-action-'+review.operation_id;
  reviewLabel='Review cloud action #'+review.operation_id;
 }else if(result.provider==='native'&&result.status==='cloud_provision_review'&&safeId(review?.provisioning_request_id)){
  expected='/dashboard/infrastructure/provisioning/'+review.provisioning_request_id;
  reviewLabel='Review server provisioning #'+review.provisioning_request_id;
 }else if(result.provider==='native'&&result.status==='local_utm_request'&&safeId(review?.provisioning_request_id)){
  expected='/dashboard/infrastructure/cloud/local/'+review.provisioning_request_id;
  reviewLabel='Review local server #'+review.provisioning_request_id;
 }else if(result.provider==='native'&&result.status==='cloud_setup_guide'){
  expected='/dashboard/infrastructure/cloud/setup';
  reviewLabel='Set up a server';
 }else if(result.provider==='native'&&result.status==='cloud_connect_guide'){
  expected='/dashboard/infrastructure/cloud#cloud-connect';
  reviewLabel='Connect a server';
 }else if(result.provider==='native'&&result.status==='cloud_check_guide'){
  expected='/dashboard/infrastructure/cloud#cloud-checks';
  reviewLabel='Choose a server check';
 }else if(result.provider==='native'&&result.status==='cloud_tracking_guide'){
  expected='/dashboard/infrastructure/cloud#cloud-provisioning-requests';
  reviewLabel='Track server setup requests';
 }else if(result.provider==='native'&&result.status==='maintenance_evidence_review'){
  expected='/dashboard/infrastructure/cloud#cloud-maintenance-review';
  reviewLabel='Review maintenance evidence';
 }else if(result.provider==='native'&&review?.review_path==='/dashboard/infrastructure/cloud'){
  expected='/dashboard/infrastructure/cloud';
  reviewLabel='Open Lightek Cloud';
 }else if(result.provider==='native'&&result.status==='cloud_placement_review'&&safeId(review?.site_id)){
  expected='/dashboard/pwa/revenue?site_id='+review.site_id;
  reviewLabel='Open hosting placement controls';
 }else if(result.provider==='native'&&result.status==='cloud_migration_review'&&safeId(review?.site_id)&&safeId(review?.backend_id)){
  expected='/dashboard/pwa/revenue?site_id='+review.site_id+'#cloud-backend-'+review.backend_id;
  reviewLabel='Open migration recovery';
 }
 if(expected&&review.review_path===expected){
  const link=document.createElement('a');
  link.className='experiment-link';
  link.href=expected;
  link.textContent=reviewLabel;
  node.append(document.createElement('br'),link);
 }
};
window.NevaehReplyText=renderReplyText;
class Presence extends HTMLElement{
 connectedCallback(){if(this.ready)return;this.ready=true;this.dialogueId=null;this.chatHistory=[];this.inline=this.getAttribute('mode')==='inline';if(!this.inline&&window.top!==window){this.hidden=true;return;}if(!this.shadowRoot)this.attachShadow({mode:'open'});this.shadowRoot.innerHTML=`<style>:host{display:block;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#f3edf8}.avatar{width:112px;height:124px;position:relative}.avatar .mouth-rig{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform-origin:50% 90%;animation:breathe 5s ease-in-out infinite;pointer-events:none}.avatar img{width:100%;height:100%;object-fit:contain;object-position:center bottom;transform-origin:50% 90%;animation:breathe 5s ease-in-out infinite}.badge{position:absolute;right:1px;bottom:0;width:11px;height:11px;border-radius:50%;background:#a8cfbb;border:2px solid #1a1720}.shell{display:flex;align-items:center;gap:10px}.label{line-height:1.5;color:#b9afc5;font-size:11px}.label strong{display:block;color:#ede4f5;font-size:13px}.working .badge,.thinking .badge{background:#c7a1fa;animation:pulse 1.3s infinite}.attention .badge,.offline .badge,.queued .badge,.waiting .badge{background:#e5bd72}.listening .badge{background:#77d5db;box-shadow:0 0 10px #77d5db}.speaking .badge{background:#e3c4ff;animation:pulse .6s infinite}.thinking img,.working img{filter:drop-shadow(0 0 5px #bd8ce94d)}.dock{position:fixed;right:24px;bottom:22px;z-index:9990}.launch{border:1px solid #766185;background:#211a2d;box-shadow:0 6px 24px #0005;border-radius:18px;padding:2px 8px;color:inherit;cursor:pointer}.launch .avatar{width:56px;height:70px}.bubble{position:absolute;bottom:92px;right:0;background:#211b2b;border:1px solid #645175;border-radius:16px;box-sizing:border-box;width:min(460px,calc(100vw - 32px));height:min(640px,calc(100vh - 124px));display:flex;flex-direction:column;overflow:hidden;padding:16px;box-shadow:0 18px 60px #0007}.bubble[hidden]{display:none}.bubble-persona{display:flex;align-items:center;gap:10px}.bubble-persona .avatar{width:36px;height:42px;flex:none}header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}button,a{font:inherit;color:inherit}button{cursor:pointer;border:1px solid #756083;background:#33243f;border-radius:8px;padding:8px 11px}a{display:block;margin:10px 0;color:#d2b4f9;text-decoration:none}.close{border:0;background:none}textarea{width:100%;box-sizing:border-box;resize:vertical;background:#15121a;border:1px solid #6c567b;color:#f3edf8;border-radius:8px;font:inherit;padding:10px;margin:10px 0;min-height:65px}.task-dialogue{font-size:12px;line-height:1.5;overflow-wrap:anywhere}.task-dialogue label{display:grid;gap:6px}.task-dialogue input,.task-dialogue select{width:100%;max-width:100%;box-sizing:border-box;padding:8px;background:#15121a;color:#f3edf8;border:1px solid #6c567b;border-radius:7px}.task-dialogue button{margin:5px 5px 5px 0}.task-dialogue summary{cursor:pointer;margin:10px 0}.page-help{max-height:180px;overflow:auto;margin:8px 0}.page-help button{font-size:11px;margin:3px;padding:6px}.studio-shortcuts{display:flex;gap:8px 14px;flex-wrap:wrap;padding-bottom:7px}.studio-shortcuts a{margin:0;font-size:12px}.page-tools,.voice-options{border-top:1px solid #564664;padding:8px 0;flex:none}
 .page-tools summary,.voice-options summary{cursor:pointer;color:#d2b4f9}
 .transcript{flex:1;min-height:90px;overflow:auto;overscroll-behavior:contain;padding:4px 4px 10px}
 .turn{margin:10px 0 16px}
 .message-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55;margin:4px 0}
 .question{border-radius:10px 10px 3px 10px;background:#3b2b4b;padding:9px 12px;margin-left:36px}
 .answer{border-radius:10px 10px 10px 3px;background:#2a2335;padding:9px 12px;margin-right:24px}
 .speaker{font-weight:600;font-size:11px;color:#d2b4f9}
 .reply:empty{display:none}
 .blender-preview{display:block;width:100%;max-height:240px;margin-top:8px;border-radius:8px;background:#15121a}
 .model-name{font-size:11px;color:#c0b4cc;margin:6px 0 0}
 .chat-actions,.composer-actions{display:flex;gap:6px;align-items:center}
 .chat-actions button{padding:5px 8px}
 .composer{flex:none;border-top:1px solid #564664;padding-top:6px}
 .composer textarea{margin:0 0 6px;min-height:54px;max-height:110px}
 .composer-actions button[type=submit]{margin-left:auto;background:#d2b4f9;color:#21152d;font-weight:600}
 .composer-actions button:disabled{opacity:.55;cursor:default}
 .task-dialogue{max-height:150px;overflow:auto}
 .chat-empty{color:#c0b4cc;margin:16px 4px}.hint{color:#c0b4cc;font-size:11px;line-height:1.5}:focus-visible{outline:2px solid #dac0ff;outline-offset:3px}@keyframes breathe{50%{transform:translateY(-1px) rotate(.6deg)}}@keyframes pulse{50%{opacity:.4}}@media(prefers-reduced-motion:reduce){*{animation:none!important}}@media(max-width:600px){.dock{right:12px;bottom:12px}}</style><div class="${this.inline?'':'dock'}"><div class="bubble" hidden><header><div class="bubble-persona"><div class="avatar">${portraitMarkup('bubble')}<i class="badge"></i></div><strong>Nevaeh</strong></div><div class="chat-actions"><button type="button" class="new-chat">New chat</button><button type="button" class="close" aria-label="Close assistant">×</button></div></header>
 <nav class="studio-shortcuts" aria-label="Nevaeh Studio tools"><a href="/dashboard/nevaeh?studio=1">Media Studio</a><a href="/dashboard/nevaeh?character_design=1">Character design &amp; uploads</a><a href="/dashboard/nevaeh?new_scene=1">Scripts &amp; scenes</a></nav>
 <details class="page-tools"><summary>Page tools</summary><div class="page-help"></div><button type="button" class="bring">Bring page into workspace</button><a href="/dashboard/nevaeh">Open shared workspace</a></details>
 <div class="transcript" role="log" aria-label="Conversation" tabindex="0"><p class="chat-empty">Ask a question or start a draft.</p><p class="message-text reply"></p></div>
 <div class="task-dialogue"></div>
 <form class="composer"><textarea aria-label="Ask Nevaeh" maxlength="4000" placeholder="Message Nevaeh"></textarea><div class="composer-actions"><button class="mic" type="button" aria-pressed="false">Voice input</button><button type="submit">Send</button></div></form>
 <details class="voice-options"><summary>Voice settings</summary><label class="hint"><input class="speak-replies" type="checkbox"> Speak replies</label><nevaeh-voice-controls></nevaeh-voice-controls></details></div>${this.inline?'<div class="shell">':'<button class="launch" aria-label="Open Nevaeh assistant" aria-expanded="false">'}<div class="avatar">${portraitMarkup('main')}<i class="badge"></i></div>${this.inline?'<div class="label"><strong>Nevaeh</strong><span role="status">Ready when you are.</span></div></div>':'</button>'}</div>`;
 this.onStatus=event=>{this.local=event.detail?.state||null;this.paint(this.local||this.remote||'idle',event.detail?.message||(!this.local?this.remoteMessage:undefined));};window.addEventListener('nevaeh:status',this.onStatus);this.paint('idle');
 if(!this.inline){const root=this.shadowRoot;root.querySelector('.launch').onclick=()=>{const bubble=root.querySelector('.bubble');bubble.hidden=!bubble.hidden;root.querySelector('.launch').setAttribute('aria-expanded',String(!bubble.hidden));if(!bubble.hidden){root.querySelector('textarea').focus();if(root.querySelector('.page-tools').open)this.help();}};root.querySelector('.close').onclick=()=>{this.turn=(this.turn||0)+1;this.stopListening();window.NevaehVoice?.stop();root.querySelector('.bubble').hidden=true;root.querySelector('.launch').setAttribute('aria-expanded','false');};root.querySelector('.bring').onclick=()=>this.bring();
 root.querySelector('.page-tools').ontoggle=event=>{if(event.target.open)this.help();};
 root.querySelector('.new-chat').onclick=()=>this.resetConversation();
 root.querySelector('textarea').onkeydown=event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();root.querySelector('form').requestSubmit();}
 };root.querySelector('form').onsubmit=event=>this.ask(event);root.querySelector('.mic').onclick=()=>this.rec?this.stopListening():this.listen();root.querySelector('.speak-replies').onchange=event=>{if(!event.target.checked)window.NevaehVoice?.stop();else if(root.querySelector('.reply').textContent&&!root.querySelector('form button[type=submit]').disabled)window.NevaehVoice?.say(root.querySelector('.reply').textContent);};this.onEscape=event=>{if(event.key==='Escape'&&!root.querySelector('.bubble').hidden){this.stopListening();window.NevaehVoice?.stop();root.querySelector('.bubble').hidden=true;root.querySelector('.launch').setAttribute('aria-expanded','false');}};window.addEventListener('keydown',this.onEscape);}
 this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');this.onSpeech=event=>{const value=event.detail;this.voiceState=value.state;this.mouth=this.reducedMotion.matches?0:value.openness||0;this.voiceMessage=value.message;this.paint(this.local||this.remote||'idle',!this.local?this.remoteMessage:undefined);};window.addEventListener('nevaeh:speech',this.onSpeech);
 this.refresh();this.timer=setInterval(()=>{if(!document.hidden)this.refresh();},20000);
 }
 async request(path,method='GET',data){const response=await fetch('/dashboard/nevaeh'+path,{method,credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json','X-CSRF-Token':document.querySelector('meta[name="csrf-token"]')?.content||''},body:data?JSON.stringify(data):undefined});if(response.redirected)throw Error('Sign in to continue.');const result=await response.json();if(!response.ok)throw Error(result.error||'This action could not complete.');return result;}
 async refresh(){try{const value=await this.request('/assistant');this.remote=value.state;this.remoteMessage=value.message;this.paint(this.local||value.state,this.local?undefined:value.message);}catch(error){this.remote='offline';this.paint(this.local||'offline','Connection needs attention.');}}
 paint(state,message){if(this.voiceState==='playing'){state='speaking';message=this.voiceMessage;}else if(this.voiceState==='preparing'){state='thinking';message=this.voiceMessage;}const root=this.shadowRoot;for(const avatar of root.querySelectorAll('.avatar')){avatar.className='avatar '+state;avatar.parentElement.dataset.state=state;}for(const mouth of root.querySelectorAll('.mouth-open'))mouth.setAttribute('opacity',state==='speaking'?Math.max(0,Math.min(1,this.mouth||0)):0);const label=root.querySelector('.label span');if(label)label.textContent=message||({idle:'Ready when you are.',thinking:'Considering your request…',working:'A task is running.',queued:'Waiting for a worker.',waiting:'Waiting for your input.',attention:'A task needs attention.',listening:'Listening…',speaking:'Speaking…',offline:'Connection needs attention.'}[state]||'Ready');root.querySelector('.launch')?.setAttribute('title',message||state);}
 context(){const query=new URLSearchParams();for(const key of ['site_id','scene_id','project_id']){const value=new URLSearchParams(location.search).get(key);if(/^[1-9][0-9]{0,17}$/.test(value||''))query.set(key,value);}const site=this.getAttribute('data-site-id');if(!query.has('site_id')&&/^[1-9][0-9]{0,17}$/.test(site||''))query.set('site_id',site);return {path:location.pathname,search:query.toString()?'?'+query.toString():'',title:document.title};}
 async help(){const root=this.shadowRoot.querySelector('.page-help');root.replaceChildren();try{const value=await this.request('/context','POST',{page_context:this.context()});const title=document.createElement('strong');title.textContent=value.page.area;const body=document.createElement('p');body.className='hint';body.textContent='I can help with '+value.page.area.toLowerCase()+' here. '+(value.actions.length?'Connected tasks and documentation are available.':'I can guide you through the documented workflow.');root.append(title,body);if(value.playbook&&window.NevaehPageTasks)window.NevaehPageTasks.render(root,value.playbook,{submit:(task,key)=>this.runPageTask(task,key,value.playbook.page)});if(!value.playbook)for(const action of value.actions.slice(0,4)){const button=document.createElement('button');button.type='button';button.textContent=action.title;button.onclick=()=>{this.shadowRoot.querySelector('textarea').value=action.example||action.key;this.shadowRoot.querySelector('textarea').focus();};root.append(button);}const link=document.createElement('a');link.href=value.guide_url;link.textContent='Page guide';root.append(link);}catch(error){const p=document.createElement('p');p.className='hint';p.textContent=error.message;root.append(p);}}
 async runPageTask(task,key,context){const result=await this.request('/ask','POST',{q:task.key,agent:'nevaeh',mode:'operate',page_context:context,page_action:task,request_key:key});this.shadowRoot.querySelector('.reply').textContent=result.text;if(this.shadowRoot.querySelector('.speak-replies').checked)window.NevaehVoice?.say(result.spoken_text||result.text);if(result.action_id){const turn=this.turn=(this.turn||0)+1;this.follow(result.action_id,turn);}this.refresh();return result;}
 async bring(){const reply=this.shadowRoot.querySelector('.reply');try{const current=await this.request('/stage');await this.request('/stage','PATCH',{operation:'open',lock_version:current.lock_version,panel:{kind:'page',path:location.pathname+location.search,label:document.title.slice(0,80)}});location.href='/dashboard/nevaeh';}catch(error){reply.textContent=error.message;}}
 stopListening(){const rec=this.rec;this.rec=null;try{rec?.stop();}catch(error){}const button=this.shadowRoot?.querySelector('.mic');if(button){button.textContent='Voice input';button.setAttribute('aria-pressed','false');}if(rec)window.dispatchEvent(new CustomEvent('nevaeh:status',{detail:{state:null}}));}
 listen(){const Engine=window.SpeechRecognition||window.webkitSpeechRecognition;const root=this.shadowRoot;if(!Engine){root.querySelector('.reply').textContent='Voice input is unavailable in this browser. You can type your request.';return;}try{window.NevaehVoice?.stop();root.querySelector('.speak-replies').checked=true;const rec=new Engine();this.rec=rec;rec.lang=window.NevaehVoice?.language()||'en-US';rec.interimResults=true;rec.onresult=event=>{if(!this.isConnected)return;let text='';for(const result of event.results)text+=result[0].transcript;root.querySelector('textarea').value=text;if(event.results[event.results.length-1].isFinal){this.stopListening();root.querySelector('form').requestSubmit();}};rec.onerror=event=>{this.stopListening();root.querySelector('.reply').textContent='Voice input: '+event.error;};rec.onend=()=>this.stopListening();rec.start();root.querySelector('.mic').textContent='Stop listening';root.querySelector('.mic').setAttribute('aria-pressed','true');window.dispatchEvent(new CustomEvent('nevaeh:status',{detail:{state:'listening',message:'Listening…'}}));}catch(error){this.stopListening();root.querySelector('.reply').textContent=error.message;}}
 async follow(id,turn){const deadline=Date.now()+35*60*1000;while(this.isConnected&&this.turn===turn&&Date.now()<deadline){await new Promise(resolve=>setTimeout(resolve,document.hidden?5000:1500));if(!this.isConnected||this.turn!==turn||this.shadowRoot.querySelector('.bubble').hidden)return;try{const receipt=await this.request('/actions/'+id);if(['pending','queued','running','dispatched'].includes(receipt.status)){
 const short=receipt.downstream?.type==='animated_short'?receipt.downstream.result:null;
 if(short){
  const phase=typeof short.phase==='string'?short.phase.replaceAll('_',' '):'in progress';
  this.shadowRoot.querySelector('.reply').textContent=short.name+' · '+phase;
 }
 if(receipt.kind==='local_blender_operator'&&receipt.result?.text)this.shadowRoot.querySelector('.reply').textContent=receipt.result.text;
 continue;
 }const rehearsal=receipt.downstream?.type==='rehearsal'?receipt.downstream.result:null;
 let text=window.NevaehVoice?.receiptText(receipt)||receipt.error||('Task '+receipt.status+'.');
 if(rehearsal){
  const label='Rehearsal #'+rehearsal.rehearsal_id;
  if(rehearsal.applied)text=label+' applied to the scene.';
  else if(rehearsal.status==='ready')text=label+' is ready to review. To apply its blocking corrections, say “Apply rehearsal #'+rehearsal.rehearsal_id+'.”';
  else if(rehearsal.status==='stale')text=label+' is out of date because the scene changed. Render a new rehearsal preview for the current scene.';
  else if(rehearsal.status==='needs_attention')text=label+' needs review before its corrections can be applied.';
  else text=label+' '+rehearsal.status+'.'+(rehearsal.error?' '+rehearsal.error:'');
 }
 const short=receipt.downstream?.type==='animated_short'?receipt.downstream.result:null;
 if(short?.text)text=short.text;
 const reply=this.shadowRoot.querySelector('.reply');reply.textContent=text;
 if(short){
  if(typeof short.studio_url==='string'&&/^\/dashboard\/studio-broadcasting\/workspace\/[1-9][0-9]*\?site_id=[1-9][0-9]*&workspace=3d$/.test(short.studio_url)){
   const link=document.createElement('a');
   link.href=short.studio_url;
   link.textContent='Open production in Studio';
   reply.after(link);
  }
  if(receipt.status==='completed'&&typeof short.preview_url==='string'&&short.preview_url.startsWith('/rails/active_storage/blobs/')){
   const video=document.createElement('video');
   video.controls=true;
   video.preload='metadata';
   video.playsInline=true;
   video.className='blender-preview';
   video.src=short.preview_url;
   reply.after(video);
  }
  this.scrollToReply();
 }
 if(rehearsal){
  const source=rehearsal.links?.find(link=>link.label==='Watch rehearsal');
  if(typeof source?.url==='string'&&source.url.startsWith('/rails/active_storage/blobs/')){
   const video=document.createElement('video');
   video.controls=true;
   video.preload='metadata';
   video.playsInline=true;
   video.className='blender-preview';
   video.src=source.url;
   reply.after(video);
   this.scrollToReply();
  }
 }
 if(receipt.kind==='local_blender_preview'&&receipt.status==='completed'){
  const url=receipt.result?.links?.[0]?.url;
  if(typeof url==='string'&&url.startsWith('/rails/active_storage/blobs/proxy/')){
   const video=document.createElement('video');
   video.controls=true;
   video.preload='metadata';
   video.playsInline=true;
   video.className='blender-preview';
   video.src=url;
   reply.after(video);
   this.scrollToReply();
  }
 }
 if(this.shadowRoot.querySelector('.speak-replies').checked)window.NevaehVoice?.say(text);return;}catch(error){this.shadowRoot.querySelector('.reply').textContent='The task was submitted, but its receipt could not be refreshed. Open the shared workspace to inspect it.';return;}}}
 async showTaskDialogue(result){
  const root=this.shadowRoot;let area=root.querySelector('.task-dialogue');if(!area){area=document.createElement('div');area.className='task-dialogue';root.querySelector('.reply').after(area);}
  this.dialogueId=result.task_dialogue&&['collecting','ready'].includes(result.task_dialogue.status)?result.task_dialogue.id:null;
  if(!window.NevaehTaskDialogue){await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/nevaeh/task-dialogue.js?v=1';script.onload=resolve;script.onerror=()=>reject(Error('Task controls could not load. Continue in the shared workspace.'));document.head.append(script);});}
  window.NevaehTaskDialogue.render(area,result,async inputs=>{
   const next=await this.request('/ask','POST',{agent:'nevaeh',mode:'operate',page_context:this.context(),...inputs});root.querySelector('.reply').textContent=next.text;await this.showTaskDialogue(next);if(next.action_id)this.follow(next.action_id,this.turn=(this.turn||0)+1);
  });
 }
 resetConversation(){
  if(this.asking)return;
  const root=this.shadowRoot;
  this.turn=(this.turn||0)+1;
  this.chatHistory=[];
  this.dialogueId=null;
  this.stopListening();
  window.NevaehVoice?.stop();
  const log=root.querySelector('.transcript');
  const empty=document.createElement('p');
  empty.className='chat-empty';
  empty.textContent='Ask a question or start a draft.';
  const reply=document.createElement('p');
  reply.className='message-text reply';
  log.replaceChildren(empty,reply);
  root.querySelector('.task-dialogue').replaceChildren();
  const input=root.querySelector('textarea');
  input.value='';
  input.focus();
 }
 startTurn(text){
  const log=this.shadowRoot.querySelector('.transcript');
  log.querySelector('.chat-empty')?.remove();
  const previous=log.querySelector('.reply');
  if(previous?.textContent)previous.classList.remove('reply');
  else previous?.remove();
  const turn=document.createElement('article');
  turn.className='turn';
  const question=this.message('You',text,'question');
  const answer=this.message('Nevaeh','Thinking…','answer');
  const reply=answer.querySelector('.message-text');
  reply.classList.add('reply');
  turn.append(question,answer);
  log.append(turn);
  while(log.children.length>16)log.firstElementChild.remove();
  this.scrollToReply();
  return reply;
 }
 message(speaker,text,kind){
  const message=document.createElement('div');
  message.className=kind;
  const label=document.createElement('strong');
  label.className='speaker';
  label.textContent=speaker;
  const body=document.createElement('p');
  body.className='message-text';
  body.textContent=text;
  message.append(label,body);
  return message;
 }
 scrollToReply(){
  const log=this.shadowRoot.querySelector('.transcript');
  log.scrollTop=log.scrollHeight;
 }
 async ask(event){
  event.preventDefault();
  if(this.asking)return;
  const root=this.shadowRoot;
  const input=root.querySelector('textarea');
  const text=input.value.trim();
  if(!text)return;

  this.asking=true;
  const turn=this.turn=(this.turn||0)+1;
  window.NevaehVoice?.stop();
  const controls=root.querySelectorAll('button[type=submit], .mic, .new-chat');
  for(const control of controls)control.disabled=true;
  const button=root.querySelector('form button[type=submit]');
  button.textContent='Sending…';
  input.value='';
  this.local='thinking';
  this.paint('thinking');

  const key=crypto.randomUUID();
  const reply=this.startTurn(text);
  const stream=window.NevaehReplyStream?.open(key,part=>{reply.textContent=part;this.scrollToReply();});
  try{
   const streaming=await stream?.ready;
   const result=await this.request('/ask','POST',{
    q:text,agent:'nevaeh',mode:'converse',dialogue_id:text.startsWith('/')?null:this.dialogueId,
    page_context:this.context(),request_key:key,stream:streaming===true,chat_history:this.chatHistory
   });
   renderReplyText(reply,result);
   if(result.inference?.provider==='self_hosted_llm'){
    const model=document.createElement('p');
    model.className='model-name';
    model.textContent='Local model · '+result.inference.model;
    reply.after(model);
   }
   if(['identity','announcement_source_needed','rules_draft','commitment_advice'].includes(result.status)||(result.inference?.provider==='self_hosted_llm'&&result.status==='neural_draft')){
    this.chatHistory=[...this.chatHistory,[text.slice(0,1200),result.text.slice(0,1200)]].slice(-3);
   }else if(result.inference?.provider!=='self_hosted_llm'&&result.status!=='draft_incomplete'){
    this.chatHistory=[];
   }
   const source=result.sources?.[0];
   if(source?.path?.startsWith('docs/studio/')&&source.sha256){
    const citation=document.createElement('p');
    citation.className='model-name';
    citation.textContent='Source · '+source.title+' · '+source.path;
    reply.parentElement.append(citation);
   }
   if(result.task_dialogue||result.task_choices)await this.showTaskDialogue(result);
   else{root.querySelector('.task-dialogue').replaceChildren();this.dialogueId=null;}
   if(result.page_task&&window.NevaehPageTasks){
    const area=root.querySelector('.task-dialogue');
    area.replaceChildren();
    window.NevaehPageTasks.form(area,result.page_task,{submit:(task,key)=>this.runPageTask(task,key,result.page_context)});
   }
   if(root.querySelector('.speak-replies').checked)window.NevaehVoice?.say(result.spoken_text||result.text);
   if(result.action_id){
    this.follow(result.action_id,turn);
    try{
     const stage=await this.request('/stage');
     await this.request('/stage','PATCH',{operation:'open',lock_version:stage.lock_version,panel:{kind:'action',id:result.action_id}});
    }catch(error){reply.textContent+=' Open the shared workspace for the task receipt.';}
   }
  }catch(error){
   reply.textContent=error.message;
   if(!input.value)input.value=text;
  }finally{
   stream?.close();
   this.asking=false;
   for(const control of controls)control.disabled=false;
   button.textContent='Send';
   this.local=null;
   this.scrollToReply();
   this.refresh();
  }
 }
 disconnectedCallback(){this.turn=(this.turn||0)+1;window.removeEventListener('keydown',this.onEscape);this.stopListening();window.removeEventListener('nevaeh:speech',this.onSpeech);clearInterval(this.timer);window.removeEventListener('nevaeh:status',this.onStatus);this.ready=false;}
}
customElements.define('nevaeh-presence',Presence);
})();
