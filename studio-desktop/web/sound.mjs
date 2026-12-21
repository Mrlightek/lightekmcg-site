import {processAudio} from './lmmi-engine.mjs';
import {mixMotionSignature} from './motion-graphics.mjs';
import {renderedAudio} from './chunk-media.mjs';
import {dialogueWindow,pictureAt,pictureTrack,scoreTrack,timelineCapacity} from './timeline-edit.mjs';
import {thunderCues} from './stage3d-motion.mjs';
import {activeTake,fps} from './project.mjs';
import {channels,drums} from './score.mjs';

import {renderMusicSession} from './music-session.mjs';
import {prepareInstrumentBank,renderSampleNote} from './instrument-library.mjs';

const Context = window.AudioContext || window.webkitAudioContext;
let audioContext;
const audioCache = new Map();
const sampleRate = 48000;
const context = () => audioContext ?? (audioContext = new Context({sampleRate}));

export function toData(blob) {
  return new Promise((resolve,reject) => {
    const reader=new FileReader(); reader.onerror=reject;
    reader.onload=()=>resolve(reader.result); reader.readAsDataURL(blob);
  });
}

export async function decode(source) {
  if (!audioCache.has(source)) {
    const clock = context();
    const promise = fetch(source).then(r=>r.arrayBuffer()).then(bytes=>new Promise((ok,fail)=>{
      clock.decodeAudioData(bytes,ok,fail);
    }));
    audioCache.set(source,promise);
    if(audioCache.size > 16) audioCache.delete(audioCache.keys().next().value);
    promise.catch(()=>audioCache.delete(source));
  }
  return audioCache.get(source);
}


export async function prepareVoiceAudition(scoreProject){
  const clock=context();
  await clock.resume();
  const bank=await prepareInstrumentBank(scoreProject?.scorePattern,decode);
  return (buffer,volume,{offset=0,scoreProject,clipStart=0}={})=>{
    const source=clock.createBufferSource(),gain=clock.createGain();
    source.buffer=buffer;gain.gain.value=volume;
    source.connect(gain);gain.connect(clock.destination);
    let backing,backingEnded=false;
    if(scoreProject?.music&&clipStart+offset<scoreProject.duration){
      const samples=new Float32Array(Math.round(scoreProject.duration*sampleRate));
      mixScore(samples,scoreProject,bank);
      const track=clock.createBuffer(1,samples.length,sampleRate);
      track.getChannelData(0).set(samples);
      backing=clock.createBufferSource();backing.buffer=track;backing.connect(clock.destination);
      backing.onended=()=>{backingEnded=true;backing.disconnect();};
    }
    let ended=false;
    source.onended=()=>{ended=true;source.disconnect();gain.disconnect();};
    const start=clock.currentTime+.03;
    source.start(start,offset);
    if(backing)backing.start(start,clipStart+offset,buffer.duration-offset);
    const stop=()=>{
      if(!ended)source.stop();
      if(backing&&!backingEnded)backing.stop();
    };
    stop.position=()=>Math.min(buffer.duration,offset+Math.max(0,clock.currentTime-start));
    return stop;
  };
}

export function amplitudeCues(audio) {
  const wave=audio.getChannelData(0), stride=Math.round(audio.sampleRate*.067), cues=[];
  for(let i=0;i<wave.length;i+=stride) {
    const end=Math.min(wave.length,i+stride);
    let total=0;
    for(let j=i;j<end;j++) total+=wave[j]**2;
    const rms=Math.sqrt(total/(end-i));
    cues.push({start:i/audio.sampleRate,end:end/audio.sampleRate,value:rms>.06?'D':rms>.018?'B':'X'});
  }
  return cues;
}

function soundSample(target, offset, wave, rate, volume, source=0, length=Infinity) {
  const ratio = rate/sampleRate;
  for(let i=0;i<length&&source+i*ratio<wave.length-1&&offset+i<target.length;i++) {
    const position = source+i*ratio, left=Math.floor(position), mix=position-left;
    target[offset+i] += (wave[left]*(1-mix)+wave[left+1]*mix)*volume;
  }
}

function instrument(voice, t, phase, noise) {
  switch(voice) {
    case 'kick': return Math.sin(2*Math.PI*(47*t+3.2*(1-Math.exp(-t*42))))*Math.exp(-t*15);
    case 'snare': return (noise*.77+Math.sin(2*Math.PI*175*t)*.23)*Math.exp(-t*30);
    case 'hat': return noise*Math.exp(-t*75);
    case 'clap': return noise*(.5+.5*Math.sin(2*Math.PI*57*t))*Math.exp(-t*24);
    case 'bass': return (Math.sin(phase)+.22*Math.sin(phase*2))*Math.exp(-t*5);
    default: return (Math.sin(phase)+.22*Math.sin(phase*4))*Math.exp(-t*4);
  }
}

function score(target,project,bank) {
  const core=window.LightekMusicCore;
  if(!core)throw new Error('Studio Music is unavailable. Launch Studio from its source checkout.');
  const beat=60/project.bpm, bars=Math.ceil(project.duration/(beat*4));
  const notes=(project.scoreNotes??[]).map((pitch,beat)=>({pitch,beat,length:.95,velocity:beat%4===0?.85:.42}));
  const tracks=channels.map(({id})=>({id,instrument:id,notes:[]}));
  const patterns=notes.length?[{id:'keys',bars:4,tracks:[{track_id:'keys',notes}]}]:[];
  const playlist=notes.length?[{pattern_id:'keys',bar:0,repeat:Math.ceil(bars/4),transpose:0,velocity:1}]:[];
  const pattern=project.scorePattern;
  if(pattern) {
    patterns.push({id:'beat',bars:1,tracks:[
      ...drums.map(({id})=>({track_id:id,notes:pattern.steps[id].map(step=>({
        pitch:60,beat:step/4,length:.245,velocity:step%4===0?.88:.65
      }))})),
      {track_id:'bass',notes:pattern.bass.map(({step,pitch})=>({pitch,beat:step/4,length:.245,velocity:.82}))}
    ]});
    for(let bar=0;bar<bars;bar++) {
      if(!pattern.skipBars.includes(bar))playlist.push({pattern_id:'beat',bar,repeat:1,transpose:0,velocity:1});
    }
  }
  const voicing=pattern?.voicing;
  if(['intimate','atmospheric','dance'].includes(voicing)&&notes.length){
    // Three bars of accompaniment. Keep the melody editable on the score lane.
    const pad=voicing==='atmospheric',pan=voicing==='dance';
    const chords=pad?[[45,52,59,64],[41,48,55,60],[48,55,59,62]]:
      [[48,55,64,67],[41,48,57,64],[43,50,59,62]];
    const keys=patterns[0].tracks[0].notes;
    const lead=keys.slice();
    for(const note of lead){
      note.velocity=note.beat%4===0?.83:.61;
      note.length=pan?.54:1.05;
      if(pan&&note.beat%4===1)note.beat-=.25;
      if(note.beat%4===2)keys.push({...note,beat:note.beat+.5,pitch:note.pitch-12,velocity:.29,length:.38});
    }
    chords.forEach((chord,bar)=>chord.forEach((pitch,i)=>{
      for(const offset of pan?[.5,1.75,3.5]:[0]){
        keys.push({beat:bar*4+offset+i*(pan?.009:pad?.085:.045),pitch,length:pan?.36:pad?2.95:1.88,velocity:pan?.22:.30});
      }
    }));
    for(const pitch of [48,55,64])keys.push({pitch,beat:11,length:.95,velocity:.46});
    keys.sort((a,b)=>a.beat-b.beat);
  }
  for(const track of core.expanded({tracks,patterns,playlist})) {
    const voice=track.instrument;
    const level=(pattern?.levels[voice] ?? 1)*project.musicGain*(voice==='keys'?.59:.68);
    if(!level)continue;
    const isDrum=drums.some(({id})=>id===voice);
    let noiseState=0x57e5cafe;
    let sampleIndex=0;
    for(const note of track.notes) {
      const frequency=440*2**((note.pitch-69)/12), angular=2*Math.PI*frequency;
      const start=Math.round(note.beat*beat*sampleRate);
      if(start>=target.length)break;
      const patch=pattern?.instruments?.[voice];
      if(patch&&patch!=='synth'){
        renderSampleNote(target,bank?.get(patch),{start,pitch:note.pitch,
          seconds:beat*note.length*(voice==='keys'?1.36:2.2),velocity:note.velocity,level,index:sampleIndex++});
        continue;
      }
      const seconds=isDrum?(voice==='kick'?.28:voice==='hat'?.09:.19):beat*note.length*(voice==='keys'?1.36:1);
      const length=Math.min(target.length-start,Math.round(seconds*sampleRate));
      const attack=voice==='keys'?.04:voice==='bass'?.008:.002, release=voice==='keys'?.45:.02;
      for(let p=0;p<length;p++) {
        const t=p/sampleRate, remaining=(voice==='keys'?target.length-start-p:length-p)/sampleRate;
        noiseState^=noiseState<<13;noiseState^=noiseState>>>17;noiseState^=noiseState<<5;
        const noise=(noiseState>>>0)/2147483648-1;
        const env=Math.min(1,t/attack,remaining/release)*level*note.velocity;
        let sample=instrument(voice,t,angular*t,noise);
        if(voice==='keys'&&voicing){
          const a=angular*t;
          if(voicing==='dance'){
            sample=(Math.sin(a)+.48*Math.sin(2.008*a)+.18*Math.sin(3.018*a))*Math.exp(-5*t);
          }else{
            const pad=voicing==='atmospheric';
            sample=(.63*Math.sin(a)+.39*Math.sin(a*1.003)+.25*Math.sin(2*a)*Math.exp(-3*t)
              +.14*Math.sin(3.01*a)*Math.exp(-7*t))*Math.exp(-(pad?1.65:2.85)*t);
          }
        }
        target[start+p]+=env*sample;
      }
    }
  }
}

export function wav(samples,rate=sampleRate) {
  const out=new ArrayBuffer(44+samples.length*2), view=new DataView(out);
  const chars=(offset,string)=>[...string].forEach((s,i)=>view.setUint8(offset+i,s.charCodeAt(0)));
  chars(0,'RIFF'); view.setUint32(4,out.byteLength-8,true); chars(8,'WAVE'); chars(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true); chars(36,'data');
  view.setUint32(40,samples.length*2,true);
  samples.forEach((v,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,v))*32767,true));
  return new Blob([out],{type:'audio/wav'});
}


export async function monoVoiceWav(audio){
  const hz=24000, Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const clock=new Offline(1,Math.max(1,Math.round(audio.duration*hz)),hz);
  const source=clock.createBufferSource();
  source.buffer=audio;source.connect(clock.destination);source.start();
  const mono=await clock.startRendering();
  return wav(mono.getChannelData(0),hz);
}

function mixScore(output,project,bank){
  const rows=project.lmmi?.specifications;
  if(rows?.some(r=>r.kind==="LMMI.Note")&&!rows.some(r=>r.kind==="LMMI.Arrangement"||r.kind==="LMMI.Harmony"))return;
  if(!project.scoreClips){score(output,project,bank);return;}
  const clips=scoreTrack(project);
  if(!clips.length)return;
  const samplesPerFrame=sampleRate/fps;
  const source=new Float32Array(Math.max(...clips.map(clip=>clip.inFrame+clip.length))*samplesPerFrame);
  score(source,{...project,duration:source.length/sampleRate},bank);
  for(const clip of clips){
    const start=clip.start*samplesPerFrame,from=clip.inFrame*samplesPerFrame;
    const count=Math.min(clip.length*samplesPerFrame,output.length-start);
    for(let i=0;i<count;i++)output[start+i]+=source[from+i];
  }
}

// A recorded score region uses the same native instrument renderer as picture
// scoring, without the surrounding dialogue, soundtrack or other scene Foley.
export async function bouncePatternSource(project,bars){
  if(!Number.isInteger(bars)||bars<1||bars>16)throw Error('Choose 1–16 bars.');
  const duration=bars*240/project.bpm,output=new Float32Array(Math.round(duration*sampleRate));
  mixScore(output,{...project,duration,scoreClips:undefined,scoreNotes:[]},await prepareInstrumentBank(project.scorePattern,decode));
  return wav(output);
}

async function mixRenderedAudio(output,project){
  if(!project.shots?.some(shot=>shot.media?.generatedAudio))return;
  const samplesPerFrame=sampleRate/fps,clock=context(),cache=new Map(),track=pictureTrack(project);
  for(let frame=0;frame<timelineCapacity(project);frame++){
    const clip=pictureAt(project,frame/fps,track),media=clip?.item.media;
    if(!media?.generatedAudio)continue;
    const key=media.episodeId+'/'+media.id;
    if(!cache.has(key))cache.set(key,await clock.decodeAudioData(await renderedAudio(media)));
    const buffer=cache.get(key);
    const source=(frame-clip.start+clip.inFrame)*buffer.sampleRate/fps;
    for(let channel=0;channel<buffer.numberOfChannels;channel++)soundSample(output,frame*samplesPerFrame,
      buffer.getChannelData(channel),buffer.sampleRate,.84/buffer.numberOfChannels,source,samplesPerFrame);
  }
}

export async function performanceStems(project){
  if(!project.lmmi||guardianAudio(project))throw Error('Use a mono LMMI scene to print stems.');
  const tracks={};
  await mixSamples(project,true,tracks);
  if(!tracks.mix)throw Error('No active LMMI operations.');
  return tracks;
}

async function mixSamples(project,includeGuardian=true,tracks) {
  const output=new Float32Array(Math.round(project.duration*sampleRate));
  let bank;
  if(project.music){
    bank=await prepareInstrumentBank(project.scorePattern,decode);
    mixScore(output,project,bank);
    const voice=project.scorePattern?.voicing;
    if(voice){
      const delay=Math.round(sampleRate*45/project.bpm);
      for(let i=0;i<output.length;i++){
        const wet=i>=delay?output[i-delay]*(voice==='atmospheric'?.29:.11):0;
        output[i]=(output[i]+wet)*Math.min(1,(output.length-i)/(.27*sampleRate));
      }
    }
  }
  if(project.motionGraphics){
    mixMotionSignature(output,project.motionGraphics,sampleRate);
    let position=0;
    for(const card of project.motionGraphics.cards){
      if(includeGuardian&&card.kind==='guardian'&&card.sound){
        const buffer=await decode(card.sound.source),offset=Math.round(position*sampleRate),length=Math.round(card.seconds*sampleRate);
        for(let ch=0;ch<buffer.numberOfChannels;ch++)
          soundSample(output,offset,buffer.getChannelData(ch),buffer.sampleRate,card.sound.gain/buffer.numberOfChannels,0,length);
      }
      position+=card.seconds;
    }
  }
  const storm=project.use3D!==false?project.stage3d?.storm:null;
  for(const cue of thunderCues(storm,project.duration)){
    const offset=Math.round((cue+.28)*sampleRate);
    let low=0,seed=(offset|0)+897;
    for(let i=0;i<2*sampleRate&&offset+i<output.length;i++){
      seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
      const t=i/sampleRate,noise=(seed>>>0)/2147483648-1;
      low+=(noise-low)*.022;
      const rumble=low*.83+Math.sin(t*211)*Math.exp(-t*4)*.16;
      output[offset+i]+=rumble*storm.strength/100*Math.min(1,t*60)*Math.exp(-t*2.2);
    }
  }
  const bound=new Map();
  for(const row of project.lmmi?.specifications??[]){
    if(row.kind!=='LMMI.GlottalPhonationModel'||row.values.text==='…')continue;
    const record=project.lmmiTakes?.[row.id];
    if(record?.lineId&&record.lineId===row.values.recordedLine)bound.set(record.lineId,record.voice);
  }
  for(const line of project.lines) {
    const take=activeTake(line);
    if(bound.has(line.id)){
      if(bound.get(line.id)!==take?.id)throw Error('Reapply the LMMI recording after changing active takes.');
      continue;
    }
    if(!take) continue;
    const audio=await decode(take.audio);
    const gain=.84*(line.level ?? 1)/audio.numberOfChannels, offset=Math.round(line.start*sampleRate);
    const window=dialogueWindow(line,take);
    for(let channel=0;channel<audio.numberOfChannels;channel++) {
      soundSample(output,offset,audio.getChannelData(channel),audio.sampleRate,gain,
        window.start*audio.sampleRate,Math.round(window.length*sampleRate));
    }
  }
  await mixRenderedAudio(output,project);
  return processAudio(project,output,sampleRate,bank,tracks);
}

// Preserve recorded cue stereo in the single-scene preview and export. Existing
// voice, score and Foley sources remain centered. Legacy editorial PCM chunks
// retain their original mono contract.
export const guardianAudio=project=>Boolean(project.musicSession?.pictureEnabled||project.motionGraphics?.cards.some(card=>card.kind==='guardian'&&card.sound));
const sequenceStereo=clips=>clips.some(clip=>guardianAudio(clip.scene));
async function mixChannels(project,stereo){
  if(!stereo)return [await mixSamples(project)];
  if(guardianAudio(project))return stereoSamples(project);
  const mono=await mixSamples(project);return [mono,mono];
}
const channelWave=channels=>channels.length===2?stereoWav(channels):wav(channels[0]);
async function stereoSamples(project){
  const center=await mixSamples(project,false),channels=[center.slice(),center.slice()];
  let position=0;
  if(project.musicSession?.pictureEnabled){
    const audio=await renderMusicSession(project.musicSession,{from:project.musicSession.pictureOffset,duration:project.duration});
    for(let ch=0;ch<2;ch++){const wave=audio.getChannelData(ch);for(let i=0;i<Math.min(wave.length,channels[ch].length);i++)channels[ch][i]+=wave[i];}
  }
  for(const card of project.motionGraphics?.cards??[]){
    if(card.kind==='guardian'&&card.sound){
      const buffer=await decode(card.sound.source),offset=Math.round(position*sampleRate),length=Math.round(card.seconds*sampleRate);
      for(let ch=0;ch<2;ch++)soundSample(channels[ch],offset,buffer.getChannelData(Math.min(ch,buffer.numberOfChannels-1)),buffer.sampleRate,card.sound.gain,0,length);
    }
    position+=card.seconds;
  }
  return channels;
}
function stereoWav(channels){
  const length=channels[0].length,out=new ArrayBuffer(44+length*4),v=new DataView(out);
  const chars=(offset,word)=>[...word].forEach((c,i)=>v.setUint8(offset+i,c.charCodeAt(0)));
  chars(0,'RIFF');v.setUint32(4,out.byteLength-8,true);chars(8,'WAVE');chars(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);
  v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*4,true);v.setUint16(32,4,true);
  v.setUint16(34,16,true);chars(36,'data');v.setUint32(40,length*4,true);
  for(let i=0;i<length;i++)for(let ch=0;ch<2;ch++)v.setInt16(44+i*4+ch*2,Math.max(-1,Math.min(1,channels[ch][i]))*32767,true);
  return new Blob([out],{type:'audio/wav'});
}

// Local soundtrack excerpt: preserve stereo and one constant speed, store
// only the bounded finished cue in the canonical project, not a whole song.
export function cutGuardianCue(buffer,{start=0,rate=1,seconds=8,fadeIn=.18,fadeOut=.65,leadLift=1,impactAt=4.55,cinematic=false}={}){
  const sr=buffer?.sampleRate,frames=buffer?.length,channels=buffer?.numberOfChannels;
  if(!Number.isFinite(sr)||sr<8000||sr>192000||!Number.isInteger(frames)||frames<1||
     !Number.isInteger(channels)||channels<1||channels>2||
     !Number.isFinite(start)||start<0||!Number.isFinite(rate)||rate<.5||rate>1.25||
     !Number.isFinite(seconds)||seconds<6||seconds>20||start+seconds*rate>frames/sr+1e-6||
     !Number.isFinite(fadeIn)||!Number.isFinite(fadeOut)||fadeIn<0||fadeOut<0||fadeIn+fadeOut>seconds||
     !Number.isFinite(leadLift)||leadLift<1||leadLift>2.5||!Number.isFinite(impactAt)||impactAt<0||impactAt>20)
    throw Error('Choose a complete soundtrack excerpt within the source duration, using 50–125% speed and mono or stereo audio.');
  const length=Math.round(seconds*sampleRate),result=[new Float32Array(length),new Float32Array(length)];
  const sources=[buffer.getChannelData(0),buffer.getChannelData(channels-1)];
  const ramp=x=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,x)));
  let peak=0;
  for(let i=0;i<length;i++){
    const t=i/sampleRate,u=(start+t*rate)*sr,j=Math.floor(u),f=u-j;
    const pre=Math.max(0,Math.min(1,(impactAt-t)/Math.max(.01,impactAt*.72)));
    const lift=1+(leadLift-1)*pre;
    const env=(fadeIn?ramp(t/fadeIn):1)*(fadeOut?ramp((seconds-t)/fadeOut):1)*lift;
    for(let ch=0;ch<2;ch++){
      const a=sources[ch],v=((a[j]??0)*(1-f)+(a[Math.min(frames-1,j+1)]??0)*f)*env;
      if(!Number.isFinite(v))throw Error('The soundtrack contains invalid decoded samples.');
      result[ch][i]=v;peak=Math.max(peak,Math.abs(v));
    }
  }
  if(cinematic){
    // Second-order Butterworth subsonic high-pass, independent stereo state.
    const w=2*Math.PI*24/sampleRate,cos=Math.cos(w),alpha=Math.sin(w)*Math.SQRT1_2,a0=1+alpha,
      b0=(1+cos)/(2*a0),b1=-(1+cos)/a0,b2=b0,a1=-2*cos/a0,a2=(1-alpha)/a0;
    peak=0;
    for(const ch of result){let z1=0,z2=0;for(let i=0;i<ch.length;i++){const x=ch[i],y=b0*x+z1;z1=b1*x-a1*y+z2;z2=b2*x-a2*y;ch[i]=y;peak=Math.max(peak,Math.abs(y));}}
  }
  // Attenuation only for ordinary imports, peak matching for a cinematic mix.
  if(cinematic&&peak>1e-8){for(const ch of result)for(let i=0;i<ch.length;i++)ch[i]*=.855/peak;}
  else if(peak>.88)for(const ch of result)for(let i=0;i<ch.length;i++)ch[i]*=.88/peak;
  return stereoWav(result);
}
export async function importGuardianCue(file,settings){
  if(!file||!Number.isFinite(file.size)||file.size<1||file.size>30_000_000)
    throw Error('Choose a local audio or MP4 source no larger than 30 MB.');
  // Decode transiently (never store the entire copyrighted recording or cache
  // a multi-minute decoded buffer). Container/codec support is platform-specific.
  let buffer;
  try{
    const bytes=await file.arrayBuffer(),clock=context();
    buffer=await new Promise((ok,fail)=>clock.decodeAudioData(bytes,ok,fail));
  }catch{throw Error('This audio container could not be decoded locally. Export the soundtrack as WAV, M4A or MP3 and try again.');}
  return cutGuardianCue(buffer,settings);
}


function renderWave(samples,from,to,lead){
  const selected=samples.subarray(from*sampleRate/fps,to*sampleRate/fps);
  const prefix=Math.round(lead*sampleRate);
  if(!prefix)return wav(selected);
  const out=new Float32Array(prefix+selected.length);
  out.set(selected,prefix);
  return wav(out);
}
export async function makeMix(project,from=0,to=Infinity,lead=0,ranges=null) {
  if(guardianAudio(project)){
    const channels=await stereoSamples(project),scale=sampleRate/fps,offset=Math.round(lead*sampleRate);
    const spans=ranges??[[from,Math.min(to,project.duration*fps)]];
    const length=offset+spans.reduce((a,[b,c])=>a+(c-b)*scale,0);
    return stereoWav(channels.map(channel=>{const dst=new Float32Array(length);let at=offset;
      for(const [a,b] of spans){const chunk=channel.subarray(a*scale,b*scale);dst.set(chunk,at);at+=chunk.length}return dst}));
  }
  const samples=await mixSamples(project);
  if(!ranges)return renderWave(samples,from,to,lead);
  const scale=sampleRate/fps;
  let offset=Math.round(lead*sampleRate);
  const length=ranges.reduce((total,[a,b])=>total+(b-a)*scale,offset);
  const output=new Float32Array(length);
  for(const [a,b] of ranges){
    const chunk=samples.subarray(a*scale,b*scale);
    output.set(chunk,offset);offset+=chunk.length;
  }
  return wav(output);
}

async function* mixedEditorialChunks(positions,from,to,windowFrames,stereo=sequenceStereo(positions.map(p=>p.clip)),cache=new Map()){
  const perFrame=sampleRate/fps;
  for(let start=from;start<to;start+=windowFrames){
    const end=Math.min(to,start+windowFrames), output=Array.from({length:stereo?2:1},()=>new Float32Array((end-start)*perFrame));
    const active=positions.filter(position=>position.start<end&&position.end>start);
    const needed=new Set(active.map(position=>position.clip.scene));
    for(const scene of cache.keys())if(!needed.has(scene))cache.delete(scene);
    for(const {clip,start:record,end:finish} of active){
      if(!cache.has(clip.scene))cache.set(clip.scene,await mixChannels(clip.scene,stereo));
      const raw=cache.get(clip.scene);
      const first=Math.max(start,record),last=Math.min(end,finish);
      const input=(clip.inFrame+first-record)*perFrame,destination=(first-start)*perFrame;
      const length=(last-first)*perFrame, fade=Math.min(Math.round(sampleRate*.004),(finish-record)*perFrame/2);
      for(let i=0;i<length;i++){
        const relative=(first-record)*perFrame+i, remaining=(finish-first)*perFrame-i-1;
        const gain=Math.min(1,relative/fade,remaining/fade);
        for(let c=0;c<output.length;c++)output[c][destination+i]+=raw[c][input+i]*gain;
      }
    }
    yield {start,end,output};
  }
}

export async function prepareEditorialPlayback(positions,from,to){
  const clock=context();
  await clock.resume();
  const chunks=mixedEditorialChunks(positions,from,to,6*fps);
  let next=await chunks.next();
  return offset=>{
    const start=clock.currentTime+.05, sources=new Set();
    let active=true,pending=false,heard=offset;
    function schedule(){
      if(!active||pending||next.done||next.value.start/fps>heard+7)return;
      const {output,start:frame}=next.value;
      const when=start+frame/fps-offset, passed=Math.max(0,clock.currentTime-when);
      if(passed<output[0].length/sampleRate){
        const buffer=clock.createBuffer(output.length,output[0].length,sampleRate),source=clock.createBufferSource();
        output.forEach((ch,i)=>buffer.copyToChannel(ch,i));
        source.buffer=buffer;source.connect(clock.destination);
        source.onended=()=>{sources.delete(source);source.disconnect();};
        source.start(Math.max(when,clock.currentTime),passed);
        sources.add(source);
      }
      pending=true;
      chunks.next().then(chunk=>{next=chunk;pending=false;}).catch(()=>{pending=false;active=false;});
    }
    schedule();
    return {time(now){
      const stamp=clock.getOutputTimestamp?.();
      const current=stamp?.performanceTime>0?Math.min(clock.currentTime,stamp.contextTime+(now-stamp.performanceTime)/1000):
        clock.currentTime-(clock.baseLatency||0)-(clock.outputLatency||0);
      heard=Math.max(heard,offset+current-start);schedule();return heard;
    },stop(){
      active=false;
      for(const source of sources){source.stop();source.disconnect();}
      sources.clear();
      void chunks.return();
    }};
  };
}

export async function* editorialWaveChunks(positions,from,to,lead=0,stereo=sequenceStereo(positions.map(p=>p.clip))){
  if(lead>0)yield channelWave(Array.from({length:stereo?2:1},()=>new Float32Array(Math.round(sampleRate*lead)))).slice(44);
  for await(const {output} of mixedEditorialChunks(positions,from,to,6*fps,stereo))yield channelWave(output).slice(44);
}

export async function* episodeWaveChunks(positions,from,to,lead=0,stereo=sequenceStereo(positions.map(p=>p.clip))){
  if(lead>0)yield channelWave(Array.from({length:stereo?2:1},()=>new Float32Array(Math.round(sampleRate*lead)))).slice(44);
  for(const {clip,start,end} of positions){
    const first=Math.max(from,start),last=Math.min(to,end);
    if(last<=first)continue;
    const raw=await mixChannels(clip.scene,stereo);
    const selected=raw.map(ch=>ch.slice((first-start+clip.inFrame)*sampleRate/fps,(last-start+clip.inFrame)*sampleRate/fps));
    const fade=Math.min(Math.round(sampleRate*.004),Math.floor(selected[0].length/2));
    for(const ch of selected)for(let i=0;i<fade;i++){
      ch[i]*=i/fade;ch[ch.length-1-i]*=i/fade;
    }
    for(let i=0;i<selected[0].length;i+=6*sampleRate)yield channelWave(selected.map(ch=>ch.subarray(i,i+6*sampleRate))).slice(44);
  }
}

export async function prepareEpisodePlayback(positions,frame){
  const clock=context();
  await clock.resume();
  const first=positions.findIndex(entry=>frame<entry.end);
  const buffers=new Map(),playing=new Set(),stereo=sequenceStereo(positions.map(p=>p.clip));
  const load=index=>{
    if(!positions[index])return Promise.resolve(null);
    if(!buffers.has(index)){
      const {clip}=positions[index];
      buffers.set(index,mixChannels(clip.scene,stereo).then(samples=>{
        const data=samples.map(ch=>ch.subarray(clip.inFrame*sampleRate/fps,clip.outFrame*sampleRate/fps));
        const buffer=clock.createBuffer(data.length,data[0].length,sampleRate);
        data.forEach((ch,i)=>buffer.copyToChannel(ch,i));
        return buffer;
      }));
    }
    return buffers.get(index);
  };
  const initial=await load(first);
  return offset=>{
    if(!initial)throw new Error('The episode has no media at this time.');
    const start=clock.currentTime+.05;
    let active=true, scheduled=first, heard=offset;
    function schedule(buffer,index){
      if(!active||!buffer)return;
      const entry=positions[index], when=start+entry.start/fps-offset, passed=Math.max(0,clock.currentTime-when);
      if(passed>=buffer.duration)return;
      const source=clock.createBufferSource();
      source.buffer=buffer;source.connect(clock.destination);
      source.start(Math.max(clock.currentTime,when),passed);
      playing.add(source);
      source.onended=()=>{playing.delete(source);source.disconnect();buffers.delete(index);};
    }
    schedule(initial,first);
    function lookahead(){
      if(!active||scheduled+1>=positions.length)return;
      const next=scheduled+1;
      if(positions[next].start/fps>heard+7)return;
      scheduled=next;
      load(next).then(buffer=>schedule(buffer,next)).catch(()=>{});
    }
    return {time(now){
      const stamp=clock.getOutputTimestamp?.();
      const current=stamp?.performanceTime>0?Math.min(clock.currentTime,stamp.contextTime+(now-stamp.performanceTime)/1000):
        clock.currentTime-(clock.baseLatency||0)-(clock.outputLatency||0);
      heard=Math.max(heard,offset+current-start);
      lookahead();return heard;
    },stop(){
      active=false;
      for(const source of playing){source.stop();source.disconnect();}
      playing.clear();buffers.clear();
    }};
  };
}

async function sequenceSamples(clips) {
  const perFrame=sampleRate/fps,total=clips.reduce((sum,clip)=>sum+clip.outFrame-clip.inFrame,0),stereo=sequenceStereo(clips);
  const output=Array.from({length:stereo?2:1},()=>new Float32Array(total*perFrame));
  let offset=0;
  for(const {scene,inFrame,outFrame} of clips) {
    const raw=await mixChannels(scene,stereo);
    for(let c=0;c<output.length;c++){
      const selected=raw[c].slice(inFrame*perFrame,outFrame*perFrame);
      const fade=Math.min(Math.round(sampleRate*.004),Math.floor(selected.length/2));
      for(let i=0;i<fade;i++){selected[i]*=i/fade;selected[selected.length-i-1]*=i/fade;}
      output[c].set(selected,offset);
    }
    offset+=(outFrame-inFrame)*perFrame;
  }
  return output;
}
export async function makeSequenceMix(clips,from=0,to=Infinity,lead=0) {
  const channels=await sequenceSamples(clips);
  if(channels.length===1)return renderWave(channels[0],from,to,lead);
  return stereoWav(channels.map(ch=>{const selected=ch.subarray(from*sampleRate/fps,to*sampleRate/fps),prefix=Math.round(lead*sampleRate),out=new Float32Array(prefix+selected.length);out.set(selected,prefix);return out;}));
}

export function preparePlayback(project,options) {
  return prepareSamples(()=>guardianAudio(project)?stereoSamples(project):mixSamples(project),options);
}

export function prepareSequencePlayback(clips) {
  return prepareSamples(()=>sequenceSamples(clips));
}

async function prepareSamples(mix,{loop=false}={}) {
  const clock = context();
  // Start Web Audio within the Play click, before decoding the dialogue takes.
  await clock.resume();
  const samples = await mix();
  const channels=Array.isArray(samples)?samples:[samples];
  const buffer = clock.createBuffer(channels.length,channels[0].length,sampleRate);
  channels.forEach((channel,index)=>buffer.getChannelData(index).set(channel));
  return offset => {
    const source = clock.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.connect(clock.destination);
    const start = clock.currentTime+.03;
    source.start(start,offset);
    let position = offset;
    return {
      time(now) {
        const stamp = clock.getOutputTimestamp?.();
        const heard = stamp?.performanceTime > 0
          ? Math.min(clock.currentTime,stamp.contextTime+(now-stamp.performanceTime)/1000)
          : clock.currentTime-(clock.baseLatency||0)-(clock.outputLatency||0);
        position=Math.max(position,offset+heard-start);
        return position;
      },
      stop() {
        source.stop();
        source.disconnect();
      }
    };
  };
}
