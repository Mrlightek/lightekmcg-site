import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readProject} from '../web/project.mjs';
import {catalog,evaluate,events} from '../web/lmmi-engine.mjs';
import {mouthAt} from '../web/lmmi-face.mjs';
import {textureSplit} from '../web/lmmi-refrain.mjs';
import {spectralLayer} from '../web/music-extraction.mjs';
globalThis.window=globalThis;
await import('../../public/lightek/studio-music-core.js');
const {performanceStems,wav}=await import('../web/sound.mjs');
const doc=readProject(JSON.parse(fs.readFileSync(process.argv[2])));
const g=catalog(doc),cues=g.GlottalPhonationModel;
assert.equal(cues.length,2);
const [question,answer]=cues,take=doc.lmmiTakes[answer.id];
assert.equal(answer.delivery,'singing');
assert.equal(take.phones.at(-1)[1]*2,Buffer.from(take.pcm,'base64').length);
assert.ok(answer.start+take.phones.at(-1)[1]/take.rate<doc.duration);
assert.ok(take.phones.at(-2)[1]-take.phones.at(-3)[1]>.5*take.rate);
const muted={...doc,lmmi:{...doc.lmmi,specifications:doc.lmmi.specifications.map(r=>
  r.kind==='LMMI.MusicalIntelligence'?{...r,values:{...r.values,doubleVocal:0}}:r)}};
const written=g.VisualIntelligence.at(-1).jawTravel;
if(written){
  assert.equal(events(doc).length,g.Note.length);
  assert.equal(g.MusicalIntelligence.at(-1).doubleVocal,0);
  assert.deepEqual(g.Note.slice(0,3).map(n=>n.pitch),[65,69,67]);
}else assert.equal(events(doc).length-events(muted).length,6);
const seen=new Set();
for(let i=0;i<144;i++){
  const frame=evaluate(doc,i/24),o=frame.doc.stage3d.objects.find(x=>x.id==='granny');
  const expected=cues.map(c=>mouthAt(c,doc.lmmiTakes[c.id],frame.time)).find(Boolean);
  if(expected&&written)expected.travel=written;
  assert.deepEqual(o.mouth??null,expected??null);
  assert.ok(frame.post.layers.length<=1);
  for(const l of frame.post.layers)seen.add(l.text);
}
assert.equal(seen.size,3);
const input=Float32Array.from({length:71000},(_,i)=>.21*Math.sin(.1*i)+(i%200===0?.3:0));
const {tonal,percussive}=textureSplit(input);
assert.ok(tonal.every((x,i)=>Math.abs(input[i]-x-percussive[i])<1e-6));
const direct=spectralLayer(input,true);
assert.ok(tonal.every((x,i)=>Math.abs(x-direct[i])<1e-5));
const tracks=await performanceStems(doc);
if(tracks.tonal)assert.ok(tracks.tonal.every((x,i)=>Math.abs(x+tracks.percussive[i]+tracks.dialogue[i]-tracks.mix[i])<1e-6));
if(written){
  const {audition}=await import('../web/lmmi-audition.mjs');
  const masked=audition(doc,g,{dialogue:tracks.dialogue,backing:tracks.backing.map(x=>x*10)});
  assert.equal(masked.voiceBedBalance,'review');
  assert.equal(audition(doc,g,tracks).sungPitch,'pass');
  assert.ok(tracks.mix.every((x,i)=>Math.abs(x-tracks.backing[i]-tracks.dialogue[i])<1e-6));
}
assert.ok(tracks.mix.every(Number.isFinite));
assert.ok(Math.abs(tracks.mix.at(-1))<1e-8);
assert.equal(tracks.report.warnings.length,0);
console.log('Refrain, alignment, instrumental response, and backing split passed',tracks.report);
if(process.argv[3])for(const key of ['mix','dialogue','backing','tonal','percussive']){
  if(tracks[key])fs.writeFileSync(process.argv[3]+'-'+key+'.wav',Buffer.from(await wav(tracks[key]).arrayBuffer()));
}

// Matching changes tone, without re-timing the take or reading a donor recording.
const {renderVoice}=await import('../web/lmmi-voice.mjs');
const profile=g.VocalIntelligence.at(-1);
assert.equal(profile.timbre,'grannyAmber');
for(const cue of cues){
  const pcm=doc.lmmiTakes[cue.id];
  const at=opts=>renderVoice(pcm,cue,{...g,VocalIntelligence:[{...profile,...opts}]}).output;
  const clean=at({timbre:'source'}),matched=at({});
  assert.deepEqual(clean,at({matchAmount:0}));
  assert.equal(clean.length,matched.length);
  assert.ok(matched.every(Number.isFinite));
  const power=x=>x.reduce((sum,v)=>sum+v*v,0);
  const difference=power(matched.map((v,i)=>v-clean[i]))/power(clean);
  assert.ok(difference>.001&&difference<.5);
  console.log(cue.id,'matched delta power',difference);
}

// The dolly must not snap back at the end of the story beat.
const focal=t=>evaluate(doc,t).doc.shots[0].focal;
assert.ok(Math.abs(focal(4.9999)-focal(5.0001))<.01);
const {mixVoices}=await import('../web/lmmi-voice.mjs');
const overlap=[question,{...answer,start:question.start}];
const mix=lines=>{
  const samples=new Float32Array(48000*4);
  mixVoices(doc,{...g,GlottalPhonationModel:lines},samples,48000);
  return samples;
};
assert.deepEqual(mix(overlap),mix([...overlap].reverse()));
console.log('Dolly continuity and order-independent duet passed');
