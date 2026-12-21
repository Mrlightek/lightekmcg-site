import assert from 'node:assert/strict';
import {contourKnot,smoothContour} from '../web/mesh-contours.mjs';
import {validateStructuralSurface} from '../web/mesh-integrity.mjs';
import {meshEdit} from '../web/mesh-topology.mjs';
import {planeCoordinates,newWorkplane,newWorkplanes} from '../web/mesh-workplanes.mjs';
import {newTracingSheet} from '../web/mesh-tracing.mjs';
import {
  constructionDefaults,constructionGuides,detachTraceConstruction,editConstructionProfile,
  editConstructionSurface,refreshTraceConstruction,setTraceConstruction,validateTraceConstruction
} from '../web/mesh-trace-construction.mjs';

const leaf=smoothContour({closed:true,knots:[[0,-.65],[.31,-.22],[.39,.22],[.24,.5],
  [.04,.65],[-.24,.42],[-.33,.1],[-.21,-.32]].map(p=>contourKnot([...p,0]))},.65);
const outline={kind:'outline',paths:[{...leaf,feature:'boundary'},{...leaf,feature:'hole',
  knots:leaf.knots.map(knot=>Object.fromEntries(Object.entries(knot).map(([key,v])=>[key,v.map(n=>n*2)])))}]};
const sheet=newTracingSheet();
const plane={...newWorkplane(1),rotation:[18,12,8],axes:'YZ',sheets:{
  0:{...sheet,layers:sheet.layers.map(layer=>layer.kind==='outline'?{...layer,...outline}:layer)}
}};
const source={points:[],edges:[],faces:[],workplanes:{...newWorkplanes(),nextId:2,planes:[plane]}};
const p=constructionDefaults;
const build=(mesh,params=p,stage='finish')=>refreshTraceConstruction(setTraceConstruction(mesh,1,0,params,stage),mesh);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b);
const extents=mesh=>{
  const frame=constructionGuides(mesh)[0].frame;
  const points=mesh.points.map(point=>planeCoordinates(frame,point));
  return [0,1,2].map(i=>Math.max(...points.map(point=>point[i]))-Math.min(...points.map(point=>point[i])));
};

const profiles=build(source,p,'profiles');
validateTraceConstruction(profiles);
assert.equal(profiles.points.length,0);
const frames=constructionGuides(profiles);
assert.equal(frames.length,4);
for(const [index,{frame}] of frames.entries()){
  assert.deepEqual(frame.normal,frames[0].frame.normal);
  for(const knot of profiles.curves[index].knots)for(const point of Object.values(knot))
    approx(planeCoordinates(frame,point)[2],0);
}
approx(planeCoordinates(frames[0].frame,frames[3].frame.origin)[2],p.depth);
approx(planeCoordinates(frames[1].frame,frames[2].frame.origin)[2],p.thickness);
assert.equal(profiles.workplanes,source.workplanes);

const loft=build(profiles,p,'loft'), finished=build(loft);
validateStructuralSurface(loft);
validateTraceConstruction(finished);
assert.ok(finished.faces.length>loft.faces.length);
assert.ok(finished.constructionSmoothing>0);
extents(finished).forEach((size,i)=>approx(size,[p.width,p.height,p.depth][i]));

const wider=build(finished,{...p,width:1.31,height:.98,depth:.23,thickness:.07,curvature:.8,samples:48,subdivisions:2});
validateTraceConstruction(wider);
extents(wider).forEach((size,i)=>approx(size,[1.31,.98,.23][i]));
assert.notDeepEqual(wider.points,finished.points);
assert.throws(()=>build(wider,{...p,thickness:p.depth}),/must exceed thickness/);
assert.deepEqual(build(finished),finished);

const changedPath={...outline.paths[0],knots:outline.paths[0].knots.map(knot=>
  Object.fromEntries(Object.entries(knot).map(([key,[x,y,z]])=>[key,[x+.08,y-.025,z]])))};
const changedPlane={...plane,sheets:{0:{...sheet,layers:sheet.layers.map(layer=>layer.kind==='outline'?
  {...layer,paths:[changedPath,outline.paths[1]]}:layer)}}};
const moved=refreshTraceConstruction({...finished,workplanes:{...finished.workplanes,planes:[changedPlane]}},finished);
assert.notDeepEqual(moved.points,finished.points);
assert.deepEqual(moved.faces,finished.faces);
extents(moved).forEach((size,i)=>approx(size,[p.width,p.height,p.depth][i]));
const removed={...changedPlane,sheets:{}};
assert.throws(()=>refreshTraceConstruction({...finished,workplanes:{...finished.workplanes,planes:[removed]}},finished),
  /closed exterior/);

const profile=finished.curves[2];
const editedKnots=profile.knots.map((knot,i)=>i===2?
  Object.fromEntries(Object.entries(knot).map(([key,v])=>[key,v.map((n,axis)=>n+frames[0].frame.right[axis]*.005)])):knot);
const profileEdit=refreshTraceConstruction(editConstructionProfile(finished,2,{...profile,knots:editedKnots}),finished);
assert.notDeepEqual(profileEdit.points,finished.points);
assert.deepEqual(profileEdit.curves[1],finished.curves[1]);
approx(planeCoordinates(frames[2].frame,profileEdit.curves[2].knots[2].p)[2],0);

const edited=editConstructionSurface(finished,meshEdit(finished,'move',[0],[.0002,0,0]));
const resized=build(edited,{...p,width:1.2});
const sameResize=build(finished,{...p,width:1.2});
assert.notDeepEqual(resized.points[0],sameResize.points[0]);
assert.deepEqual(resized.points.slice(1),sameResize.points.slice(1));
const detached=detachTraceConstruction(resized);
assert.equal(detached.construction,undefined);
assert.deepEqual(detached.points,resized.points);
assert.equal(detached.curves.length,4);
assert.ok(meshEdit(detached,'subdivide',[0],[],'face').faces.length>detached.faces.length);
console.log('Trace construction geometry, validation and responsive edits passed.');

const focusImage={u:0,v:0,width:2,aspect:1};
const focusSource={...finished,workplanes:{...finished.workplanes,planes:finished.workplanes.planes.map(plane=>{
  const sheet=plane.sheets[0];
  return {...plane,sheets:{...plane.sheets,0:{...sheet,tracingSettings:{focusX:54,focusY:53,focusSize:15},
    layers:sheet.layers.map(layer=>layer.kind==='reference'?{...layer,image:focusImage}:layer)}}};
})}};
const refined=refreshTraceConstruction(focusSource,finished);
assert.ok(refined.constructionLocalFaces>0&&refined.constructionLocalFaces<finished.faces.length);
assert.ok(refined.points.length>finished.points.length);
validateStructuralSurface(refined);
const resizedFocus=build(refined,{...p,width:1.13});
validateStructuralSurface(resizedFocus);
assert.equal(resizedFocus.constructionLocalFaces,refined.constructionLocalFaces);
console.log('A tracing region locally subdivides a watertight mesh and follows a resize.');
