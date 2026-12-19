// Drive Web Audio with the same score, insert and automation contracts as Studio Music.
const core=()=>window.LightekMusicCore;

function parameter(score,target,key,node,value){
  const lane=core().automationLane(score,target,key);
  node.setValueAtTime(value,0);
  if(!lane?.enabled)return;
  for(const point of [...lane.points].sort((a,b)=>a.beat-b.beat)){
    const seconds=point.beat*60/score.tempo;
    if(point.curve==='linear'&&seconds>0)node.linearRampToValueAtTime(point.value,seconds);
    else node.setValueAtTime(point.value,seconds);
  }
}

function echo(context,input,seconds,feedback){
  const delay=context.createDelay(2);
  const loop=context.createGain();
  input.connect(delay);
  delay.connect(loop).connect(delay);
  delay.delayTime.value=seconds;
  loop.gain.value=feedback;
  return {delay,loop};
}

function insert(context,input,score,target,effect){
  if(!effect.enabled)return input;
  const values=core().effectParams(effect), address={...target,effect_id:effect.id};
  const set=(node,key,initial=values[key])=>parameter(score,address,key,node,initial);
  if(effect.kind==='eq'){
    for(const [key,type,hz] of [['low','lowshelf',220],['mid','peaking',1050],['high','highshelf',4800]]){
      const band=context.createBiquadFilter();
      band.type=type;
      band.frequency.value=hz;
      set(band.gain,key);
      input=input.connect(band);
    }
    return input;
  }
  if(effect.kind==='compressor'){
    const compressor=context.createDynamicsCompressor();
    for(const key of ['threshold','knee','ratio','attack','release'])set(compressor[key],key);
    return input.connect(compressor);
  }
  const dry=context.createGain(), wet=context.createGain(), output=context.createGain();
  input.connect(dry).connect(output);
  if(effect.kind==='delay'){
    const {delay,loop}=echo(context,input,values.delayTime,values.feedback);
    set(delay.delayTime,'delayTime');
    set(loop.gain,'feedback');
    delay.connect(wet);
  }else{
    const shaper=context.createWaveShaper(), drive=1+values.distortion*9;
    shaper.curve=Float32Array.from({length:2049},(_,i)=>Math.tanh((i/1024-1)*drive)/Math.tanh(drive));
    shaper.oversample='2x';
    input.connect(shaper).connect(wet);
  }
  const lane=core().automationLane(score,address,'wet');
  const blend=(param,invert)=>{
    param.setValueAtTime(invert?1-values.wet:values.wet,0);
    if(lane?.enabled)for(const point of [...lane.points].sort((a,b)=>a.beat-b.beat)){
      const time=point.beat*60/score.tempo;
      const value=invert?1-point.value:point.value;
      if(time>0&&point.curve==='linear')param.linearRampToValueAtTime(value,time);
      else param.setValueAtTime(value,time);
    }
  };
  blend(wet.gain,false);
  blend(dry.gain,true);
  wet.connect(output);
  return output;
}

function channel(context,input,score,target,settings,{track=false}={}){
  if(track){
    const filter=context.createBiquadFilter();
    filter.type='lowpass';
    filter.Q.value=-3;
    parameter(score,target,'cutoff',filter.frequency,settings.cutoff);
    input=input.connect(filter);
    if(settings.delay||core().automationLane(score,target,'delay')?.enabled){
      const output=context.createGain(), wet=context.createGain();
      const {delay}=echo(context,input,45/score.tempo,0);
      input.connect(output);
      delay.connect(wet).connect(output);
      parameter(score,target,'delay',wet.gain,settings.delay);
      input=output;
    }
  }
  const effectTarget=typeof target==='string'?{track_id:target}:target;
  for(const effect of settings.effects??[])input=insert(context,input,score,effectTarget,effect);
  if(settings.pan!==undefined){
    const pan=context.createStereoPanner();
    parameter(score,target,'pan',pan.pan,settings.pan);
    input=input.connect(pan);
  }
  const gain=context.createGain();
  parameter(score,target,'gain',gain.gain,settings.gain);
  return input.connect(gain);
}

export async function renderMusicRouting({score,recordings,mastering},frameCount,rate,{stem,buildTrack,decode}){
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const context=new Offline(2,frameCount,rate);
  const mix=core().mixerState(score);
  const masterInput=context.createGain();
  const master=stem?masterInput:channel(context,masterInput,score,{master:true},mix.master);
  master.connect(context.destination);
  const buses=new Map();
  if(!stem)for(const bus of mix.buses){
    const input=context.createGain();
    channel(context,input,score,{bus_id:bus.id},bus).connect(masterInput);
    buses.set(bus.id,input);
  }
  for(const track of core().expanded(score)){
    if(stem?track.id!==stem:!core().audible(score,track))continue;
    const buffer=context.createBuffer(1,frameCount,rate);
    buildTrack(buffer.getChannelData(0),track);
    const source=context.createBufferSource();
    source.buffer=buffer;
    channel(context,source,score,track.id,track,{track:true}).connect(buses.get(track.bus_id)??masterInput);
    source.start();
  }
  if(!stem||stem==='recordings')for(const clip of recordings){
    const offset=clip.beat*60/score.tempo;
    if(!clip.gain||offset>=frameCount/rate)continue;
    const source=context.createBufferSource(), gain=context.createGain();
    source.buffer=await decode(clip.audio);
    gain.gain.value=clip.gain;
    source.connect(gain).connect(masterInput);
    source.start(offset,0,clip.seconds);
  }
  const output=await context.startRendering();
  if(stem)return output;
  // A common gain preserves stereo balance and leaves the requested sample-peak headroom.
  const planes=[output.getChannelData(0),output.getChannelData(1)];
  let peak=0;
  for(const plane of planes)for(let i=0;i<plane.length;i++)peak=Math.max(peak,Math.abs(plane[i]));
  const ceiling=10**((mastering?.ceiling??-1)/20);
  if(peak>0&&(mastering?.normalize||peak>ceiling)){
    const correction=ceiling/peak;
    for(const plane of planes)for(let i=0;i<plane.length;i++)plane[i]*=correction;
  }
  return output;
}
