import {cloudCommand} from './lightek-cloud.mjs';

const steps=[
  {id:'venture',title:'Sign Up & Lock the Venture Bible',action:'Lock Venture',summary:'Lock the show and character identities in Studio. Connect your Lightek website now or when you’re ready to publish.',
    deliverables:['Local draft or verified Lightek account','Locked Series and Character Bibles','Saved Studio venture project'],
    fix:'Review the connected account and unlock, correct, then relock any incomplete Bible entries.',upgrade:'Develop an alternative audience or positioning brief.'},
  {id:'render',title:'Build the Shot, Timing & Render Pass',action:'Export Render Pass',summary:'Build on the Picture timeline, then save the timed MP4 render from this project.',
    deliverables:['Picture cut and timing','Saved Studio MP4','Render frame count and fingerprint'],
    fix:'Review the timeline for empty shots or timing problems, then render the corrected cut.',upgrade:'Plan alternate coverage or a short trailer.'},
  {id:'drop',title:'Package & Route the Show Drop',action:'Package Show Drop',summary:'Save the show package and publish it alongside the rendered cut on your Lightek channel.',
    deliverables:['Studio .ltkshow package','Public MP4 post','Public show package post'],
    fix:'Check each post’s visibility and attachment against the files saved by Studio.',upgrade:'Plan an alternate community or campaign route.'},
  {id:'operations',title:'Wire Creator Cards, Susu & Accounting',action:'Verify Business Setup',summary:'Complete the creator profile, join or set up Susu, and create an accounting book with the venture’s exact name in Lightek.',
    deliverables:['Creator Card profile','Susu membership or organizer link','Accessible business accounting book','Separate subscription, hosting, card-load and Susu status'],
    fix:'Open the workspace for the missing service and verify its access or setup.',upgrade:'Plan an optional reporting or bookkeeping improvement.'},
  {id:'launch',title:'Verify Infrastructure & Go Live',action:'Verify & Go Live',summary:'Publish your site and an offering from Lightek Hosting and Commerce. Studio checks the live host, the published drop, and your recovery checkpoint.',
    deliverables:['Published storefront offering','Healthy Lightek-hosted site','Verified launch checkpoint and rollback snapshot'],
    fix:'Resolve failed hosting or publication checks before graduating.',upgrade:'Record an optional post-launch improvement.'}
];
const names={cut:'Public MP4 post',bundle:'Public show package post',creator_card:'Creator Card profile',
  susu:'Susu membership or organizer link',accounting:'Business accounting book',storefront:'Published offering',
  infrastructure:'Published Lightek-hosted homepage',health:'Public site health check'};
const moneyStatus={
  creator_subscription:['Creator subscription',{offer_enabled:'Support offer enabled',offer_not_enabled:'No support offer enabled',unavailable:'Creator support unavailable'}],
  infrastructure_fee:['Infrastructure fee',{personal:'Verified Personal entitlement',business:'Verified Business entitlement',no_verified_plan:'No verified paid plan for this site'}],
  monthly_card_balance_load:['Monthly card balance load',{unavailable:'Unavailable on this network connection'}],
  susu_ledger:['Susu ledger',{no_settled_contribution:'No settled contribution recorded',settled_contribution_on_record:'Settled contribution recorded'}]
};

function readMoneyReceipt(result){
  if(result.rules_version!==2)throw new Error('This site needs the Lightek readiness rules update.');
  const rules=result.money_rules;
  if(!rules||Object.keys(rules).length!==Object.keys(moneyStatus).length||
     Object.entries(moneyStatus).some(([key,[,statuses]])=>!Object.prototype.hasOwnProperty.call(statuses,rules[key])))
    throw new Error('The site did not return a valid business readiness receipt.');
  return {rules_version:2,money_rules:rules};
}

const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const button=(key,label,props='')=>`<button type="button" data-venture="${key}" ${props}>${label}</button>`;

export function mountIncubator(root,{request,go,bible,saveProject,render,download,cloud=cloudCommand}){
  let state, selected=0, busy=false, notice='', error=false, trigger, bundle, advanced=false, failedChecks=[];
  let title='', positionPrimed=false;
  const present=(text,bad=false)=>{notice=text;error=bad;};
  const first=()=>state?Math.min(state.done.length,steps.length-1):0;
  const active=()=>steps[selected];
  const account=()=>state.done[0];
  const local=()=>account()?.mode==='local-mac';
  const ready=()=>state.done.length===steps.length;
  const valueFrom=name=>root.querySelector('[data-input="'+name+'"]')?.value.trim()??'';
  const checkpoint=(stage,evidence)=>request('complete',{main:state.main,stage,evidence});
  const link=(module,label)=>button('cloud',label,`data-module="${module}" class="ui-secondary"`);
  const editor=(destination,label)=>button('editor',label,`data-module="${destination}" class="ui-secondary"`);

  function visibilityChecks(checks){
    const missing=Object.entries(checks).filter(([,ok])=>ok!==true).map(([id])=>names[id]??id);
    failedChecks=missing;
    if(missing.length)throw new Error('Still needed · '+missing.join(' · '));
  }

  async function verify(phase,payload={},operation='ventureReadiness'){
    return cloud(operation,{phase,account:account().account,site:account().site,origin:account().origin,ventureTitle:account().title,...payload});
  }

  function dropFields(){
    const drop=state.done[2];
    return {cut_post:drop?.cut_post,bundle_post:drop?.bundle_post,
      cut_checksum:state.done[1].checksum,bundle_checksum:drop?.bundle_checksum??bundle?.checksum};
  }

  async function launch(checkpointRun,openSite=false){
    const result=await verify('launch',dropFields(),openSite?'ventureOpenSite':'ventureReadiness');
    visibilityChecks(result.checks);
    const receipt=readMoneyReceipt(result);
    if(checkpointRun){
      if(!state.history.some(item=>item.stages===3))throw new Error('The business setup snapshot must be recoverable.');
      state=await checkpoint('launch',{host:result.host,checks:{...result.checks,rollback:true},...receipt});
    }
    present('Verified live on Lightek.');
  }

  async function networkIdentity(){
    const identity=await cloud('ventureVerifyAccount');
    return {account:identity.account,site:identity.siteId,origin:identity.originDigest};
  }

  async function lockVenture(localOnly){
    if(!title)throw new Error('Enter a public venture name.');
    const pack=await bible();
    const identity=localOnly?{mode:'local-mac'}:await networkIdentity();
    if(!await saveProject()){present('Save the venture project to continue.');return;}
    state=await checkpoint('venture',{title,bible:pack.sha256,...identity});
    selected=first();
    present(localOnly?'Local venture saved. Build and export the cut in Studio.':'Checkpoint saved.');
  }

  async function advance(){
    const step=active();
    if(step.id==='venture'){
      await lockVenture(false);
      return;
    }else if(step.id==='render'){
      const pack=await bible();
      if(pack.sha256!==account().bible)throw new Error('Open the locked venture Bible before rendering.');
      let recorded=false;
      await render(async frames=>{
        const receipt=await cloud('fileProof',{recent:'mp4'});
        state=await checkpoint('render',{bible:pack.sha256,...receipt,frames});
        recorded=true;
      });
      if(!recorded){present('Save the MP4 to record this stage.');return;}
    }else if(step.id==='drop'){
      if(local()){
        state=await request('connect',{main:state.main,identity:await networkIdentity()});
        present('Connected to Lightek. Your saved render checkpoint is ready for the show drop.');
        return;
      }
      if(!bundle){
        const pack=await bible();
        if(pack.sha256!==account().bible)throw new Error('Open the locked venture Bible before packaging.');
        if(!await download(pack.file,pack.name)){present('Save the show package to continue.');return;}
        const result=await cloud('fileProof',{recent:'ltkshow'});
        if(result.sha256!==pack.sha256)throw new Error('The saved show package changed. Package it again.');
        bundle=result;
        present('Show package saved. Publish both exports, then verify the routed drop.');
        return;
      }
      const fields=dropFields();
      const {checks,posts}=await verify('drop',fields);
      visibilityChecks(checks);
      state=await checkpoint('drop',{cut_post:posts.cut,bundle_post:posts.bundle,bundle_checksum:bundle.checksum,checks});
    }else if(step.id==='operations'){
      const result=await verify('operations');
      visibilityChecks(result.checks);
      state=await checkpoint('operations',{checks:result.checks,...readMoneyReceipt(result)});
    }else {
      await launch(true);
      return;
    }
    selected=first();
    present('Checkpoint saved.');
  }

  function form(){
    if(!state||selected!==state.done.length)return '';
    if(selected===0)return `<label>Venture name<input maxlength="80" data-input="title" value="${escape(title)}"></label>`;
    return '';
  }

  function destinations(){
    if(selected===0)return link('signUp','Sign Up')+link('signIn','Sign In')+link('hosting','Set Up a Lightek Site')+
      editor('cloud-workspaces','Connect Site')+editor('bible','Open Series & Character Bible');
    if(selected===1)return editor('storyboard','Open Storyboard')+editor('camera','Open Timeline');
    if(selected===2&&local())return link('signIn','Sign In')+link('hosting','Set Up a Lightek Site')+editor('cloud-workspaces','Connect Site Settings');
    if(selected===2&&bundle)return button('publish','Publish Cut','data-ext="mp4"')+
      button('publish','Publish Show Package','data-ext="ltkshow"')+link('channels','Open Channel');
    if(selected===3)return link('channels','Creator Profile & Support')+link('membership','Infrastructure Membership')+link('susu','Susu')+link('accounting','Books & Accounting');
    if(selected===4)return link('hosting','Lightek Hosting')+link('pages','Publish Homepage')+link('commerce','Manage Offerings');
    return '';
  }

  function renderStage(){
    const step=active(), done=state.done[selected], stageActive=selected===state.done.length;
    const primary=selected===2?(local()?'Connect to Lightek':bundle?'Verify Routed Drop':step.action):step.action;
    const statuses=done?.money_rules;
    return `<main class="ui-stage">
      <p class="ui-overline">Stage ${selected+1} of ${steps.length}</p>
      <h2>${step.title}</h2><p class="ui-summary">${step.summary}</p>
      ${form()}
      <div class="ui-primary-row">
        ${stageActive?button('advance',primary,'class="ui-primary"'):''}
        ${ready()&&selected===4?button('recheck','Recheck Live Status','class="ui-primary"'):''}
        ${done?'<strong class="ui-status-good">Checkpoint recorded</strong>':''}</div>
      <div class="ui-links">${stageActive&&selected===0?button('local','Start in Local Studio'):''}${destinations()}</div>
      ${stageActive&&selected===2&&local()?'<p class="ui-saved">Local render saved. Connect your Lightek website to publish and verify the drop.</p>':''}
      ${selected===3?'<p class="ui-saved">Creator support, hosting charges, card funding and Susu contributions are separate. Use the Lightek service for any payment.</p>':''}
      ${statuses?`<dl class="ui-money-status">${Object.entries(moneyStatus).map(([key,[label,values]])=>
        `<dt>${label}</dt><dd>${values[statuses[key]]}</dd>`).join('')}</dl>`:''}
      ${done&&selected===1?`<p class="ui-saved">${done.frames} frames · Studio MP4 recorded</p>`:''}
      ${done&&selected===2?`<p class="ui-saved">Cut post ${escape(done.cut_post)} · Show package post ${escape(done.bundle_post)}</p>`:''}
      ${ready()&&selected===4?`<div class="ui-live">${button('open-site','Open '+escape(state.done[4].host))}</div>`:''}
    </main>`;
  }

  function review(){
    const step=active(), done=Boolean(state.done[selected]), current=selected===state.done.length||
      (ready()&&selected===steps.length-1);
    const branches=state.branches.filter(row=>row.stage===step.id);
    const snapshot=[...state.history].reverse().find(item=>item.stages===selected&&item.stages<state.done.length);
    const fixes=current?`<div class="ui-links">${button('should','Open Required Fix')}${button('could','Explore Improvement')}</div>`:'';
    return `<aside class="ui-review">
      <section><h3>Stage Deliverables</h3><ul>${step.deliverables.map(item=>
        `<li><span class="${done?'ui-mark-done':''}" aria-hidden="true">${done?'✓':'○'}</span>${item}</li>`).join('')}</ul></section>
      <section><h3>Review &amp; Recovery</h3>
        ${failedChecks.length?`<ul class="ui-missing">${failedChecks.map(item=>`<li>${escape(item)}</li>`).join('')}</ul>`:''}
        ${fixes}
        ${branches.length?`<ul>${branches.map(branch=>`<li><div><code>${escape(branch.name)}</code>
          <span class="ui-branch-state">${escape(branch.status)}</span><p>${branch.name.startsWith('should/')?step.fix:step.upgrade}</p>
          ${branch.name.startsWith('could/')&&branch.status==='open'?button('resolve','Close Improvement',`data-branch="${escape(branch.name)}"`):''}</div></li>`).join('')}</ul>`:''}
        ${snapshot?button('restore','Restore Stage Snapshot',`data-snapshot="${snapshot.commit}"`):''}
        ${(!current&&!snapshot&&!branches.length)?'<p>Complete the previous stage to begin.</p>':''}
      </section>
      <details data-venture-details ${advanced?'open':''}><summary>Advanced studio tools</summary>
        <p>Use Conservatory labs and the Intelligence benchmark workspace.</p>
        ${editor('labs','Open Conservatory')}
        <p class="ui-digest">Venture snapshot <code>${escape(state.main.slice(0,12))}</code></p>
      </details>
    </aside>`;
  }

  function saveInputs(){
    if(root.querySelector('[data-input="title"]'))title=valueFrom('title');

  }

  function paint(){
    const focused=root.contains(document.activeElement)?document.activeElement.dataset.venture:null;
    root.innerHTML=`<header class="ui-header"><div><p>Lightek University</p><h1>Venture Incubator</h1></div>
      ${state?.done.length?`<div class="ui-header-venture"><strong>${escape(account().title)}</strong>
        <span>${ready()?(failedChecks.length?'Graduated · Live status needs attention':'Graduated · Last verified live'):state.done.length+' of 5 checkpoints'}</span></div>`:''}
      ${button('close','Back to Studio')}</header>
      <p role="status" class="ui-notice ${error?'ui-error':''}">${escape(busy?'Working…':notice)}</p>`;
    if(!state){
      if(!busy)root.insertAdjacentHTML('beforeend',button('retry','Reload Venture'));
      return;
    }
    root.insertAdjacentHTML('beforeend',`<fieldset class="ui-layout" ${busy?'disabled':''}>
      <nav aria-label="Venture stages" class="ui-stages"><h2>Launch Path</h2>
        ${steps.map((step,index)=>button('step',`<span class="ui-stage-number">${index<state.done.length?'✓':index+1}</span>
        <span>${step.title}<small>${index<state.done.length?'Recorded':index===first()?'Current stage':'Locked'}</small></span>`,
        `data-index="${index}" aria-pressed="${selected===index}" ${index>first()?'disabled':''}`)).join('')}
      </nav>${renderStage()}${review()}</fieldset>`);
    if(focused&&!busy&&!root.hidden)root.querySelector(`[data-venture="${focused}"]:enabled`)?.focus({preventScroll:true});
  }

  async function run(work){
    if(busy)return;
    saveInputs();busy=true;present('');failedChecks=[];paint();
    try{await work();}catch(failure){present(failure.message,true);}
    finally{busy=false;paint();}
  }

  function close(){
    if(!root.hidden){root.hidden=true;trigger?.focus();}
  }

  root.addEventListener('toggle',event=>{
    if(event.target.matches('[data-venture-details]')&&root.contains(event.target))advanced=event.target.open;
  },true);
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key!=='Tab')return;
    const items=[...root.querySelectorAll('button,input,a[href],summary')].filter(node=>!node.matches(':disabled')&&node.getClientRects().length);
    const index=items.indexOf(document.activeElement);
    if(items.length&&(event.shiftKey&&index<=0||!event.shiftKey&&index===items.length-1)){
      event.preventDefault();items[event.shiftKey?items.length-1:0].focus();
    }
  });

  root.addEventListener('click',event=>{
    const node=event.target.closest('button[data-venture]');
    if(!node)return;
    const key=node.dataset.venture;
    if(key==='close'){close();return;}
    if(busy)return;
    if(key==='retry')run(load);
    if(key==='advance')run(advance);
    if(key==='local')run(()=>lockVenture(true));
    if(key==='recheck')run(()=>launch(false));
    if(key==='open-site')run(()=>launch(false,true));
    if(key==='step'){
      saveInputs();selected=Number(node.dataset.index);present('');failedChecks=[];paint();
    }
    if(key==='cloud')run(()=>cloud('open',{module:node.dataset.module}));
    if(key==='editor'){
      saveInputs();close();go(node.dataset.module);
    }
    if(key==='publish'){
      close();go('cloud-workspaces',{ext:node.dataset.ext,title:account().title+
        (node.dataset.ext==='mp4'?' · Premiere':' · Show Package')});
    }
    if(key==='should'||key==='could')run(async()=>{
      state=await request('branch',{main:state.main,lane:key});
      present(key==='should'?'Required fix opened.':'Optional improvement opened.');
    });
    if(key==='resolve')run(async()=>{
      state=await request('resolve',{main:state.main,name:node.dataset.branch});
      present('Optional improvement closed.');
    });
    if(key==='restore'&&confirm('Restore this local venture snapshot? Live posts and service settings stay in place.')){
      run(async()=>{
        state=await request('restore',{main:state.main,snapshot:node.dataset.snapshot});
        selected=first();bundle=null;present('Venture checkpoint restored.');
      });
    }
  });

  async function load(){
    state=await request('status');
    if(!positionPrimed||selected>first())selected=first();
    positionPrimed=true;
  }

  return {open(){
    trigger=document.activeElement;
    root.hidden=false;paint();root.querySelector('[data-venture="close"]')?.focus();
    return run(load);
  }};
}
