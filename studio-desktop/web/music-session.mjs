import {mixTracks} from './output-inputs.mjs';
import {validateRhythm,rhythmEnd,rhythmEvents,copyRhythm,phraseBars} from './rhythm-pattern.mjs';
import {getPatch,articulations,prepareInstrument,scheduleInstrument,liveRecordingVoice} from './acoustic-performance.mjs';
import {validateMastering,connectMaster,applyMastering} from './music-mastering.mjs';
import {defaultTrackFX,validateTrackProduction,validateArrangement,applyAutomation,createRoomBus,connectTrackEffects} from './music-production.mjs';
// Native, offline stereo sessions. Project data owns source references, regions and mixer.
// Built-in recordings are label masters, not falsely labelled isolated instrument stems.
export const musicRate=48000, maxSessionSeconds=300;
const uid=()=>crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join('-');
const safeNum=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const safeText=(s,n=100)=>typeof s==='string'&&s.length>0&&s.length<=n;
const fail=s=>{throw Error(s);};
export const emptySession=()=>({version:1,tempo:90,sources:[],tracks:[],masterDb:0,pictureEnabled:false,pictureOffset:0});
export const newTrack=(name='Audio track')=>({id:uid(),name,gainDb:0,pan:0,low:0,mid:0,high:0,compress:false,mute:false,solo:false,clips:[]});
export function newInstrumentTrack(patch,source=null,root=60){
 const p=getPatch(patch);if(!p&&!(patch==='custom'&&source))fail('Choose a sampled instrument.');
 return {...newTrack(p?p.instrument:source.title),performance:{patch,notes:[],...(source?{sourceId:source.id,root}:{})}};
}
export function newRhythmTrack(pattern,startBeat=0,name='Rhythm'){validateRhythm(pattern);return {...newTrack(name),rhythm:{startBeat,pattern:copyRhythm(pattern)}};}
export const newNote=(pitch,beat,length=.5,velocity=.76)=>({id:uid(),pitch,beat,length,velocity});
export const newClip=(source,start=0)=>({id:uid(),sourceId:source.id,start,in:0,out:source.duration,rate:1,gainDb:0,fadeIn:0,fadeOut:0});
export function sessionSeconds(s){const tempo=s.tempo??90;return Math.max(0,(s.lengthBeats??0)*60/tempo,...s.tracks.flatMap(t=>[...t.clips.map(c=>c.start+(c.out-c.in)/c.rate),...(t.rhythm?[rhythmEnd(t)*60/tempo]:[]),...(t.performance?.notes??[]).map(n=>Math.max(0,n.beat*60/tempo+(n.offsetMs??0)/1000)+n.length*60/tempo)]))+(s.tail??0);}
export function validateSession(s){
  if(!s||s.version!==1||!Array.isArray(s.sources)||s.sources.length>40||!Array.isArray(s.tracks)||s.tracks.length>32||
    !safeNum(s.masterDb,-48,12)||typeof s.pictureEnabled!=='boolean'||!safeNum(s.pictureOffset,0,maxSessionSeconds))fail('Invalid music session.');
  if(!safeNum(s.tempo??90,40,240))fail('Invalid session tempo.');validateMastering(s.mastering);validateArrangement(s);if(s.rhythmDraft!==undefined)validateRhythm(s.rhythmDraft);
  const ids=new Set(),sources=new Map();let bytes=0;
  for(const a of s.sources){
    if(!safeText(a.id)||ids.has(a.id)||!safeText(a.title)||!safeNum(a.duration,.01,maxSessionSeconds))fail('Invalid source recording.');
    if(a.kind==='embedded'){if(typeof a.data!=='string'||!/^data:audio\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(a.data))fail('Choose an embedded audio recording.');bytes+=a.data.length;if(bytes>48_000_000)fail('Music recordings exceed the project storage budget.');}
    else fail('Unknown recording type.');
    if(a.peaks!==undefined&&(!Array.isArray(a.peaks)||a.peaks.length>160||a.peaks.some(v=>!safeNum(v,0,1))))fail('Invalid waveform.');
    ids.add(a.id);sources.set(a.id,a);
  }
  const checkRhythmSources=p=>{for(const l of p.lanes)if(l.patch==='custom'){const a=sources.get(l.sourceId);if(!a)fail('A rhythm sample is missing.');if((l.trimIn??0)>=a.duration|| (l.trimOut??a.duration)>a.duration+.00001)fail('A rhythm sample trim exceeds its recording.');}};if(s.rhythmDraft)checkRhythmSources(s.rhythmDraft);
  let clips=0,notes=0;
  for(const t of s.tracks){
    if(!safeText(t.id)||ids.has(t.id)||!safeText(t.name)||!safeNum(t.gainDb,-48,12)||!safeNum(t.pan,-1,1)||
      !['low','mid','high'].every(k=>safeNum(t[k],-18,18))||!['compress','mute','solo'].every(k=>typeof t[k]==='boolean')||!Array.isArray(t.clips))fail('Invalid mixer channel.');
    ids.add(t.id);validateTrackProduction(t);
    if(t.rhythm!==undefined){if(t.performance!==undefined||t.clips.length||!t.rhythm||!safeNum(t.rhythm.startBeat,0,1200))fail('Keep rhythm on its own track.');validateRhythm(t.rhythm.pattern);checkRhythmSources(t.rhythm.pattern);}
    if(t.performance!==undefined){
      const perf=t.performance,patch=perf&&getPatch(perf.patch);
      if(!perf||(!patch&&(perf.patch!=='custom'||!sources.has(perf.sourceId)||!Number.isInteger(perf.root)||!safeNum(perf.root,0,127)))||!Array.isArray(perf.notes))fail('Invalid instrument track.');
      for(const n of perf.notes){
        if(++notes>8192||!safeText(n.id)||ids.has(n.id)||!Number.isInteger(n.pitch)||!safeNum(n.pitch,0,127)||!safeNum(n.beat,0,1200)||!safeNum(n.length,.03125,64)||!safeNum(n.velocity,.01,1)||(n.offsetMs!==undefined&&!safeNum(n.offsetMs,-80,80))||(n.articulation!==undefined&&(!patch||!articulations(perf.patch).some(a=>a.id===n.articulation))))fail('Invalid piano-roll note.');
        ids.add(n.id);
      }
    }
    for(const c of t.clips){
      const a=sources.get(c.sourceId);if(++clips>256||!safeText(c.id)||ids.has(c.id)||!a||!safeNum(c.start,0,maxSessionSeconds)||
        !safeNum(c.in,0,a.duration-.01)||!safeNum(c.out,c.in+.01,a.duration)||!safeNum(c.rate,.5,2)||
        !safeNum(c.gainDb,-48,12)||!safeNum(c.fadeIn,0,(c.out-c.in)/c.rate)||!safeNum(c.fadeOut,0,(c.out-c.in)/c.rate)||
        c.fadeIn+c.fadeOut>(c.out-c.in)/c.rate+1e-6)fail('Invalid clip range, speed or gain.');
      ids.add(c.id);
    }
  }
  if(s.markers?.some(m=>m.beat*60/(s.tempo??90)>=sessionSeconds(s)-(s.tail??0)))fail('Section markers must fall inside the arrangement.');
  if(sessionSeconds(s)>maxSessionSeconds+.00001)fail('Keep music sessions within five minutes.');
  return s;
}
export function addRecording(s,source){
  let a=s.sources.find(x=>source.labelId&&x.labelId===source.labelId);
  const sources=a?s.sources:[...s.sources,a={...source,id:uid()}];
  const track=newTrack(a.title);track.clips.push(newClip(a));const tracks=[...s.tracks,track];
  validateSession({...s,sources,tracks});Object.assign(s,{sources,tracks});return s;
}
export function replaceClip(s,trackId,clipId,changes){
  const t=s.tracks.find(t=>t.id===trackId),c=t?.clips.find(c=>c.id===clipId);if(!c)fail('Select an audio region.');
  const next={...c,...changes};
  validateSession({...s,tracks:s.tracks.map(track=>track===t?{...t,clips:t.clips.map(clip=>clip===c?next:clip)}:track)});
  Object.assign(c,changes);return s;
}
export function splitClip(s,trackId,clipId,at){
  const t=s.tracks.find(t=>t.id===trackId),c=t?.clips.find(c=>c.id===clipId);if(!c)fail('Select an audio region.');
  const src=c.in+(at-c.start)*c.rate;if(src<c.in+.01||src>c.out-.01)fail('Split inside the region.');
  const left=at-c.start,right=(c.out-src)/c.rate;
  const b={...c,id:uid(),start:at,in:src,fadeIn:0,fadeOut:Math.min(c.fadeOut,right)};
  const a={...c,out:src,fadeIn:Math.min(c.fadeIn,left),fadeOut:0};
  validateSession({...s,tracks:s.tracks.map(track=>track===t?{...t,clips:[...t.clips.map(clip=>clip===c?a:clip),b]}:track)});
  Object.assign(c,a);t.clips.push(b);return s;
}
const Cache=new Map();
function decoder(){const C=window.AudioContext||window.webkitAudioContext;return new C({sampleRate:musicRate});}
let clock;
function audioClock(){return clock||=(decoder());}
const decodeBytes=bytes=>new Promise((ok,fail)=>audioClock().decodeAudioData(bytes,ok,fail));
export async function sourceBytes(asset){
  if(asset.kind!=='embedded')fail('Unknown recording type.');
  const r=await fetch(asset.data);if(!r.ok)fail('The audio recording is unavailable.');return r.arrayBuffer();
}
export async function decodeMusicSource(asset){
  const key=asset.data;
  if(!Cache.has(key)){
    const task=sourceBytes(asset).then(decodeBytes);Cache.set(key,task);task.catch(()=>Cache.delete(key));
    if(Cache.size>4)Cache.delete(Cache.keys().next().value);
  }
  return Cache.get(key);
}
export async function importMusicFile(file){
  if(!file||file.size>25_000_000||!file.size)fail('Choose a local recording up to 25 MB.');
  const bytes=await file.arrayBuffer();let audio;try{audio=await decodeBytes(bytes);}catch{fail('Audio format unavailable. Convert to WAV, MP3 or M4A.');}
  if(audio.duration>300||audio.duration<.01||audio.numberOfChannels>2)fail('Choose a mono or stereo recording up to five minutes.');
  const mime=/^audio\/[a-z0-9.+-]+$/i.test(file.type)?file.type:({mp3:'audio/mpeg',m4a:'audio/mp4',mp4:'audio/mp4',wav:'audio/wav',aac:'audio/aac',flac:'audio/flac',ogg:'audio/ogg'}[file.name.split('.').pop().toLowerCase()]||'audio/wav');
  const data=await new Promise((ok,fail)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=fail;r.readAsDataURL(new Blob([file],{type:mime}));});
  const wave=audio.getChannelData(0),peaks=Array.from({length:160},(_,i)=>{let max=0;for(let j=Math.floor(i*wave.length/160);j<Math.floor((i+1)*wave.length/160);j+=8)max=Math.max(max,Math.abs(wave[j]));return Math.min(1,max);});
  Cache.set(data,Promise.resolve(audio));if(Cache.size>4)Cache.delete(Cache.keys().next().value);
  return {id:uid(),kind:'embedded',title:file.name.slice(0,100),data,duration:audio.duration,peaks};
}
const db=x=>10**(x/20);
export async function renderMusicSession(s,{from=0,duration=null,onlyTrack=null}={}){
  validateSession(s);const seconds=duration??Math.max(.02,sessionSeconds(s)-from);
  if(!safeNum(from,0,300)||!safeNum(seconds,.01,300))fail('Invalid output range.');
  // Preserve nearby room and delay tails when starting playback or a bounce from a section.
  const trim=from>0&&s.tracks.some(t=>t.fx?.reverb||t.fx?.delay||t.rhythm?.pattern.lanes.some(l=>l.mix?.fx?.reverb||l.mix?.fx?.delay))?Math.min(4,from):0;from-=trim;const renderSeconds=seconds+trim;
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const tracks=mixTracks(s,onlyTrack);
  if(!Offline)fail("Offline audio rendering is unavailable on this device.");
  // Resolve every audible source and instrument note before allocating the bounce.
  const sourceMap=new Map(s.sources.map(a=>[a.id,a]));
  const settings={tempo:s.tempo??90,from,seconds:renderSeconds,decodeBytes,decodeSource:decodeMusicSource,sources:sourceMap};
  const buffers=new Map(),prepared=new Map(),clipPlans=new Map();
  const resolveClip=async c=>{
    const asset=sourceMap.get(c.sourceId);
    if(!buffers.has(c.sourceId))buffers.set(c.sourceId,decodeMusicSource(asset).catch(()=>{throw Error('Cannot decode recording '+asset.title+'.');}));
    const audio=await buffers.get(c.sourceId);
    if(c.out>audio.duration+2/audio.sampleRate||c.in>=audio.duration)
      fail('Recording '+asset.title+' is shorter than the selected source range. Reimport or trim it.');
    clipPlans.set(c.id,audio);
  };
  const rhythmTrack=(lane,notes)=>({performance:{patch:lane.patch,notes,...(lane.patch==='custom'?{sourceId:lane.sourceId,root:null,sampleIn:lane.trimIn,sampleOut:lane.trimOut,sampleRate:lane.rate}:{})}});
  for(const t of tracks){
    await Promise.all(t.clips.filter(c=>c.start<from+renderSeconds&&c.start+(c.out-c.in)/c.rate>from).map(resolveClip));
    if(t.rhythm){
      const lanes=rhythmEvents(t.rhythm);
      prepared.set(t.id,await Promise.all(lanes.map(async ({lane,notes})=>({lane,notes,notesPlan:await prepareInstrument(rhythmTrack(lane,notes),settings)}))));
    }else prepared.set(t.id,await prepareInstrument(t,settings));
  }
  const out=new Offline(2,Math.max(1,Math.round(renderSeconds*musicRate)),musicRate),master=out.createGain();master.gain.value=db(onlyTrack?0:s.masterDb);connectMaster(out,master,out.destination,onlyTrack?undefined:s.mastering);
  const room=tracks.some(t=>t.fx?.reverb)?createRoomBus(out,master):null;
  function channel(t,destination,roomBus,level=1){
    const input=out.createGain(),gain=out.createGain();applyAutomation(gain.gain,t.automation?.gain,t.gainDb??0,s.tempo??90,from,renderSeconds,x=>db(x)*level);
    let tail=input;
    for(const [type,frequency,value,q] of [['lowshelf',120,t.low,1],['peaking',1200,t.mid,.8],['highshelf',6500,t.high,1]]){if(!value)continue;const f=out.createBiquadFilter();f.type=type;f.frequency.value=frequency;f.gain.value=value;f.Q.value=q;tail.connect(f);tail=f;}
    if(t.compress){const c=out.createDynamicsCompressor();c.threshold.value=t.fx?.threshold??-18;c.ratio.value=t.fx?.ratio??3;c.attack.value=.02;c.release.value=.18;tail.connect(c);tail=c;}
    const pan=out.createStereoPanner();applyAutomation(pan.pan,t.automation?.pan,t.pan??0,s.tempo??90,from,renderSeconds);tail.connect(pan);pan.connect(gain);connectTrackEffects(out,gain,destination,t,roomBus,s.tempo??90);return input;
  }
  for(const t of tracks){
    const input=channel(t,master,room);
    if(t.rhythm){
      const p=t.rhythm.pattern,start=t.rhythm.startBeat,laneRoom=p.lanes.some(l=>l.mix?.fx?.reverb)?createRoomBus(out,input):null;
      await Promise.all(prepared.get(t.id).map(({lane,notes,notesPlan})=>{
        let mix={...lane.mix,pan:lane.pan,gainDb:lane.mix?.gainDb??0};
        if(mix.automation){
          const phrase=phraseBars(p)*4,stop=start+p.bars*4;
          mix.automation=Object.fromEntries(Object.entries(mix.automation).map(([key,points])=>{const values=new Map();for(let beat=start;beat<stop;beat+=phrase)for(const q of points)if(beat+q.beat<=stop)values.set(beat+q.beat,q.value);return [key,[...values].sort((a,b)=>a[0]-b[0]).map(([beat,value])=>({beat,value}))];}));
        }
        const dest=channel(mix,input,laneRoom,lane.level);
        return scheduleInstrument(out,dest,rhythmTrack(lane,notes),{...settings,prepared:notesPlan});
      }));
    }else await scheduleInstrument(out,input,t,{...settings,prepared:prepared.get(t.id)});
    for(const c of t.clips){
      const length=(c.out-c.in)/c.rate,end=c.start+length,first=Math.max(from,c.start),last=Math.min(from+renderSeconds,end);if(last<=first)continue;
      const buffer=clipPlans.get(c.id),src=out.createBufferSource(),envelope=out.createGain();
      const elapsed=first-c.start,at=first-from,finish=last-from;
      const env=t=>db(c.gainDb)*Math.min(1,c.fadeIn?t/c.fadeIn:1,c.fadeOut?(length-t)/c.fadeOut:1);
      src.buffer=buffer;src.playbackRate.value=c.rate;src.connect(envelope);envelope.connect(input);
      envelope.gain.setValueAtTime(env(elapsed),at);
      for(const point of [c.fadeIn,length-c.fadeOut,length])if(point>elapsed&&point<last-c.start)envelope.gain.linearRampToValueAtTime(env(point),c.start+point-from);
      envelope.gain.linearRampToValueAtTime(env(last-c.start),finish);
      const available=Math.min((last-first)*c.rate,buffer.duration-c.in-elapsed*c.rate);if(available>0)src.start(at,c.in+elapsed*c.rate,available);
    }
  }
  let audio=await out.startRendering();
  if(trim){const n=Math.max(1,Math.round(seconds*musicRate)),at=Math.round(trim*musicRate),b=out.createBuffer(2,n,musicRate);for(let c=0;c<2;c++)b.getChannelData(c).set(audio.getChannelData(c).subarray(at,at+n));audio=b;}
  return onlyTrack?audio:applyMastering(audio,s.mastering);
}
export function musicWav(audio,{bits=16}={}){
  if(![16,24].includes(bits))throw Error('Choose 16 or 24-bit PCM.');
  const count=audio.numberOfChannels,frames=audio.length,bytes=bits/8,b=new ArrayBuffer(44+frames*count*bytes),v=new DataView(b),str=(at,s)=>[...s].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)));
  str(0,'RIFF');v.setUint32(4,b.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,count,true);v.setUint32(24,audio.sampleRate,true);v.setUint32(28,audio.sampleRate*count*bytes,true);v.setUint16(32,count*bytes,true);v.setUint16(34,bits,true);str(36,'data');v.setUint32(40,frames*count*bytes,true);
  const ch=Array.from({length:count},(_,i)=>audio.getChannelData(i));let peak=0,at=44;
  for(let i=0;i<frames;i++)for(let k=0;k<count;k++){const x=ch[k][i];peak=Math.max(peak,Math.abs(x));const q=Math.round(Math.min(1,Math.max(-1,x))*(bits===16?32767:8388607));if(bits===16)v.setInt16(at,q,true);else{v.setUint8(at,q&255);v.setUint8(at+1,(q>>8)&255);v.setUint8(at+2,(q>>16)&255);}at+=bytes;}
  const blob=new Blob([b],{type:'audio/wav'});return {blob,peak};
}
export async function playMusicSession(session,from=0,onlyTrack=null,{duration=null,loop=false}={}){
  const ctx=audioClock();await ctx.resume();const audio=await renderMusicSession(session,{from,onlyTrack,duration});const src=ctx.createBufferSource();src.buffer=audio;src.loop=loop;src.connect(ctx.destination);const started=ctx.currentTime;src.start();let ended=false;src.onended=()=>{ended=true;src.disconnect();};
  return {stop:()=>{if(!ended){try{src.stop();}catch{}}},audio,ended:()=>ended,position:()=>from+(loop?(ctx.currentTime-started)%audio.duration:Math.min(audio.duration,ctx.currentTime-started))};
}
let liveIndex=0;
export async function playInstrumentNote(track,pitch,velocity,sources=[]){
  const ctx=audioClock();await ctx.resume();
  return liveRecordingVoice(ctx,track,pitch,velocity,decodeBytes,decodeMusicSource,new Map(sources.map(a=>[a.id,a])),liveIndex++);
}
export async function playAudioBuffer(audio){
 const ctx=audioClock();await ctx.resume();const src=ctx.createBufferSource();src.buffer=audio;src.connect(ctx.destination);src.start();let ended=false;src.onended=()=>{ended=true;src.disconnect();};return {stop:()=>{if(!ended){try{src.stop();}catch{}}},audio};
}
export async function extractMusicSample(asset,clip){
  const t=newTrack('Sample');t.clips=[{...clip,sourceId:asset.id,start:0}];const s={...emptySession(),sources:[asset],tracks:[t]};return renderMusicSession(s);
}
