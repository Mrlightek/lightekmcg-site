import fs from 'node:fs';
import assert from 'node:assert/strict';
import {groomPlan,groomScale,fiberMesh} from '../web/hair-render.mjs';
import {poseRigForObject} from '../web/stage3d-assets.mjs';
import {nativeMeshFrame} from '../web/metal-mesh.mjs';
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
assert.equal(JSON.stringify(obj.rig),before);
fs.writeFileSync(process.argv[3],JSON.stringify({plans,guideTriangles:obj.rig.parts.reduce((n,p)=>n+p.indices.length/3,0),fiberCount:sum(plans,'count'),fiberTriangles:sum(plans,'triangles'),detailTriangles:sum(detail,'triangles'),crowdScale:scale,samples}));
