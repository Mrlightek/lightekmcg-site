// Execute the real production volume provider through a native Canvas adapter.
// Input is an exported semantic actor (private photos are never needed by CI).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {wishVolumeProject} from '../web/cast-volume.mjs';
import {validateRig,poseRigForObject} from '../web/stage3d-assets.mjs';
import {readProject} from '../web/project.mjs';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:tag=>{assert.equal(tag,'canvas');return createCanvas(1,1);}};
globalThis.Image=Image;
const [input,output]=process.argv.slice(2);
const actor=JSON.parse(readFileSync(input)).character;
const doc=await wishVolumeProject(actor,'wish-volume'),{reconstruction}=doc,rig=doc.stage3d.objects[0].rig;
assert.equal(rig.parts.length,actor.modelGuide.visible.length);
assert.equal(reconstruction.approval,'pending');
assert.deepEqual(reconstruction.missingViews,['profile','back','occluded surfaces']);
const triangles=validateRig(rig),stats=[];
let multi=0,morphs=0;
for(const part of rig.parts){
 assert.ok(part.weights.every(row=>Math.abs(row.reduce((a,b)=>a+b,0)-1)<1e-6));
 multi+=part.weights.filter(row=>row.filter(n=>n>0).length>1).length;
 morphs+=part.morphs?.length??0;
 // The UV seam duplicates vertices; check the actual welded surface.
 const edge=new Map(),oriented=new Map(),p=part.points.map(v=>v.join(','));
 let volume=0;
 for(let i=0;i<part.indices.length;i+=3){
  const face=part.indices.slice(i,i+3),[a,b,c]=face.map(k=>p[k]);
  assert.equal(new Set([a,b,c]).size,3,part.name+' degenerate face');
  const [x,y,z]=face.map(k=>part.points[k]);volume+=(x[0]*(y[1]*z[2]-y[2]*z[1])+x[1]*(y[2]*z[0]-y[0]*z[2])+x[2]*(y[0]*z[1]-y[1]*z[0]))/6;
  for(let j=0;j<3;j++){
   const a=face[j],b=face[(j+1)%3],key=[p[a],p[b]].sort().join('|');
   edge.set(key,(edge.get(key)??0)+1);oriented.set(key,(oriented.get(key)??0)+(p[a]<p[b]?1:-1));
  }
 }
 assert.ok([...edge.values()].every(n=>n===2),part.name+' open/nonmanifold edge');
 assert.ok([...oriented.values()].every(n=>n===0),part.name+' inconsistent winding');
 assert.ok(volume>0,part.name+' nonpositive enclosed volume '+volume);
 stats.push({role:part.name,triangles:part.indices.length/3,volume});
}
assert.ok(multi>0&&morphs>0);
doc.duration=8;
const camera=a=>({azimuth:a,elevation:0,distance:5.2,targetX:0,targetY:.9,targetZ:0});
doc.shots=[0,45,90,180].map((a,i)=>({id:'view-'+i,name:['Front','Three-quarter','Profile','Rear'][i],start:i*2,focal:40,target:'both',camera3d:camera(a)}));
readProject(doc);
const restored=readProject(JSON.parse(JSON.stringify(doc))),o=restored.stage3d.objects[0];
const rest=poseRigForObject(o,0),motion=poseRigForObject({...o,clip:0},1);
const changed=rest.filter((r,i)=>r.positions.some((v,j)=>Math.abs(v-motion[i].positions[j])>1e-5)).length;
assert.ok(changed>=3,'3D animation must deform multiple meshes');
const expression=poseRigForObject({...o,morphWeights:{'Jaw open':1,'Blink R':1,'Blink L':1}},0);
const altered=rest.filter((r,i)=>r.positions.some((v,j)=>Math.abs(v-expression[i].positions[j])>1e-5)).length;
assert.ok(altered>=5,'facial morphs must deform actual geometry');
mkdirSync(output,{recursive:true});
writeFileSync(output+'/volume.ltkstudio',JSON.stringify(restored));
const performance=structuredClone(restored);performance.duration=4;performance.shots=[{...performance.shots[0],camera3d:camera(18)}];
performance.stage3d.objects[0].clip=0;
performance.stage3d.objects[0].filmExpressions={'Jaw open':[{time:0,value:0},{time:1,value:1},{time:2,value:0},{time:3,value:.8},{time:4,value:0}]};
readProject(performance);
writeFileSync(output+'/articulation.ltkstudio',JSON.stringify(performance));
writeFileSync(output+'/receipt.json',JSON.stringify({reconstruction,triangles,multiInfluenceVertices:multi,morphTargets:morphs,animatedParts:changed,expressionParts:altered,surfaces:stats},null,2));
console.log('PASS',JSON.stringify({triangles,multi,morphs,changed,altered,parts:rig.parts.length}));
