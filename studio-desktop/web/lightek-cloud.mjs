const groups=[
  ['Social & Communities',[['social','Feed'],['communities','Communities'],['channels','Creator channels']]],
  ['Web & Marketing',[['pages','Page builder'],['sections','Sections & designs'],['marketing','Campaigns']]],
  ['Commerce & Operations',[['commerce','Products & drops'],['business','Business hub']]],
  ['Mail & Messages',[['messages','Messages'],['email','Email']]]
];

function element(tag,text){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  return node;
}

const pendingCloud=new Map();

export function cloudCommand(operation,fields={},environment='production'){
  const native=window.webkit?.messageHandlers?.lightekCloud;
  if(!native)return Promise.reject(new Error('Open the macOS app to use Lightek services.'));
  window.lightekCloudResult=(id,result)=>{
    const action=pendingCloud.get(id);
    if(!action)return;
    pendingCloud.delete(id);
    clearTimeout(action.timeout);
    if(result?.error)action.reject(new Error(result.error));
    else action.resolve(result??{});
  };
  return new Promise((resolve,reject)=>{
    const id=crypto.randomUUID();
    const timeout=setTimeout(()=>{
      pendingCloud.delete(id);
      reject(new Error('Cloud operation is still pending. Refresh the outbox before retrying.'));
    },2400000);
    pendingCloud.set(id,{resolve,reject,timeout});
    try{native.postMessage({request:id,environment,operation,...fields});}
    catch(error){clearTimeout(timeout);pendingCloud.delete(id);reject(error);}
  });
}

export function mountLightekCloud(root,{busy,activeProject,frameFile}){
  const native=window.webkit?.messageHandlers?.lightekCloud;
  let environment='production',origins={},recent=[],account='',requesting=false,visible=false,previousFocus;
  let pageRevision=null;
  const $=id=>root.querySelector('[data-cloud="'+id+'"]');
  const call=(operation,fields={})=>cloudCommand(operation,fields,environment);
  function notice(message){$('status').textContent=message;}
  function button(label,run){
    const node=element('button',label);
    node.type='button';
    node.addEventListener('click',()=>perform(run));
    return node;
  }
  async function perform(run){
    if(requesting)return;
    requesting=true;
    $('controls').disabled=true;
    try{await run();}
    catch(error){notice(error.message);}
    finally{$('controls').disabled=false;requesting=false;}
  }
  async function remote(module){
    if(await busy())throw new Error('Cloud browsing resumes after playback or rendering stops.');
    await call('open',{module});
  }
  function renderOutbox(rows){
    $('jobs').replaceChildren();
    if(!rows.length){$('jobs').append(element('li','The outbox is empty.'));return;}
    for(const job of rows){
      const item=element('li');
      item.append(element('strong',job.label),element('span',job.kind+' · '+job.status));
      if(job.note)item.append(element('small',job.note));
      if(job.status!=='accepted')item.append(button('Remove',async()=>{
        await call('discard',{id:job.id});await refresh();
      }));
      $('jobs').append(item);
    }
  }
  async function refresh(){
    if(!origins[environment]){account='';renderOutbox([]);return;}
    const state=await call('outbox');
    account=state.account;
    renderOutbox(state.jobs);
    notice(account?'Account '+account+' · '+(origins[environment]||''):'Sign in to this environment, then verify your account.');
  }
  async function sync(){
    if(await busy()){notice('Actions stay queued while playback or rendering is active.');return;}
    const state=await call('sync');
    renderOutbox(state.jobs);
    notice(state.jobs.some(job=>job.status==='accepted'||job.status==='queued')?
      'Some actions are pending. Sync now to check receipts.':'Outbox checked.');
  }
  function editFields(){
    const kind=$('kind').value;
    $('title-field').hidden=kind==='message'||kind==='comment';
    $('target-label').textContent=kind==='message'?'Conversation ID':kind==='comment'?'Post ID':kind==='page'?'Page ID':'Community slug (optional)';
    $('body-field').hidden=kind==='page';
    $('page-tools').hidden=kind!=='page';
    $('media-tools').hidden=kind!=='media';
    $('media-source').replaceChildren(new Option('Choose saved export or image',''));
    for(const ext of recent)$('media-source').add(new Option('Latest saved .'+ext,ext));
    if(kind==='media'&&!$('title').value)$('title').value=activeProject();
  }
  root.innerHTML=`<section class="lightek-cloud" role="dialog" aria-modal="true" aria-labelledby="cloud-heading">
    <header><h2 id="cloud-heading">Cloud Workspaces</h2><button type="button" data-cloud="close">Close</button></header>
    <p data-cloud="status" role="status"></p>
    <fieldset data-cloud="controls">
      <div class="cloud-connection"><label>Environment<select aria-label="Environment" data-cloud="environment"><option>production</option><option>staging</option><option>local</option></select></label>
      <label>Endpoint origin<input type="url" data-cloud="origin" placeholder="https://"></label><div data-cloud="session"></div></div>
      <div class="cloud-modules" data-cloud="modules"></div>
      <details data-cloud="queue"><summary>Queue an action</summary>
        <label>Action<select aria-label="Action" data-cloud="kind"><option value="post">Community or creator post</option><option value="comment">Reply to a post</option>
        <option value="message">Reply to a conversation</option><option value="media">Publish a Studio export</option><option value="page">Edit a page title</option></select></label>
        <label><span data-cloud="target-label"></span><input data-cloud="target" maxlength="160"></label>
        <label data-cloud="title-field">Title<input data-cloud="title" maxlength="160"></label>
        <label data-cloud="body-field">Text<textarea data-cloud="body" rows="3" maxlength="5000"></textarea></label>
        <div data-cloud="page-tools"></div>
        <div data-cloud="media-tools"><label>Media<select aria-label="Media" data-cloud="media-source"></select></label><div data-cloud="frame-tool"></div></div>
        <div data-cloud="enqueue"></div>
      </details>
      <details open><summary>Outbox</summary><div data-cloud="sync"></div><ul data-cloud="jobs"></ul></details>
    </fieldset>
  </section>`;
  for(const [title,modules] of groups){
    const card=element('section');
    card.dataset.commerce=String(modules.some(([key])=>key==='business'));
    card.append(element('h3',title));
    for(const [key,label] of modules)card.append(button(label,()=>remote(key)));
    $('modules').append(card);
  }
  $('session').append(button('Save endpoint',async()=>{
    const updated=await call('configure',{origin:$('origin').value});
    origins[environment]=updated.origin;pageRevision=null;await refresh();
  }),button('Sign in',()=>remote('signIn')),button('Verify account',async()=>{
    if(await busy())throw new Error('Verify your account after playback or rendering stops.');
    await call('verify');await refresh();
  }));
  $('sync').append(button('Sync now',sync),button('Refresh outbox',refresh));
  $('page-tools').append(button('Load page title',async()=>{
    if(await busy())throw new Error('Open the page after playback or rendering stops.');
    const page=await call('page',{target:$('target').value});
    $('title').value=page.title;
    pageRevision={target:$('target').value.trim(),revision:page.revision};
    notice('Page loaded. Queue a title change when ready.');
  }));
  $('frame-tool').append(button('Save current frame for publishing',async()=>{
    if(await busy())throw new Error('Save a frame after playback or rendering stops.');
    if(await frameFile()){
      const state=await call('settings');recent=state.recent;editFields();$('media-source').value='png';
    }
  }));
  $('enqueue').append(button('Queue action',async()=>{
    const kind=$('kind').value,target=$('target').value.trim(),title=$('title').value,body=$('body').value;
    const revision=pageRevision?.target===target?pageRevision.revision:null;
    const source=$('media-source').value;
    await call('enqueue',{kind,target,title,body,revision,...(kind==='media'&&source?{recent:source}:{})});
    $('title').value='';$('body').value='';
    await refresh();
    notice('Action saved to the outbox.');
    if(navigator.onLine){
      try{await sync();}catch(error){notice('Action saved. '+error.message);}
    }
  }));
  $('environment').addEventListener('change',()=>perform(async()=>{
    environment=$('environment').value;pageRevision=null;
    $('origin').value=origins[environment]||'';
    await refresh();
  }));
  $('kind').addEventListener('change',editFields);
  function close(){
    root.hidden=true;visible=false;previousFocus?.focus();
  }
  root.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key==='Tab'){
      const focusable=[...root.querySelectorAll('button, input, select, textarea, summary')]
        .filter(node=>!node.matches(':disabled')&&node.getClientRects().length);
      const at=focusable.indexOf(document.activeElement);
      if(event.shiftKey&&at===0||!event.shiftKey&&at===focusable.length-1){
        event.preventDefault();
        focusable[event.shiftKey?focusable.length-1:0]?.focus();
      }
    }
  });
  $('close').addEventListener('click',close);
  window.addEventListener('online',()=>{
    if(visible&&account&&origins[environment])perform(sync);
  });
  return {open(publish=null,{business=false}={}){
    root.querySelector('#cloud-heading').textContent=business?'Lightek Business':'Cloud Workspaces';
    for(const group of $('modules').children)group.hidden=business&&group.dataset.commerce!=='true';
    $('queue').hidden=business;
    previousFocus=document.activeElement;
    root.hidden=false;visible=true;$('close').focus();
    editFields();
    if(!native){$('controls').disabled=true;notice('Cloud Workspaces are available in the macOS app.');return;}
    perform(async()=>{
      const state=await call('settings');
      origins=state.origins;recent=state.recent;
      $('origin').value=origins[environment]||'';
      if(publish){
        environment='production';$('environment').value=environment;$('origin').value=origins[environment]||'';
        $('kind').value='media';$('title').value=publish.title;$('target').value='';
        $('queue').open=true;
      }
      editFields();
      if(publish&&recent.includes(publish.ext))$('media-source').value=publish.ext;
      await refresh();
    });
  }};
}
