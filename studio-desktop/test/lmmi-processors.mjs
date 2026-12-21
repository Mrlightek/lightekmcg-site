import assert from 'node:assert/strict';
import fs from 'node:fs';
import {catalog,clock,delivery,evaluate,events,gradePixels,processAudio} from '../web/lmmi-engine.mjs';
const doc=JSON.parse(fs.readFileSync(process.argv[2]));
const serialized=JSON.stringify(doc.lmmi);
function change(kind,values){
  return {...doc,lmmi:{...doc.lmmi,specifications:doc.lmmi.specifications.map(r=>
    r.kind==='LMMI.'+kind?{...r,values:{...r.values,...values}}:r)}};
}
const checks=[];
function effect(kind,values,measure){
  const a=measure(doc),b=measure(change(kind,values));
  assert.notDeepEqual(a,b,kind+' did not change output');
  checks.push(kind);
}
const sound=d=>processAudio(d,new Float32Array(48000*4),48000);
const frame=d=>evaluate(d,1.69);
const pixels=d=>{
  const rgba=Uint8ClampedArray.from([12,155,233,255,209,90,45,255]);
  gradePixels(rgba,frame(d).post);return rgba;
};
for(const [kind,values] of Object.entries({GenreModel:{humanize:0},Composition:{swing:.7},
  Note:{velocity:32},Instrument:{tuning:450},Harmony:{root:57},Arrangement:{density:.13}})){
  effect(kind,values,sound);
}
effect('Sequence',{fpsNumerator:30},d=>delivery(d).count);
effect('Edit',{speed:.5},d=>frame(d).time);
effect('Grade',{saturation:.4},pixels);
effect('Scene',{opacity:.44},pixels);
for(const [kind,values] of [['Shot',{size:'closeUp'}],['StoryBeat',{intensity:.01}]]){
  effect(kind,values,d=>frame(d).doc.shots[0].focal);
}
for(const [kind,values] of [['Rig',{yaw:0}],['Motion',{weight:.2}]]){
  effect(kind,values,d=>frame(d).doc.stage3d.objects[0].jointYaws[5]);
}
effect('Caption',{start:2},d=>frame(d).post.layers.length);
effect('Typography',{text:'Second take'},d=>frame(d).post.layers[0].text);
effect('Emitter',{rate:0},d=>frame(d).post.particles);
effect('Dynamics',{gravity:8},d=>frame(d).post.particles);
effect('DependencyRule',{scale:0},d=>frame(d).doc.stage3d.rimGain);
effect('CreativeIntent',{approval:'rejected'},d=>frame(d).doc.stage3d.light);
effect('BroadcastGraph',{failover:'slate'},d=>clock(catalog(d),5.62).fade);
effect('Experiment',{reference:.15},d=>gradePixels(Uint8ClampedArray.from([20,30,40,255]),frame(d).post).rmse);
effect('Workspace',{budget:24},d=>delivery(d).costPerFrame);
effect('RenderJob',{workers:4},d=>delivery(d).batches);
effect('Master',{bitrate:1200},d=>delivery(d).master.bitrate);
effect('VocalIntelligence',{expression:0,warmth:0},sound);
effect('AcousticIntelligence',{highPass:190,duckDb:0},sound);
effect('MusicalIntelligence',{bass:0,answer:0},events);
effect('VisualIntelligence',{push:0},d=>frame(d).doc.shots[0].focal);
effect('ProductionIntelligence',{targetLufs:-32},sound);
assert.ok(sound(doc).every(x=>Math.abs(x)<=10**(-2/20)+1e-6));
assert.notDeepEqual(pixels(doc),pixels(change('ProductionIntelligence',{targetLuma:.1})));
assert.equal(new Set(checks).size,30);
assert.equal(doc.lmmi.specifications.length,39);
assert.equal(serialized,JSON.stringify(doc.lmmi));
assert.deepEqual(sound(doc),sound(doc));
assert.ok(sound(doc).some(x=>Math.abs(x)>.001));
assert.ok(events(doc).every(x=>Number.isFinite(x.velocity)&&x.start>=0));
assert.throws(()=>delivery(change('Sequence',{width:303})));
assert.throws(()=>delivery(change('RenderJob',{device:'distributed'})));
console.log('Distinct results for '+checks.length+' processor edits. Deterministic music, unchanged project.');
assert.notDeepEqual(sound(doc),sound(change('MusicalIntelligence',{percussion:0})));
assert.notDeepEqual(sound(doc),sound(change('AcousticIntelligence',{noiseReduction:0})));
const at=d=>evaluate(d,1.1).doc.stage3d.objects.find(o=>o.id==='granny').jointRolls;
assert.notDeepEqual(at(doc),at(change('VisualIntelligence',{followThrough:0})));
