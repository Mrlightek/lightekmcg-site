import {stageLayers} from './scene.mjs';

export function createMetalPreview(canvas,button,fallback) {
  const bridge=window.webkit?.messageHandlers?.metalStage;
  const profile=window.lightekMetalProfile;
  if(!bridge||!profile)return null;

  const sheet=document.createElement('canvas');
  sheet.width=profile.width;sheet.height=profile.height*3;
  let enabled=false, displayed=false, request=0, inFlight=0, timeout, queued;
  button.hidden=false;
  button.title=profile.title;

  function reset(disable=false,repaint=true) {
    clearTimeout(timeout);
    inFlight=0;queued=null;displayed=false;
    if(disable)enabled=false;
    button.setAttribute('aria-pressed',String(enabled));
    try {bridge.postMessage({type:'hide'});}catch(_){}
    if(repaint)fallback();
  }

  function visibleRect() {
    const box=canvas.getBoundingClientRect();
    if(box.top<0||box.left<0||box.right>window.innerWidth+1||
      box.bottom>window.innerHeight+1||box.width<2||box.height<2)return null;
    return {x:box.left,y:box.top,width:box.width,height:box.height};
  }

  function send() {
    if(!enabled||inFlight||!queued)return;
    const rect=visibleRect();
    if(!rect){reset();return;}
    const frame=queued;
    queued=null;
    const id=++request;
    inFlight=id;
    timeout=setTimeout(()=>reset(true),2000);
    try {
      stageLayers(sheet,frame.project,frame.time,frame.selected,frame.guides);
      sheet.toBlob(blob=>{
        if(id!==inFlight)return;
        if(!blob){reset(true);return;}
        const reader=new FileReader();
        reader.onerror=()=>{if(id===inFlight)reset(true);};
        reader.onload=()=>{
          if(id!==inFlight)return;
          try {
            bridge.postMessage({type:'frame',id,rect,png:reader.result.split(',')[1]});
          } catch(_){reset(true);}
        };
        reader.readAsDataURL(blob);
      },'image/png');
    }catch(_){reset(true);}
  }

  window.lightekMetalResult=(id,success)=>{
    if(id!==inFlight)return;
    clearTimeout(timeout);
    inFlight=0;
    if(!success){reset(true);return;}
    displayed=true;
    requestAnimationFrame(send);
  };
  window.lightekMetalRelayout=()=>{if(enabled)reset();};
  button.addEventListener('click',()=>{enabled=!enabled;reset();});
  window.addEventListener('resize',window.lightekMetalRelayout);
  window.addEventListener('scroll',window.lightekMetalRelayout,true);

  return {
    render(project,time,selected,guides) {
      if(!enabled||!visibleRect())return false;
      queued={project,time,selected,guides};
      send();
      return displayed;
    },
    hide() {if(enabled)reset(false,false);}
  };
}
