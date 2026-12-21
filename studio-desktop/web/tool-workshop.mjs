import {crownStudio} from './crown-studio.mjs';

const title=t=>t.kind.slice(5).replace(/([a-z])([A-Z])/g,'$1 $2');
const pretty=v=>JSON.stringify(v,null,2);
export function openTools({host,call,guide,film,add,close}){
 const panel=document.createElement('section');
 panel.className='ltkLab';
 panel.addEventListener('keydown',e=>e.stopPropagation());
 panel.innerHTML=`<style>
 .ltkLab{position:fixed;inset:0;z-index:10020;background:#0b1321;color:#edf2fc;font:15px/1.5 -apple-system,BlinkMacSystemFont,Arial,sans-serif;overflow:auto;padding:20px;box-sizing:border-box;color-scheme:dark}
 .ltkLab header,.ltkLab .row{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
 .ltkLab header{padding:0 0 16px;border-bottom:1px solid #304057}
 .ltkLab header b{font-size:21px;margin-right:auto}
 .ltkLab button,.ltkLab input,.ltkLab select,.ltkLab textarea{background:#1c2b40;border:1px solid #3b516d;border-radius:7px;padding:9px;color:inherit;font:inherit;max-width:100%;box-sizing:border-box}
 .ltkLab button{cursor:pointer}.ltkLab button:hover,.ltkLab button[aria-pressed=true]{background:#255bb0;border-color:#609dff}
 .ltkLab .primary{background:#2c69ca}
 .ltkLab .layout{display:grid;grid-template-columns:235px minmax(0,1fr) minmax(255px,29%);gap:20px;margin-top:18px}
 .ltkLab article,.ltkLab aside{background:#121e30;border-radius:12px;border:1px solid #293c56;padding:17px;min-width:0}
 .ltkLab h2,.ltkLab h3{margin:3px 0 10px;line-height:1.2}.ltkLab p{margin:10px 0;color:#c4d1e3}
 .ltkLab small{color:#81cdfc;letter-spacing:1.3px;font-weight:600;text-transform:uppercase;font-size:11px}
 .ltkLab .list{max-height:64vh;overflow:auto;margin-top:8px}
 .ltkLab .list button{display:block;text-align:left;width:100%;margin:2px 0;border-color:transparent}
 .ltkLab pre,.ltkLab code{font:13px/1.5 monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:#91e1cf}
 .ltkLab pre{background:#091322;border-radius:7px;padding:10px;max-height:265px;overflow:auto}
 .ltkLab .notice{color:#93dfdd;margin:10px 0}
 .ltkLab [hidden]{display:none!important}.ltkLab details{padding:7px 0}
 .ltkLab canvas,.ltkLab img,.ltkLab video{display:block;width:100%;border-radius:7px}
 .ltkLab input[type=range]{accent-color:#70afff;vertical-align:middle}
 @media(max-width:850px){.ltkLab .layout{display:block}.ltkLab .list{max-height:130px}.ltkLab article{margin:12px 0}}
 </style>
 <header><b>Lightek Studio · Tool library</b><button data-tab="tools">Workflows</button><button data-tab="portrait">Build Crown</button><button data-tab="native">Libraries</button><button data-exit>Close</button></header>
 <div role="status" class="notice">Practice on a separate plan. Save a recipe to keep it in this production.</div>
 <div data-page="tools" class="layout">
 <nav><input type="search" placeholder="Find a tool" aria-label="Find a tool"><div class="list"></div></nav>
 <article><small data-domain></small><h2 data-name></h2><p data-description></p>
 <div class="row"><button data-video>Watch tutorial</button><button data-advanced>Scene workflow</button><button data-example>Load example</button></div>
 <p><small>Control</small></p><select aria-label="Control" data-field></select><p data-note></p>
 <div class="row"><input aria-label="Control value" data-value style="width:64%"><button data-append class="primary">Add step</button></div>
 <p data-range></p><pre data-call></pre><details><summary>Supported settings</summary><div data-fields></div></details>
 </article>
 <aside><small>Production recipe</small><h3>Steps</h3><div data-steps></div>
 <div class="row"><button data-run class="primary">Validate plan</button><button data-save>Save in LOM</button><button data-clear>Clear</button></div>
 <p data-result>Choose a control and add a step.</p><pre data-plan hidden></pre>
 <details><summary>Named recipes</summary>
 <p>Give the workflow a name before saving. Reusing a name creates a new revision.</p>
 <input data-recipe-name maxlength="70" placeholder="Recipe name"><select data-saved aria-label="Saved workflows"></select>
 <button data-load>Load steps</button></details>
 <details><summary>Nevaeh · example chain</summary><p>Build defaults by tool number. This replaces the practice steps.</p><textarea rows="3" data-script>Nevaeh.lmmi.toolChain(tools: [2, 3, 14, 42, 43])</textarea><button data-execute>Run Kaiso</button></details>
 <details data-production><summary>Use on a Studio scene</summary>
 <p>Preview the Kaiso program, then create an editable copy. The original stays unchanged.</p>
 <select data-scenes aria-label="Studio scene"></select>
 <input data-actor-id placeholder="Rig ID for Performance" aria-label="Rig ID">
 <button data-evaluate>Preview Kaiso</button><pre data-source></pre><button data-copy hidden>Create scene copy</button>
 </details></aside>
 </div>
 <div data-page="portrait" hidden><div class="row"><h2>Crown · The upper gallery</h2>
 <button data-crown-tutorial>Watch Crown tutorial</button><button data-generate>Run Nevaeh</button><button data-store>Save portrait</button><button data-place>Add character to scene</button><button data-download>Save frame</button></div>
 <p><code data-program></code></p><div data-controls class="row"></div>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(450px,100%),1fr));gap:15px;margin-top:18px">
 <article><small>Reference · original still</small><div data-reference-image></div></article>
 <article><small>Studio · independently drawn</small><div data-frame></div></article></div>
 <div class="row"><label>Component <select data-feature></select></label><span data-offset></span><button data-reset-part>Reset component</button></div>
 <p>The portrait is built from curves, shaded surfaces and seeded curls. The reference is displayed separately. Add character installs the visible upper body as a layered rig. The hall stays in the portrait.</p></div>
 <div data-page="native" hidden><h2>Studio libraries</h2><p>Test the local film runtime on this computer. Some tools require optional packages.</p>
 <button data-inventory>Check installation</button> <button data-health>Ask Nevaeh about repairs</button><div data-engines></div><div data-modules></div></div>
 <dialog style="width:min(1000px,90vw);background:#101c2d;color:white;border:1px solid #425470;border-radius:10px"><button data-dismiss>Close tutorial</button><h3 data-lesson></h3><video controls playsinline></video><p data-task></p></dialog>`;
 host.append(panel);
 const q=s=>panel.querySelector(s),all=s=>panel.querySelectorAll(s),say=s=>q('[role=status]').textContent=s;
 const safe=fn=>async e=>{const button=e.currentTarget;button.disabled=true;try{await fn(e);}catch(err){say(err.message);}finally{button.disabled=false;}};
 const tools=guide.bindings;
 let chosen=tools[0],steps=structuredCloneSafe(film.workshopSteps??[]),controls=film.crownPortrait,preview,url;
 function structuredCloneSafe(v){return JSON.parse(JSON.stringify(v));}
 let approval=null;
 function invalidate(){approval=null;q('[data-copy]').hidden=true;q('[data-source]').textContent='';}
 const scenes=q('[data-scenes]');
 scenes.onchange=invalidate;q('[data-actor-id]').oninput=invalidate;
 q('[data-production]').ontoggle=async e=>{
  if(!e.target.open)return;
  invalidate();
  try{
   const result=await call('toolScenes');
   scenes.replaceChildren(...result.scenes.map(r=>new Option(r.title,JSON.stringify([r.id,r.revision]))));
   if(!result.scenes.length)say('Save a Studio scene before previewing a copy.');
  }catch(err){say(err.message);}
 };
 q('[data-evaluate]').onclick=safe(async()=>{
  invalidate();
  if(!scenes.value)throw Error('Select a Studio scene first');
  const stamp=scenes.value,[project,sourceRevision]=JSON.parse(stamp);
  const data={project,sourceRevision,steps:structuredCloneSafe(steps),actor:q('[data-actor-id]').value};
  const reply=await call('toolEvaluate',data);
  if(stamp!==scenes.value||pretty(data.steps)!==pretty(steps)||data.actor!==q('[data-actor-id]').value)return;
  approval={...data,receipt:reply.receipt};q('[data-source]').textContent=reply.program+(reply.warnings.length?'\n'+pretty(reply.warnings):'');
  q('[data-copy]').hidden=false;
 });
 q('[data-copy]').onclick=safe(async()=>{
  if(!approval)return;
  const reply=await call('toolCopy',approval);invalidate();say('Created '+reply.project.title+' in LOM.');
 });
 function clearResult(){invalidate();q('[data-plan]').hidden=true;q('[data-result]').textContent='Validate the current steps before saving.';}
 function rows(){
  const box=q('[data-steps]');box.replaceChildren();
  steps.forEach((step,i)=>{
   const line=document.createElement('p'),remove=document.createElement('button');
   remove.textContent='×';remove.setAttribute('aria-label','Remove step '+(i+1));
   remove.onclick=()=>{steps.splice(i,1);rows();};
   line.append(remove,' '+(i+1)+' · '+step.kind.slice(5)+' '+JSON.stringify(step.values));line.style.overflowWrap='anywhere';box.append(line);
  });
  clearResult();
 }
 function inspect(){
  const key=q('[data-field]').value,f=chosen.fields[key];
  q('[data-note]').textContent=f.note??chosen.description;
  q('[data-range]').textContent=[f.type,f.unit,f.enum?.join(' / '),f.min!=null?f.min+' to '+f.max:null,'Default '+JSON.stringify(f.default)].filter(Boolean).join(' · ');
  q('[data-value]').value=JSON.stringify(f.default)??'null';
  q('[data-call]').textContent=chosen.selector+' · '+(chosen.adapter??'Project specification');
 }
 function choose(tool){
  chosen=tool;
  for(const b of all('[data-num]'))b.setAttribute('aria-pressed',String(tools[+b.dataset.num]===tool));
  q('[data-domain]').textContent=tool.domain+' / Tool '+(tools.indexOf(tool)+1);
  q('[data-name]').textContent=title(tool);
  q('[data-description]').textContent=tool.description;
  q('[data-field]').replaceChildren(...Object.keys(tool.fields).map(k=>new Option(k,k)));
  q('[data-field]').value=tool.example.field;inspect();
  q('[data-fields]').replaceChildren(...Object.entries(tool.fields).map(([k,v])=>{
   const el=document.createElement('p');el.textContent=k+' · '+v.type+' · '+(v.note??'')+' · '+JSON.stringify(v.default);return el;
  }));
 }
 function populate(){
  const text=q('input[type=search]').value.toLowerCase(),list=q('.list');list.replaceChildren();
  tools.forEach((t,i)=>{
   if(![t.kind,t.domain,t.description,...Object.keys(t.fields)].join(' ').toLowerCase().includes(text))return;
   const b=document.createElement('button');b.textContent=(i+1)+'  '+title(t);b.dataset.num=i;b.onclick=()=>choose(t);list.append(b);
  });
 }
 q('input[type=search]').oninput=populate;
 q('[data-field]').onchange=inspect;
 q('[data-example]').onclick=()=>{q('[data-field]').value=chosen.example.field;inspect();q('[data-value]').value=JSON.stringify(chosen.example.end);};
 q('[data-append]').onclick=safe(()=>{
  const value=JSON.parse(q('[data-value]').value);
  steps.push({kind:chosen.kind,values:{[q('[data-field]').value]:value}});rows();
 });
 q('[data-clear]').onclick=()=>{steps=[];q('[data-recipe-name]').value='';rows();};
 q('[data-run]').onclick=safe(async()=>{
  if(!steps.length)throw Error('Add a step first');
  const snapshot=pretty(steps),response=await call('toolPreview',{steps});
  if(snapshot!==pretty(steps))return;
  q('[data-plan]').hidden=false;q('[data-plan]').textContent=pretty(response.plan);
  q('[data-result]').textContent='Validated '+steps.length+' step(s) · training plan';
  say('LOM checked the field ranges and compiled the plan. No media has been rendered.');
 });
 const recipes=film.workshopRecipes??=[];
 function savedOptions(){
  q('[data-saved]').replaceChildren(...recipes.map((r,i)=>new Option(r.name,i)));
  q('[data-load]').disabled=!recipes.length;
 }
 savedOptions();
 q('[data-load]').onclick=()=>{
  const stored=recipes[Number(q('[data-saved]').value)];
  if(stored){steps=structuredCloneSafe(stored.steps);q('[data-recipe-name]').value=stored.name;rows();}
 };
 q('[data-save]').onclick=safe(async()=>{
  if(!steps.length)throw Error('Add a step first');
  const copy=structuredCloneSafe(steps),name=q('[data-recipe-name]').value.trim();
  await call('toolSave',{steps:copy,name});
  if(name){
   const index=recipes.findIndex(r=>r.name===name);
   recipes[index<0?recipes.length:index]={name,steps:copy};savedOptions();
   q('[data-saved]').selectedIndex=index<0?recipes.length-1:index;
  }
  film.workshopSteps=copy;say('Saved workflow in LOM.');
 });
 q('[data-execute]').onclick=safe(async()=>{
  const program=q('[data-script]').value;
  if(!program.trim().startsWith('Nevaeh.lmmi.toolChain('))throw Error('Use a toolChain program');
  const r=await call('toolRun',{program});steps=r.result.steps;rows();say('Compiled by Nevaeh · '+r.run);
 });
 const dialog=q('dialog'),video=q('video');
 q('[data-video]').onclick=safe(()=>watch(chosen));
 q('[data-advanced]').onclick=safe(()=>watch({kind:'LMMI.SceneWorkflow',exercise:'Combine two steps, preview against a saved Studio scene and compare the new copy to the source.'}));
 q('[data-crown-tutorial]').onclick=safe(()=>watch({kind:'LMMI.Crown',exercise:'Compare the key and rim separately. Save the recipe before adding the character.'}));
 async function watch(tool){
  const response=await fetch(new URL('./lessons/'+tool.kind.slice(5)+'.mp4',import.meta.url));
  if(!response.ok)throw Error('Tutorial media unavailable');
  url=URL.createObjectURL(await response.blob());video.src=url;
  q('[data-lesson]').textContent=title(tool)+' · Guided practice';
  q('[data-task]').textContent='Try it yourself. '+tool.exercise;
  dialog.showModal();await video.play().catch(()=>{});
 }
 q('[data-dismiss]').onclick=()=>dialog.close();
 dialog.onclose=()=>{video.pause();video.removeAttribute('src');URL.revokeObjectURL(url);};
 function draw(){
  preview=crownStudio(controls);q('[data-frame]').replaceChildren(preview.frame);
  q('[data-program]').textContent=program();
 }
 function program(){return 'Nevaeh.lmmi.buildCrown(seed: '+controls.seed+', key: '+controls.key+', rim: '+controls.rim+', curl: '+controls.curl+')';}
 function editors(){
  const area=q('[data-controls]');area.replaceChildren();
  for(const key of ['seed','key','rim','curl','skin','gold','lip']){
   const value=controls[key];
   const label=document.createElement('label'),input=document.createElement('input');
   input.type=typeof value==='string'?'color':key==='seed'?'number':'range';
   input.min=key==='curl' ? .65 : 0;input.max=key==='seed'?2147483647:key==='curl'?1.4:1;input.step=key==='seed'?1:.01;input.value=value;
   input.style.width='95px';label.append(key+' ',input);area.append(label);
   input.onchange=()=>{if(!input.checkValidity()||!input.value)return;controls={...controls,[key]:input.type==='color'?input.value:+input.value};draw();};
  }
 }
 const feature=q('[data-feature]');
 for(const name of ['mouth','nose','brows','lids','coils','braids','diadem','regalia'])feature.add(new Option(name,name));
 function offsets(){
  const row=q('[data-offset]');row.replaceChildren();
  for(const axis of ['X','Y','Size']){
   const k=feature.value+axis,scale=axis==='Size';
   const label=document.createElement('label'),input=document.createElement('input');
   Object.assign(input,{type:'range',min:scale ? .8 : -8,max:scale?1.2:8,step:scale ? .01 : .25,value:controls?.[k]??(scale?1:0)});
   input.onchange=()=>{controls={...controls,[k]:+input.value};draw();};
   label.append(axis,input);row.append(label);
  }
 }
 feature.onchange=offsets;
 q('[data-reset-part]').onclick=()=>{
  controls={...controls};
  for(const k of ['X','Y','Size'])delete controls[feature.value+k];
  offsets();draw();
 };
 async function generate(){
  const r=await call('toolRun',{program:controls?program():'Nevaeh.lmmi.buildCrown(seed: 274, key: 0.91, rim: 0.9, curl: 1.0)'});
  controls={...r.result,...controls};editors();offsets();draw();say('Nevaeh built the portrait · '+r.run);
 }
 q('[data-generate]').onclick=safe(generate);
 q('[data-store]').onclick=safe(async()=>{await call('toolSave',{portrait:controls});film.crownPortrait=controls;say('Saved Crown in LOM.');});
 q('[data-place]').onclick=safe(async()=>{if(!add)throw Error('Open a Studio composition first');const {rig,art}=crownStudio(controls,true);await add({rig,art},'Crown');panel.remove();close();});
 q('[data-download]').onclick=()=>{const a=document.createElement('a');a.href=preview.frame.toDataURL();a.download='Crown.png';a.click();};
 q('[data-health]').onclick=safe(async()=>{
  const {result}=await call('toolRun',{program:'Nevaeh.filmHealth()'});
  const {lastBuild,host}=result;
  const lines=[host.system+' '+host.architecture+' · '+(host.freeBytes/1073741824).toFixed(1)+' GiB free'];
  if(lastBuild.status==='untested')lines.push('No saved engine check yet.');
  else {
   lines.push((lastBuild.total===1?lastBuild.scope[0]:'Last check')+' · '+new Date(lastBuild.time*1000).toLocaleString()+' · '+
    (lastBuild.total-lastBuild.failed.length)+'/'+lastBuild.total+' engines passed');
   for(const step of lastBuild.plan)lines.push('Repair '+step.failed.join(', ')+'. Recheck '+step.recheck.join(', ')+'.');
  }
  if(result.automaticRepair)lines.push('Open Nevaeh → Film Engine Maintenance and choose Repair & Verify.');
  else if(!host.compatible)lines.push('Automatic installation requires the Intel Mac profile.');
  q('[data-engines]').replaceChildren(...lines.map(line=>{
   const p=document.createElement('p');p.textContent=line;return p;
  }));
 });
 q('[data-inventory]').onclick=safe(async()=>{
  const {result}=await call('toolRun',{program:'Nevaeh.lmmi.nativeTools()'});
  if(!result.engines)throw Error(result.reason);
  q('[data-engines]').replaceChildren(...Object.entries(result.engines).map(([name,v])=>{
   const p=document.createElement('p');p.textContent=name+' · '+v.status+' · '+(v.version??v.reason??'');return p;
  }));
 });
 for(const [i,[name,route,method,output]] of (guide.native??[]).entries()){
  const el=document.createElement('article');el.style.marginTop='10px';
  const header=document.createElement('small');header.textContent=name+' · '+route;
  const p=document.createElement('p');p.textContent=method+' Output — '+output+'.';
  const code=document.createElement('code'),run=document.createElement('button'),out=document.createElement('pre');
  code.textContent='Nevaeh.lmmi.filmTool(tool: '+(i+1)+', amount: 0.5)';
  run.textContent=i<4?'Run exercise':'Check requirements';out.hidden=true;
  run.onclick=safe(async()=>{
   const r=await call('toolRun',{program:code.textContent});out.hidden=false;out.textContent=pretty(r.result);
  });
  el.append(header,p,code,' ',run,out);q('[data-modules]').append(el);
 }
 for(const [group,providers,description] of guide.library.modules){
  const el=document.createElement('article');el.style.marginTop='10px';const header=document.createElement('small');header.textContent=group+' · '+providers;
  const p=document.createElement('p');p.textContent=description;el.append(header,p);q('[data-modules]').append(el);
 }
 for(const b of all('[data-tab]'))b.onclick=safe(async()=>{
  for(const el of all('[data-page]'))el.hidden=el.dataset.page!==b.dataset.tab;
  for(const other of all('[data-tab]'))other.setAttribute('aria-pressed',String(other===b));
  if(b.dataset.tab==='portrait'&&!preview){
   if(controls){editors();offsets();draw();}else await generate();
   const ref=new Image();ref.src=film.surfaces?.[0]??new URL('./assets/empire/0.gif',import.meta.url).href;q('[data-reference-image]').replaceChildren(ref);
  }
 });
 q('[data-exit]').onclick=()=>panel.remove();populate();choose(chosen);rows();
}
