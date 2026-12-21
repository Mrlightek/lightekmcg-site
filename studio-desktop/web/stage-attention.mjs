export const scanLensNames={
  wide:'Wide-angle',directional:'Directional',distant:'Distant',motion:'Motion',spatial:'Spatial',predictive:'Predictive'
};
const defaults={
  wide:[0,150,24,.4,2,2],directional:[25,45,20,.5,3,4],distant:[0,55,65,.35,2,2],
  motion:[0,155,28,.65,5,8],spatial:[0,360,10,.5,1,2],predictive:[0,140,30,.5,4,4]
};
export const scanFields={
  yaw:['Scan yaw (°)',-180,180,1],pitch:['Scan pitch (°)',-89,89,1],
  coverage:['Coverage (°)',10,360,1],distance:['Range (m)',.5,80,.5],
  sensitivity:['Sensitivity',0,1,.05],priority:['Priority',0,10,1],
  frequency:['Scan frequency (Hz)',.5,8,.5]
};

export function newThirdEyeSettings(){
  return {respond:false,lenses:Object.fromEntries(Object.entries(defaults).map(
    ([kind,[yaw,coverage,distance,sensitivity,priority,frequency]])=>
      [kind,{enabled:true,yaw,pitch:0,coverage,distance,sensitivity,priority,frequency}]))};
}

export function validateThirdEyeSettings(value){
  if(value===undefined)return;
  if(typeof value?.respond!=='boolean'||!value.lenses||Object.keys(value.lenses).length!==6)
    throw new Error('Invalid Third Eye settings.');
  for(const name of Object.keys(scanLensNames)){
    const lens=value.lenses[name];
    if(typeof lens?.enabled!=='boolean'||Object.entries(scanFields).some(([key,[,min,max]])=>
      !Number.isFinite(lens[key])||lens[key]<min||lens[key]>max))throw new Error('Invalid Third Eye '+name+' lens.');
  }
}

// Evaluated stage state lives separately from authored transforms and artwork.
let attention=new WeakMap(),epoch=0;
export const attentionEpoch=()=>epoch;
export function invalidateAttention(){attention=new WeakMap();epoch++;}
export function setStageAttention(object,time,state){attention.set(object,{time,state});}
export function stageAttention(object,time){
  const result=attention.get(object);
  return result?.time===time?result.state:null;
}
