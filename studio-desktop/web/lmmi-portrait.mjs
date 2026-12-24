import {renderAcousticSpeech} from './lmmi-acoustic-generator.mjs';
import {renderSpeech} from './lmmi-speech.mjs';
import {renderVoice} from './lmmi-voice.mjs';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function renderPortrait(cue,cadence,unit,{acousticModel,allowFixture=false}={}){
const {text,accent,emotion,pace,f0Hz}=cue;
const elder=accent==='trinidadElder';
const profile={
  pitch:69+12*Math.log2(f0Hz/440), resonance:elder ? .94:1,
  breath:Math.min(.45,cue.breathinessNorm+.04), brightness:emotion==='quiet' ? .32:.49,
  vibrato:elder ? .14:.06, contour:elder?cadence.contourSt:null
};
function encode(samples){
  const data=Buffer.alloc(samples.length*2);
  samples.forEach((x,i)=>{
    if(!Number.isFinite(x))throw Error('Invalid synthesized sample');
    data.writeInt16LE(Math.round(Math.min(1,Math.max(-1,x))*32767),i*2);
  });
  return data.toString('base64');
}
function generate(){
  const speech={text,region:'trinidad',language:'en-tt',
    delivery:emotion==='quiet'?'calm':emotion, cadence:elder?'deliberate':'balanced',
    rate:Math.max(.75,Math.min(1.3,pace/160))};
  const {plan,pcm}=acousticModel===undefined?renderSpeech(speech,profile):renderAcousticSpeech(speech,profile,acousticModel,{allowFixture});
  const phones=plan.segments.map(s=>[s.phone==='REST'?'pau':s.phone.toLowerCase(),24*(s.startMs+s.ms)]);
  if(!phones.length||phones.at(-1)[1]!==pcm.length)throw Error('Speech sample clock mismatch');
  return {text,accent,emotion,pace,f0Hz,phones,rate:24000,pcm:encode(pcm),
    provider:(acousticModel===undefined?'LMMI vocal tract · ':'LMMI pooled acoustics (research only) · ')+plan.speakingStyle.language, cadence:elder?cadence:plan.speakingStyle};
}
// Intact workshop spans retain consonants and breath. Advance the phone
// cursor on the very same sample clock as the register/contour resampler.
function perform(span){
  const raw=Buffer.from(span.pcm,'base64');
  if(span.rate!==16000||raw.length%2||raw.length>480000||!Number.isFinite(span.registerHz)||
     span.registerHz<60||span.registerHz>400||!Array.isArray(span.phones)||!span.phones.length||
     span.phones.at(-1)[1]!==raw.length/2||span.phones.some(([name,end],i)=>
       typeof name!=='string'||!/^[a-z]+$/.test(name)||!Number.isInteger(end)||end<=(span.phones[i-1]?.[1]??0)))
    throw Error('Invalid recorded speech span');
  const samples=[],phones=[],curve=elder?cadence.contourSt:[0,0];
  const step=Math.max(.78,Math.min(1.25,f0Hz/span.registerHz*(pace/156)**.35))*span.rate/24000;
  let t=0;
  for(const [phone,end] of span.phones){
    while(t<end){
      const i=Math.floor(t),a=raw.readInt16LE(i*2),b=raw.readInt16LE(Math.min(i*2+2,raw.length-2));
      const fade=Math.min(1,t/120,(raw.length/2-t)/200);
      samples.push((a+(b-a)*(t-i))*fade/32768);
      const u=t*2/raw.length*(curve.length-1),k=Math.floor(u);
      t+=step*2**((curve[k]+(curve[k+1]-curve[k])*(u-k))/12);
    }
    phones.push([phone,samples.length]);
  }
  return {text,accent,emotion,pace,f0Hz,phones,rate:24000,pcm:encode(samples),cadence:elder?cadence:null,
    provider:'LMMI workshop · recorded span',source:span.source,region:span.region};
}
const dry=unit?.text===text?perform(unit):generate();
const {output,report}=renderVoice(dry,cue,{},24000);
return {dry,mixed:{...dry,pcm:encode(output.subarray(0,dry.phones.at(-1)[1])),report}};
}
// Fixture admission is deliberately unavailable through the production CLI.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {cue,cadence,unit,acousticModel}=JSON.parse(readFileSync(0,'utf8'));
  process.stdout.write(JSON.stringify(renderPortrait(cue,cadence,unit,{acousticModel})));
}
