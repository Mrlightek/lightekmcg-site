
/* Authenticated Rails operating adapter. Errors are shown without simulated replies. */
const API='/dashboard/nevaeh';
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,method='GET',data){const r=await fetch(API+path,{method,credentials:'same-origin',headers:{'Accept':'application/json','Content-Type':'application/json','X-CSRF-Token':document.querySelector('meta[name="csrf-token"]')?.content||''},body:data===undefined?undefined:JSON.stringify(data)});if(r.redirected)throw Error('Your session ended. Sign in again.');const value=await r.json();if(!r.ok)throw Error(value.error||'Nevaeh could not complete the request.');return value;}
let taskDialogueId=null,taskDialogueUser=null;
const NEVAEH={
  async ask(q,ag,mode,inputs={},onText){
    const key=crypto.randomUUID();
    const stream=onText&&window.NevaehReplyStream?.open(key,onText);
    try {
      const streaming=await stream?.ready;
      return await api('/ask','POST',{q,agent:ag.id,mode,dialogue_id:q.startsWith('/')?null:taskDialogueId,
        page_context:window.NevaehStage?.context(),...inputs,request_key:key,stream:streaming===true});
    } finally {stream?.close();}
  }
};
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const AG=[{id:'nevaeh',name:'Nevaeh',role:'Coordination'}];
let cur=AG[0],mode=0,think=0;
const mem={};let stored=[];
function adoptMemory(value){Object.assign(mem,value.categories);stored=value.items;drawMem();}
function drawMem(){
 $('#mc').innerHTML=Object.keys(mem).map(k=>`<div class="row"><span>${escapeHTML(k)}</span><button class="sw ${mem[k]?'on':''}" data-k="${escapeHTML(k)}" aria-pressed="${mem[k]}" aria-label="Toggle ${escapeHTML(k)}"></button></div>`).join('');
 $$('#mc .sw').forEach(b=>b.onclick=async()=>{b.disabled=true;try{adoptMemory(await api('/consent','PATCH',{category:b.dataset.k,enabled:!mem[b.dataset.k]}));toast('Memory contract updated. Disabling a category deletes its memories.');}catch(e){toast(e.message);b.disabled=false;}});
 $('#rc').textContent=stored.length;
 $('#rem').innerHTML=stored.length?stored.map(s=>`<div class="row"><span><b>${escapeHTML(s.c)}</b><br>${escapeHTML(s.t)}</span><button class="btn m" data-id="${s.id}">Forget</button></div>`).join(''):'<p class="empty">Nothing remembered. Category consent plus an explicit Remember action is required. Action receipts are kept separately for accountability.</p>';
 $$('#rem button').forEach(b=>b.onclick=async()=>{try{adoptMemory(await api('/memories/'+b.dataset.id,'DELETE'));}catch(e){toast(e.message);}});
}
function drawAg(){$('#ags').innerHTML=AG.filter(a=>['nevaeh','sage','muse','warden'].includes(a.id)||a===cur).map(a=>`<button class="ag ${a===cur?'on':''}" aria-pressed="${a===cur}" data-id="${escapeHTML(a.id)}"><i>${escapeHTML(a.name[0])}</i><span><b>${escapeHTML(a.name)}</b><small>${escapeHTML(a.role)}</small></span></button>`).join('');$$('.ag[data-id]').forEach(b=>b.onclick=()=>setAg(AG.find(a=>a.id==b.dataset.id)));}
function setAg(a){cur=a;drawAg();$('#rn').textContent=a.name;$('#rl').textContent=a.role;}
function ripple(){}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');setTimeout(()=>t.classList.remove('on'),4200);}
const hist=[];let pend=null,activeThought=null;
function recentLocalTurns(agent, mode){
  if(mode!==0)return [];
  const turns=[];
  for(let index=hist.length-1;index>=0&&turns.length<3;index--){
    const turn=hist[index];
    if(turn.ag.id!==agent.id||turn.m!==0)break;
    if(turn.r.status==='draft_incomplete')continue;
    if(!['identity','announcement_source_needed','rules_draft','commitment_advice'].includes(turn.r.status)&&turn.r.inference?.provider!=='self_hosted_llm')break;
    turns.unshift([turn.q.slice(0,1200),turn.r.text.slice(0,1200)]);
  }
  return turns;
}
function renderTrail(){$('#trail').innerHTML=hist.map((x,i)=>`<button data-i="${i}">${escapeHTML(x.q)}</button>`).join('');$$('#trail button').forEach(b=>b.onclick=()=>show(hist[+b.dataset.i]));}
function lintLine(t){if(!t)return;const row=document.createElement('div');row.textContent=new Date().toLocaleTimeString()+' · '+t;$('#lint').append(row);while($('#lint').children.length>12)$('#lint').firstChild.remove();}
function show(h,say){activeThought=h;$('#ans').classList.add('on');$('#welcome').hidden=true;$('#aq').textContent=h.q;const local=h.r.inference?.provider==='self_hosted_llm';$('#aa').textContent=local?h.ag.name+' · Local model · '+h.r.inference.model:h.r.status==='identity'?h.ag.name:h.ag.name+' · '+h.r.status;if(h.r.model_id)lintLine('Native model #'+h.r.model_id+' · checkpoint #'+h.r.checkpoint_id+' · draft');if(window.NevaehReplyText)window.NevaehReplyText($('#at'),h.r);else $('#at').textContent=h.r.text;$('#receipt').textContent='';$('#mem').classList.remove('on');pend=h.r.memory;
 $('#inf').replaceChildren();for(const influence of h.r.influences||[]){const node=document.createElement('div');node.className='evidence-row';const label=document.createElement('span');label.className='evidence-label';label.textContent=influence.planet===2?'Intent':'Authorization';const explanation=document.createElement('p');explanation.textContent=influence.reason;node.append(label,explanation);$('#inf').append(node);}
 for(const source of h.r.sources||[]){const node=document.createElement('div');node.className='source-ref';node.textContent=source.title+' · '+(source.path||source.url)+' · '+String(source.sha256||'').slice(0,12);$('#inf').append(node);}
 $('#atags').replaceChildren();for(const influence of h.r.influences||[]){const node=document.createElement('span');node.className='tag';node.textContent=influence.planet===2?'Intent':'Authorization';$('#atags').append(node);}
 if(pend){$('#mt').textContent=mem[pend.category]?`Remember ${pend.category}: “${pend.text}”?`:`${pend.category} is disabled. Enable the category before remembering this.`;$('#my').textContent=mem[pend.category]?'Remember':'Allow category';$('#mem').classList.add('on');}
 renderTaskDialogue(h);renderCapabilities(h.r.capabilities||[]);renderLanguageInputs(h);renderPageTask(h);if(h.r.guide_url){const link=document.createElement('a');link.className='guide-launch';link.href=h.r.guide_url;link.textContent='Open full tutorial & reference ↗';link.onclick=event=>{if(window.NevaehStage){event.preventDefault();const topic=new URL(h.r.guide_url,location.origin).searchParams.get('topic');window.NevaehStage.open({kind:'guide',topic:topic||'start'});}};$('#receipt').append(link);}if(say&&spkOn)speak(h.r.spoken_text||h.r.text);if(h.r.action_id)watchAction(h.r.action_id,h);window.NevaehStage?.presence(null);lintLine(h.r.status);
}
function renderTaskDialogue(h){
 const dialogue=h.r.task_dialogue;
 taskDialogueId=dialogue&&['collecting','ready'].includes(dialogue.status)?dialogue.id:null;
 if(dialogue&&['collecting','ready'].includes(dialogue.status))requestAnimationFrame(()=>$('#task-dialogue').querySelector('form,.primary')?.scrollIntoView({block:'nearest'}));
 if(taskDialogueUser){try{if(taskDialogueId)sessionStorage.setItem('nevaeh-task-dialogue:'+taskDialogueUser,String(taskDialogueId));else sessionStorage.removeItem('nevaeh-task-dialogue:'+taskDialogueUser);}catch{}}
 window.NevaehTaskDialogue?.render($('#task-dialogue'),h.r,async inputs=>{
  const result=await NEVAEH.ask(inputs.q,h.ag,'operate',inputs),next={q:inputs.q,ag:h.ag,m:'operate',r:result};hist.push(next);while(hist.length>30)hist.shift();renderTrail();show(next,true);
 });
}
function renderPageTask(h){if(!window.NevaehPageTasks||(!h.r.page_task&&!h.r.playbook))return;const options={submit:async(task,key)=>{const r=await api('/ask','POST',{q:task.key,agent:'nevaeh',mode:'operate',page_context:h.r.page_context||h.r.playbook?.page,page_action:task,request_key:key});const next={q:h.r.page_task?.title||task.key,ag:AG[0],m:'operate',r};hist.push(next);while(hist.length>30)hist.shift();renderTrail();show(next,true);return r;}};if(h.r.page_task)window.NevaehPageTasks.form($('#receipt'),h.r.page_task,options);else window.NevaehPageTasks.render($('#receipt'),h.r.playbook,options);}
function renderLanguageInputs(h){
 const task=h.r.language_request;if(!task)return;const form=document.createElement('form');form.className='nv-task-inputs';
 const title=document.createElement('strong');title.textContent='Task inputs'+(task.interval_minutes?' · every '+task.interval_minutes+' minutes':'');form.append(title);
 const fields={};for(const [key,type] of Object.entries(task.slots||{})){const label=document.createElement('label');label.textContent=key.replaceAll('_',' ');const input=document.createElement(type==='boolean'?'select':'input');if(type==='boolean'){for(const value of ['yes','no']){const option=document.createElement('option');option.value=value;option.textContent=value;input.append(option);}}else{input.type=['integer','number'].includes(type)?'number':'text';if(type==='number')input.step='any';input.maxLength=1000;}input.required=true;input.name=key;fields[key]=input;label.append(input);form.append(label);}
 const submit=document.createElement('button');submit.type='submit';submit.className='btn';submit.textContent=['2','3','decide','reflect'].includes(String(h.m))?'Preview task':'Run task';form.append(submit);
 const error=document.createElement('p');error.setAttribute('role','status');form.append(error);let previous=null,requestKey=null;
 form.onsubmit=async event=>{event.preventDefault();if(think)return;const values=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value]));const serialized=JSON.stringify(values);if(serialized!==previous){requestKey=crypto.randomUUID();previous=serialized;}submit.disabled=true;think=1;error.textContent='';try{const result=await NEVAEH.ask(h.q,h.ag,h.m,{binding_id:task.binding_id,binding_fingerprint:task.fingerprint,language_slots:values,interval_minutes:task.interval_minutes,request_key:requestKey});const next={q:h.q,ag:h.ag,m:h.m,r:result};hist.push(next);while(hist.length>30)hist.shift();renderTrail();show(next,true);}catch(failure){error.textContent=failure.message;}finally{submit.disabled=false;think=0;}};
 $('#receipt').append(form);
}
$('#my').onclick=async()=>{if(!pend)return;try{if(!mem[pend.category]){adoptMemory(await api('/consent','PATCH',{category:pend.category,enabled:true}));$('#my').textContent='Remember';$('#mt').textContent=`Remember ${pend.category}: “${pend.text}”?`;return;}adoptMemory(await api('/memories','POST',pend));pend=null;$('#mem').classList.remove('on');toast('Remembered. You can forget it anytime.');}catch(e){toast(e.message);}};
$('#mn').onclick=()=>{pend=null;$('#mem').classList.remove('on');};
$('#f').onsubmit=async e=>{e.preventDefault();if(think)return;const q=$('#q').value.trim();if(!q)return;window.NevaehVoice?.stop();const ag=cur,m=e.submitter?.dataset.operate==='true'?1:mode;think=1;ripple();window.NevaehStage?.presence('thinking','Considering your request…');$('#ans').classList.add('on');$('#welcome').hidden=true;$('#aq').textContent=q;$('#aa').textContent=ag.name+' · thinking';$('#at').textContent='One moment…';$('#receipt').textContent='';$('#task-dialogue').replaceChildren();$('#mem').classList.remove('on');$('#f button[type="submit"]').disabled=true;$('#mic').disabled=true;
 try{const r=await NEVAEH.ask(q,ag,m,{chat_history:recentLocalTurns(ag,m)},part=>{$('#at').textContent=part;});if($('#q').value.trim()===q)$('#q').value='';const h={q,ag,m,r};hist.push(h);while(hist.length>30)hist.shift();renderTrail();show(h,true);}catch(error){$('#aa').textContent='I need a different input';$('#at').textContent=error.message;lintLine(error.message);}finally{think=0;window.NevaehStage?.presence(null);$('#f button[type="submit"]').disabled=false;$('#mic').disabled=false;}};
function sendCommand(q,{operate=false}={}){
 const form=$('#f'),submit=$('#f button[type="submit"]');
 $('#q').value=q;
 if(operate)submit.dataset.operate='true';
 try{form.requestSubmit(submit);}finally{delete submit.dataset.operate;}
}
$$('[data-command]').forEach(b=>b.onclick=()=>{closeSheets();sendCommand(b.dataset.command);});
$$('#modes button').forEach((b,i)=>b.onclick=()=>{mode=i;$$('#modes button').forEach(x=>{x.classList.toggle('on',x==b);x.setAttribute('aria-pressed',String(x==b));});$('#mode-help').textContent=['Ask questions and run supported requests.','Run a supported task through the platform.','Preview the task before execution.','Explore a request without running it.'][i];});
$('#gen').onclick=()=>{$('#mo').showModal();$('#gf input').focus();};$('#gx').onclick=()=>$('#mo').close();
$('#gf').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);$('#mo').close();sendCommand('/create agents '+JSON.stringify({name:f.get('n').trim(),role:f.get('role').trim()}));};
addEventListener('keydown',e=>{if(e.key=='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){e.preventDefault();$('#q').focus();}if(e.key=='Escape'){stopMic();window.NevaehVoice?.stop();}});
const watched=new Map();let state=null;
async function watchAction(id,h){if(watched.has(id))return;watched.set(id,true);const deadline=Date.now()+35*60*1000;let attempts=0;async function poll(){try{const a=await api('/actions/'+id);if(activeThought===h){renderReceipt(a);window.NevaehStage?.receipt(a);$('#aa').textContent=h.ag.name+' · '+a.status;}
 if(['pending','queued','running','dispatched'].includes(a.status)&&Date.now()<deadline){attempts++;setTimeout(poll,document.hidden?15000:attempts<10?1500:5000);return;}watched.delete(id);if(activeThought===h&&spkOn&&['completed','failed','cancelled','blocked','evidence_unavailable'].includes(a.status)&&h.spokenCompletion!==a.status){h.spokenCompletion=a.status;window.NevaehVoice?.say(window.NevaehVoice.receiptText(a));}lintLine('Action #'+id+' '+a.status);await loadState();window.NevaehWorkforce?.refresh();}catch(e){watched.delete(id);toast(e.message);}}poll();}
async function loadState(){state=await api('/state');if(taskDialogueUser!==state.user?.id){taskDialogueUser=state.user?.id;try{taskDialogueId=Number(sessionStorage.getItem('nevaeh-task-dialogue:'+taskDialogueUser))||null;}catch{taskDialogueId=null;}}adoptMemory(state.memory);const selectedId=cur.id;AG.splice(0);for(const a of state.agents){AG.push({id:a.system_key||('custom-'+a.id),name:a.name,role:a.role,worker_id:a.id,autonomy:a.autonomy,enabled:a.enabled});}if(!AG.length)AG.push({id:'nevaeh',name:'Nevaeh',role:'Coordination'});cur=AG.find(a=>a.id===selectedId)||AG[0];drawAg();renderAgentJobs(state.agent_workers||[]);$('#host-tools').hidden=!state.host_control;$('#watcher-tools').hidden=!state.host_control;$('#learning-link').hidden=!state.host_control;renderWatchers(state.watchers||[]);$('#operations').replaceChildren();for(const action of state.actions){const button=document.createElement('button');button.className='op';button.textContent='#'+action.id+' · '+action.kind+' · '+action.status;button.onclick=()=>{const h={q:'Action #'+action.id,ag:cur,r:{text:'Saved execution receipt',status:action.status,influences:[]}};show(h);renderReceipt(action);window.NevaehStage?.open({kind:'action',id:action.id});if(['pending','queued','running','dispatched'].includes(action.status))watchAction(action.id,h);};$('#operations').append(button);}if(!state.actions.length)$('#operations').textContent='Your tasks will appear here.';$('#connection').textContent='Connected';$('#model-count').textContent=state.kernel.language_models+' active language models';}
function closeSheets(){}
/* ---- voice ---- */
let rec,listening=false,spkOn=false;
async function startMic(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast('Speech recognition is unavailable in this browser. Use the keyboard.');return;}try{window.NevaehVoice?.stop();spkOn=true;$('#spk').setAttribute('aria-pressed','true');rec=new SR();rec.interimResults=true;rec.lang=window.NevaehVoice?.language()||'en-US';rec.onresult=e=>{let text='';for(const result of e.results)text+=result[0].transcript;$('#q').value=text;if(e.results[e.results.length-1].isFinal){stopMic();$('#f').requestSubmit();}};rec.onerror=e=>{stopMic();toast('Voice recognition: '+e.error);};rec.onend=stopMic;listening=true;window.NevaehStage?.presence('listening','Listening…');rec.start();$('#mic').textContent='Stop voice';$('#mic').setAttribute('aria-pressed','true');}catch(e){stopMic();toast(e.message);}}
function stopMic(){if(listening)window.NevaehStage?.presence(null);listening=false;const active=rec;rec=null;try{active?.stop();}catch(e){}$('#mic').textContent='Voice';$('#mic').setAttribute('aria-pressed','false');}
$('#mic').onclick=()=>listening?stopMic():startMic();
$('#spk').onclick=e=>{spkOn=!spkOn;e.currentTarget.setAttribute('aria-pressed',String(spkOn));if(!spkOn){window.NevaehVoice?.stop();window.NevaehStage?.presence(null);}else if(!think&&activeThought?.r?.text){speak(activeThought.r.text);}};
function speak(txt){window.NevaehVoice?.say(txt);}
$$('[data-draft]').forEach(button=>button.onclick=()=>{$('#q').value=button.dataset.draft;$('#q').focus();});
drawAg();loadState().then(()=>lintLine('Workspace connected')).catch(e=>{toast(e.message);$('#connection').textContent='Connection needs attention';});
addEventListener('pagehide',()=>{stopMic();window.NevaehVoice?.stop();});

function renderReceipt(a){const root=$('#receipt');root.replaceChildren();
 const progress={pending:'Queued',queued:'Queued',running:'Working on it',dispatched:'Waiting for the worker'};
 if(progress[a.status]){const beat=document.createElement('p');beat.textContent=a.kind==='local_blender_operator'&&a.result?.text?a.result.text:progress[a.status];root.append(beat);return;}
 if(a.downstream?.type==='goal'&&a.downstream.status==='draft'){
  const review=document.createElement('button');review.className='btn primary';review.type='button';review.textContent='Review goal';
  review.onclick=()=>window.NevaehStage?.open({kind:'workforce'});root.append(review);
 }
 let leaf=a;while(leaf.downstream)leaf=leaf.downstream;const data=(leaf.type==='goal'?leaf.result?.result||(leaf.status==='draft'?a.result:null):leaf.result)||{};const groups=data.groups||data.result?.groups;if(Array.isArray(groups)){$('#at').textContent=groups.length?'Here are the Susus you organize or belong to.':'You are not currently organizing or participating in a Susu.';const title=document.createElement('h3');title.textContent=groups.length?`Your Susus · ${groups.length}`:'You have no Susus yet.';root.append(title);for(const group of groups){const card=document.createElement('div');card.className='result-card';const heading=document.createElement('strong');heading.textContent=group.name||group.title||`Susu #${group.id}`;const detail=document.createElement('p');detail.textContent=[group.status,group.currency,group.contribution_amount&&`Contribution: ${group.contribution_amount}`].filter(Boolean).join(' · ');card.append(heading,detail);root.append(card);}}else if(data.text||data.message){const p=document.createElement('p');p.textContent=data.text||data.message;root.append(p);}for(const item of data.links||[]){if(!item||typeof item.url!=='string'||!/^\/(?:dashboard\/|rails\/active_storage\/|identity\/security$|sessions\/[a-f0-9-]{36}$)/.test(item.url))continue;const link=document.createElement('a');link.className='guide-launch';link.href=item.url;link.textContent=item.label||'Open production';root.append(link);}for(const file of data.outputs||[]){const link=document.createElement('a');link.textContent='Download '+file;link.href=API+'/files/'+file.split('/').map(encodeURIComponent).join('/');link.className='output-download';root.append(link);}const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Execution details';const pre=document.createElement('pre');pre.textContent=JSON.stringify(a.downstream||a.result,null,2);details.append(summary,pre);root.append(details);if(a.error){const p=document.createElement('p');p.textContent=a.error;root.append(p);}}

function renderAgentJobs(workers){const panel=$('#agent-jobs');panel.replaceChildren();for(const worker of workers.slice(0,8)){const row=document.createElement('div');row.className='agent-job';const name=document.createElement('strong');name.textContent=worker.agent+' · #'+worker.id;const status=document.createElement('p');status.textContent=worker.enabled?(worker.last_status||'Ready')+(worker.interval_minutes?' · every '+worker.interval_minutes+' min':''):'Paused';row.append(name,status);const run=document.createElement('button');run.className='btn';run.textContent='Run';run.onclick=()=>{closeSheets();sendCommand('/agent run '+worker.id);};const pause=document.createElement('button');pause.className='btn m';pause.textContent='Pause';pause.onclick=()=>{closeSheets();sendCommand('/agent pause '+worker.id);};const remove=document.createElement('button');remove.className='btn m';remove.textContent='Delete';remove.onclick=()=>sendCommand('/delete agent_workers '+worker.id);row.append(run,pause,remove);panel.append(row);}if(!workers.length)panel.textContent='Delegate a task to an agent to build your workforce.';}
$('#app-upload').onchange=async event=>{const file=event.target.files[0];if(!file)return;const data=new FormData();data.append('file',file);try{const response=await fetch(API+'/files',{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':document.querySelector('meta[name="csrf-token"]').content,'Accept':'application/json'},body:data});const result=await response.json();if(!response.ok)throw Error(result.error);toast('Application input ready: '+result.file);$('#q').value='/app run ffmpeg probe '+JSON.stringify({input:result.file});}catch(error){toast(error.message);}event.target.value='';};
setInterval(()=>{if(!document.hidden&&!think)loadState().catch(()=>{});},25000);

function renderCapabilities(rows){if(!rows.length)return;const root=$('#receipt');for(const row of rows){const button=document.createElement('button');button.className='capability-command';button.textContent=row.slug+' ↗';button.onclick=()=>{$('#q').value=row.invoke||row.slug;$('#q').focus();};root.append(button);}}

function renderWatchers(rows){const root=$('#watcher-list');root.replaceChildren();for(const watcher of rows){const row=document.createElement('div');row.className='agent-job';const title=document.createElement('strong');title.textContent='#'+watcher.id+' · '+watcher.name;const detail=document.createElement('p');detail.textContent=watcher.status+' · '+(watcher.initialized?'Baseline recorded':'Awaiting first baseline')+(watcher.error?' · '+watcher.error:'');const inspect=document.createElement('button');inspect.className='btn';inspect.textContent='Inspect';inspect.onclick=()=>{closeSheets();sendCommand('/watch show '+watcher.id);};const pause=document.createElement('button');pause.className='btn m';pause.textContent=watcher.status==='active'?'Pause':'Resume';pause.onclick=()=>{closeSheets();sendCommand('/watch '+(watcher.status==='active'?'pause':'resume')+' '+watcher.id);};row.append(title,detail,inspect,pause);root.append(row);}if(!rows.length)root.textContent='Create a watcher from the guided tutorial to react only when a source changes.';}
const guideInstruction=new URLSearchParams(location.search).get('command');if(guideInstruction){$('#q').value=guideInstruction.slice(0,4000);$('#q').focus();}
