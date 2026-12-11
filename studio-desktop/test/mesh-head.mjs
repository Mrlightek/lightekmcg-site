import assert from 'node:assert/strict';
import {buildHead,copyHeadMesh,headWithContour,newHead,withHeadDetail} from '../web/mesh-head.mjs';
import {edgeKey,meshEdit,meshTriangles} from '../web/mesh-topology.mjs';
import {blankStage3D,newObject3D,validateStage3D} from '../web/stage3d-project.mjs';

const span=(points,k)=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
const base=buildHead();
assert.equal(base.curves.length,7);
assert.equal(base.faces.length,624);
for(const [i,k] of ['width','height','depth'].entries()) close(span(base.points,i),base.head[k]);
const allEdges=new Map();
for(const face of base.faces) face.forEach((a,i)=>{
  const b=face[(i+1)%face.length], key=edgeKey([a,b]);
  const edges=allEdges.get(key)??[];
  edges.push(a<b?1:-1);
  allEdges.set(key,edges);
});
assert.ok([...allEdges.values()].every(edge=>edge.length===2 && edge[0]+edge[1]===0));
assert.equal(base.points.length-allEdges.size+base.faces.length,2);

for(const [attribute,value] of [['width',1.14],['height',1.65],['depth',.73],['smoothing',.64],['subdivisions',0],['samples',32]]){
  const updated=buildHead({...base.head,[attribute]:value});
  assert.notDeepEqual(updated.points,base.points,attribute);
  if (['width','height','depth'].includes(attribute)) assert.notDeepEqual(updated.curves,base.curves);
  else assert.deepEqual(updated.curves,base.curves);
}
assert.notDeepEqual(buildHead({...base.head,width:1.3}).curves,base.curves);
for(const [index, ring] of base.head.rings.entries()){
  const spec={...base.head,rings:base.head.rings.map((r,i)=>i===index?{...ring,rx:ring.rx+.035,z:ring.z+.025}:r)};
  const reshaped=buildHead(spec);
  assert.notDeepEqual(reshaped.curves[index],base.curves[index]);
  assert.notDeepEqual(reshaped.points,base.points);
}
const source=base.curves[2];
const curve={...source,knots:source.knots.map((k,i)=>i===0?{...k,out:[k.out[0]+.035,k.out[1],k.out[2]]}:k)};
const control=buildHead(headWithContour(base.head,2,curve));
assert.notDeepEqual(control.points,base.points);
const retained=buildHead({...control.head,height:1.5});
assert.deepEqual(retained.head.rings[2].knots,control.head.rings[2].knots);

const edited=withHeadDetail(base,meshEdit(base,'move',[0],[.013,0,0]));
assert.deepEqual(buildHead(edited.head).points,edited.points);
const wider={...edited.head,width:1.2};
close(buildHead(wider).points[0][0]-buildHead({...wider,detail:{}}).points[0][0],.013*1.2/base.head.width);
const newResolution=buildHead({...edited.head,samples:32});
assert.notEqual(newResolution.points.length,edited.points.length);
assert.deepEqual(buildHead({...newResolution.head,samples:24}).points,edited.points);
assert.equal(copyHeadMesh(edited).head,undefined);
assert.deepEqual(copyHeadMesh(edited).curves,edited.curves);

const stage={...blankStage3D(),objects:[{...newObject3D('mesh','head'),topology:edited}]};
const restored=validateStage3D(JSON.parse(JSON.stringify(stage)),3).objects[0].topology;
assert.deepEqual(restored,edited);
assert.throws(()=>buildHead({...newHead(),samples:25}),/steps of 4/);
assert.throws(()=>buildHead({...newHead(),rings:newHead().rings.reverse()}),/ascending/);
const dense=buildHead({...base.head,samples:48,subdivisions:2});
assert.ok(meshTriangles(dense).length<12000);
console.log('Seven-ring Head dimensions, closed surface, regional and knot edits, detail preservation, and round-trip passed.');
