import assert from 'node:assert/strict';
import {contourKnot, contourRing, loftContours, sampleContour, smoothContour} from '../web/mesh-contours.mjs';
import {createPrimitive, appendPrimitive} from '../web/mesh-primitives.mjs';
import {dot, edgeKey, emptyMesh, meshEdit, meshTriangles, normal} from '../web/mesh-topology.mjs';

const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, a + ' != ' + b);
const two = {closed:false,knots:[
  {...contourKnot([0,0,0]), out:[0,1,0]},
  {...contourKnot([1,0,0]), in:[1,1,0]}
]};
assert.deepEqual(sampleContour(two,.5),[.5,.75,0]);
assert.deepEqual(sampleContour(two,0),[0,0,0]);
assert.deepEqual(sampleContour(two,1),[1,0,0]);
const original = contourRing([0,0,0],1,.5);
const ring = smoothContour(original);
assert.deepEqual(ring.knots.map(k=>k.p),original.knots.map(k=>k.p));
assert.notDeepEqual(ring.knots,original.knots);
const source = {...emptyMesh(), curves:[
  contourRing([0,-.5,0],.3,.24), contourRing([0,0,.04],.55,.4), contourRing([0,.5,0],.25,.2)
]};
assert.equal(sampleContour(source.curves[0], .25)[2],.24);
for (const curves of [source.curves,[...source.curves].reverse()]) {
  const loft = loftContours(source,curves,24,true);
  assert.equal(loft.points.length,72);
  assert.equal(loft.faces.length,50);
  assert.deepEqual(loft.curves,source.curves);
  const uses = new Map();
  for (const face of loft.faces) face.forEach((a,i)=>{
    const b = face[(i+1)%face.length], key = edgeKey([a,b]);
    uses.set(key,[...(uses.get(key) ?? []),a<b ? 1 : -1]);
  });
  for (const directions of uses.values()) assert.equal(directions.join(',') === '1,-1' || directions.join(',') === '-1,1',true);
  for (const face of loft.faces) assert.ok(dot(normal(loft,face),loft.points[face[0]]) > 0);
}
const ribbon = loftContours(emptyMesh(),[two,{...two,knots:two.knots.map(k =>
  Object.fromEntries(Object.entries(k).map(([part,p])=>[part,[p[0],p[1],1]])))}],8,false);
assert.equal(ribbon.faces.length,7);
assert.equal(ribbon.points.length,16);
assert.throws(()=>loftContours(source,[two,original],16,true),/all open or all closed/);
assert.throws(()=>loftContours(source,[original,original],16,true),/face/);
assert.equal(appendPrimitive(source,createPrimitive('sphere')).curves.length,3);
assert.throws(()=>meshTriangles({...source,curves:[{closed:true,knots:[{p:[0,0,0]}]}]}),/contour/);

const sphere = createPrimitive('sphere',{segments:16,latitude:8});
const ellipsoid = meshEdit(sphere,'scale-all',[],[.75,1.6,.85]);
close(Math.max(...ellipsoid.points.map(p=>p[1])),.8);
close(Math.max(...ellipsoid.points.map(p=>p[0])),.375);
const pair = [sphere.points.findIndex(p=>p[0]===.5),sphere.points.findIndex(p=>p[0]===-.5)];
const mirrored = meshEdit(sphere,'move',[pair[0]],[.08,.06,0],'vertex',{mirror:0});
assert.deepEqual(mirrored.points[pair[0]],[.58,.06,0]);
close(mirrored.points[pair[1]][0],-.58);
close(mirrored.points[pair[1]][1],.06);
const seam = sphere.points.findIndex(p=>p[0]===0);
assert.equal(meshEdit(sphere,'move',[seam],[.05,0,0],'vertex',{mirror:0}).points[seam][0],0);
const soft = meshEdit(sphere,'move',[pair[0]],[0,.12,0],'vertex',{radius:.31});
assert.ok(soft.points.filter((p,i)=>p[1]!==sphere.points[i][1]).length > 1);
assert.deepEqual(soft.points[pair[1]],sphere.points[pair[1]]);
const low = meshEdit(soft,'smooth',[pair[0]],[],'vertex',{strength:.2});
const high = meshEdit(soft,'smooth',[pair[0]],[],'vertex',{strength:.8});
assert.ok(Math.abs(low.points[pair[0]][1]-.12)<Math.abs(high.points[pair[0]][1]-.12));
assert.deepEqual(meshEdit({...soft,curves:source.curves},'subdivide-all').curves,source.curves);
console.log('Bézier evaluation, open and capped loft topology, mirror, scaling, proportional edits, and smoothing passed.');
