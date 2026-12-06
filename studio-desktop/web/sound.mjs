import {activeTake} from './project.mjs';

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

function soundSample(target, offset, wave, rate, volume) {
  const ratio = rate/sampleRate;
  for(let i=0;i*ratio<wave.length-1 && offset+i<target.length;i++) {
    const position = i*ratio, left=Math.floor(position), mix=position-left;
    target[offset+i] += (wave[left]*(1-mix)+wave[left+1]*mix)*volume;
  }
}

function score(target,project) {
  const core=window.LightekMusicCore;
  if(!core)throw new Error('Studio Music is unavailable. Launch Studio from its source checkout.');
  const beat=60/project.bpm, bars=Math.ceil(project.duration/beat/16)*4;
  const notes=project.scoreNotes.map((pitch,beat)=>({pitch,beat,length:.95,velocity:beat%4===0?.85:.42}));
  const track={id:'desktop-keys',instrument:'keys',notes:[]};
  const source={tracks:[track],patterns:[{id:'waiting-room',tracks:[{track_id:track.id,notes}]}],
    playlist:[{pattern_id:'waiting-room',bar:0,repeat:bars/4,transpose:0,velocity:1}]};
  source.patterns[0].bars=4;
  const volume=project.musicGain;
  for(const n of core.expanded(source)[0].notes) {
    const freq=440*2**((n.pitch-69)/12);
    const start=Math.round(n.beat*beat*sampleRate);
    if(start>=target.length)break;
    const length=Math.min(target.length-start,Math.round(beat*n.length*1.36*sampleRate));
    for(let p=0;p<length;p++) {
      const t=p/sampleRate, end=(target.length-start-p)/sampleRate;
      const env=Math.min(1,t/.04,end/.45)*Math.exp(-4*t)*volume*.59;
      const variation = n%4===0 ? .85 : .42;
      target[start+p]+=env*n.velocity*(Math.sin(2*Math.PI*freq*t)+.22*Math.sin(4*Math.PI*freq*t));
    }
  }
}

function wav(samples) {
  const out=new ArrayBuffer(44+samples.length*2), view=new DataView(out);
  const chars=(offset,string)=>[...string].forEach((s,i)=>view.setUint8(offset+i,s.charCodeAt(0)));
  chars(0,'RIFF'); view.setUint32(4,out.byteLength-8,true); chars(8,'WAVE'); chars(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true); chars(36,'data');
  view.setUint32(40,samples.length*2,true);
  samples.forEach((v,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,v))*32767,true));
  return new Blob([out],{type:'audio/wav'});
}

async function mixSamples(project) {
  const output=new Float32Array(Math.round(project.duration*sampleRate));
  if(project.music) score(output,project);
  for(const line of project.lines) {
    const take=activeTake(line);
    if(!take) continue;
    const audio=await decode(take.audio);
    const gain=.84/audio.numberOfChannels, offset=Math.round(line.start*sampleRate);
    for(let channel=0;channel<audio.numberOfChannels;channel++) {
      soundSample(output,offset,audio.getChannelData(channel),audio.sampleRate,gain);
    }
  }
  return output;
}


export async function makeMix(project) {
  return wav(await mixSamples(project));
}

export async function preparePlayback(project) {
  const clock = context();
  // Start Web Audio within the Play click, before decoding the dialogue takes.
  await clock.resume();
  const samples = await mixSamples(project);
  const buffer = clock.createBuffer(1,samples.length,sampleRate);
  buffer.getChannelData(0).set(samples);
  return offset => {
    const source = clock.createBufferSource();
    source.buffer = buffer;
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
