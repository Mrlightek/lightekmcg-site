export function dependencySetup({api, capabilities, escapeHTML, changed, onError}) {
  const panel=document.getElementById('dependency-setup'), rows=document.getElementById('dependency-rows');
  const close=document.getElementById('dependency-close');
  const labels={rhubarb:['Rhubarb Lip Sync','Script-aligned mouth animation'],
    pocket:['Pocket TTS','Local reference voice synthesis']};
  let timer, priorFocus;

  async function refresh(firstRun=false){
    const response=await fetch('/api/setup',{cache:'no-store'});
    if(!response.ok)throw new Error('Could not check local dialogue tools.');
    const result=await response.json();
    const tools=['rhubarb','pocket'];
    if(firstRun&&(!result.firstRun||!tools.some(tool=>!result[tool].ready)))return;
    if(panel.hidden&&firstRun)show();
    const previous=capabilities.rhubarb+':'+capabilities.customVoice;
    capabilities.rhubarb=result.rhubarb.ready;
    capabilities.customVoice=result.pocket.ready;
    if(previous!==capabilities.rhubarb+':'+capabilities.customVoice)changed();
    clearTimeout(timer);
    if(tools.some(tool=>result[tool].state==='installing'))timer=setTimeout(()=>refresh().catch(onError),1000);
    if(panel.hidden)return;
    const oldFocus=document.activeElement?.dataset?.install;
    rows.innerHTML=tools.map(tool=>{
      const item=result[tool], [title,purpose]=labels[tool], installing=item.state==='installing';
      const note=installing?'Downloading and verifying…':item.ready?'Ready':item.message||
        (item.installable?'Download and verify on this computer':'Install separately for this platform');
      return `<article><h3>${title}</h3><p>${purpose}</p><p role="status">${escapeHTML(note)}</p>
        ${!item.ready&&item.installable?`<button type="button" data-install="${tool}" ${installing?'disabled':''}>Download ${title}</button>`:''}</article>`;
    }).join('');
    if(oldFocus&&!document.activeElement?.dataset?.install)rows.querySelector(`[data-install="${oldFocus}"]:enabled`)?.focus();

  }

  function show(){
    if(panel.hidden)priorFocus=document.activeElement;
    panel.hidden=false;
    close.focus();
  }
  function dismiss(){
    panel.hidden=true;
    api('setup',JSON.stringify({dismiss:true})).catch(onError);
    priorFocus?.focus();
  }
  close.addEventListener('click',dismiss);
  panel.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}
    if(event.key==='Tab'){
      const controls=[...panel.querySelectorAll('button:enabled')];
      const index=controls.indexOf(document.activeElement);
      if(event.shiftKey&&index<=0||!event.shiftKey&&index===controls.length-1){
        controls[event.shiftKey?controls.length-1:0].focus();event.preventDefault();
      }
    }
  });
  rows.addEventListener('click',async event=>{
    const button=event.target.closest('button[data-install]');
    if(!button)return;
    button.disabled=true;
    try{
      await api('setup',JSON.stringify({tool:button.dataset.install}));
      await refresh();
    }catch(error){button.disabled=false;onError(error);}
  });
  return {
    open(){show();return refresh();},
    firstRun(){return refresh(true);}
  };
}
