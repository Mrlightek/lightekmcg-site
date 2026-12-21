// Pure per-take, per-bar and per-frame decisions. No seek history or project mutation.
const dbGain=db=>10**(db/20);
const alpha=(hz,rate)=>1-Math.exp(-2*Math.PI*hz/rate);
const limit=(x,a,b)=>Math.min(b,Math.max(a,x));

export function vocal(line,rate,settings){
  if(!settings)return;
  const body=alpha(430,rate),attack=alpha(24,rate),phrase=alpha(1.6,rate);
  let low=0,fast=0,slow=0;
  for(let i=0;i<line.length;i++){
    const x=line[i];
    low+=body*(x-low);
    fast+=attack*(Math.abs(x)-fast);
    slow+=phrase*(fast-slow);
    // Soft floor keeps room noise from triggering an accent.
    const stress=limit((fast-slow)/(.025+slow),-.6,1);
    line[i]=(x+.48*settings.warmth*low)*(1+.35*settings.expression*stress);
  }
}

export function acoustic(line,rate,settings){
  if(!settings)return;
  // Forward/backward low-pass subtraction avoids delaying low harmonics.
  const bass=alpha(settings.highPass*.644,rate),split=alpha(4400,rate);
  const rumble=new Float32Array(line.length);
  let dc=0;
  for(let i=0;i<line.length;i++)rumble[i]=dc+=bass*(line[i]-dc);
  for(let i=line.length-1;i>=0;i--)rumble[i]=dc+=bass*(rumble[i]-dc);
  const attack=alpha(70,rate),release=alpha(3,rate);
  let body=0,high=0,mid=0;
  for(let i=0;i<line.length;i++){
    const x=line[i]-rumble[i];
    body+=split*(x-body);
    const hiss=x-body;
    high+=(Math.abs(hiss)>high?attack:release)*(Math.abs(hiss)-high);
    mid+=attack*(Math.abs(body)-mid);
    const excess=limit((high-.45*mid)/(.008+high),0,1);
    line[i]=x-hiss*excess*settings.deEss;
  }
}

// Preserve the meter, swing, instrument and range checks of the score scheduler.
export function musical(settings,chord,tones,meter,ppq,emit){
  if(!settings)return;
  const add=(beat,pitch,length,level)=>{
    if(beat>=meter||level<=0||pitch<0||pitch>127)return;
    emit({pitch,startTick:beat*ppq,durationTicks:Math.min(length,meter-beat)*ppq,
      velocity:100*level,articulation:'legato'});
  };
  for(let beat=0;beat<meter;beat+=2){
    add(beat,chord.root-12+(beat%4?tones[2]??0:0),.68,settings.bass);
    add(beat+.75,chord.root+12+(tones[1]??0),.22,settings.answer);
    add(beat+1.5,chord.root+12+tones[tones.length-1],.32,settings.answer);
  }
}

export function visual(settings,stage,progress){
  if(!settings)return 1;
  const emphasis=Math.sin(Math.PI*progress)**2;
  if(stage)stage.rimGain=limit((stage.rimGain??0)+emphasis*settings.rimLift,0,100);
  return 1+emphasis*settings.push;
}

export function exposure(data,settings){
  if(!settings||!data.length)return 0;
  let sum=0;
  for(let i=0;i<data.length;i+=4)sum+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
  const mean=sum*4/(255*data.length);
  if(mean<.01)return 0;
  return limit(Math.log2(settings.targetLuma/mean),-settings.maxStops,settings.maxStops);
}

export function master(samples,settings,onGain){
  if(!settings||!samples.length)return samples;
  let power=0,peak=0;
  for(const x of samples){power+=x*x;peak=Math.max(peak,Math.abs(x));}
  if(!peak)return samples;
  const gain=Math.min(dbGain(6),dbGain(settings.targetRms)/Math.sqrt(power/samples.length),
    dbGain(settings.ceiling)/peak);
  onGain?.(gain);
  for(let i=0;i<samples.length;i++)samples[i]*=gain;
  return samples;
}
