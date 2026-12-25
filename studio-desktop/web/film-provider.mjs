import {requestStudio} from './local-api.mjs';

// Existing authenticated LOM endpoint; no alternate service or rendered mock data.
const container=document.getElementById('film-provider');
if(container) {
  const find=id=>container.querySelector('#'+id);
  const report=find('film-provider-status'), rows=find('film-provider-engines');
  const form=find('film-provider-form'), controls=[...container.querySelectorAll('button')];
  let busy=false, caps, managed=false;
  async function send(request) {
    caps=caps||await fetch('/api/status').then(r=>r.json());
    return (await requestStudio('lom',JSON.stringify(request),caps)).json();
  }
  const say=(value,bad=false)=>{
    report.textContent=value;
    report.classList.toggle('failure',bad);
  };
  function renderEngines(engines,verified=false) {
    rows.replaceChildren();
    if(!engines)return;
    for(const [name,r] of Object.entries(engines)) {
      const row=document.createElement('li');
      const title=document.createElement('strong');
      title.textContent=name;
      const detail=document.createElement('span');
      detail.textContent=r.verified===true?'Verified':r.verified===false?
        'Failed: '+(r.reason||r.status||'probe failed'):
        (r.status||'Unknown')+' · not verified';
      if(verified&&r.verified!==true)detail.classList.add('failure');
      row.append(title,detail);
      rows.append(row);
    }
  }
  function renderSelection(result) {
    const vm=result.configured;
    managed=!!result.managed;
    find('film-provider-type').textContent=vm?'Cloud OS · local UTM':'Local Studio';
    const inputs=[...form.querySelectorAll('input')];
    for(const input of inputs)input.disabled=!!result.managed;
    find('film-provider-save').disabled=!!result.managed;
    find('film-provider-local').disabled=!!result.managed;
    if(vm) {
      find('film-provider-port').value=result.port;
      find('film-provider-revision').value=result.sourceRevision;
      find('film-provider-auto-repair').checked=!!result.autoRepair;
    }
    say(vm?'VM configured. Run verification to establish engine readiness.':'Local runtime selected.');
    if(result.executionTarget) {
      say('Connected to '+result.executionTarget.system+' '+result.executionTarget.architecture+
          ' · '+result.executionTarget.sourceRevision.slice(0,12)+'. Inventory is not a verification.');
      renderEngines(result.engines);
    }
  }
  async function operation(message,fn) {
    if(busy)return;
    busy=true;
    const previous=controls.map(b=>b.disabled);
    controls.forEach(b=>b.disabled=true);
    rows.replaceChildren();
    say(message);
    try{await fn();}
    catch(error){say(error.message||String(error),true);}
    finally {
      busy=false;
      controls.forEach((b,i)=>b.disabled=previous[i]);
      find("film-provider-save").disabled=managed;
      find("film-provider-local").disabled=managed;
    }
  }
  async function refresh() {
    await operation('Reading selected film provider…',async()=>{
      renderSelection(await send({action:'filmVmStatus'}));
    });
  }
  let opened=false;
  container.addEventListener('toggle',()=>{
    if(container.open&&!opened){opened=true;refresh();}
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!form.reportValidity())return;
    const config={
      port:Number(find('film-provider-port').value),
      identityFile:find('film-provider-key').value.trim(),
      knownHostsFile:find('film-provider-hosts').value.trim(),
      sourceRevision:find('film-provider-revision').value.trim(),
      autoRepair:find('film-provider-auto-repair').checked
    };
    operation('Testing SSH identity and native guest inventory…',async()=>{
      renderSelection(await send({action:'filmVmConfigure',config}));
      find('film-provider-key').value='';
      find('film-provider-hosts').value='';
    });
  });
  find('film-provider-local').addEventListener('click',()=>{
    if(!confirm('Switch all new film jobs back to the local Mac runtime?'))return;
    operation('Selecting local runtime…',async()=>renderSelection(await send({action:'filmVmConfigure',config:null})));
  });
  find('film-provider-test').addEventListener('click',()=>operation('Reading actual engine inventory…',async()=>{
    const result=await send({action:'filmInventory'});
    renderEngines(result.engines);
    say((result.executionTarget?'Cloud OS · '+result.executionTarget.sourceRevision.slice(0,12):'Local runtime')+
        ' · Inventory received; independent probes not yet run.');
  }));
  find('film-provider-verify').addEventListener('click',()=>operation('Executing 14 independent native probes. This may take several minutes…',async()=>{
    const result=await send({action:'filmInventory',verify:true});
    const engines=result.engines||{};
    const passed=Object.values(engines).filter(r=>r.verified===true).length;
    renderEngines(engines,true);
    say((result.executionTarget?'Cloud OS · '+result.executionTarget.sourceRevision.slice(0,12):'Local runtime')+
      ' · '+passed+'/'+Object.keys(engines).length+' verified. Evidence saved in LPI.'+(result.guestRepair?' Gatekeeper: '+result.guestRepair.status+(result.guestRepair.detail?' · '+result.guestRepair.detail:'')+'.':''),
      passed!==14||Object.keys(engines).length!==14);
  }));
}
