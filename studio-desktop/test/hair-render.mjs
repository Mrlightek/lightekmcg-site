import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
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
// The layered profile additionally promises physical root attachment and
// independently editable upper/middle/long layers. Prove these from the
// mesh, not from a metadata string or merely a secondary-motion control.
const layered={rootCount:0,rootTriangleMaxGap:0,posedRootMaxGap:0,primaryEditDisplacement:0,layerCounts:{upper:0,middle:0,long:0},layerSpans:{}};
if(doc.reconstruction.hairGroom.layeredLocks==='measured-area-quantiles/1'){
 const scalp=obj.rig.parts.find(p=>p.name==='hair_scalp'),partsByName=new Map(obj.rig.parts.map((p,i)=>[p.name,{p,i}]));
 const triangles=new Set();for(let i=0;i<scalp.indices.length;i+=3)triangles.add(scalp.indices.slice(i,i+3).join(','));
 const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 for(const lock of locks){
  const {p}=partsByName.get(lock.part),anchor=lock.scalpAnchor;
  assert(anchor&&anchor.joint===cfg.driver&&triangles.has(anchor.triangle.join(',')));
  assert.deepEqual(p.points[0],anchor.point);
  assert.equal(p.joints[0][3],cfg.driver);assert.equal(p.weights[0][3],1);
  const [a,b,c]=anchor.triangle.map(i=>scalp.points[i]),v0=sub(b,a),v1=sub(c,a),v2=sub(p.points[0],a);
  const d00=dot(v0,v0),d01=dot(v0,v1),d11=dot(v1,v1),d20=dot(v2,v0),d21=dot(v2,v1),den=d00*d11-d01*d01;
  assert(den>0);const v=(d11*d20-d01*d21)/den,w=(d00*d21-d01*d20)/den;
  assert(v>=-.001&&w>=-.001&&v+w<=1.001,'Root lies outside its physical scalp triangle');
  const projected=a.map((x,i)=>x+v*v0[i]+w*v1[i]);
  layered.rootTriangleMaxGap=Math.max(layered.rootTriangleMaxGap,Math.hypot(...sub(projected,p.points[0])));
  layered.rootCount++;
  if(lock.role!=='hair_back'){
   const ys=lock.centerline.map(x=>x[1]),span=Math.max(...ys)-Math.min(...ys);
   layered.layerCounts[lock.layer]++;(layered.layerSpans[lock.layer]??=[]).push(span);
  }
 }
 assert(layered.rootCount===locks.length&&layered.rootTriangleMaxGap<2e-6);
 if(fronts.length&&curls.length){
  assert(layered.layerCounts.upper>=2&&layered.layerCounts.middle>=2&&layered.layerCounts.long>=2);
  assert(Math.max(...layered.layerSpans.upper)<Math.min(...layered.layerSpans.long)-.04);
  assert(Math.max(...layered.layerSpans.middle)<Math.min(...layered.layerSpans.long)-.015);
 }
 // Author a new primary hair-only rotation. The root must stay welded
 // to the head while the independently editable free locks respond.
 const custom=structuredClone(obj.rig),channels=[...new Set(locks.map(l=>l.rootJoint))].map(node=>({node,path:'rotation',mode:'LINEAR',times:[0,1],values:[[0,0,0,1],[0,0,Math.sin(.13),Math.cos(.13)]]}));
 custom.clips=[{name:'Primary hair layer rotation',channels}];
 const o={...obj,rig:custom,clip:0},first=poseRigForObject(o,0),last=poseRigForObject(o,1);
 for(const lock of locks){
  const {p,i}=partsByName.get(lock.part),j=p.indices.indexOf(0)*3;
  layered.posedRootMaxGap=Math.max(layered.posedRootMaxGap,Math.hypot(...sub(first[i].positions.slice(j,j+3),last[i].positions.slice(j,j+3))));
  layered.primaryEditDisplacement=Math.max(layered.primaryEditDisplacement,...first[i].positions.map((v,k)=>Math.abs(v-last[i].positions[k])));
 }
 assert(layered.posedRootMaxGap<1e-7&&layered.primaryEditDisplacement>.001,'Primary hair edit slid a scalp root or failed to deform the free lock');
}
// Confirm the actual outer cap ring follows the measured forehead rays
// and each freely editable front guide has its own sampled pigment chart.
const ridge={supportedRays:0,unfittedMeanError:0,fittedMeanError:0,pigmentMaps:0,pigmentMaxError:0};
if(doc.reconstruction.hairGroom.curlRidge==='source-ridge-hairline/1'){
 const groom=doc.reconstruction.hairGroom,scalp=obj.rig.parts.find(p=>p.name==='hair_scalp'),rings=8,sides=32;
 const top=.5-scalp.points[0][1]-.002,depth=(.5-top-scalp.points.at(-1)[1])/.9;
 for(const ray of groom.hairlineFit){
  if(!ray.confidence){assert.equal(ray.target,null);continue;}
  const q=(ray.theta+Math.PI)/(Math.PI*2)*sides,i=Math.floor(q);
  const y0=scalp.points[1+(rings-1)*sides+i][1],y1=scalp.points[1+(rings-1)*sides+(i+1)%sides][1];
  const actual=.5-y0-(q-i)*(y1-y0),before=top+depth*(1-Math.cos(ray.base))+.003*Math.cos(ray.base);
  ridge.unfittedMeanError+=Math.abs(before-ray.target);ridge.fittedMeanError+=Math.abs(actual-ray.target);ridge.supportedRays++;
 }
 if(ridge.supportedRays){
  ridge.unfittedMeanError/=ridge.supportedRays;ridge.fittedMeanError/=ridge.supportedRays;
  // Finite tessellation and smoothing can give negligible deviations on
  // easy sources. A meaningful extra error must never be introduced.
  assert(ridge.fittedMeanError<=ridge.unfittedMeanError+.0015);
 }
 const require=createRequire(import.meta.url),{Image,createCanvas}=require('@napi-rs/canvas'),slots=new Set();
 for(const lock of locks.filter(l=>l.role!=='hair_back')){
  assert.equal(lock.pigmentStops.length,9);
  assert.deepEqual(lock.pigmentStops[0],groom.palettes.root.map(x=>Math.round(x*1e6)/1e6));
  const p=obj.rig.parts.find(p=>p.name===lock.part),m=obj.rig.materials[p.material];
  assert(!slots.has(p.material));slots.add(p.material);
  const im=new Image();im.src=m.baseMap;await im.decode();const c=createCanvas(im.width,im.height),g=c.getContext('2d');
  g.drawImage(im,0,0);
  for(let i=0;i<9;i++){
   const y=Math.round(i/8*(im.height-1)),row=g.getImageData(0,y,im.width,1).data;
   for(let k=0;k<3;k++){
    const mean=Array.from({length:im.width},(_,j)=>row[j*4+k]/255).reduce((a,b)=>a+b,0)/im.width;
    ridge.pigmentMaxError=Math.max(ridge.pigmentMaxError,Math.abs(mean-lock.pigmentStops[i][k]));
   }
  }
 }
 ridge.pigmentMaps=slots.size;
 assert(ridge.pigmentMaps===fronts.length+curls.length&&ridge.pigmentMaxError<.09);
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
fs.writeFileSync(process.argv[3],JSON.stringify({plans,sculpted,layered,ridge,guideTriangles:obj.rig.parts.reduce((n,p)=>n+p.indices.length/3,0),fiberCount:sum(plans,'count'),fiberTriangles:sum(plans,'triangles'),detailTriangles:sum(detail,'triangles'),crowdScale:scale,contactCount:contacts.length,contactChecks,contactMinMargin,guardInterventions,contactSamples,posedSamples,posedBodyChecks,posedBodyInterventions,posedBodyMinMargin,posedBodyMaxUnguarded,samples}));
