import assert from 'node:assert/strict';
import {newVoiceSketch,newArticulationStudy,renderVoiceSketch,voiceSketchWav,validateVoiceSketch,vocalSampleRate} from '../web/lmmi-voice.mjs';
import {voiceSketchView} from '../web/lmmi-voice-view.mjs';
import {blankProject,readProject} from '../web/project.mjs';
import {creativeChange,interpretCreative} from '../web/creative-actions.mjs';
const study=newArticulationStudy(), lower={...newVoiceSketch(),phrase:study};
const pcm=renderVoiceSketch(lower);
const samples=ms=>ms*vocalSampleRate/1000;
const energy=block=>block.reduce((sum,x)=>sum+x*x,0)/block.length;
assert.equal(pcm.length,samples(1320));
assert.deepEqual(pcm,renderVoiceSketch(lower));
assert.ok(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
let cursor=0;
for(const segment of study){
  const block=pcm.slice(cursor,cursor+samples(segment.ms));
  assert.ok(block[0]===0);
  assert.ok(block.at(-1)===0);
  if(segment.sound==='rest')assert.ok(block.every(x=>x===0));
  else assert.ok(energy(block)>1e-7,segment.sound);
  cursor+=block.length;
}
for(const sound of ['ah','eh','ee','oh','oo','m','n','s','sh','f']){
  const block=renderVoiceSketch({...lower,phrase:[{sound,ms:100,offset:0}]});
  assert.equal(block.length,2400);
  assert.ok(energy(block)>1e-7,sound);
}
const higher={...newVoiceSketch('higher'),phrase:study};
assert.notDeepEqual(pcm,renderVoiceSketch(higher));
const shifted={...lower,phrase:study.map((s,i)=>i===4?{...s,offset:5}:s)};
assert.deepEqual(pcm.slice(0,samples(880)),renderVoiceSketch(shifted).slice(0,samples(880)));
assert.notDeepEqual(pcm.slice(samples(880)),renderVoiceSketch(shifted).slice(samples(880)));
const wav=voiceSketchWav(lower), header=new DataView(wav.buffer);
assert.equal(header.getUint32(40,true),pcm.length*2);
assert.equal(wav.length,44+pcm.length*2);
for(const phrase of [[],{},Array(33).fill(study[0]),Array(4).fill({sound:'ah',ms:4000,offset:0}),
  [{sound:'<script>',ms:200,offset:0}],[{sound:'ah',ms:59,offset:0}],[{sound:'ah',ms:200,offset:13}],
  [{sound:'ah',ms:200,offset:0,extra:true}],[{sound:'ah',ms:NaN,offset:0}],[{sound:'ah',ms:200,offset:.5}]]){
  assert.throws(()=>validateVoiceSketch({...lower,phrase}));
}
assert.throws(()=>validateVoiceSketch({...shifted,pitch:76}));
const source=blankProject(), saved=JSON.stringify(source);let serial=0;const id=()=>String(++serial);
const command=interpretCreative('Prepare original voice articulation study');
const {scene}=creativeChange(source,command,id);
assert.equal(JSON.stringify(source),saved);
assert.deepEqual(scene.voiceSketch.phrase,study);
command.settings.phrase[0].ms=200;
assert.equal(scene.voiceSketch.phrase[0].ms,160);
const reopened=readProject(JSON.parse(JSON.stringify(scene)));
assert.deepEqual(renderVoiceSketch(reopened.voiceSketch),pcm);
const single=creativeChange(reopened,{kind:'voice-sketch',settings:{phrase:null}},id).scene;
assert.equal(renderVoiceSketch(single.voiceSketch).length,36000);
assert.deepEqual(reopened.voiceSketch.phrase,study);
assert.match(voiceSketchView(reopened.voiceSketch),/data-voice-phrase="study" aria-pressed="true"/);
assert.match(voiceSketchView(reopened.voiceSketch),/m · 160 ms/);
console.log('Mission 001.1: timing, exact silence, non-silent articulation, determinism, parameter locality, WAV, validation, canonical project and review view passed.');
