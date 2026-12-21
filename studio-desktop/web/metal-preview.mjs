import {eyeCameraViews} from './stage-eye-state.mjs';
import {cameraView,stageLayers,stageOverlay} from './scene.mjs';
import {nativeMeshFrame} from './metal-mesh.mjs';

export function createMetalPreview(canvas,button,fallback) {
  const bridge=window.webkit?.messageHandlers?.metalStage;
  const profile=window.lightekMetalProfile;
  if(!bridge||!profile)return null;

  const sheet=document.createElement('canvas');
  sheet.width=profile.width;sheet.height=profile.height*3;
  const overlay=document.createElement('canvas');
  overlay.width=profile.width;overlay.height=profile.height;
  let enabled=false, displayed=false, request=0, inFlight=0, timeout, queued;
  let metrics=null;
  const samples=[];
  let known=new Set(),meshReady=profile.mesh===true,renderingMesh=false,renderingContinuous=false;
  function meshFailed(){
    meshReady=false;
    reset();
    button.title=profile.title;
  }
  button.hidden=false;
  button.title=profile.title;

  function reset(disable=false,repaint=true) {
    clearTimeout(timeout);
    inFlight=0;queued=null;displayed=false;
    if(disable)enabled=false;
    delete button.dataset.performance;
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
    renderingMesh=false;
    renderingContinuous=frame.continuous;
    timeout=setTimeout(()=>{
      if(renderingMesh&&renderingContinuous&&samples.length){
        const previous=samples[samples.length-1];
        samples.push({...previous,continuous:true,sampleMilliseconds:2500,timeout:true,capturedAt:new Date().toISOString()});
        if(samples.length>300)samples.shift();
      }
      if(renderingMesh)meshFailed();else reset(true);
    },2500);
    const started=performance.now();
    try {
      if(meshReady&&frame.project.use3D!==false&&frame.project.stage3d){
        const view=cameraView(frame.project,frame.time);
        const mesh=nativeMeshFrame(frame.project.stage3d,view,known);
        if(mesh){
          renderingMesh=true;
          stageOverlay(overlay,frame.project,frame.time,frame.guides);
          mesh.overlay=overlay.toDataURL('image/png').split(',')[1];
          bridge.postMessage({type:'mesh',id,rect,frame:mesh,continuous:frame.continuous,
            preparationMilliseconds:performance.now()-started});
          return;
        }
      }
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
    }catch(_){if(renderingMesh)meshFailed();else reset(true);}
  }

  window.lightekMetalResult=(id,success,textures,performanceMetrics)=>{
    if(id!==inFlight)return;
    clearTimeout(timeout);
    inFlight=0;
    if(!success){if(renderingMesh)meshFailed();else reset(true);return;}
    if(renderingMesh)known=new Set(textures??[]);
    metrics=renderingMesh&&performanceMetrics?.fps>0?performanceMetrics:null;
    button.title=metrics?`Metal 3D mesh renderer · ${metrics.fps.toFixed(1)} fps · ${metrics.milliseconds.toFixed(1)} ms · ${metrics.shadowSize}px shadows`:renderingMesh?'Metal 3D mesh renderer':profile.title;
    if(metrics){
      button.dataset.performance=JSON.stringify(metrics);
      samples.push({...metrics,continuous:renderingContinuous,capturedAt:new Date().toISOString()});
      if(samples.length>300)samples.shift();
    }
    else delete button.dataset.performance;
    displayed=true;
    requestAnimationFrame(send);
  };
  window.lightekMetalRelayout=()=>{if(enabled)reset();};
  button.addEventListener('click',()=>{enabled=!enabled;reset();});
  window.addEventListener('resize',window.lightekMetalRelayout);
  window.addEventListener('scroll',window.lightekMetalRelayout,true);

  return {
    render(project,time,selected,guides,continuous=false) {
      if(!enabled||!visibleRect())return false;
      if(project.motionGraphics){if(inFlight||queued||displayed)reset(false,false);return false;}
      if(project.use3D!==false&&eyeCameraViews(project.stage3d,cameraView(project,time))){
        if(inFlight||queued||displayed)reset(false,false);
        return false;
      }
      queued={project,time,selected,guides,continuous};
      send();
      return displayed;
    },
    performanceReport(){
      if(!samples.length)return null;
      const ms=samples.map(sample=>sample.sampleMilliseconds??sample.milliseconds).sort((a,b)=>a-b);
      const median=(ms[Math.floor((ms.length-1)/2)]+ms[Math.ceil((ms.length-1)/2)])/2;
      return {gpu:samples[samples.length-1].gpu, frameCount:samples.length,
        averageFps:1000*ms.length/ms.reduce((sum,value)=>sum+value,0),
        medianFps:1000/median,
        p95FrameMilliseconds:ms[Math.ceil(ms.length*.95)-1],
        reducedQualitySamples:samples.filter(sample=>!sample.postEffects).length,
        samples:samples.slice()};
    },
    hide() {if(enabled)reset(false,false);}

  };
}
