import fs from 'node:fs';
import assert from 'node:assert/strict';
import {groomPlan,groomScale,fiberMesh} from '../web/hair-render.mjs';
import {poseRigForObject,solveRigPose,posedHairProbe} from '../web/stage3d-assets.mjs';
import {nativeMeshFrame} from '../web/metal-mesh.mjs';
import {liveHairAngles,hairContactGap,hairSamplePosition,validateHairDynamics} from '../web/hair-dynamics.mjs';
const doc=JSON.parse(fs.readFileSync(process.argv[2])),obj=doc.stage3d.objects.find(o=>o.rig?.hairDynamics);
const before=JSON.stringify(obj.rig);
const plans=groomPlan(obj.rig),detail=groomPlan(obj.rig,'detail');
assert(plans.length>=30);assert.equal(groomPlan(obj.rig,'guide').length,0);
const sum=(rows,k)=>rows.reduce((s,p)=>s+p[k],0);
assert.equal(nativeMeshFrame({objects:[{...obj,hairPreview:'cinematic'}]},{}),null);
assert(sum(plans,'triangles')>500000);assert(sum(detail,'triangles')<sum(plans,'triangles'));
const crowd=Array.from({length:4},()=>({...obj,hairPreview:'cinematic'}));
const scale=groomScale(crowd);assert(scale<1);
assert(sum(groomPlan(obj.rig,'cinematic',scale),'triangles')*4<=1200000);
const bad={...obj.rig,parts:obj.rig.parts.map((p,i)=>i===plans[0].index?{...p,uv:[]}:p)};
assert.throws(()=>groomPlan(bad));assert.throws(()=>groomPlan(obj.rig,'invalid'));
const samples=[];
for(const time of [0,.9,2.3]){
 const posed=poseRigForObject({...obj,hairPreview:'cinematic'},time,1,'cinematic');
 const guide=poseRigForObject({...obj,hairPreview:'cinematic'},time); // collision/Metal callers keep canonical guides.
 for(const plan of plans){
  const p=obj.rig.parts[plan.index],mesh=posed[plan.index].fiberMesh;
  assert(mesh);assert.equal(mesh.indices.length,plan.triangles*3);
  assert.equal(mesh.vertices.length,plan.count*(plan.segments+1)*4*3);
  assert(guide[plan.index].positions&&!guide[plan.index].fiberMesh);
  const ids=[0,Math.floor(mesh.vertices.length/6)*3,mesh.vertices.length-3];
  samples.push({time,index:plan.index,vertexIds:ids.map(i=>i/3),positions:ids.map(i=>Array.from(mesh.vertices.slice(i,i+3))),normals:ids.map(i=>Array.from(mesh.normals.slice(i,i+3))),uv:ids.map(i=>Array.from(mesh.uv.slice(i/3*2,i/3*2+2))),indices:Array.from(mesh.indices.slice(-12))});
  assert(mesh.vertices.every(Number.isFinite));assert(mesh.indices.every(i=>i<mesh.vertices.length/3));
  if(time===0&&plan===plans[0]){
   const a=fiberMesh(p.points,plan),b=fiberMesh(p.points,plan);assert.deepEqual(a.vertices,b.vertices);
  }
 }
}
const cfg=obj.rig.hairDynamics,contacts=cfg.contacts??[],locks=doc.reconstruction.hairGroom.locks;
const fronts=locks.filter(l=>l.role==='hair_front'),curls=locks.filter(l=>l.role==='hair_curl');
if(contacts.length&&fronts.length&&curls.length){
 const minRoot=Math.min(...fronts.map(l=>l.centerline[0][1]));
 assert(curls.every(l=>l.centerline[0][1]>=minRoot-.015),'Overlay curl must start at the swept root rather than mid-length');
}
// Measure the actual mesh rings (not merely authored metadata). A
// sculpted S-lock has lateral and depth reversals, plus distinct returning
// tips. The rings must reproduce its editable guide to quantization error.
const sculpted={groups:0,meshCenterlineMaxError:0,depthReversalLocks:0,lateralReversalLocks:0,returningTips:0,edgeFilaments:0};
if(doc.reconstruction.hairGroom.sculptedCurls==='grouped-depth-relief/1'){
 const frontLocks=locks.filter(l=>l.role!=='hair_back'),groups=new Set(frontLocks.map(l=>l.curlGroup));
 sculpted.groups=groups.size;
 assert(groups.size>=Math.min(3,frontLocks.length));
 function reversals(rows,axis){
  const sign=[];for(let j=1;j<rows.length;j++){const d=rows[j][axis]-rows[j-1][axis];if(Math.abs(d)>1e-5)sign.push(Math.sign(d));}
  return sign.slice(1).filter((v,i)=>v!==sign[i]).length;
 }
 for(const l of frontLocks){
  const plan=plans.find(q=>obj.rig.parts[q.index].name===l.part),p=obj.rig.parts[plan.index];
  const rows=[p.points[plan.guide.start],...plan.guide.rows.map(ids=>[0,1,2].map(k=>ids.reduce((v,j)=>v+p.points[j][k],0)/ids.length)),p.points[plan.guide.end]];
  assert.equal(rows.length,l.centerline.length);
  for(let j=0;j<rows.length;j++)sculpted.meshCenterlineMaxError=Math.max(sculpted.meshCenterlineMaxError,...rows[j].map((v,k)=>Math.abs(v-l.centerline[j][k])));
  if(reversals(rows,0)>=2)sculpted.lateralReversalLocks++;
  if(reversals(rows,2)>=2)sculpted.depthReversalLocks++;
  const rise=rows.at(-1)[1]-Math.min(...rows.map(r=>r[1]));
  if(l.returningTip){assert(rise>.0008,'Returning tip must curl upward on the physical mesh');sculpted.returningTips++;}
 }
 assert(sculpted.meshCenterlineMaxError<2e-6);
 assert(sculpted.lateralReversalLocks>=Math.ceil(frontLocks.length*.70));
 assert(sculpted.depthReversalLocks>=Math.ceil(frontLocks.length*.70));
 assert(sculpted.returningTips>=Math.floor(frontLocks.length*.5));
 for(const name of doc.reconstruction.hairGroom.edgeFilaments){
  const p=obj.rig.parts.find(p=>p.name===name),plan=plans.find(q=>obj.rig.parts[q.index]===p);
  assert(plan&&p.joints.every(row=>row[0]===cfg.driver));
  assert(p.points.length>10);sculpted.edgeFilaments++;
 }
 assert(sculpted.edgeFilaments>=12);
}
let contactChecks=0,contactMinMargin=1,guardInterventions=0;
const contactSamples=[];
if(contacts.length){
 validateHairDynamics(cfg,obj.rig.nodes);
 assert.throws(()=>validateHairDynamics({...cfg,contacts:[{...contacts[0],min:.1}]},obj.rig.nodes));
 for(const time of [.12,.3,.55,.8,.9,1.15,1.5,1.8,2.3,2.8,3.2,3.9]){
  const driver=t=>solveRigPose(obj.rig,obj.clip,t,obj.pose,obj.jointRolls,[],obj.jointYaws,undefined,cfg.driver);
  const unguarded=liveHairAngles({...cfg,contacts:[]},time,driver),guarded=liveHairAngles(cfg,time,driver);
  if(contacts.some(c=>hairContactGap(cfg,c,unguarded)<c.min))guardInterventions++;
  for(const c of contacts){const margin=hairContactGap(cfg,c,guarded)-c.min;assert(margin>=-1e-10);contactMinMargin=Math.min(contactMinMargin,margin);contactChecks++;}
  contactSamples.push({time,gaps:contacts.map(c=>hairContactGap(cfg,c,guarded))});
 }
}
// Actual articulated body profiles: compare the existing rest-only guard
// against the new pose-specific guard on the same primary animation.
const posedSamples=[];let posedBodyChecks=0,posedBodyInterventions=0,posedBodyMinMargin=1,posedBodyMaxUnguarded=0;
if(cfg.profileJoints){
 const rigid={...obj.rig};delete rigid.hairDynamics;
 assert(cfg.profileJoints.some(j=>obj.rig.nodes[j].name.startsWith('upper_arm_')));
 for(const time of [.12,.3,.55,.8,.9,1.15,1.5,1.8,2.3,2.8,3.2,3.9]){
  const driver=t=>solveRigPose(obj.rig,obj.clip,t,obj.pose,obj.jointRolls,[],obj.jointYaws,undefined,cfg.driver);
  const probe=posedHairProbe(obj.rig,solveRigPose(rigid,obj.clip,time,obj.pose,obj.jointRolls,[],obj.jointYaws));
  const restGuard=liveHairAngles(cfg,time,driver),guard=liveHairAngles(cfg,time,driver,probe),rows=[];
  let intervened=false;
  for(const lock of cfg.locks)for(const sample of lock.samples){
   const base=Math.max(sample[4],probe(lock,sample.slice(1,4)));
   const before=probe(lock,hairSamplePosition(lock,sample,restGuard))-base-.002;
   const after=probe(lock,hairSamplePosition(lock,sample,guard));
   const margin=base+.002-after;assert(margin>=-1e-10);
   posedBodyChecks++;posedBodyMinMargin=Math.min(posedBodyMinMargin,margin);
   posedBodyMaxUnguarded=Math.max(posedBodyMaxUnguarded,before);if(before>1e-10)intervened=true;rows.push(after);
  }
  if(intervened)posedBodyInterventions++;
  posedSamples.push({time,depths:rows});
 }
 assert(posedBodyInterventions>0,'Expected the authored head/body motion to exercise the posed guard');
 assert.throws(()=>validateHairDynamics({...cfg,profileJoints:[-1]},obj.rig.nodes));
}
assert.equal(JSON.stringify(obj.rig),before);
fs.writeFileSync(process.argv[3],JSON.stringify({plans,sculpted,guideTriangles:obj.rig.parts.reduce((n,p)=>n+p.indices.length/3,0),fiberCount:sum(plans,'count'),fiberTriangles:sum(plans,'triangles'),detailTriangles:sum(detail,'triangles'),crowdScale:scale,contactCount:contacts.length,contactChecks,contactMinMargin,guardInterventions,contactSamples,posedSamples,posedBodyChecks,posedBodyInterventions,posedBodyMinMargin,posedBodyMaxUnguarded,samples}));
