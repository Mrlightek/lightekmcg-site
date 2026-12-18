import assert from 'node:assert/strict';
import {articulatorTarget,tractAreas,tractSectionCount,createTractGuide,advanceAirPressure,anatomyRate,blendArticulators} from '../web/lmmi-vocal-anatomy.mjs';
import {planSpeech,renderSpeech} from '../web/lmmi-speech.mjs';
import {newVoiceSketch,voiceIdentitySnapshot,renderVoiceSketch} from '../web/lmmi-voice.mjs';
import {creativeChange} from '../web/creative-actions.mjs';
import {blankProject,readProject} from '../web/project.mjs';
const all='AA AE AH AO EH ER IH IY UH UW AY AW EY OW OY M N NG L R W Y F V TH DH S Z SH ZH HH P B T D K G CH JH REST'.split(' ');
for(const phone of all)for(const pos of [0,.25,.5,.75,1]){
  const areas=tractAreas(articulatorTarget(phone,pos),24);
  assert.equal(areas.length,24);
  assert.ok(areas.every(x=>Number.isFinite(x)&&x>=.045&&x<=8));
}
const shape=p=>articulatorTarget(p,.2);
assert.ok(shape('AA').jaw>shape('IY').jaw);
assert.ok(shape('UW').rounding>shape('IY').rounding);
assert.ok(tractAreas(shape('UW'),24).at(-1)<tractAreas(shape('AA'),24).at(-1));
assert.ok(shape('P').tongue>shape('T').tongue&&shape('T').tongue>shape('K').tongue);
assert.ok(shape('M').velum>shape('B').velum);
assert.ok(articulatorTarget('P',1).lips>shape('P').lips);
assert.ok(articulatorTarget('T',1).constriction>shape('T').constriction);
assert.notDeepEqual(articulatorTarget('AY',0),articulatorTarget('AY',1));
assert.ok(Math.abs(blendArticulators(shape('AA'),shape('UW'),.5).rounding-(shape('AA').rounding+shape('UW').rounding)/2)<1e-12);
assert.throws(()=>articulatorTarget('INVALID'));assert.throws(()=>tractAreas({jaw:999},24));
assert.ok(tractSectionCount(.75)>tractSectionCount(1.3));
function impulse(areas){
  const g=createTractGuide(areas.length);g.setAreas(areas);
  for(let i=0;i<1500;i++)g.step(0);
  return Array.from({length:2400},(_,i)=>g.step(i===0?1:0));
}
function firstPeak(samples){
  let bins=[];
  for(let f=200;f<=1000;f+=10){
    let re=0,im=0;
    for(let i=0;i<samples.length;i++){re+=samples[i]*Math.cos(2*Math.PI*f*i/anatomyRate);im+=samples[i]*Math.sin(2*Math.PI*f*i/anatomyRate);}
    bins.push([f,re*re+im*im]);
  }
  return bins.find((p,i)=>i>0&&i<bins.length-1&&p[1]>bins[i-1][1]&&p[1]>bins[i+1][1])[0];
}
const resonances=[20,24,30].map(n=>firstPeak(impulse(new Float64Array(n).fill(2))));
assert.deepEqual(resonances,[600,500,400]);
assert.notDeepEqual(impulse(tractAreas(shape('AA'),24)),impulse(tractAreas(shape('UW'),24)));
const guide=createTractGuide(24);
for(let i=0;i<48000;i++){
  if(i%240===0)guide.setAreas(tractAreas(articulatorTarget(all[(i/240)%all.length|0],.2),24));
  const sample=guide.step(Math.sin(i*.17)*.1);
  assert.ok(Number.isFinite(sample)&&Math.abs(sample)<4);
}
guide.reset();assert.equal(guide.step(0),0);
let p=0;
for(let i=0;i<1000;i++)p=advanceAirPressure(p,0,.9).pressure;
const closed=p,opened=advanceAirPressure(closed,1,.9);
assert.ok(closed>.8&&opened.flow>.8&&opened.pressure<closed);
const speech={text:'My bright blue moon. Peter took time to sing.',delivery:'warm',rate:1};
const plan=planSpeech(speech,48);assert.equal(plan.version,4);assert.equal(plan.anatomyRevision,1);
assert.ok(plan.segments.every(s=>s.articulation.start&&s.articulation.end));
for(const foundation of ['lower','higher']){
  const profile=newVoiceSketch(foundation),r=renderSpeech(speech,profile);
  assert.ok(r.pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<=.85));
  assert.deepEqual(r.pcm,renderSpeech(speech,profile).pcm);
  assert.equal(r.pcm.length,plan.durationMs*24);
  const source=blankProject();let i=0;
  const base=creativeChange(source,{kind:'voice-sketch',foundation},()=>String(++i)).scene;
  const project=creativeChange(base,{kind:'voice-sketch',settings:{speech}},()=>String(++i)).scene;
  const reopened=readProject(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(voiceIdentitySnapshot(project.voiceSketch),voiceIdentitySnapshot(reopened.voiceSketch));
  assert.deepEqual(renderVoiceSketch(project.voiceSketch),renderVoiceSketch(reopened.voiceSketch));
}
console.log('Mission 001.2C: geometry, uniform-tube resonances '+resonances.join('/')+' Hz, geometry-dependent impulse, stability, pressure/release, articulation timing and project roundtrip passed.');
