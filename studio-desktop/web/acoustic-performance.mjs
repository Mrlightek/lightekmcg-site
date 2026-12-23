// One recording library across independent piano-roll tracks and the legacy sampler.
// No model, oscillator or network service is used by this note renderer.
import {instrumentLibrary} from './instrument-library.mjs';
import {acousticExpansion,acousticPacks} from './acoustic-expansion.mjs';
import {caribbeanPatches,caribbeanPacks} from './caribbean-samples.mjs';
const legacyNames={contrabass:['Double bass','Bowed','strings'],cello:['Cello section','Sustained vibrato','strings'],tuba:['Tuba','Sustained','brass'],upright:['Upright piano','Hammered','keys'],'bass-drum':['Orchestral bass drum','Hit','percussion'],snare:['Orchestral snare','Hit','percussion'],triangle:['Triangle','Muted hit','percussion'],claves:['Claves','Hit','percussion']};
export const performancePatches=[...instrumentLibrary.map(p=>{const [instrument,articulation,family]=legacyNames[p.id];return {...p,instrument,articulation,family,samples:p.samples.map(s=>({...s,velocityLayer:2}))};}),...acousticExpansion,...caribbeanPatches];
export const getPatch=id=>performancePatches.find(p=>p.id===id);
export const articulations=id=>{const p=getPatch(id);return p?performancePatches.filter(x=>x.instrument===p.instrument):[];};
const packs=new Map(),audioCache=new Map();
async function packBytes(name){
  if(!packs.has(name)){
    const m=[...acousticPacks,...caribbeanPacks].find(p=>p.name===name);if(!m)throw Error('Invalid instrument pack.');
    const promise=fetch('assets/instruments/'+name).then(async r=>{if(!r.ok)throw Error('Missing instrument pack '+name);const b=await r.arrayBuffer();if(b.byteLength!==m.bytes)throw Error('Incomplete instrument pack.');if(globalThis.crypto?.subtle){const h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');if(h!==m.sha256)throw Error('Instrument pack checksum failed.');}return b;});
    packs.set(name,promise);promise.catch(()=>packs.delete(name));
  }
  return packs.get(name);
}
export async function recordingBytes(s){
  if(s.pack){const b=await packBytes(s.pack);if(s.offset<0||s.bytes<1||s.offset+s.bytes>b.byteLength)throw Error('Invalid acoustic recording range.');return b.slice(s.offset,s.offset+s.bytes);}
  const r=await fetch(s.path);if(!r.ok)throw Error('Missing instrument recording.');return r.arrayBuffer();
}
export function chooseRecording(patch,pitch,velocity,index=0){
  const all=patch.samples;if(!all?.length)throw Error('No recorded instrument layers.');
  const pitched=all[0].root!==null;let candidates=all;if(pitched){const delta=Math.min(...all.map(s=>Math.abs(s.root-pitch)));candidates=all.filter(s=>Math.abs(s.root-pitch)===delta);const root=candidates[0].root;candidates=candidates.filter(s=>s.root===root);}
  const layers=[...new Set(candidates.map(s=>s.velocityLayer??2))].sort((a,b)=>a-b);
  const requested=layers[Math.min(layers.length-1,Math.floor(Math.max(0,Math.min(.9999,velocity))*layers.length))];
  candidates=candidates.filter(s=>(s.velocityLayer??2)===requested);
  return candidates[index%candidates.length];
}
async function decoded(s,decodeBytes){
  const key=s.pack?s.pack+':'+s.offset:s.path;
  if(!audioCache.has(key)){
    const promise=recordingBytes(s).then(decodeBytes);audioCache.set(key,promise);promise.catch(()=>audioCache.delete(key));
    if(audioCache.size>140)audioCache.delete(audioCache.keys().next().value);
  }
  return audioCache.get(key);
}
export async function prepareInstrument(track,{tempo,from,seconds,decodeBytes,decodeSource,sources}){
  const perf=track.performance;if(!perf)return [];
  const clock=60/tempo,noteStart=n=>Math.max(0,n.beat*clock+(n.offsetMs??0)/1000),selected=perf.notes.map((note,index)=>({note,index})).filter(({note})=>noteStart(note)+note.length*clock>from&&noteStart(note)<from+seconds);
  return Promise.all(selected.map(async({note,index})=>{
    const patch=perf.patch==='custom'?null:getPatch(note.articulation||perf.patch);
    const rec=patch?chooseRecording(patch,note.pitch,note.velocity,index):{root:perf.root};
    const audio=patch?await decoded(rec,decodeBytes):await decodeSource(sources.get(perf.sourceId));
    const ratio=(rec.root===null?1:2**((note.pitch-rec.root)/12))*(perf.sampleRate??1);
    const sourceStart=patch?0:Math.max(0,perf.sampleIn??0),requestedEnd=patch?audio.duration:(perf.sampleOut??audio.duration);
    if(!audio.length||!Number.isFinite(ratio)||ratio<=0||sourceStart>=audio.duration||requestedEnd>audio.duration+2/audio.sampleRate||requestedEnd<=sourceStart)
      throw Error('Instrument recording cannot supply its selected sample range.');
    const sourceEnd=Math.min(audio.duration,requestedEnd),start=noteStart(note),noteDuration=note.length*clock,actual=Math.min(noteDuration,(sourceEnd-sourceStart)/ratio);
    const first=Math.max(from,start),last=Math.min(from+seconds,start+actual);
    return {note,patch,audio,ratio,sourceStart,sourceEnd,start,actual,first,last};
  }));
}
export async function scheduleInstrument(out,input,track,settings){
  const {from}=settings,prepared=settings.prepared??await prepareInstrument(track,settings);
  for(const {note,patch,audio,ratio,sourceStart,sourceEnd,start,actual,first,last} of prepared){
    if(last<=first)continue;
    const elapsed=first-start,at=first-from,finish=last-from;
    const env=out.createGain(),src=out.createBufferSource(),velocity=Math.max(.02,note.velocity);
    // Preserve recorded dynamic differences; velocity scales them without individual peak normalization.
    const percussive=patch&&(patch.family.includes("percussion")||patch.id==="tenor-pan"||patch.id==="clean-guitar"||patch.id.startsWith("bass-"));
    const attack=Math.min(percussive?.0015:.008,actual*.1),release=Math.min(percussive?.045:.10,actual*.28);
    const value=t=>.72*velocity*Math.max(0,Math.min(1,t/attack,(actual-t)/release));
    src.buffer=audio;src.playbackRate.value=ratio;src.connect(env);env.connect(input);
    env.gain.setValueAtTime(value(elapsed),at);
    for(const point of [attack,actual-release,actual])if(point>elapsed&&point<last-start)env.gain.linearRampToValueAtTime(value(point),start+point-from);
    env.gain.linearRampToValueAtTime(value(last-start),finish);
    const avail=Math.min((last-first)*ratio,sourceEnd-sourceStart-elapsed*ratio);if(avail>0)src.start(at,sourceStart+elapsed*ratio,avail);
  }
}

// A live recorded voice shares the very same patch selection and decoded buffers as the bounce.
export async function liveRecordingVoice(ctx,track,pitch,velocity,decodeBytes,decodeSource,sources,index=0){
 const perf=track.performance;if(!perf)throw Error('Choose an instrument.');
 const patch=perf.patch==='custom'?null:getPatch(perf.patch),rec=patch?chooseRecording(patch,pitch,velocity,index):{root:perf.root};
 const audio=patch?await decoded(rec,decodeBytes):await decodeSource(sources.get(perf.sourceId));
 const src=ctx.createBufferSource(),env=ctx.createGain(),pan=ctx.createStereoPanner(),gain=ctx.createGain();src.buffer=audio;src.playbackRate.value=(rec.root===null?1:2**((pitch-rec.root)/12))*(perf.sampleRate??1);
 const sourceStart=patch?0:Math.max(0,perf.sampleIn??0),sourceEnd=patch?audio.duration:Math.min(audio.duration,perf.sampleOut??audio.duration);
 src.connect(env);env.connect(pan);pan.connect(gain);gain.connect(ctx.destination);
 pan.pan.value=track.pan??0;gain.gain.value=Math.min(.9,10**((track.gainDb??0)/20)*.65);
 const now=ctx.currentTime;env.gain.setValueAtTime(0,now);env.gain.linearRampToValueAtTime(.72*velocity,now+.003);
 src.start(0,sourceStart,Math.max(0,sourceEnd-sourceStart));let finished=false;src.onended=()=>{finished=true;src.disconnect();env.disconnect();pan.disconnect();gain.disconnect();};
 return {release:()=>{if(finished)return;const at=Math.max(ctx.currentTime,now+.085);try{env.gain.cancelScheduledValues(at);env.gain.setTargetAtTime(0,at,.023);src.stop(at+.12);}catch{}},duration:(sourceEnd-sourceStart)/src.playbackRate.value};
}
