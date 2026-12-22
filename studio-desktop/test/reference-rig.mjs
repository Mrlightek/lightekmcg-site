// Exercise a reopened reconstruction, including real speech marks and transforms.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {catalog,evaluate} from '../web/lmmi-engine.mjs';
import {poseRigForObject,validateRig} from '../web/stage3d-assets.mjs';
import {validateStage3D} from '../web/stage3d-project.mjs';

const doc=JSON.parse(readFileSync(process.argv[2],'utf8'));
validateStage3D(doc.stage3d);
const obj=doc.stage3d.objects[0],rig=obj.rig;
const source=JSON.parse(doc.artistrySource);
assert.equal(createHash('sha256').update(doc.artistrySource).digest('hex'),doc.conceptSource);
assert.equal(rig.parts.length,source.surfaces.length);
for(const part of rig.parts){
  const original=source.surfaces.find(s=>s.id===part.name);
  const joint=rig.nodes.find(n=>n.name===part.name);
  assert.equal(rig.nodes[joint.parent].name,original.parent);
  assert.ok(part.weights.every(row=>Math.abs(row.reduce((a,b)=>a+b,0)-1)<1e-6));
  const edges=new Map();
  for(let i=0;i<part.indices.length;i+=3){
    for(let j=0;j<3;j++){
      const a=part.indices[i+j],b=part.indices[i+(j+1)%3];
      const key=Math.min(a,b)+':'+Math.max(a,b);
      edges.set(key,(edges.get(key)??0)+1);
    }
  }
  assert.ok([...edges.values()].every(n=>n===2),part.name+' has open or non-manifold edges');
}
const cues=catalog(doc).GlottalPhonationModel,cue=cues.find(c=>c.actorId===obj.id);
assert.ok(cue);
const take=doc.lmmiTakes[cue.id];
const mouth=rig.parts.findIndex(p=>p.name==='mouth');
const start=poseRigForObject(obj,0)[mouth].positions;
let changed=false,previous=0;
for(const [,end] of take.phones){
  const time=cue.start+(previous+end)/(2*take.rate)-cue.anticipationMs/1000;
  previous=end;
  const posed=evaluate(doc,time).doc.stage3d.objects[0];
  if(!posed.mouth?.jaw)continue;
  const frame=poseRigForObject(posed,0)[mouth].positions;
  assert.ok(frame.every(Number.isFinite));
  if(frame.some((x,i)=>Math.abs(x-start[i])>.00001)){changed=true;break;}
}
assert.ok(changed,'Speech must move the mouth with body animation paused');
console.log('PASS source hierarchy, closed geometry, weights, dialogue and mouth deformation',validateRig(rig),'triangles');
