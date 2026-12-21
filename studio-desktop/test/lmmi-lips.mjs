import {catalog,evaluate} from '../web/lmmi-engine.mjs';
import {poseRigForObject} from '../web/stage3d-assets.mjs';
import {mouthAt} from '../web/lmmi-face.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const doc=JSON.parse(fs.readFileSync(process.argv[2]));
const cue=catalog(doc).GlottalPhonationModel[0],take=doc.lmmiTakes[cue.id];
const byPhone={};
let start=0;
for(const [phone,end] of take.phones){
  assert.ok(end>start);
  const time=cue.start+(start+end)/2/take.rate-cue.anticipationMs/1000;
  const mouth=mouthAt(cue,take,time);
  if(phone==='m')assert.equal(mouth.jaw,0);
  if(phone==='pau')assert.equal(mouth.jaw,0);
  byPhone[phone]=time;
  start=end;
}
assert.equal(start*2,Buffer.from(take.pcm,'base64').length);
assert.equal(mouthAt(cue,take,0),null);
for(let frame=0;frame<144;frame++){
  const result=evaluate(doc,frame/24);
  const actor=result.doc.stage3d.objects.find(o=>o.id===cue.actorId);
  assert.deepEqual(actor.mouth??null,mouthAt(cue,take,result.time));
}
for(const phone of ['uw','aa','m','iy']){
  const time=byPhone[phone];
  const o=evaluate(doc,time+.04).doc.stage3d.objects.find(o=>o.id===cue.actorId);
  const posed=poseRigForObject(o,time);
  const lip=o.rig.parts.findIndex(p=>o.rig.nodes[p.node].name==='Lip lower');
  const before=structuredClone(o.rig.parts[lip].points);
  poseRigForObject({...o,mouth:{round:1,spread:0,seal:0,jaw:0}},time);
  assert.deepEqual(o.rig.parts[lip].points,before);
  assert.deepEqual(poseRigForObject(o,time)[lip].positions,posed[lip].positions);
  assert.ok(posed.every(part=>part.positions.every(Number.isFinite)));
  const id=o.rig.parts.findIndex(p=>o.rig.nodes[p.node].name==='Lip lower');
  const point=(n,k)=>{const i=o.rig.parts[n].indices.indexOf(k)*3;return posed[n].positions.slice(i,i+3);};
  const gap=Math.hypot(...point(id,15).map((v,i)=>v-point(id-1,201)[i]));
  console.log(phone, o.mouth, gap);
  if(phone==='aa')assert.ok(gap>.005);
  if(phone==='m')assert.ok(gap<.002);
}
