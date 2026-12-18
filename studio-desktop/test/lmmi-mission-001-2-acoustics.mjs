import assert from 'node:assert/strict';
import {planSpeech,renderSpeech,speechDeliveries} from '../web/lmmi-speech.mjs';
import {newVoiceSketch,voiceIdentitySnapshot,renderVoiceSketch} from '../web/lmmi-voice.mjs';
import {blankProject,readProject} from '../web/project.mjs';
import {creativeChange} from '../web/creative-actions.mjs';
import {voiceSketchView} from '../web/lmmi-voice-view.mjs';
const profile=newVoiceSketch();
const speech={text:'I can create a world. Are you ready?',rate:1,delivery:'neutral'};
const plan=planSpeech(speech,profile.pitch);
assert.equal(plan.version,3);
assert.equal(plan.pronunciation.find(p=>p.word==='can').spokenPhones,'K AH0 N');
assert.equal(plan.pronunciation.find(p=>p.word==='can').phones,'K AE1 N');
const correction=planSpeech({...speech,pronunciations:{can:'K AE1 N'}},profile.pitch);
assert.equal(correction.pronunciation.find(p=>p.word==='can').spokenPhones,'K AE1 N');
for(const segment of plan.segments){
  if(segment.wordIndex===null)assert.equal(segment.phone,'REST');
  else assert.equal(segment.word,plan.pronunciation[segment.wordIndex].word);
}
const neutral=renderSpeech(speech,profile);
for(const s of neutral.plan.segments.filter(x=>x.phone==='REST'))
  assert.ok(neutral.pcm.slice(s.startMs*24,(s.startMs+s.ms)*24).every(x=>x===0));
const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
const phoneme=phone=>renderSpeech({text:'test',rate:1,delivery:'neutral',pronunciations:{test:phone}},profile).pcm;
const centroid=pcm=>{
  const x=pcm.slice(300,Math.min(pcm.length-300,1300));let weighted=0,total=0;
  for(let f=200;f<=8000;f+=100){
    let re=0,im=0;
    for(let i=0;i<x.length;i++){const v=x[i]*(.5-.5*Math.cos(2*Math.PI*i/(x.length-1)));re+=v*Math.cos(2*Math.PI*f*i/24000);im+=v*Math.sin(2*Math.PI*f*i/24000);}
    const power=re*re+im*im;weighted+=power*f;total+=power;
  }
  return weighted/total;
};
const bands=Object.fromEntries(['S','SH','F'].map(p=>[p,centroid(phoneme(p))]));
assert.ok(bands.S>bands.SH+1000&&bands.SH>bands.F+600);
for(const phone of ['P','T','K']){
  const x=phoneme(phone),slice=(a,b)=>x.slice(Math.floor(x.length*a),Math.floor(x.length*b));
  assert.ok(rms(slice(.15,.45))<.001);
  assert.ok(rms(slice(.68,.85))>.035);
}
for(const delivery of speechDeliveries){
  const result=renderSpeech({...speech,delivery},profile);
  assert.ok(result.pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<=.85));
  assert.ok(rms(result.pcm)>.01);
  if(delivery!=='neutral')assert.notDeepEqual(result.pcm,neutral.pcm);
}
assert.ok(planSpeech({...speech,delivery:'concerned'},48).durationMs>planSpeech({...speech,delivery:'joyful'},48).durationMs);
let i=0;const id=()=>String(++i),source=blankProject();
const change=(scene,settings)=>creativeChange(scene,{kind:'voice-sketch',settings},id).scene;
const project=change(source,{speech}),joyful=change(project,{speech:{...speech,delivery:'joyful'}});
assert.deepEqual(voiceIdentitySnapshot(project.voiceSketch),voiceIdentitySnapshot(joyful.voiceSketch));
assert.deepEqual(renderVoiceSketch(joyful.voiceSketch),renderVoiceSketch(readProject(JSON.parse(JSON.stringify(joyful))).voiceSketch));
assert.match(voiceSketchView(joyful.voiceSketch),/value="joyful" selected/);
console.log('Mission 001.2 acoustics: measured spectral centroids (Hz) '+JSON.stringify(bands)+', stop closures/bursts, exact pauses, connected reductions, timing indices, delivery, project persistence and identity passed.');
