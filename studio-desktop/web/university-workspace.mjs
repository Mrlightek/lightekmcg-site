import {operand,shotRegisters} from './university-shot.mjs';
import {editableRecipe,studioRecipe,tools} from './university-method.mjs';
import {framePalette,paintScreen} from './university-screening.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(value,label,current)=>`<option value="${escape(value)}" ${value===current?'selected':''}>${escape(label)}</option>`;
const title=value=>String(value).split(/[_-]/).map(word=>word[0]?.toUpperCase()+word.slice(1)).join(' ');
const ops=[['add','Add'],['sub','Subtract'],['mul','Multiply'],['div','Divide and round down'],
  ['ceil_div','Divide and round up'],['min','Minimum'],['max','Maximum']];
const domains={
  graphics:{id:'graphics_lookdev',label:'Graphics & Look Development',glyph:'◐',setting:['alpha','Matte coverage',255]},
  cad:{id:'cad_spatial',label:'CAD & Spatial Systems',glyph:'⌖',setting:['margin','Clearance per side (mm)',10000]},
  motion:{id:'motion_timing',label:'Motion & Timing',glyph:'∿',setting:['transition','Transition (frames)',1440]},
  pipeline:{id:'pipeline_systems',label:'Pipeline & Systems Engineering',glyph:'▤',setting:['ready','Verified PNG prefix',1440]},
  production:{id:'production_craft',label:'Production Craft',glyph:'▧',setting:['handles','Source handle (frames)',1440]}
};
const degreeTracks={telemetry:'graphics',routing:'cad',consensus:'motion',integrity:'pipeline',intelligence:'production'};
const tier=score=>score>=95?'Ivy Distinction':score>=80?'Proficient':score>=60?'Practitioner':'Novice';
const button=(action,label,attrs='')=>`<button type="button" data-university="${action}" ${attrs}>${label}</button>`;
const pendingDigest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?'sha256:'+value:'Awaiting review';

export function mountUniversity(root,{request,capture,download,workshop}) {
  let tracks=[], course='graphics', assessment, candidate='creator', state, shot, progress;
  let busy=false, message='', failure=false, refocus, pendingFocus, draftBranch='', sampleRole='foreground';
  let comparison='split',split=50, telemetryOpen=false, showingBridge=false, bridgeRecords={};
  const options={preset:'draft',alpha:128,margin:50,transition:0,ready:0,handles:12};
  const edits=new Map(), switches=new Map();
  const isEngine=()=>candidate==='engine_li_001';
  const currentTrack=()=>tracks.find(track=>track.key===course);
  const lab=()=>currentTrack()?.assessments.find(item=>item.assessment===assessment);
  const send=(name,data={})=>request(name,{...data,candidate});
  const flags=()=>switches.get(assessment)??{};
  const generated=()=>studioRecipe(course,lab().evaluation.outputs,flags());
  const editor=()=>edits.get(assessment)??editableRecipe(generated());
  const record=()=>showingBridge?bridgeRecords[candidate]:state?.review?.record;
  const alert=(note,bad=false)=>{message=note;failure=bad;};
  const snapshot=()=>showingBridge?null:state?.rollback;
  const blocked=()=>!state||state.requires.length>0||(state.optional&&!draftBranch&&!isEngine());
  const activeBranch=()=>state?.branches.find(branch=>branch.name===draftBranch);

  function measurements(){
    if(!shot)return {error:'Place the playhead inside a Picture clip and capture the shot.'};
    try{return {values:shotRegisters(course,shot,options)};}
    catch(error){return {error:error.message};}
  }

  async function operate(work){
    if(busy)return;
    pendingFocus=root.contains(document.activeElement)?{...document.activeElement.dataset}:null;
    busy=true;alert('');paint();
    try{await work();}catch(error){alert(error.message,true);}
    finally{busy=false;paint();pendingFocus=null;}
  }

  async function loadLesson(receipt=null){
    state=await send('lesson',{assessment,receipt});
    if(!state.branches.some(branch=>branch.name===draftBranch))draftBranch=state.branches[0]?.name??'';
  }

  async function refresh(receipt=null){
    await loadLesson(receipt);
    progress=await send('progress');
  }

  async function loadCurriculum(){
    const data=await send('catalog');
    progress=data.progress;
    if(isEngine()){
      tracks=data.degree_courses.map(item=>({key:degreeTracks[item.id],
        assessments:[{assessment:item.id+'/'+item.lab,title:item.title,recipe_check:item.capstone}]}));
    }else{
      tracks=data.tracks.map(item=>({key:item.course_id,assessments:item.assessments}));
      tracks.find(item=>item.key==='pipeline').assessments.push({...data.shared_honors,title:'Sequence Delivery Honors',
        recipe_check:data.shared_honors.rubric_checks.join(' '),
        should_drill:'Check the verified prefix while preserving the operation budget.'});
      tracks.push({key:'production',assessments:data.production_lessons});
    }
    if(!currentTrack())course=tracks[0].key;
    assessment=currentTrack().assessments[0].assessment;draftBranch='';showingBridge=false;
    await loadLesson();
  }

  async function captureShot(){
    shot=await capture(true);
    const preview=shot.preview;
    options.ready=0;
    options.foreground={x:Math.floor(preview.width*.43),y:Math.floor(preview.height*.54)};
    options.background={x:Math.floor(preview.width*.72),y:Math.floor(preview.height*.25)};
  }

  function rail(){
    const buttons=tracks.map(({key})=>{
      const domain=domains[key];
      return button('track',`<span class="uc-glyph" aria-hidden="true">${domain.glyph}</span>${domain.label}`,
        `data-track="${domain.id}" data-value="${key}" aria-pressed="${key===course}"`);
    }).join('');
    const labs=currentTrack().assessments.map(item=>{
      const id=item.assessment, main=progress?.mastery?.[id], attempted=progress?.attempted?.[id];
      const score=main??attempted, status=main!=null?'Verified':attempted!=null?'In review':
        progress?.locked?.includes(id)?'Prerequisite required':'Available';
      return button('lesson',`<span>${escape(item.title)}</span><small>${status}${score==null?'':' · '+score+' / 100'}</small>`,
        `data-value="${escape(id)}" aria-pressed="${!showingBridge&&id===assessment}"`);
    }).join('');
    return `<aside class="uc-rail uc-curriculum" aria-label="Academy Curriculum">
      <h2>Academy Curriculum</h2>
      <label class="uc-label">Candidate<select data-university="candidate" aria-label="Candidate">
        ${option('creator','Creator Studio',candidate)}
        ${option('engine_li_001','Lightek Intelligence (engine_li_001)',candidate)}</select></label>
      <nav class="uc-tracks" aria-label="Tracks">${buttons}</nav>
      <div class="uc-labs" aria-label="Labs">${labs}
        ${course==='pipeline'?button('bridge','<span>Headless Blender Bridge</span><small>LAB-BRG-302-01 · Calibration</small>',
          `aria-pressed="${showingBridge}"`):''}</div>
    </aside>`;
  }

  function referenceStrip(){
    const ref=shot?.reference, colors=framePalette(shot);
    return `<section class="uc-reference" aria-label="Character & Scene Bible">
      <div><h3>Character &amp; Scene Bible</h3><span>${escape(ref?.name??'Capture a shot to load its references')}</span></div>
      ${ref?`<div class="uc-swatch-group" aria-label="${ref.palette?.length?'Bible':'Frame'} palette">
        ${colors.filter(color=>/^#[0-9a-f]{6}$/i.test(color)).map(color=>`<i style="--swatch:${color}" title="${color}"></i>`).join('')}</div>
        <div><strong>${escape(ref.camera)}</strong><span>${escape(ref.cast.join(' · '))}</span></div>`:''}
    </section>`;
  }

  function screening(){
    const viewModes=[['before','Before'],['split','Split'],['after','After']];
    const final=isEngine()||options.preset==='final';
    return `<section class="uc-screening" aria-label="Screening Room">
      <div class="uc-screen-head"><div><h2>Screening Room</h2><small>${escape(shot?.label??'Active Studio shot')}${shot?' · Frame '+shot.frame:''}</small></div>
        <span class="uc-badge ${final?'is-final':''}">${final?'Final':'Draft'}</span></div>
      <div class="uc-monitor">${shot?.preview?`<canvas width="480" height="270" aria-label="Shot comparison preview"></canvas>`:
        '<div class="uc-empty-frame"><span aria-hidden="true">⌑</span><p>Place the Studio playhead on a Picture clip.</p></div>'}</div>
      <div class="uc-screen-tools"><div class="uc-segment" aria-label="Shot comparison">
        ${viewModes.map(([mode,label])=>button('compare',label,`data-value="${mode}" aria-pressed="${mode===comparison}" ${!shot?.preview?'disabled':''}`)).join('')}
        </div>
        ${comparison==='split'&&shot?.preview?'<label class="uc-split">Split position<input data-university="split" type="range" min="5" max="95" aria-label="Split position"></label>':''}
        <div class="uc-actions">${button('capture','Capture Frame')}
        ${showingBridge?'':button('grade-shot',isEngine()?'Run Final Benchmark':'Capture &amp; Grade Shot',
          `class="uc-primary" ${blocked()?'disabled':''}`)}</div></div>
    </section>`;
  }

  function studioControls(){
    const [setting,label,limit]=domains[course].setting;
    const max=setting==='ready'&&shot?Math.max(1,Math.ceil(shot.clip.length/Math.max(1,Math.round((shot.scene.videoRender?.chunkSeconds??3)*shot.fps)))):limit;
    const {rubric}=lab().evaluation;
    const steps=editor().steps.length;
    return `<section class="uc-controls" aria-label="Studio Controls">
      <div class="uc-card-heading"><h3>Studio Controls</h3><span class="uc-budget ${steps>rubric.operation_budget?'is-over':''}" aria-live="polite">${steps} / ${rubric.operation_budget} ops</span></div>
      <label class="uc-range"><span>${label} <output data-readout="${setting}">${options[setting]}</output></span>
        <input type="range" data-setting="${setting}" min="0" max="${max}" step="1" value="${options[setting]}"></label>
      <div class="uc-methods">${tools[course].map(([key,name])=>`<label class="uc-switch">
        <input type="checkbox" role="switch" data-method="${key}" ${flags()[key]!==false?'checked':''}>${name}</label>`).join('')}</div>
      ${edits.has(assessment)?`<div class="uc-actions"><small>Custom VM recipe active</small>${button('use-controls','Use Studio Controls')}</div>`:''}
      ${course==='graphics'?'<p class="uc-help">Pick a swatch, then click the frame to update that sample.</p><div class="uc-segment">'
        +['foreground','background'].map(role=>button('sample',title(role),`data-value="${role}" aria-pressed="${role===sampleRole}"`)).join('')+'</div>':''}
      <div class="uc-actions uc-submit"><label class="uc-label">Assessment<select data-university="preset" aria-label="Assessment">
        ${option('draft','Draft Practice',options.preset)}${option('final','Final Assessment',options.preset)}</select></label>
      </div></section>`;
  }

  function telemetry(){
    const draft=isEngine()||showingBridge?null:editor();
    const {values,error}=measurements();
    const review=state?.review?.shot, degreeEvidence=state?.review?.degree_telemetry;
    return `<details class="uc-telemetry" ${telemetryOpen?'open':''}><summary>Engine Telemetry</summary>
      ${draft?`<p>${escape(error??'Captured shot inputs in VM order.')}</p>
        ${values?`<dl class="uc-registers">${lab().evaluation.inputs.map((name,index)=>
          `<div><dt>r${index} · ${escape(title(name))}</dt><dd>${values[index]}</dd></div>`).join('')}</dl>`:''}
        <ol class="uc-operations">${draft.steps.map((step,index)=>`<li><code>r${lab().evaluation.inputs.length+index}</code>
          <select aria-label="Operation ${index+1}" data-step="${index}" data-part="op">${ops.map(([key,label])=>option(key,label,step.op)).join('')}</select>
          <input aria-label="Step ${index+1} left operand" data-step="${index}" data-part="a" value="${escape(step.a)}">
          <input aria-label="Step ${index+1} right operand" data-step="${index}" data-part="b" value="${escape(step.b)}"></li>`).join('')}</ol>
        <div class="uc-actions">${button('add','Add Operation',draft.steps.length>=64?'disabled':'')}
          ${button('remove','Remove Last Operation',draft.steps.length?'':'disabled')}
          ${state?.review?.recipe?button('reuse','Load Reviewed Recipe'):''}</div>
        <div class="uc-register-outputs">${lab().evaluation.outputs.map((name,index)=>`<label>${escape(title(name))}
          <input data-output="${index}" value="${escape(draft.outputs[index])}" placeholder="r0"></label>`).join('')}</div>
        ${review?`<table><thead><tr><th>Output</th><th>Result</th><th>Expected</th></tr></thead><tbody>
          ${review.outputs.map((name,index)=>`<tr><th>${escape(title(name))}</th><td>${review.actual?.[index]??'Failed'}</td><td>${review.expected[index]}</td></tr>`).join('')}
          </tbody></table>`:''}`:`<p>${showingBridge?'Grades the verified bridge evidence.':'Uses the degree’s protected benchmark and promotion gates.'}</p>
        ${degreeEvidence&&!showingBridge?`<dl class="uc-registers">${Object.entries(degreeEvidence.candidate).map(([name,value])=>
          `<div><dt>${escape(title(name))}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
          <dl class="uc-ids"><dt>Rule profile SHA-256</dt><dd>${pendingDigest(degreeEvidence.base)}</dd>
          <dt>Branch lane</dt><dd>${escape(degreeEvidence.category)}</dd></dl>`:''}
        ${state?.main&&!showingBridge?`<dl class="uc-ids"><dt>Reviewed main</dt><dd>${escape(pendingDigest(state.main))}</dd></dl>`:''}`}
      </details>`;
  }

  function labStage(){
    return `<article class="uc-stage" aria-label="Screening & Critique">
      ${screening()}${referenceStrip()}
      <section class="uc-brief"><h2>${showingBridge?'Headless Blender Bridge':escape(lab().title)}</h2>
      <p>${showingBridge?'Grade a bridge acceptance report for the selected candidate.':escape(lab().recipe_check)}</p>
      ${!showingBridge&&lab().studio_practice?.length?`<details><summary>Studio exercise</summary><ol>
        ${lab().studio_practice.map(note=>`<li>${escape(note)}</li>`).join('')}</ol></details>`:''}
      ${!showingBridge&&state?.requires.length?`<p class="uc-help">Required first · ${escape(state.requires.map(id=>title(id.split('/')[1])).join(', '))}</p>`:''}
      ${!showingBridge&&state?.branches.length&&!isEngine()?`<label class="uc-label">Learning branch <select data-university="branch">
        ${!state.optional?option('','Core lab',draftBranch):''}
        ${state.branches.map(branch=>option(branch.name,branch.name,draftBranch)).join('')}</select></label>`:''}</section>
      ${showingBridge?`<section class="uc-controls"><label class="uc-label">Acceptance report
        <input type="file" accept=".json,application/json" data-university="bridge-file"></label></section>`:
        isEngine()?'':studioControls()}
      ${telemetry()}
    </article>`;
  }

  function critique(attempt){
    const active=state?.review, note=active?.sme_report?.branches?.[0]?.sme_note;
    const canPromote=attempt&&!showingBridge&&active&&!active.merge_blocker&&attempt.credential_ledger.status==='pending';
    const creatorBranch=!isEngine()&&!showingBridge&&state&&((attempt&&!attempt.lab.passed)||state.optional||state.requires.length);
    const branchLabel=state?.optional?'Open <code>could/*</code> Lab':state?.requires.length?'Open Prerequisite':'Open <code>should/*</code> Fix';
    return `<section class="uc-critique"><h3>Director’s SME Critique</h3>
      ${attempt?`<p>${escape(!showingBridge&&note?note:attempt.lab.passed?
        'The submitted evidence meets this lab’s required checks.':
        showingBridge?'Complete the missing bridge checks before submitting another calibration.':
        lab().should_drill??'Review the gates that missed their target.')}</p>
        <ul class="uc-rubric">${attempt.lab.checks.map(check=>`<li><span>${escape(check.name)}</span>
          <span class="${check.passed?'uc-pass':'uc-miss'}">${check.passed?'Met':'Missed'} · ${check.score}/${check.max_score}</span></li>`).join('')}</ul>
        ${attempt.branches.length?`<ul class="uc-branches">${attempt.branches.map(branch=>
          `<li><code>${escape(branch.branch_name)}</code> · ${escape(title(branch.status))}</li>`).join('')}</ul>`:''}
        ${!showingBridge&&active?.merge_blocker&&attempt.credential_ledger.status==='pending'?'<small>'+escape(active.merge_blocker)+'</small>':''}`:
        '<p>Grade a shot to see the rubric and the director’s notes.</p>'}
      <div class="uc-actions">
        ${creatorBranch?button('enroll',branchLabel):''}
        ${!showingBridge?button('promote','Promote to <code>main</code>',canPromote?'class="uc-primary"':'disabled'):''}
        ${!showingBridge?button('rollback','Snapshot Rollback',snapshot()?'':'disabled'):''}
      </div></section>`;
  }

  function credentials(attempt){
    const entry=attempt?.credential_ledger;
    return `<section class="uc-credential"><h3>Credential &amp; Transcript</h3>
      <p>${entry?escape(title(entry.status))+' · <code>main</code>':'Awaiting an assessment'}</p>
      ${entry?`<dl class="uc-ids">
        <dt>Credential ID</dt><dd>${escape(entry.credential_id??'Pending')}</dd>
        <dt>Entry ID</dt><dd>${escape(entry.entry_id)}</dd>
        <dt>Verified hash</dt><dd>${pendingDigest(entry.verified_hash)}</dd></dl>`:''}
      <div class="uc-actions">${entry?button('copy','Copy SHA-256')+button('export','Export JSON'):''}
        ${button('transcript','Export Transcript')}</div></section>`;
  }

  function masteryRail(){
    const attempt=record(), score=attempt?.mastery.score??state?.main_score??null;
    const position=Math.max(0,Math.min(100,score??0));
    return `<aside class="uc-rail uc-review" aria-label="Mastery & Credential Seal">
      <section class="uc-ivy"><p class="uc-eyebrow">Mastery &amp; Credential Seal</p><h2>Digital Ivy</h2>
        <div class="uc-score"><strong>${score??'—'}<small> / 100</small></strong>
          ${score!=null?`<span class="uc-tier">${tier(score)}</span>`:''}</div>
        <progress max="95" value="${Math.min(95,position)}" aria-label="Mastery toward Ivy Distinction"></progress>
        <small>Ivy Distinction · 95.0+</small>
        ${!showingBridge&&state?.attempts.length?`<label class="uc-label">Reviewed attempt <select data-university="history">
          ${state.attempts.map(item=>option(item.receipt,
            `${item.at.slice(0,16).replace('T',' ')} UTC · ${title(item.preset)} · ${item.score}/100`,attempt?.credential_ledger.entry_id)).join('')}
        </select></label>`:''}</section>
      ${critique(attempt)}
      ${credentials(attempt)}
    </aside>`;
  }

  function paintPreview(){
    const screen=root.querySelector('.uc-monitor canvas');
    if(screen)paintScreen(screen,shot,course,comparison,split,measurements().values,options,flags());
    const slider=root.querySelector('[data-university="split"]');
    if(slider)slider.value=split;
  }

  function paint(){
    const focus=root.contains(document.activeElement)?document.activeElement:null;
    const active=focus?.dataset??pendingFocus;
    const action=active?.university, item=active?.value;
    root.innerHTML=`<header class="uc-header"><div class="uc-identity"><span aria-hidden="true" class="uc-monogram">LU</span>
      <div><h1>Lightek University</h1><p>Creative Conservatory</p></div></div>
      ${workshop?button('tools','Studio tool library'):''} ${button('close','Back to Studio')}</header>
      <p class="uc-status ${failure?'is-error':''}" role="status">${escape(busy?'Working…':message)}</p>`;
    if(!tracks.length){
      if(!busy)root.insertAdjacentHTML('beforeend',button('retry','Retry'));
      return;
    }
    root.insertAdjacentHTML('beforeend',`<fieldset class="uc-layout" ${busy?'disabled':''}>
      ${rail()}${labStage()}${masteryRail()}</fieldset>`);
    paintPreview();
    if(action&&!busy&&!root.hidden)[...root.querySelectorAll('[data-university]')].find(element=>
      element.dataset.university===action&&element.dataset.value===item&&!element.matches(':disabled'))?.focus({preventScroll:true});
  }

  async function gradeShot(){
    if(isEngine()){
      const result=await send('train',{assessment});
      await refresh(result.lab_record.credential_ledger.entry_id);
      alert(`Benchmark · ${result.benchmark.after}/${result.benchmark.cases} passing, previously ${result.benchmark.before}.`);
      return;
    }
    // Use the frame already screened when present, so sampled pixels survive the button press.
    if(!shot)await captureShot();
    const {values,error}=measurements();
    if(error)throw new Error(error);
    const draft=editor();
    const recipe={steps:draft.steps.map(({op,a,b})=>({op,a:operand(a),b:operand(b)})),outputs:draft.outputs.map(operand)};
    const result=await send('submit',{assessment,recipe,branch:draftBranch||null,preset:options.preset,shot_case:values});
    await refresh(result.receipt);
    alert(result.merged?'Verified Final merged into main.':'Shot graded.');
  }

  async function enroll(){
    const result=await send('enroll',{assessment});
    if(result.target!==assessment){
      const next=tracks.find(track=>track.assessments.some(item=>item.assessment===result.target));
      if(next){course=next.key;assessment=result.target;options.ready=0;}
    }
    draftBranch=result.branch??'';await loadLesson();
    alert(result.branch?'Opened '+result.branch:'This core assessment is available for review.');
  }

  async function copyHash(){
    const hash=pendingDigest(record()?.credential_ledger.verified_hash);
    try{
      if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(hash);return;}
    }catch{}
    const field=document.createElement('textarea');
    field.value=hash;field.className='uc-copy-source';root.append(field);field.select();
    const copied=document.execCommand('copy');field.remove();
    if(!copied)throw new Error('Select the verified hash in the credential card to copy it.');
  }

  function saveJson(data,name){
    return download(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}),name);
  }

  root.addEventListener('toggle',event=>{
    if(event.target.matches('.uc-telemetry')&&root.contains(event.target))telemetryOpen=event.target.open;
  },true);
  function close(){root.hidden=true;refocus?.focus();}
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key!=='Tab')return;
    const tabbable=[...root.querySelectorAll('button, select, input, summary')].filter(element=>
      !element.matches(':disabled')&&element.getClientRects().length);
    if(!tabbable.length)return;
    const index=tabbable.indexOf(document.activeElement);
    if((event.shiftKey&&index<=0)||(!event.shiftKey&&index===tabbable.length-1)){
      event.preventDefault();
      tabbable[event.shiftKey?tabbable.length-1:0].focus();
    }
  });
  root.addEventListener('input',({target})=>{
    if(target.dataset.university==='split'){split=target.valueAsNumber;paintPreview();return;}
    if(target.dataset.setting){
      const key=target.dataset.setting;
      options[key]=target.valueAsNumber;
      root.querySelector('[data-readout="'+key+'"]').value=options[key];
      paintPreview();return;
    }
    const {step,part,output}=target.dataset;
    if(step===undefined&&output===undefined)return;
    const draft=editor();
    if(step!==undefined)draft.steps[step][part]=target.value;
    if(output!==undefined)draft.outputs[output]=target.value;
    edits.set(assessment,draft);
  });
  root.addEventListener('change',({target})=>{
    const action=target.dataset.university;
    const method=target.dataset.method;
    if(method){
      switches.set(assessment,{...flags(),[method]:target.checked});
      edits.delete(assessment);paint();return;
    }
    if(action==='candidate')operate(async()=>{
      candidate=target.value;telemetryOpen=isEngine();options.preset='draft';
      tracks=[];state=null;progress=null;
      await loadCurriculum();
    });
    if(action==='branch'){draftBranch=target.value;paint();}
    if(action==='preset'){options.preset=target.value;paint();}
    if(action==='history')operate(()=>loadLesson(target.value));
    if(action==='bridge-file'){
      const file=target.files[0];
      if(file)operate(async()=>{
        if(file.size>512000)throw new Error('Choose a small acceptance.json report.');
        const artifact=JSON.parse(await file.text());
        const result=await send('bridge-grade',{telemetry:artifact.telemetry});
        bridgeRecords[candidate]=result.record;alert('Bridge calibration recorded.');
      });
    }
  });
  root.addEventListener('click',event=>{
    const control=event.target.closest('button'),action=control?.dataset.university;
    if(action==='close'){close();return;}
    if(action==='tools'&&workshop){workshop(close).catch(e=>{alert(e.message);paint();});return;}
    if(busy)return;
    if(event.target.matches('.uc-monitor canvas')&&course==='graphics'&&!isEngine()&&shot?.preview){
      const rect=event.target.getBoundingClientRect(), w=shot.preview.width, h=shot.preview.height;
      const scale=Math.min(rect.width/w,rect.height/h);
      if(!scale)return;
      const x=Math.floor((event.clientX-rect.left-(rect.width-w*scale)/2)/scale);
      const y=Math.floor((event.clientY-rect.top-(rect.height-h*scale)/2)/scale);
      if(x>=0&&x<w&&y>=0&&y<h){options[sampleRole]={x,y};paintPreview();}
      return;
    }
    if(action==='retry')operate(loadCurriculum);
    if(action==='track'||action==='lesson')operate(async()=>{
      if(action==='track'){course=control.dataset.value;options.ready=0;}
      assessment=action==='lesson'?control.dataset.value:currentTrack().assessments[0].assessment;
      showingBridge=false;draftBranch='';state=null;await loadLesson();
    });
    if(action==='bridge'){showingBridge=true;paint();}
    if(action==='compare'){comparison=control.dataset.value;paint();}
    if(action==='sample'){sampleRole=control.dataset.value;paint();}
    if(action==='capture')operate(captureShot);
    if(action==='grade-shot')operate(gradeShot);
    if(action==='enroll')operate(enroll);
    if(action==='use-controls'){edits.delete(assessment);paint();}
    if(action==='add'||action==='remove'){
      const draft=editor();
      if(action==='add')draft.steps.push({op:'add',a:'',b:''});else draft.steps.pop();
      edits.set(assessment,draft);paint();
    }
    if(action==='reuse'){edits.set(assessment,editableRecipe(state.review.recipe));paint();}
    if(action==='promote')operate(async()=>{
      const receipt=record().credential_ledger.entry_id;
      const result=await send('promote',{receipt,main:state.main});
      await refresh(receipt);
      alert(result.rollback?'Post-promotion verification restored the snapshot.':'Final promoted to main.');
    });
    if(action==='rollback'&&snapshot()&&confirm('Restore the snapshot before this promotion? Credentials issued by the promotion will be revoked.')){
      operate(async()=>{
        const receipt=record().credential_ledger.entry_id;
        await send('rollback',snapshot());
        await refresh(receipt);alert('Main restored to the reviewed snapshot.');
      });
    }
    if(action==='copy'){
      // Keep this in the click gesture for WebKit pasteboard permissions.
      copyHash().then(()=>{alert('Verified hash copied.');paint();},error=>{alert(error.message,true);paint();});
    }
    if(action==='export')operate(async()=>{
      const data=showingBridge?record():await send('export-record',{receipt:record().credential_ledger.entry_id});
      await saveJson(data,(showingBridge?'LAB-BRG-302-01':assessment.replace('/','-'))+'-record.json');
    });
    if(action==='transcript')operate(async()=>saveJson(await send('transcript'),'lightek-university-'+candidate+'-transcript.json'));
  });

  return {open(){
    if(root.hidden){refocus=document.activeElement;root.hidden=false;paint();root.querySelector('[data-university=close]')?.focus();}
    return operate(async()=>{
      if(!tracks.length)await loadCurriculum();
      else await refresh(state?.review?.record.credential_ledger.entry_id??null);
      // The shot can be unavailable at the playhead. The curriculum stays usable.
      try{await captureShot();}catch{shot=null;}
    });
  }};
}
