import {operand,shotRegisters} from './university-shot.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(value,label,current)=>`<option value="${escape(value)}" ${value===current?'selected':''}>${escape(label)}</option>`;
const pretty=value=>String(value).replace(/_/g,' ');
const numberField=(key,label,value,min,max)=>`<label>${label}<input type="number" data-setting="${key}" min="${min}" max="${max}" step="1" value="${value}"></label>`;
const operations=[['add','Add'],['sub','Subtract'],['mul','Multiply'],['div','Divide and round down'],
  ['ceil_div','Divide and round up'],['min','Minimum'],['max','Maximum']];
const courseTitles={graphics:'Graphics & Look Development',cad:'CAD & Spatial Systems',motion:'Motion & Timing',
  pipeline:'Pipeline & Systems Engineering',production:'Production Craft'};
const settings={
  graphics:[['alpha','Matte coverage (0–255)',0,255]],
  cad:[['margin','Clearance margin per side (mm)',0,10000]],
  motion:[['transition','Requested transition (frames)',0,1440]],
  pipeline:[['ready','Verified PNG chunks from shot start',0,1440]],
  production:[['handles','Requested handle (frames)',0,1440]]
};
const inputLabels={graphics:['Foreground red','Background red','Matte coverage','Working width (px)','Working height (px)'],
  cad:['Doorway anchor (mm)','Prop offset (mm)','Opening (mm)','Prop width (mm)','Margin per side (mm)'],
  motion:['Clip start','Clip last frame','Playhead','Frames per beat','Transition frames'],
  pipeline:['Shot start','Shot frames','Frames per chunk','Decoded KiB per frame (estimate)','Verified prefix chunks'],
  production:['Source in','Source out (exclusive)','Requested handle','Source end (exclusive)','Frames per second']};

export function mountUniversity(root,{request,capture,download}) {
  let catalog, tracks=[], course='graphics', lessonId, state, shot, busy=false, message='', failed=false;
  let draftBranch='', sampleRole='foreground', focusReturn, bridgeAttempt, bridgeCandidate='creator';
  const recipes=new Map();
  const options={preset:'draft',alpha:128,margin:50,transition:0,ready:0,handles:12};
  const currentTrack=()=>tracks.find(track=>track.course_id===course);
  const currentLesson=()=>currentTrack()?.assessments.find(lab=>lab.assessment===lessonId);
  const recipe=()=>{
    if(!recipes.has(lessonId))recipes.set(lessonId,{steps:[],outputs:currentLesson().evaluation.outputs.map(()=> '')});
    return recipes.get(lessonId);
  };

  function announce(text,bad=false){message=text;failed=bad;}
  async function perform(run) {
    if(busy)return;
    busy=true;announce('');paint();
    try{await run();}
    catch(error){announce(error.message,true);}
    finally{busy=false;paint();}
  }

  async function loadLesson(receipt=null) {
    state=await request('lesson',{assessment:lessonId,receipt});
    if(!state.branches.some(branch=>branch.name===draftBranch))draftBranch=state.branches[0]?.name??'';
  }

  async function initialize() {
    const next=await request('catalog');
    const honors=next.shared_honors;
    const optional={...honors,title:'Sequence Delivery Honors',recipe_check:honors.rubric_checks.join(' '),
      should_drill:'Retry the verified-prefix calculation within the tighter operation budget.'};
    tracks=next.tracks.map(track=>track.course_id==='pipeline'?
      {...track,assessments:[...track.assessments,optional]}:track);
    tracks.push({course_id:'production',assessments:next.production_lessons});
    catalog=next;
    lessonId=tracks[0].assessments[0].assessment;
    await loadLesson();
  }

  function measurements() {
    if(!shot)return {problem:'Place the playhead on the shot you want, then choose Capture Shot.'};
    try{return {values:shotRegisters(course,shot,options)};}
    catch(error){return {problem:error.message};}
  }

  function paintReview() {
    if(!state?.review)return '<p>No attempts yet for this lab.</p>';
    const {record,shot:comparison,merge_blocker:blocker,result,sme_report}=state.review;
    const {mastery,credential_ledger:credential}=record;
    const receipt=credential.entry_id;
    return `<label>Attempt <select data-university="history">${state.attempts.map(item=>option(item.receipt,
      `${item.at.slice(0,16).replace('T',' ')} UTC · ${item.preset} · ${item.score}/100`,receipt)).join('')}</select></label>
      <div class="university-mastery"><strong>${mastery.score}<small>/100</small></strong><div>${escape(pretty(mastery.level))}
        <small>${record.lab.passed?'Passed':'Needs practice'} · ${escape(record.lab.preset_mode)} · threshold ${mastery.threshold}
        · ${mastery.delta>=0?'+':''}${mastery.delta} vs. prior main</small></div></div>
      <table><thead><tr><th>Check</th><th>Points</th><th>Result</th></tr></thead><tbody>
        ${record.lab.checks.map(check=>`<tr><th scope="row">${escape(check.name)}</th><td>${check.score} / ${check.max_score}</td>
          <td>${check.passed?'Met':'Missed'}</td></tr>`).join('')}</tbody></table>
      ${state.review.recipe?`<p>${result.cases} cases · ${result.operations} operations · ${result.failed_builds} runtime failures</p>`:''}
      ${comparison?`<h4>Captured shot · ${comparison.passed?'Passed':'Missed'}</h4>
        <details><summary>Captured inputs</summary><dl class="university-inputs">${Object.entries(comparison.inputs).map(([name,value],i)=>
          `<div><dt>${escape(inputLabels[course][i]??pretty(name))}</dt><dd>${value}</dd></div>`).join('')}</dl></details>
        <table><thead><tr><th>Output</th><th>Your result</th><th>Expected</th></tr></thead><tbody>${comparison.outputs.map((name,i)=>
        `<tr><th scope="row">${escape(pretty(name))}</th><td>${comparison.actual?.[i]??'Build failed'}</td><td>${comparison.expected[i]}</td></tr>`).join('')}</tbody></table>`
        :state.review.recipe?'<p>This earlier attempt used the curriculum cases.</p>':'<p>This attempt graded the pipeline artifact handoff.</p>'}
      ${record.branches.length?`<ul class="university-branches">${record.branches.map(branch=>
        `<li><code>${escape(branch.branch_name)}</code> · ${escape(pretty(branch.status))}</li>`).join('')}</ul>`:''}
      ${!record.lab.passed?`<p>${escape(currentLesson().should_drill)}</p>`:''}
      ${sme_report?`<details><summary>SME Branch Report</summary>
        <p>${escape(sme_report.branches[0].sme_note)}</p>
        <p>Merge status · ${escape(pretty(sme_report.branches[0].merge_state.status))}</p></details>`:''}
      <p>Main · credential ${escape(credential.status)}
        ${credential.credential_id?`<span title="${escape(credential.credential_id)}">${escape(credential.credential_id.slice(0,27))}…</span>`:''}</p>
      ${blocker&&credential.status!=='issued'?`<p>${escape(blocker)}</p>`:''}
      <div class="actions"><button type="button" class="accent" data-university="merge" ${blocker?'disabled':''}>Merge Final into main</button>
        ${state.review.recipe?'<button type="button" data-university="reuse">Load Recipe</button>':''}
        <button type="button" data-university="export">Save Lab Record</button></div>`;
  }

  function paint() {
    const focused=root.contains(document.activeElement)?document.activeElement.dataset.university:undefined;
    root.innerHTML=`<header class="university-heading"><h2>Lightek University</h2><button type="button" data-university="close">Back to Studio</button></header>
      <p role="status" class="university-status ${failed?'failure':''}">${escape(busy?'Working…':message)}</p>`;
    if(!catalog){
      if(!busy)root.insertAdjacentHTML('beforeend','<button type="button" data-university="retry">Retry</button>');
      return;
    }
    root.insertAdjacentHTML('beforeend',`<details class="university-bridge" ${bridgeAttempt?'open':''}>
      <summary>LAB-BRG-302-01 · Headless Blender Bridge</summary>
      <p>Grade an acceptance.json file from the Intel Mac verification harness.</p>
      <label>Candidate <select data-university="bridge-candidate" ${busy?'disabled':''}>
        ${option('creator','My University record',bridgeCandidate)}
        ${option('engine_li_001','Lightek Intelligence',bridgeCandidate)}</select></label>
      <label>Acceptance report <input type="file" accept=".json,application/json" data-university="bridge-file" ${busy?'disabled':''}></label>
      ${bridgeAttempt?`<p>Mastery ${bridgeAttempt.mastery.score}/100 · ${bridgeAttempt.lab.passed?'Passed':'Needs practice'} · Credential pending</p>
        <ul>${bridgeAttempt.lab.checks.map(check=>`<li>${escape(check.name)} · ${check.passed?'Met':'Missing or failed'}</li>`).join('')}</ul>
        ${bridgeAttempt.branches.length?`<ul>${bridgeAttempt.branches.map(branch=>`<li><code>${escape(branch.branch_name)}</code> · ${escape(branch.focus)}</li>`).join('')}</ul>`:''}
        <button type="button" data-university="bridge-export">Save Bridge Lab Record</button>`:''}
    </details>`);
    const lab=currentLesson(), grade=lab.evaluation.rubric, draft=recipe(), {values,problem}=measurements();
    const blocked=state?.requires.length||!state||(state.optional&&!draftBranch);
    root.insertAdjacentHTML('beforeend',`<fieldset class="university-body" ${busy?'disabled':''}>
      <aside class="university-nav"><label>Course <select data-university="course">${tracks.map(track=>
        option(track.course_id,courseTitles[track.course_id],course)).join('')}</select></label>
        <label>Lab <select data-university="lesson">${currentTrack().assessments.map(item=>
          option(item.assessment,item.title,lessonId)).join('')}</select></label>
        <p>Main mastery ${state?.main_score??'—'}</p>
        <p>Minimum ${grade.mastery} mastery · ${grade.accuracy}% accuracy · ${grade.reliability}% reliability · ${grade.operation_budget} operation budget</p>
        ${state?.requires.length?`<p>Required first<br>${state.requires.map(escape).join('<br>')}</p>`:''}
        ${state?.optional&&!draftBranch?'<p>Open a could branch for this optional lab.</p>':''}
        ${state?.branches.length?`<label>Learning branch <select data-university="branch">
          ${!state.optional?option('','Core lab',draftBranch):''}${state.branches.map(branch=>option(branch.name,branch.name,draftBranch)).join('')}
        </select></label>`:''}
        ${state&&(state.requires.length||state.optional||state.review?.record.lab.passed===false)?
          '<button type="button" data-university="enroll">Open Learning Branch</button>':''}
      </aside>
      <article class="university-lab"><h3>${escape(lab.title)}</h3><p>${escape(lab.recipe_check)}</p>
        <details><summary>Studio exercise</summary><ol>${lab.studio_practice.map(item=>`<li>${escape(item)}</li>`).join('')}</ol></details>
        <div class="actions university-capture"><button type="button" data-university="capture">Capture Shot</button>
        <label>Attempt preset <select data-university="preset">${option('draft','Draft Practice',options.preset)}${option('final','Final Assessment',options.preset)}</select></label></div>
        ${shot?`<p>${escape(shot.label)} · Playhead frame ${shot.frame} · Picture frames ${shot.clip.start}–${shot.clip.start+shot.clip.length-1}</p>`:''}
        ${shot?.preview?`<div class="university-preview"></div><p>Click the frame to sample the selected channel input (red).</p>
          <div class="actions"><button type="button" data-university="foreground" aria-pressed="${sampleRole==='foreground'}">Sample Foreground</button>
          <button type="button" data-university="background" aria-pressed="${sampleRole==='background'}">Sample Background</button></div>`:''}
        <div class="university-settings">${settings[course].map(([key,label,min,max])=>numberField(key,label,options[key],min,max)).join('')}</div>
        ${problem?`<p>${escape(problem)}</p>`:`<dl class="university-inputs">${values.map((value,index)=>
          `<div><dt>r${index} · ${escape(inputLabels[course][index])}</dt><dd>${value}</dd></div>`).join('')}</dl>`}
        <h4>Recipe</h4><p>Use an earlier register such as r0, or a whole number. Each operation adds a register.</p>
        <div class="university-steps">${draft.steps.map((step,index)=>`<div class="university-step">
          <code>r${lab.evaluation.inputs.length+index}</code><select aria-label="Operation ${index+1}" data-step="${index}" data-part="op">
            ${operations.map(([key,label])=>option(key,label,step.op)).join('')}</select>
          <input aria-label="Step ${index+1} left operand" data-step="${index}" data-part="a" value="${escape(step.a)}">
          <input aria-label="Step ${index+1} right operand" data-step="${index}" data-part="b" value="${escape(step.b)}"></div>`).join('')}</div>
        <div class="actions"><button type="button" data-university="add" ${draft.steps.length===64?'disabled':''}>Add Operation</button>
          <button type="button" data-university="remove" ${draft.steps.length?'':'disabled'}>Remove Last Operation</button></div>
        <div class="university-outputs">${lab.evaluation.outputs.map((name,index)=>
          `<label>${escape(pretty(name))}<input data-output="${index}" value="${escape(draft.outputs[index])}" placeholder="r0"></label>`).join('')}</div>
        <button type="button" class="accent" data-university="run" ${blocked||problem?'disabled':''}>Run ${options.preset==='draft'?'Draft':'Final'} Lab</button>
      </article>
      <aside class="university-review" aria-label="Mastery and credentials"><h3>Mastery &amp; Credentials</h3>${paintReview()}</aside>
    </fieldset>`);
    if(shot?.preview)root.querySelector('.university-preview')?.append(shot.preview);
    if(focused)root.querySelector(`[data-university="${focused}"]:not([disabled])`)?.focus({preventScroll:true});
  }

  function close(){
    root.hidden=true;
    focusReturn?.focus();
  }
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();close();}
  });
  root.addEventListener('input',event=>{
    const {step,part,output}=event.target.dataset;
    if(step!==undefined)recipe().steps[step][part]=event.target.value;
    if(output!==undefined)recipe().outputs[output]=event.target.value;
  });
  root.addEventListener('change',event=>{
    const target=event.target, action=target.dataset.university;
    if(action==='bridge-candidate'){bridgeCandidate=target.value;return;}
    if(action==='bridge-file'){
      const file=target.files[0];
      if(file)perform(async()=>{
        if(file.size>512000)throw new Error('Choose a small acceptance.json report.');
        const artifact=JSON.parse(await file.text());
        const result=await request('bridge-grade',{telemetry:artifact.telemetry,candidate:bridgeCandidate});
        bridgeAttempt=result.record;
        announce('Bridge calibration recorded.');
      });
      return;
    }
    if(action==='course'||action==='lesson'){
      perform(async()=>{
        if(action==='course'){course=target.value;shot=null;options.ready=0;}
        lessonId=action==='lesson'?target.value:currentTrack().assessments[0].assessment;
        state=null;draftBranch='';await loadLesson();
      });
    }else if(action==='history')perform(()=>loadLesson(target.value));
    else if(action==='branch'){draftBranch=target.value;paint();}
    else if(action==='preset'){options.preset=target.value;paint();}
    else if(target.dataset.setting){
      const value=target.valueAsNumber;
      if(Number.isInteger(value)&&value>=Number(target.min)&&value<=Number(target.max))options[target.dataset.setting]=value;
      else announce(`Enter a whole number from ${target.min} through ${target.max}.`,true);
      paint();
    }
  });
  root.addEventListener('click',event=>{
    const action=event.target.closest('button')?.dataset.university;
    if(action==='close'){close();return;}
    if(busy)return;
    if(event.target===shot?.preview){
      const {width,height,left,top}=shot.preview.getBoundingClientRect();
      options[sampleRole]={x:Math.min(shot.preview.width-1,Math.max(0,Math.floor((event.clientX-left)/width*shot.preview.width))),
        y:Math.min(shot.preview.height-1,Math.max(0,Math.floor((event.clientY-top)/height*shot.preview.height)))};
      paint();return;
    }
    if(action==='bridge-export')perform(async()=>{
      await download(new Blob([JSON.stringify(bridgeAttempt,null,2)+'\n'],{type:'application/json'}),'LAB-BRG-302-01-record.json');
    });
    if(action==='retry')perform(initialize);
    if(action==='add'){recipe().steps.push({op:'add',a:'',b:''});paint();}
    if(action==='remove'){recipe().steps.pop();paint();}
    if(action==='foreground'||action==='background'){sampleRole=action;paint();}
    if(action==='capture')perform(async()=>{
      shot=null;
      shot=await capture(course==='graphics');
      options.ready=0;
      if(shot.preview){
        options.foreground={x:Math.floor(shot.preview.width/2),y:Math.floor(shot.preview.height/2)};
        options.background={x:0,y:0};
      }
    });
    if(action==='enroll')perform(async()=>{
      const result=await request('enroll',{assessment:lessonId});
      if(result.target!==lessonId){
        const next=tracks.find(track=>track.assessments.some(item=>item.assessment===result.target));
        if(next){course=next.course_id;lessonId=result.target;shot=null;options.ready=0;}
      }
      draftBranch=result.branch??'';await loadLesson();
      announce(result.branch?`Opened ${result.branch}`:'This core lab can run on main for review.');
    });
    if(action==='reuse'){
      const submitted=state.review.recipe, toText=value=>typeof value==='number'?String(value):'r'+value.ref;
      recipes.set(lessonId,{steps:submitted.steps.map(({op,a,b})=>({op,a:toText(a),b:toText(b)})),
        outputs:submitted.outputs.map(toText)});
      announce('Recipe loaded into this lab.');paint();
    }
    if(action==='run')perform(async()=>{
      const {values,problem}=measurements();
      if(problem)throw new Error(problem);
      const draft=recipe();
      const built={steps:draft.steps.map(({op,a,b})=>({op,a:operand(a),b:operand(b)})),outputs:draft.outputs.map(operand)};
      const result=await request('submit',{assessment:lessonId,recipe:built,branch:draftBranch||null,preset:options.preset,shot_case:values});
      await loadLesson(result.receipt);
      announce(result.merged?'Final merged into main by your University policy.':'Attempt recorded.');
    });
    if(action==='merge')perform(async()=>{
      const receipt=state.review.record.credential_ledger.entry_id;
      await request('merge',{receipt});await loadLesson(receipt);
      announce('Final merged into main. Credential issued.');
    });
    if(action==='export')perform(async()=>{
      const record=await request('export-record',{receipt:state.review.record.credential_ledger.entry_id});
      await download(new Blob([JSON.stringify(record,null,2)+'\n'],{type:'application/json'}),lessonId.replace('/','-')+'-lab-record.json');
    });
  });
  return {open(){
    if(root.hidden){
      focusReturn=document.activeElement;root.hidden=false;
      paint();root.querySelector('[data-university="close"]').focus();
    }
    if(!catalog)perform(initialize);
    else perform(()=>loadLesson(state?.review?.record.credential_ledger.entry_id??null));
  }};
}
