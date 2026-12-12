import assert from 'node:assert/strict';
import {buildNose,fitNoseToTracing,newNose,noseFrames,noseWithContour,validateNose,withNoseDetail} from '../web/mesh-nose.mjs';
import {contourKnot,smoothContour} from '../web/mesh-contours.mjs';
import {newTracingSheet,changeTracingLayer} from '../web/mesh-tracing.mjs';
import {newWorkplane} from '../web/mesh-workplanes.mjs';
import {triangleFraction} from '../web/stage3d-contacts.mjs';
import {add,meshSurface,meshTriangles,meshVertexNormals,scale} from '../web/mesh-topology.mjs';
import {validateStructuralSurface} from '../web/mesh-integrity.mjs';
import {activateModelConfiguration,presetModelParameters,storeModelConfiguration} from '../web/mesh-configurations.mjs';

const spec=newNose(),basic=buildNose(spec);
const normals=meshVertexNormals(basic);
assert.equal(normals.length,meshSurface({topology:basic}).length);
for(let i=0;i<normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...normals.slice(i,i+3))-1)<1e-8);
const bounds=(mesh,i)=>Math.max(...mesh.points.map(p=>p[i]))-Math.min(...mesh.points.map(p=>p[i]));
assert.ok(bounds(buildNose({...spec,width:.64}),0)>bounds(basic,0));
assert.ok(bounds(buildNose({...spec,height:.89}),1)>bounds(basic,1));
assert.ok(bounds(buildNose({...spec,tip:.44}),2)>bounds(basic,2));
assert.ok(noseFrames({...spec,bridge:.22})[8].dimensions[2]>noseFrames(spec)[8].dimensions[2]);
assert.ok(basic.points.every(([x,y,z])=>basic.points.some(([a,b,c])=>Math.hypot(x+a,y-b,z-c)<1e-8)));
function firstHit(mesh,inlet,offset){
  const start=add(add(inlet.center,offset),scale(inlet.inward,-.12));
  const end=add(start,scale(inlet.inward,.30));
  const hit=Math.min(...meshTriangles(mesh).map(({ids})=>triangleFraction(start,end,ids.map(id=>mesh.points[id]))??Infinity));
  return hit*.30-.12;
}
for(const inlet of basic.noseInlets){
  const center=firstHit(basic,inlet,[0,0,0]);
  assert.ok(Math.abs(center-inlet.depth)<.003,'The center ray must pass the mouth without a skin face.');
  const wall=firstHit(basic,inlet,[inlet.width*.66,0,0]);
  assert.ok(wall>.012&&wall<center-.01,'An off-axis ray must hit an inward-extending wall.');
  assert.ok(firstHit(basic,inlet,[inlet.width*.95,0,0])<.012,'A rim ray should hit near the entrance.');
}
const shallow=buildNose({...spec,nostrilDepth:.025});
assert.ok(firstHit(shallow,shallow.noseInlets[0],[0,0,0])<firstHit(basic,basic.noseInlets[0],[0,0,0])-.02);
assert.notDeepEqual(buildNose({...spec,nostrilWidth:.30}).points,basic.points);
assert.notDeepEqual(buildNose({...spec,nostrilHeight:.35}).points,basic.points);
const offset=buildNose({...spec,asymmetry:true,offset:.032,rightScale:1.05,leftWidth:.17,rightDepth:.07,rightAngle:51});
assert.ok(offset.curves[4].knots[1].p[0]>.02);
assert.ok(offset.noseInlets[1].width<offset.noseInlets[0].width);
assert.equal(offset.noseInlets[1].depth,spec.nostrilDepth);
assert.equal(offset.noseInlets[0].depth,.07);
assert.notEqual(offset.noseInlets[0].inward[1],offset.noseInlets[1].inward[1]);
const shaped=buildNose({...spec,asymmetry:true,rightAla:1.22});
assert.ok(shaped.points.some((p,i)=>p[0]>.13&&Math.abs(p[2]-basic.points[i][2])>.003));
const tipFrame=noseFrames(spec)[4],bridgeFrame=noseFrames(spec)[8];
assert.ok(tipFrame.center[2]+tipFrame.dimensions[2]/2>bridgeFrame.center[2]+bridgeFrame.dimensions[2]/2+.12);
const region=buildNose({...spec,local:true});
assert.ok(region.points.length>basic.points.length);
assert.deepEqual(region.curves,basic.curves);
validateStructuralSurface(region);
const curve=structuredClone(basic.curves[7]);
for(const part of ['p','in','out'])curve.knots[0][part][0]+=.014;
const edited=noseWithContour(basic,7,curve);
assert.ok(edited.curves[7].knots[0].p[0]>basic.curves[7].knots[0].p[0]);
assert.ok(Math.abs(edited.curves[7].knots[0].p[0]+edited.curves[7].knots[2].p[0])<1e-8);
const adjusted={...edited,points:edited.points.map(([x,y,z])=>[x,y,z+.002])};
const detailed=withNoseDetail(edited,adjusted);
assert.ok(buildNose(detailed.nose).points.every((p,i)=>p.every((n,j)=>Math.abs(n-detailed.points[i][j])<1e-8)));
let configured=detailed;
for(const name of ['Low','Medium','High'])configured=storeModelConfiguration(configured,name,null,presetModelParameters(configured,name));
const low=await activateModelConfiguration(configured,'Low');
const high=await activateModelConfiguration(configured,'High');
const medium=await activateModelConfiguration(low,'Medium');
assert.ok(low.points.length<medium.points.length&&medium.points.length<high.points.length);
for(const model of [region,low,medium,high])for(const inlet of model.noseInlets){
  assert.ok(Math.abs(firstHit(model,inlet,[0,0,0])-inlet.depth)<.005);
}
assert.ok(medium.points.every((p,i)=>p.every((n,j)=>Math.abs(n-detailed.points[i][j])<1e-8)));
assert.throws(()=>validateNose({...spec,samples:4}),/detail/);
// A lone registered photograph can describe frontal anatomy and apertures
// without overwriting the estimated profile dimensions.
const path=(feature,closed,points)=>({...smoothContour({closed,knots:points.map(([x,y])=>contourKnot([x,y,0]))},.72),
  kind:'bezier',feature,width:.002});
const outline=path('boundary',true,[[-.16,.34],[.16,.34],[.23,.18],[.34,-.02],[.397,-.17],[.391,-.26],
  [.29,-.31],[.15,-.27],[.055,-.305],[0,-.33],[-.055,-.305],[-.15,-.27],[-.29,-.31],[-.391,-.26],[-.397,-.17],[-.34,-.02],[-.23,.18]]);
const tip=path('tip',true,[[0,.025],[.13,-.025],[.12,-.125],[.062,-.185],[0,-.196],[-.062,-.185],[-.12,-.125],[-.13,-.025]]);
const right=path('hole',true,[[.096,-.26],[.14,-.225],[.22,-.218],[.292,-.243],[.253,-.27],[.19,-.281],[.125,-.278]]);
const left=path('hole',true,right.knots.map(({p:[x,y]})=>[-x,y]));
const columella=path('columella',false,[[-.07,-.22],[-.05,-.29],[0,-.32],[.054,-.29],[.07,-.22]]);
const sheet=changeTracingLayer(newTracingSheet(),'outline',{paths:[outline,tip,right,left,columella]});
const frontal=fitNoseToTracing({...basic,workplanes:{units:'m',nextId:2,planes:[{...newWorkplane(1),sheets:{0:sheet}}]}});
assert.equal(frontal.nose.bridge,spec.bridge);
assert.equal(frontal.nose.tip,spec.tip);
assert.equal(frontal.nose.profile.rimView,'front');
assert.equal(frontal.curves.length,12);
assert.ok(frontal.nose.profile.tipRegion.length===3);
assert.ok(frontal.nose.profile.columellaWidth>.06);
for(const inlet of frontal.noseInlets)assert.ok(Math.abs(firstHit(frontal,inlet,[0,0,0])-inlet.depth)<.007);
const controls={...frontal.nose,tipBreadth:1.28,tipFullness:1.2,alarFullness:1.24,alarLift:.015,columellaDrop:1.15};
const responsive=buildNose(controls,frontal);
assert.notDeepEqual(responsive.curves[4],frontal.curves[4]);
assert.notDeepEqual(responsive.points,frontal.points);
validateStructuralSurface(responsive);
assert.equal(responsive.nose.subdivisions,frontal.nose.subdivisions);
const lobes={...frontal.nose,formTipProjection:.11,formLeftProjection:.085,formRightProjection:.09};
const three=buildNose(lobes,frontal);
assert.deepEqual(three.faces,frontal.faces);
assert.deepEqual(three.curves,frontal.curves);
assert.notDeepEqual(three.points,frontal.points);
for(const inlet of three.noseInlets){
  assert.deepEqual(inlet.rim.map(id=>three.points[id]),inlet.rim.map(id=>frontal.points[id]));
  assert.ok(firstHit(three,inlet,[0,0,0])>.035);
}
const mostForward=(mesh,minX,maxX)=>Math.max(...mesh.points.filter(p=>{
  const x=Math.abs(p[0])/mesh.nose.width;
  return x>=minX&&x<maxX;
}).map(p=>p[2]));
assert.ok(mostForward(three,0,.08)>mostForward(three,.21,.45));
for(const [key,value] of [['formLeftWidth',1.23],['formLeftHeight',1.19],['formLeftYaw',-44],['formLeftProjection',.10]]){
  const tuned=buildNose({...lobes,[key]:value},frontal);
  assert.ok(tuned.points.some((p,i)=>p[0]<0&&p.some((n,j)=>Math.abs(n-three.points[i][j])>1e-5)));
  assert.ok(tuned.points.every((p,i)=>frontal.points[i][0]<0||p.every((n,j)=>n===three.points[i][j])));
}
const restored=await activateModelConfiguration(storeModelConfiguration(three,'Three forms',null),'Three forms');
assert.deepEqual(restored.points,three.points);
const resized=buildNose({...lobes,width:lobes.width*.98},frontal);
assert.ok(resized.noseInlets[0].center[0]<three.noseInlets[0].center[0]);
const surfaceMove={...three,points:three.points.map(([x,y,z])=>[x,y,z+.001])};
const reSculpted=withNoseDetail(three,surfaceMove);
assert.ok(reSculpted.points.every((p,i)=>p.every((n,j)=>Math.abs(n-surfaceMove.points[i][j])<1e-7)));
console.log('Nose measurements, symmetry, asymmetric edit, open nostril rims and interior walls, localized density, Bézier and vertex edits, and detail presets passed.');
