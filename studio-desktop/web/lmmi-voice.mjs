// LMMI original vocal foundation V0: bounded, deterministic vowel phonation.
// No recordings, network, model weights or OS voices. Not speech, rap or natural singing.
export const vocalSampleRate=24000;
export const vocalFoundations=Object.freeze({
  lower:Object.freeze({pitch:48,resonance:0.92,breath:0.12,brightness:0.38,vibrato:0.16}),
  higher:Object.freeze({pitch:60,resonance:1.12,breath:0.18,brightness:0.54,vibrato:0.25})
});
const vowels=Object.freeze({ah:[730,1090,2440],eh:[530,1840,2480],ee:[270,2290,3010],oh:[570,840,2410],oo:[300,870,2240]});
const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
const range=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
export function newVoiceSketch(foundation='lower'){
  if(!own(vocalFoundations,foundation))throw new Error('Choose a voice foundation.');
  return {version:1,foundation,...vocalFoundations[foundation],vowel:'ah',seconds:1.5};
}
export function validateVoiceSketch(v){
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(key=>!['version','foundation','pitch','resonance','breath','brightness','vibrato','vowel','seconds'].includes(key))||v.version!==1||!own(vocalFoundations,v.foundation)||!Number.isInteger(v.pitch)||!range(v.pitch,36,76)||
    !range(v.resonance,.75,1.3)||!range(v.breath,0,.5)||!range(v.brightness,0,1)||!range(v.vibrato,0,1)||
    !own(vowels,v.vowel)||!range(v.seconds,.25,4))throw new Error('The original voice sketch has invalid settings.');
  return v;
}
// Shape harmonic excitation with vowel resonance peaks. Continuous phase,
// deterministic breath excitation, attack/release and bounded peak level.
export function renderVoiceSketch(sketch){
  const v=validateVoiceSketch(sketch), hz=vocalSampleRate;
  const count=Math.round(v.seconds*hz), pcm=new Float32Array(count);
  const f0=440*Math.pow(2,(v.pitch-69)/12), peaks=vowels[v.vowel].map(f=>f*v.resonance);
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
    const envelope=Math.max(0,Math.min(1,t/.045,(count-i-1)/hz/.09));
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
  for(let i=0;i<samples.length;i++)view.setInt16(44+i*2,Math.round(samples[i]*32767),true);
  return new Uint8Array(buffer);
}

// Keep an immutable source profile with each placed take. The standard audio
// mixer consumes the resulting PCM as it does any original recording.
export function placeVoiceSketch(sketch){
  const profile={...validateVoiceSketch(sketch)};
  const wav=voiceSketchWav(profile);
  let binary='';
  for(let offset=0;offset<wav.length;offset+=8192)
    binary+=String.fromCharCode(...wav.subarray(offset,offset+8192));
  return {audio:'data:audio/wav;base64,'+btoa(binary),
    duration:(wav.length-44)/2/vocalSampleRate,voiceSketch:profile,cues:[]};
}
