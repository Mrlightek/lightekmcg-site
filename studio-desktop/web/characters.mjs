import {clamp,defaultRig,validateActor} from './project.mjs';
import {toData} from './sound.mjs';

export function createCharacter(id,name,art) {
  return validateActor({id,name,art,mouth:[.5,.37],mouthWidth:.17,voice:'warm',x:.5,depth:1.05,rig:defaultRig()});
}

export function characterFile(actor) {
  const {poses,...character}=validateActor(actor);
  return {format:'lightek.actor',version:1,character};
}

export function openCharacterFile(file,id) {
  if(file?.format!=='lightek.actor'||file.version!==1||!file.character){
    throw new Error('Choose a version 1 .ltkactor file.');
  }
  const {poses,...character}=file.character;
  return validateActor({...character,id});
}

export async function portraitFile(file) {
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8_000_000){
    throw new Error('Choose a PNG, JPEG, or WebP portrait under 8 MB.');
  }
  const url=URL.createObjectURL(file);
  try{
    const art=new Image();
    art.src=url;
    await art.decode();
    // Normalize the same source orientation for the editor and the native landmark request.
    const scale=Math.min(1,1600/Math.max(art.naturalWidth,art.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(art.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(art.naturalHeight*scale));
    canvas.getContext('2d').drawImage(art,0,0,canvas.width,canvas.height);
    const image=await new Promise((resolve,reject)=>canvas.toBlob(
      blob=>blob?resolve(blob):reject(new Error('Studio could not read the portrait.')),'image/png'));
    return await toData(image);
  }finally{URL.revokeObjectURL(url);}
}

const pending=new Map();
window.lightekPortraitResult=(request,result)=>{
  const complete=pending.get(request);
  if(complete)complete(result);
};

export function fitPortrait(art) {
  const api=window.webkit?.messageHandlers?.portraitFit;
  if(!api)return Promise.reject(new Error('Open the Mac app for Vision fitting, or place the mouth guide manually.'));
  const request=Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(36)).join('-');
  return new Promise((resolve,reject)=>{
    const complete=result=>{
      clearTimeout(timeout);pending.delete(request);
      if(!Array.isArray(result?.mouth)||result.mouth.length!==2||
          !result.mouth.every(Number.isFinite)||!Number.isFinite(result.width)){
        reject(new Error(result?.error||'Vision could not fit a mouth on this portrait.'));return;
      }
      resolve({mouth:result.mouth.map(value=>clamp(value,0,1)),mouthWidth:clamp(result.width,.03,.35)});
    };
    const timeout=setTimeout(()=>complete({error:'Vision fitting timed out.'}),15000);
    pending.set(request,complete);
    try{api.postMessage({request,art});}
    catch(_){complete({error:'Could not start native portrait fitting.'});}
  });
}
