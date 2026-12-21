const phases={
  idle:'',checking:'Checking local Blender and add-on compatibility…',
  downloading:'Downloading Blender from Blender.org…',verifying_sha256:'Verifying SHA-256 checksums…',
  installing_addon:'Copying Blender and installing the Studio add-on…',
  verifying_bridge:'Testing the bridge with a headless CPU render…', ready:'Bridge ready.',
  cancelled:'Setup canceled. The previous selection is still active.',
  standalone:'Standalone mode is active.'
};
const errors={
  blender_missing:'Blender was not found. Choose Blender.app or use Guided Install.',
  addon_missing:'The Studio add-on was not found. Choose its folder or use Guided Install.',
  incompatible_version:'This Blender and add-on combination is incompatible. Use a supported pair or Guided Install.',
  bridge_check_failed:'The headless render check failed. The previous selection is still active.',
  checksum_mismatch:'A SHA-256 checksum did not match. The download was discarded.',
  checksum_unavailable:'Studio could not read the installer checksums.',
  addon_archive_missing:'The bundled Studio add-on is missing. Rebuild or reinstall the Studio app.',
  disk_space:'Free at least 2 GB in the volume that holds Studio’s Tools folder.',
  download_failed:'The Blender download failed. Check your connection and retry.',
  architecture_unavailable:'Guided Install is unavailable on this Mac.',
  setup_busy:'A setup operation is already running.',
  invalid_bundle:'Choose Blender.app and the folder containing the Studio add-on.',
  unsafe_addon_archive:'The verified package contains unsupported file entries.',
  install_failed:'Studio could not install the verified tools. The previous selection is still active.',
  process_timeout:'A local setup step timed out.',
  image_detach_failed:'macOS could not eject the Blender disk image.',
  runtime_install_failed:'macOS could not copy Blender from the verified disk image.'
};

export function blenderSetup({api,changed}) {
  const panel=document.getElementById('blender-setup'), note=document.getElementById('blender-setup-progress');
  const mode=document.getElementById('blender-setup-mode'), progress=document.getElementById('blender-setup-percent');
  const close=document.getElementById('blender-setup-close'), cancel=document.getElementById('blender-setup-cancel');
  const choices=[...panel.querySelectorAll('#blender-setup-options button')];
  const link=panel.querySelector('[data-blender-action="link"]'), selection=document.getElementById('blender-setup-selection');
  let timer, focus, paths={}, pending=false, state, cancelRequested=false;
  const call=async(action,options={})=>(await api('blender-setup',JSON.stringify({action,...options}))).json();

  function show(result){
    state=result;
    const tags={automatic:'Standard discovery',linked:'Linked installation',managed:'Studio-managed installation',
      standalone:'Standalone (local-mac)'};
    const versions=result.blenderVersion&&result.addonVersion&&result.blender?
      ` · Blender ${result.blenderVersion.join('.')} · Add-on ${result.addonVersion.join('.')}`:'';
    mode.textContent=(tags[result.mode]??tags.automatic)+versions;
    document.getElementById('blender-setup-release').textContent=result.release;
    note.textContent=result.error?(errors[result.error]??'Setup failed. The previous selection is still active.'):
      cancelRequested&&result.busy?'Canceling setup…':(phases[result.stage]??'');
    progress.hidden=result.stage!=='downloading';
    if(Number.isFinite(result.percent))progress.value=result.percent;
    else progress.removeAttribute('value');
    cancel.hidden=!result.busy;
    cancel.disabled=cancelRequested||pending;
    choices.forEach(button=>{
      button.disabled=result.busy||pending||!result.available||
        (button.dataset.blenderAction==='install'&&!result.installable)||
        (button.dataset.blenderPicker&&!window.webkit?.messageHandlers?.blenderSetupPicker);
    });
    link.hidden=!Object.keys(paths).length;
    selection.hidden=link.hidden;
    selection.textContent=[
      paths.bundle&&'Blender.app selected',paths.addon&&'Add-on folder selected'
    ].filter(Boolean).join(' · ');
  }

  function poll(){
    clearTimeout(timer);
    if(!panel.hidden&&state?.busy)timer=setTimeout(()=>refresh(),600);
  }

  async function refresh(){
    try{
      const wasBusy=state?.busy;
      const result=await call('status');
      if(panel.hidden)return;
      show(result);
      if(!result.busy){
        cancelRequested=false;
        if((wasBusy||result.stage==='ready'||result.stage==='standalone')&&
           ['ready','standalone'].includes(result.stage))await changed(result);
      }
      poll();
    }catch{note.textContent='Could not reach the local Studio setup worker.';}
  }

  async function run(action){
    if(pending)return;
    pending=true;
    if(action==='cancel')cancelRequested=true;
    if(state)show(state);
    try{
      const result=await call(action==='link'?'detect':action,action==='link'?paths:{});
      pending=false;
      if(!result.busy)cancelRequested=false;
      show(result);
      if(result.stage==='ready'||result.stage==='standalone')await changed(result);
      poll();
    }catch(error){
      pending=false;
      cancelRequested=false;
      if(state)show(state);
      note.textContent=errors[error.message]??'Could not reach the local Studio setup worker.';
      poll();
    }
  }

  function dismiss(){
    panel.hidden=true;
    clearTimeout(timer);
    focus?.focus();
  }

  close.addEventListener('click',dismiss);
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button');
    const kind=button?.dataset.blenderPicker;
    if(kind)window.webkit?.messageHandlers?.blenderSetupPicker?.postMessage(kind);
    else if(button?.dataset.blenderAction)run(button.dataset.blenderAction);
  });
  panel.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}
    if(event.key==='Tab'){
      const active=[...panel.querySelectorAll('button:not([hidden]):enabled')];
      const index=active.indexOf(document.activeElement);
      if((event.shiftKey&&index<=0)||(!event.shiftKey&&index===active.length-1)){
        active[event.shiftKey?active.length-1:0]?.focus();
        event.preventDefault();
      }
    }
  });

  window.lightekBlenderSetupPick=(kind,path)=>{
    if(panel.hidden||!['bundle','addon'].includes(kind)||!path)return;
    paths={...paths,[kind]:path};
    if(state)show(state);
    link.focus();
  };

  return {
    open(){
      if(panel.hidden)focus=document.activeElement;
      panel.hidden=false;
      choices.forEach(button=>{button.disabled=true;});
      note.textContent='Reading setup status…';
      close.focus();
      return refresh();
    }
  };
}
