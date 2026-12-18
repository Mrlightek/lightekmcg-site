// Project-local, creator-authorized recordings. No inference or hidden fallback.
// Exact whole utterances preserve their original samples; chunk joins are explicitly
// experimental. This is a foundation for corpus-driven synthesis, not voice cloning.
import {speakingStyle} from './lmmi-speaking-style.mjs';
export const recordingRate=24000;
export const maxRecordingBytes=2*recordingRate*12;
export const maxCorpusBytes=2*recordingRate*90;
const normalize=text=>text.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('en');
const words=text=>normalize(text).split(' ');
const keys=(o,allowed)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===allowed.length&&allowed.every(k=>Object.prototype.hasOwnProperty.call(o,k));
const validText=t=>typeof t==='string'&&t.trim()&&t.length<=240&&!/[\x00-\x1f\x7f]/u.test(t);
function bytesToBase64(bytes){
 let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(s);
}
function decodeBytes(s){
 if(typeof s!=='string'||s.length>Math.ceil(maxRecordingBytes/3)*4||s.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))throw Error('Invalid recording audio.');
 const raw=atob(s),b=Uint8Array.from(raw,c=>c.charCodeAt(0));
 if(b.length<2400||b.length>maxRecordingBytes||b.length%2||bytesToBase64(b)!==s)throw Error('Recording must be 0.05–12 seconds of mono PCM.');
 return b;
}
function pcmFromClip(clip){
 const b=decodeBytes(clip.pcm16),v=new DataView(b.buffer),pcm=new Float32Array(b.length/2);
 for(let i=0;i<pcm.length;i++)pcm[i]=v.getInt16(i*2,true)/32768;
 return pcm;
}
export function makeSpeechRecording({id,text,region,language,delivery,source,pcm}){
 if(source!=='creator-authorized')throw Error('Confirm you own or have permission to use this recording.');
 if(!(pcm instanceof Float32Array)||pcm.length<1200||pcm.length>maxRecordingBytes/2)throw Error('Recording must be 0.05–12 seconds, 24 kHz mono.');
 const b=new Uint8Array(pcm.length*2),v=new DataView(b.buffer);let nonzero=false;
 for(let i=0;i<pcm.length;i++){
  if(!Number.isFinite(pcm[i])||Math.abs(pcm[i])>1)throw Error('Invalid recording sample.');
  const n=Math.max(-32768,Math.min(32767,Math.round(pcm[i]*32768)));
  v.setInt16(i*2,n,true);if(Math.abs(n)>64)nonzero=true;
 }
 if(!nonzero)throw Error('Recording contains no audible signal.');
 if(!validText(text))throw Error('Enter the exact recording transcript.');
 const clip={id,text:text.trim(),region,language,delivery,source,pcm16:bytesToBase64(b)};
 validateRecordedCorpus({version:1,clips:[clip]});return clip;
}
const deliveries=['neutral','warm','energetic','calm','joyful','concerned','firm'];
export function validateRecordedCorpus(corpus){
 if(!keys(corpus,['version','clips'])||corpus.version!==1||!Array.isArray(corpus.clips)||corpus.clips.length>64)throw Error('Invalid recording library.');
 const ids=new Set();let size=0;
 for(const clip of corpus.clips){
  if(!keys(clip,['id','text','region','language','delivery','source','pcm16'])||typeof clip.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(clip.id)||ids.has(clip.id)||!validText(clip.text)||clip.source!=='creator-authorized'||!deliveries.includes(clip.delivery))throw Error('Invalid recording metadata.');
  speakingStyle(clip);ids.add(clip.id);
  size+=decodeBytes(clip.pcm16).length;if(size>maxCorpusBytes)throw Error('Recording library exceeds 90 seconds.');
 }
 return corpus;
}
export function validateRecordedRequest(speech){
 if(!speech||typeof speech!=='object'||Array.isArray(speech)||Object.keys(speech).some(k=>!['text','delivery','rate','region','language','cadence','pronunciations'].includes(k))||!validText(speech.text)||!deliveries.includes(speech.delivery)||speech.rate!==1)throw Error('Recorded speech uses the recorded delivery at original speaking rate (1.0).');
 return speakingStyle(speech);
}
export function planRecordedSpeech(speech,corpus){
 const style=validateRecordedRequest(speech);validateRecordedCorpus(corpus);
 const candidates=corpus.clips.filter(c=>c.language===style.language&&c.region===style.region&&c.delivery===speech.delivery);
 const tokens=words(speech.text),best=Array(tokens.length+1).fill(null);best[tokens.length]=[];
 // Deterministic minimum number of contiguous recorded phrases, with exact
 // punctuation and language matching. No spelling guess or synthetic fallback.
 const units=candidates.map(c=>({clip:c,tokens:words(c.text)}));
 for(let i=tokens.length-1;i>=0;i--)for(const u of units){
  const end=i+u.tokens.length;
  if(end>tokens.length||!best[end]||!u.tokens.every((t,j)=>t===tokens[i+j]))continue;
  const option=[u.clip,...best[end]];
  if(!best[i]||option.length<best[i].length)best[i]=option;
 }
 if(!best[0])return {status:'missing_recordings',text:speech.text,segments:[],missing:true};
 const clips=best[0],gap=480;let cursor=0;
 const segments=clips.map((clip,i)=>{const count=decodeBytes(clip.pcm16).length/2;const s={clipId:clip.id,text:clip.text,startSample:cursor,samples:count};cursor+=count+(i===clips.length-1?0:gap);return s;});
 if(cursor>recordingRate*24)throw Error('Recorded speech exceeds 24 seconds.');
 return {status:clips.length===1?'exact_recording':'joined_recordings',text:speech.text,segments,totalSamples:cursor,missing:false};
}
export function renderRecordedSpeech(speech,corpus){
 const plan=planRecordedSpeech(speech,corpus);
 if(plan.missing)throw Error('No recording covers this line in the selected language and delivery. Add a recording; no synthetic fallback.');
 const pcm=new Float32Array(plan.totalSamples);
 for(const s of plan.segments){
  const clip=corpus.clips.find(c=>c.id===s.clipId),x=pcmFromClip(clip);
  if(plan.segments.length>1){const n=Math.min(120,Math.floor(x.length/4));for(let i=0;i<n;i++){x[i]*=i/n;x[x.length-1-i]*=i/n;}}
  pcm.set(x,s.startSample);
 }
 return {pcm,plan};
}
// Decode input through the application audio decoder, then downmix/resample.
// Box averaging on downsample prevents simple sample dropping; exact 24k mono
// skips resampling, preserving input. No pitch shift or style transformation.
export function recordingPCM(buffer){
 const {sampleRate:rate,length,numberOfChannels:channels}=buffer;
 if(!Number.isFinite(rate)||rate<8000||rate>192000||!Number.isInteger(length)||length/rate>12||length/rate<.05||!Number.isInteger(channels)||channels<1||channels>8)throw Error('Choose an audio recording between 0.05 and 12 seconds.');
 const tracks=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
 const mono=i=>tracks.reduce((s,t)=>s+t[Math.min(length-1,i)],0)/channels;
 const out=new Float32Array(Math.round(length*recordingRate/rate)),ratio=rate/recordingRate;
 for(let i=0;i<out.length;i++){
  const a=i*ratio,b=Math.min(length,(i+1)*ratio);
  if(ratio<=1){const j=Math.floor(a);out[i]=mono(j)+(mono(j+1)-mono(j))*(a-j);}
  else{let sum=0;for(let j=Math.floor(a);j<Math.ceil(b);j++)sum+=mono(j)*Math.max(0,Math.min(b,j+1)-Math.max(a,j));out[i]=sum/(b-a);}
 }
 return out;
}
