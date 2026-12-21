import assert from 'node:assert/strict';
import fs from 'node:fs';
import {catalog} from '../web/lmmi-engine.mjs';
import {renderVoice,repair,measure} from '../web/lmmi-voice.mjs';
import {readProject} from '../web/project.mjs';
globalThis.window=globalThis;
await import('../../public/lightek/studio-music-core.js');
const {makeMix,wav}=await import('../web/sound.mjs');
const doc=readProject(JSON.parse(fs.readFileSync(process.argv[2])));
const g=catalog(doc),cue=g.GlottalPhonationModel[0],take=doc.lmmiTakes[cue.id];
const solo=renderVoice(take,cue,g);
assert.deepEqual(solo,renderVoice(take,cue,g));
assert.ok(solo.output.every(Number.isFinite)&&solo.output.length>48000);
assert.ok(solo.report.truePeakDbtp<=-1&&solo.report.phaseCoherence>.7);
assert.throws(()=>renderVoice(take,{...cue,text:'New text'},g));
for(const [kind,delta] of Object.entries({
  SignalAnalysis:{rmsDbfs:-28},RoomEnvironment:{freqResponseCurve:[[50,-.5],[1000,0],[10000,2]]},
  VocalTractFilter:{formantsHz:[450,1200,2200,3000]},SeparationResult:{timeFreqMask:[[1,0],[0,.5]]},
  AudioRestoration:{truePeakDbtp:-22},AuthorizedIdentity:{consentVerified:true},AudioQualityReport:{siSdrDb:60}
})){
  const edited=renderVoice(take,cue,{...g,[kind]:[{...g[kind][0],...delta}]});
  assert.notDeepEqual(edited,solo,kind);
  if(kind==='AuthorizedIdentity')assert.deepEqual(edited.output,solo.output);
  else if(kind!=='AudioQualityReport')assert.notDeepEqual(edited.output,solo.output);
}
const sing={...cue,delivery:'singing'};
assert.notDeepEqual(renderVoice(take,sing,g).output,renderVoice(take,sing,{...g,
  SingingPerformance:[{...g.SingingPerformance[0],vibratoDepthCents:200}]}).output);
assert.throws(()=>renderVoice(take,{...cue,f0Hz:185},g));
const clip=Float32Array.of(.1,1,1,.4);
assert.equal(repair(clip,.95),2);assert.ok(clip[1]<.5);
const mix=Buffer.from(await (await makeMix(doc)).arrayBuffer());
const noVoice={...doc,lmmi:{...doc.lmmi,specifications:doc.lmmi.specifications.filter(x=>x.id!==cue.id)}};
const bed=Buffer.from(await (await makeMix(noVoice)).arrayBuffer());
assert.notDeepEqual(mix,bed);
assert.equal(mix.length,44+doc.duration*96000);
console.log(solo.report);
if(process.argv[3]){
  const base=process.argv[3];
  fs.writeFileSync(base+'.wav',Buffer.from(await wav(solo.output).arrayBuffer()));
  fs.writeFileSync(base+'-Mix.wav',mix);
  fs.writeFileSync(base+'.json',JSON.stringify({text:cue.text,voice:take.voice,...solo.report},null,2));
}

const {performanceStems}=await import('../web/sound.mjs');
const stems=await performanceStems(doc);
assert.ok(stems.dialogue.some(x=>Math.abs(x)>.01)&&stems.backing.some(x=>Math.abs(x)>.001));
assert.ok(stems.mix.every((x,i)=>Math.abs(x-stems.dialogue[i]-stems.backing[i])<1e-6));
assert.ok(stems.report.peak<=g.ProductionIntelligence[0].ceiling+.01);
assert.deepEqual(Buffer.from(await wav(stems.mix).arrayBuffer()),mix);
const song=renderVoice(take,sing,g);
assert.equal(song.output.length,solo.output.length);
assert.notDeepEqual(song.output,renderVoice(take,sing,{...g,VocalIntelligence:[{...g.VocalIntelligence[0],melody:[60,60,60]}]}).output);
console.log('Aligned melody and exact stem reconstruction',stems.report);
if(process.argv[3]){
  for(const key of ['dialogue','backing'])fs.writeFileSync(process.argv[3]+'-'+key+'.wav',Buffer.from(await wav(stems[key]).arrayBuffer()));
  fs.writeFileSync(process.argv[3]+'-melody.wav',Buffer.from(await wav(song.output).arrayBuffer()));
}

// Confirm actual pitch, rather than just a different waveform.
const {vowelMelody}=await import('../web/lmmi-performance.mjs');
const tone=Float32Array.from({length:16000},(_,i)=>Math.sin(2*Math.PI*160*i/16000));
for(const midi of [48,55,60]){
  const y=vowelMelody(tone,{rate:16000,phones:[['aa',16000]]},[midi],{vibratoRateHz:4,vibratoDepthCents:0});
  let rises=0;
  for(let i=1600;i<14400;i++)if(y[i]>=0&&y[i-1]<0)rises++;
  assert.ok(Math.abs(rises/.8-440*2**((midi-69)/12))<2);
}
