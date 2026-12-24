import {clamp,defaultRig,validateActor} from './project.mjs';
import {toData} from './sound.mjs';
import {prepareTracedTexture} from './portrait-mesh.mjs';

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

function requestPortrait(art,operation,options={}) {
  const api=window.webkit?.messageHandlers?.portraitFit;
  if(!api)return Promise.reject(new Error('Open the Mac app for Vision tools, or use the manual controls.'));
  const request=Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(36)).join('-');
  return new Promise((resolve,reject)=>{
    const complete=result=>{
      clearTimeout(timeout);pending.delete(request);
      if(result?.error)reject(new Error(result.error));
      else resolve(result);
    };
    const timeout=setTimeout(()=>complete({error:'Vision processing timed out.'}),operation==='autotrace'?3500:25000);
    pending.set(request,complete);
    try{api.postMessage({request,art,operation,...options});}
    catch(_){complete({error:'Could not start the native Vision tool.'});}
  });
}

// Return only on-device Vision landmark measurements for guided illustration.
export async function detectPortraitLandmarks(art) {
 const result=await requestPortrait(art,'autotrace');
 if(result?.multipleFaces||!Array.isArray(result?.eyes)||result.eyes.length!==2||!Array.isArray(result?.contour)||!Array.isArray(result?.lids))throw Error('Vision needs one unobstructed front-facing face. Use the reviewed guide controls if detection fails.');
 return result;
}

export async function fitPortrait(art) {
  const result=await requestPortrait(art,'fit');
  if(!Array.isArray(result?.mouth)||result.mouth.length!==2||
      !result.mouth.every(Number.isFinite)||!Number.isFinite(result.width)){
    throw new Error('Vision could not fit a mouth on this portrait.');
  }
  return {mouth:result.mouth.map(value=>clamp(value,0,1)),mouthWidth:clamp(result.width,.03,.35)};
}

export async function cutOutPerson(art) {
  const result=await requestPortrait(art,'cutout');
  if(typeof result?.art!=='string'||!result.art.startsWith('data:image/png;base64,')){
    throw new Error('Vision could not remove the background.');
  }
  return result.art;
}

export async function tracePortrait(art,outline) {
  const result=await requestPortrait(art,'trace',{outline});
  if(typeof result?.art!=='string'||!result.art.startsWith('data:image/png;base64,')){
    throw new Error('Core Graphics could not trace this portrait.');
  }
  return result.art;
}

export async function autotracePortrait(art,api,casting=false) {
  const source=new Image();
  source.src=art;
  await source.decode();
  const sample=document.createElement('canvas');
  const scale=192/Math.max(source.naturalWidth,source.naturalHeight);
  sample.width=Math.round(source.naturalWidth*scale);
  sample.height=Math.round(source.naturalHeight*scale);
  if(Math.min(sample.width,sample.height)<24)return null;
  const context=sample.getContext('2d',{willReadFrequently:true});
  context.drawImage(source,0,0,sample.width,sample.height);
  const {data}=context.getImageData(0,0,sample.width,sample.height);
  // Only the small analysis raster goes to the local worker. UVs use the color source.
  const chunks=[];
  for(let i=0;i<data.length;i+=8192)chunks.push(String.fromCharCode(...data.subarray(i,i+8192)));
  let landmarks;
  if(window.webkit?.messageHandlers?.portraitFit){
    try{landmarks=await requestPortrait(art,'autotrace');}catch(_){}
  }
  const body={width:sample.width,height:sample.height,pixels:btoa(chunks.join(''))};
  if(casting&&landmarks?.multipleFaces)return null;
  if(casting)body.purpose="casting";
  const trace=async guide=>(await api('portrait/trace',JSON.stringify({...body,landmarks:guide}))).json();
  // Older native hosts may have only the manual mouth fitter.
  const native=Array.isArray(landmarks?.eyes)&&Array.isArray(landmarks?.mouth)?landmarks:undefined;
  let result=await trace(native);
  if(native&&!result.trace)result=await trace();
  if(casting)return result.trace;
  return result.trace?prepareTracedTexture(source,result.trace,sample.width,sample.height):null;
}
