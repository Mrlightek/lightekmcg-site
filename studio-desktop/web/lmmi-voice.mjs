import {validateRecordedCorpus,validateRecordedRequest,renderRecordedSpeech} from './lmmi-recorded-speech.mjs';
import {planSpeech,renderSpeech} from './lmmi-speech.mjs';
// LMMI original vocal foundation V0: bounded, deterministic vowel phonation.
// No recordings, network, model weights or OS voices. Not speech, rap or natural singing.
export const vocalSampleRate=24000;
export const vocalFoundations=Object.freeze({
  lower:Object.freeze({pitch:48,resonance:0.92,breath:0.12,brightness:0.38,vibrato:0.16}),
  higher:Object.freeze({pitch:60,resonance:1.12,breath:0.18,brightness:0.54,vibrato:0.25})
});
const vowels=Object.freeze({ah:[730,1090,2440],eh:[530,1840,2480],ee:[270,2290,3010],oh:[570,840,2410],oo:[300,870,2240]});
// Explicit articulation tokens, not an automatic text-to-phoneme converter.
const nasals=Object.freeze({m:[250,1050,2200],n:[300,1550,2500]});
const fricatives=Object.freeze({s:[4500,.18],sh:[2700,.16],f:[1200,.09]});
export const articulationSounds=Object.freeze([...Object.keys(vowels),...Object.keys(nasals),...Object.keys(fricatives),'rest']);
export function newArticulationStudy(){
  return [
    {sound:'m',ms:160,offset:0},
    {sound:'ah',ms:440,offset:0},
    {sound:'rest',ms:120,offset:0},
    {sound:'s',ms:160,offset:0},
    {sound:'ee',ms:440,offset:0}
  ];
}
const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
const range=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
export function newVoiceSketch(foundation='lower'){
  if(!own(vocalFoundations,foundation))throw new Error('Choose a voice foundation.');
  return {version:1,foundation,...vocalFoundations[foundation],vowel:'ah',seconds:1.5};
}
export function validateVoiceSketch(v){
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(key=>!['version','foundation','pitch','resonance','breath','brightness','vibrato','vowel','seconds','phrase','identity','speech','speechMode','recordedCorpus'].includes(key))||v.version!==1||!own(vocalFoundations,v.foundation)||!Number.isInteger(v.pitch)||!range(v.pitch,36,76)||
    !range(v.resonance,.75,1.3)||!range(v.breath,0,.5)||!range(v.brightness,0,1)||!range(v.vibrato,0,1)||
    !own(vowels,v.vowel)||!range(v.seconds,.25,4))throw new Error('The original voice sketch has invalid settings.');
  if(v.phrase!==undefined&&v.phrase!==null){
    if(!Array.isArray(v.phrase)||v.phrase.length<1||v.phrase.length>32)throw new Error('Choose 1–32 articulation segments.');
    let ms=0;
    for(const segment of v.phrase){
      if(!segment||typeof segment!=='object'||Array.isArray(segment)||Object.keys(segment).length!==3||
        !['sound','ms','offset'].every(key=>own(segment,key))||!articulationSounds.includes(segment.sound)||
        !Number.isInteger(segment.ms)||!range(segment.ms,60,4000)||!Number.isInteger(segment.offset)||
        !range(segment.offset,-12,12)||!range(v.pitch+segment.offset,36,76))throw new Error('Invalid articulation segment.');
      ms+=segment.ms;
    }
    if(ms>12000)throw new Error('Articulation study is limited to 12 seconds.');
  }
  if(v.identity!==undefined){
    const i=v.identity;
    if(!i||typeof i!=='object'||Array.isArray(i)||Object.keys(i).length!==3||
      !['id','revision','name'].every(key=>own(i,key))||typeof i.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(i.id)||
      !Number.isSafeInteger(i.revision)||i.revision<1||typeof i.name!=='string'||!i.name.trim()||i.name.length>80||/[\x00-\x1f\x7f]/.test(i.name))
      throw new Error('Invalid original voice identity.');
  }
  if(v.speechMode!==undefined&&!['procedural','recorded'].includes(v.speechMode))throw Error('Invalid speech engine.');
  if(v.recordedCorpus!==undefined){if(!v.identity)throw Error('Name the recording voice first.');validateRecordedCorpus(v.recordedCorpus);}
  if(v.speech!==undefined&&v.speech!==null){
    if(v.phrase)throw new Error('Choose speech or articulation, not both.');
    if(!v.identity)throw new Error('Name an original voice identity before preparing speech.');
    if(v.speechMode==='recorded')validateRecordedRequest(v.speech);else planSpeech(v.speech,v.pitch);
  }
  return v;
}
export const voiceIdentityFields=Object.freeze(['foundation','pitch','resonance','breath','brightness','vibrato']);
export function voiceIdentitySnapshot(sketch){
  const v=validateVoiceSketch(sketch);
  if(!v.identity)throw new Error('Name your voice before exporting it.');
  return {version:1,identity:{...v.identity},profile:Object.fromEntries(voiceIdentityFields.map(k=>[k,v[k]]))};
}
export function voiceSketchFromIdentity(snapshot){
  if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||snapshot.version!==1||
    Object.keys(snapshot).length!==3||!['version','identity','profile'].every(key=>own(snapshot,key))||
    !snapshot.profile||typeof snapshot.profile!=='object'||Array.isArray(snapshot.profile)||
    Object.keys(snapshot.profile).length!==voiceIdentityFields.length||!voiceIdentityFields.every(k=>own(snapshot.profile,k)))
    throw new Error('Invalid original voice identity file.');
  if(!snapshot.identity)throw new Error('Missing voice identity.');
  return validateVoiceSketch({...newVoiceSketch(snapshot.profile.foundation),...snapshot.profile,identity:{...snapshot.identity}});
}
// Shape harmonic excitation with vowel resonance peaks. Continuous phase,
// deterministic breath excitation, attack/release and bounded peak level.
export function renderVoiceSketch(sketch){
  const v=validateVoiceSketch(sketch);
  if(v.speech)return v.speechMode==='recorded'?renderRecordedSpeech(v.speech,v.recordedCorpus??{version:1,clips:[]}).pcm:renderSpeech(v.speech,v).pcm;
  if(!v.phrase)return renderPhonation(v,vowels[v.vowel]);
  const pcm=new Float32Array(v.phrase.reduce((sum,segment)=>sum+segment.ms*24,0));
  let cursor=0;
  for(const segment of v.phrase){
    const count=segment.ms*24;
    const settings={...v,pitch:v.pitch+segment.offset,seconds:segment.ms/1000};
    if(own(vowels,segment.sound)||own(nasals,segment.sound)){
      pcm.set(renderPhonation(settings,vowels[segment.sound]??nasals[segment.sound]),cursor);
    }else if(own(fricatives,segment.sound)){
      pcm.set(renderFricative(count,fricatives[segment.sound],cursor),cursor);
    }
    cursor+=count;
  }
  return pcm;
}
function renderFricative(count,[frequency,gain],cursor){
  const pcm=new Float32Array(count);
  // Approximate colored unvoiced excitation with deterministic band emphasis.
  // This is a phonetic experiment, not an acoustic model of a full vocal tract.
  let seed=0x3b97e24^cursor,low=0,high=0;
  const a=1-Math.exp(-2*Math.PI*frequency*.6/vocalSampleRate);
  const b=1-Math.exp(-2*Math.PI*frequency*1.6/vocalSampleRate);
  const edge=Math.min(240,Math.floor(count/4));
  for(let i=0;i<count;i++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    const noise=(seed>>>0)/2147483648-1;
    low+=a*(noise-low);high+=b*(noise-high);
    pcm[i]=(high-low)*gain*Math.min(1,i/edge,(count-i-1)/edge);
  }
  return pcm;
}
function renderPhonation(v,formants){
  const hz=vocalSampleRate;
  const count=Math.round(v.seconds*hz), pcm=new Float32Array(count);
  const f0=440*Math.pow(2,(v.pitch-69)/12), peaks=formants.map(f=>f*v.resonance);
  const harmonics=Math.min(64,Math.floor(6000/f0));
  const weights=Array.from({length:harmonics},(_,i)=>{
    const h=i+1, f=h*f0;
    const resonance=peaks.reduce((sum,peak,j)=>sum+[1,.7,.36][j]*Math.exp(-.5*((f-peak)/[105,180,260][j])**2),0);
    return (.035+resonance)/Math.pow(h,1.45-v.brightness*.65);
  });
  const normalization=Math.max(.01,weights.reduce((a,b)=>a+b,0));
  let phase=0,seed=0x1b97a54, previous=0;
  for(let i=0;i<count;i++){
    const t=i/hz, vibrato=Math.sin(2*Math.PI*5.1*t)*v.vibrato*.025*Math.min(1,t/.22);
    phase=(phase+2*Math.PI*f0*(1+vibrato)/hz)%(2*Math.PI);
    let tone=0;
    for(let h=1;h<=harmonics;h++)tone+=Math.sin(phase*h)*weights[h-1];
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    const noise=(seed>>>0)/2147483648-1, high=noise-previous;previous=noise;
    const envelope=Math.max(0,Math.min(1,t/Math.min(.045,v.seconds/4),(count-i-1)/hz/Math.min(.09,v.seconds/4)));
    pcm[i]=envelope*(.72*tone/normalization*(1-v.breath*.5)+high*v.breath*.035);
  }
  return pcm;
}
export function voiceSketchWav(sketch){
  const samples=renderVoiceSketch(sketch), buffer=new ArrayBuffer(44+2*samples.length), view=new DataView(buffer);
  const str=(at,value)=>{for(let i=0;i<value.length;i++)view.setUint8(at+i,value.charCodeAt(i));};
  str(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,vocalSampleRate,true);view.setUint32(28,vocalSampleRate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);str(36,'data');view.setUint32(40,2*samples.length,true);
  for(let i=0;i<samples.length;i++)view.setInt16(44+i*2,sketch.speech&&sketch.speechMode==='recorded'?Math.max(-32768,Math.min(32767,Math.round(samples[i]*32768))):Math.round(samples[i]*32767),true);
  return new Uint8Array(buffer);
}
