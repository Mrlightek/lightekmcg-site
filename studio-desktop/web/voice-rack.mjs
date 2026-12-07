import {validGrid} from './vocal-grid.mjs';
export const rackValues=Object.freeze({
  warmth:['Warmth (dB)',-12,12,.5],presence:['Presence (dB)',-12,12,.5],air:['Air (dB)',-12,12,.5],
  pitch:['Pitch (semitones)',-12,12,.5],range:['Intonation range (%)',0,200,5],
  rate:['Playback rate',.65,1.5,.01]
});
export const rackStepCount=8;
const limited=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;

export function blankRack(){
  return {enabled:false,warmth:0,presence:0,air:0,pitch:0,range:100,rate:1,automation:false,
    steps:Array.from({length:rackStepCount},()=>({pitch:0,rate:1}))};
}

export function validRack(value){
  return value&&typeof value.enabled==='boolean'&&typeof value.automation==='boolean'
    &&Object.entries(rackValues).every(([key,[,lo,hi]])=>limited(value[key],lo,hi))
    &&(value.grid===undefined||validGrid(value.grid))
    &&Array.isArray(value.steps)&&value.steps.length===rackStepCount
    &&value.steps.every(step=>step&&limited(step.pitch,-12,12)&&limited(step.rate,.5,1.5));
}

export function rackHasEffects(rack){
  return rack&&Boolean(rack.grid?.enabled||rack.pitch||rack.warmth||rack.presence||rack.air||rack.rate!==1||
    (rack.automation&&rack.steps.some(step=>step.rate!==1||(rack.range&&step.pitch))));
}

export function rackSpeedChanges(rack){
  return rack.rate!==1||(rack.automation&&rack.steps.some(step=>step.rate!==1));
}

export function retimeMouthCues(cues,sourceDuration,targetDuration,rack){
  const steps=rack.automation?rack.steps:[{rate:1}];
  let elapsed=0;
  const spans=steps.map(({rate})=>{
    const speed=Math.min(2,Math.max(.5,rack.rate*rate));
    const start=elapsed;
    elapsed+=sourceDuration/steps.length/speed;
    return {start,speed};
  });
  function at(seconds){
    if(seconds>=sourceDuration)return targetDuration;
    const position=seconds/sourceDuration*steps.length;
    const step=Math.max(0,Math.floor(position)),span=spans[step];
    const output=span.start+(position-step)*sourceDuration/steps.length/span.speed;
    return output*targetDuration/elapsed;
  }
  return cues.map(cue=>({...cue,start:at(cue.start),end:at(cue.end)}));
}

let pending=null;
let renderQueue=Promise.resolve();

export function nativeRackAvailable(){
  return Boolean(globalThis.webkit?.messageHandlers?.voiceRack);
}

export function processRack(audio,rack,beatPlan){
  const render=()=>new Promise((resolve,reject)=>{
    const bridge=globalThis.webkit?.messageHandlers?.voiceRack;
    if(!bridge){reject(new Error('Open the native Mac app to render voice effects.'));return;}
    const request=Array.from(crypto.getRandomValues(new Uint32Array(3)),value=>value.toString(36)).join('-');
    const finish=result=>{
      clearTimeout(timeout);pending=null;
      if(result?.audio)resolve('data:audio/wav;base64,'+result.audio);
      else reject(new Error(result?.error??'The native voice processor returned no audio.'));
    };
    const timeout=setTimeout(()=>finish({error:'Voice effects rendering timed out.'}),90000);
    pending={request,finish};
    globalThis.lightekVoiceRackResult=(id,result)=>{
      if(pending?.request===id)pending.finish(result);
    };
    try{bridge.postMessage({request,audio:audio.split(',')[1],settings:beatPlan?{...rack,beatPlan}:rack});}
    catch(_){finish({error:'Studio could not start the native voice processor.'});}
  });
  const result=renderQueue.then(render);
  renderQueue=result.catch(()=>{});
  return result;
}
