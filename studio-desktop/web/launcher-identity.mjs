// Keep the exact approved final composition visible even if video playback
// is denied. The small silent clip is decoded only while the launcher is open.
const art=document.getElementById('creative-launch-art');
const video=document.getElementById('launch-art-loop');
const button=document.getElementById('launch-art-motion');
if(art&&video&&button){
  const workspace=art.closest('.workspace');
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let wanted=!reduced.matches, media=null, pending=null;
  const visible=()=>!document.hidden&&workspace.classList.contains('reset-mode')&&
    workspace.classList.contains('creative-launch')&&art.getClientRects().length>0;
  const updateButton=()=>{
    const label=wanted?'Pause Gatekeeper animation':'Play Gatekeeper animation';
    button.setAttribute('aria-label',label);button.title=label;button.dataset.state=wanted?'pause':'play';
  };
  const still=()=>{
    video.pause();art.removeAttribute('data-motion');
  };
  const fail=()=>{
    wanted=false;still();updateButton();
  };
  const load=()=>{
    if(media)return Promise.resolve();
    if(!pending)pending=fetch(video.dataset.src).then(r=>{
      if(!r.ok)throw new Error('Missing launcher motion');
      return r.blob();
    }).then(blob=>{
      media=URL.createObjectURL(blob);video.src=media;
    }).finally(()=>{pending=null;});
    return pending;
  };
  const play=()=>{
    if(!wanted||!visible())return still();
    // Blob URLs avoid relying on HTTP range support in the local Python server.
    if(!media){load().then(()=>{if(wanted&&visible())play();}).catch(fail);return;}
    if(video.paused)video.play().catch(()=>{if(wanted&&visible())fail();});
  };
  const sync=()=>{updateButton();if(wanted&&visible())play();else still();};
  video.muted=true;video.defaultMuted=true;
  video.addEventListener('playing',()=>{
    if(wanted&&visible())art.dataset.motion='playing';else still();
  });
  video.addEventListener('error',fail);
  button.addEventListener('click',()=>{wanted=!wanted;sync();});
  button.hidden=false;
  const change=()=>{
    wanted=!reduced.matches;sync();
  };
  if(reduced.addEventListener)reduced.addEventListener('change',change);
  else reduced.addListener(change);
  new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('resize',sync);
  window.addEventListener('pagehide',still);
  window.addEventListener('pageshow',sync);
  sync();
}
