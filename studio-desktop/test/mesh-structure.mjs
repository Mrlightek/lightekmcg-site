import assert from 'node:assert/strict';
import {checkContourSeparation,resolveStructure,rotateStructuralPoint,smoothStructuralSpan} from '../web/mesh-structure.mjs';
import {validateStructuralSurface} from '../web/mesh-integrity.mjs';
import {buildHead,changeHeadRing,headFrames,newHead,updateHeadRelationship,withHeadDetail} from '../web/mesh-head.mjs';
import {createPrimitive,appendPrimitive} from '../web/mesh-primitives.mjs';
import {emptyMesh,meshEdit} from '../web/mesh-topology.mjs';
import {contourRing,loftContours} from '../web/mesh-contours.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const root={dimensions:[4,6,8],center:[1,2,3],orientation:[0,10,0],symmetry:['z']};
const components=[
  {id:'panel',dimensions:{x:{mode:'relative',value:.5,min:1,max:2.5},y:1,z:2},
    position:{x:{anchor:'max',self:'max'},y:{offset:{mode:'relative',value:.25}}},
    orientation:{y:{value:10}}},
  {id:'join',parent:'panel',dimensions:{x:{mode:'relative',value:.5},y:1,z:1},
    position:{x:{ref:'panel',anchor:'max',self:'min'},z:{mode:'absolute',value:5}},
    orientation:{y:{mode:'absolute',value:40}},override:{breakSymmetry:['z']}},
  {id:'edge',parent:'join',dimensions:{x:{mode:'relative',ref:'panel',axis:'y',value:.25,min:.3}},position:{y:{ref:'panel',anchor:'min'}}}
];
let frames=resolveStructure(root,components);
assert.deepEqual(frames.get('panel').dimensions,[2,1,2]);
assert.deepEqual(frames.get('panel').center,[2,3.5,3]);
close(frames.get('panel').orientation[1],20);
assert.equal(frames.get('join').center[0],3.5);
assert.equal(frames.get('join').center[2],5);
assert.equal(frames.get('join').orientation[1],40);
assert.equal(frames.get('edge').dimensions[0],.3);
assert.equal(frames.get('edge').center[1],3);
frames=resolveStructure({...root,dimensions:[8,8,8]},components);
assert.deepEqual(frames.get('panel').dimensions,[2.5,1,2]);
assert.equal(frames.get('join').dimensions[0],1.25);
assert.equal(frames.get('panel').center[1],4);
const rotated=resolveStructure({dimensions:[2,2,2],orientation:[30,0,90]},[
  {id:'local',space:'parent',position:{x:1,y:0,z:0},orientation:{y:{value:20}}}
]).get('local');
rotated.center.forEach((n,i)=>close(n,[0,1,0][i]));
const expected=rotateStructuralPoint(rotateStructuralPoint([1,2,3],[0,20,0]),[30,0,90]);
rotateStructuralPoint([1,2,3],rotated.orientation).forEach((n,i)=>close(n,expected[i]));
assert.throws(()=>resolveStructure(root,[{id:'a',parent:'b'},{id:'b',parent:'a'}]),/Circular/);
assert.throws(()=>resolveStructure(root,[{id:'a',position:{x:{ref:'missing'}}}]),/Unknown/);
assert.throws(()=>resolveStructure(root,[{id:'a',dimensions:{x:{mode:'absolute',value:3,min:4,max:2}}}]),/bounds/);
rotateStructuralPoint(rotateStructuralPoint([1,2,3],[18,-3,12]),[18,-3,12],true).forEach((n,i)=>close(n,i+1));
const midpoint=smoothStructuralSpan([0],[1],[2],[2.1],.5);
assert.ok(midpoint[0]>1.5&&midpoint[0]<2);
assert.throws(()=>checkContourSeparation([[[0,0,0],[0,.2,0]],[[0,.1,0],[0,.4,0]]]),/intersect/);

let head=newHead();
head=updateHeadRelationship(head,1,{neighbor:2});
head=updateHeadRelationship(head,5,{fixed:true});
const initial=headFrames(head);
let resized={...head,width:1.18,height:1.62,depth:1.08};
const responsive=headFrames(resized);
close(responsive[1].center[1]-responsive[2].center[1],(initial[1].center[1]-initial[2].center[1])*1.62/1.39);
close(responsive[5].dimensions[0],initial[5].dimensions[0]);
close(responsive[5].center[1],initial[5].center[1]);
assert.ok(responsive[3].dimensions[0]>initial[3].dimensions[0]);
let followed=changeHeadRing(resized,2,'y',-.18);
const followFrames=headFrames(followed);
close(followFrames[1].center[1]-responsive[1].center[1],followFrames[2].center[1]-responsive[2].center[1]);
followed=updateHeadRelationship(followed,4,{maxWidth:.64});
close(headFrames(followed)[4].dimensions[0],.64);
let locked=changeHeadRing(followed,4,'x',.08);
assert.equal(headFrames(locked)[4].center[0],0);
locked=updateHeadRelationship(locked,4,{asymmetric:true,tilt:[0,2,2]});
assert.ok(headFrames(locked)[4].center[0]>0);
assert.deepEqual(headFrames(locked)[4].orientation,[0,2,2]);
assert.deepEqual(headFrames(locked)[3],headFrames(followed)[3]);
const neutral=buildHead(resized), skewed=buildHead({...locked,structure:{...locked.structure,transitions:1}});
assert.ok(skewed.faces.length>neutral.faces.length);
assert.notDeepEqual(skewed.curves[4],neutral.curves[4]);
assert.deepEqual(buildHead(JSON.parse(JSON.stringify(skewed.head))).points,skewed.points);
assert.throws(()=>buildHead(updateHeadRelationship(head,2,{neighbor:1})),/Circular/);
const collision=updateHeadRelationship(changeHeadRing(head,5,'y',.66),5,{tilt:[25,0,0]});
assert.throws(()=>buildHead(collision),/intersect/);
const mesh=buildHead();
const mirrored=withHeadDetail(mesh,meshEdit(mesh,'move',[0],[.015,0,0]));
assert.ok(mirrored.points.filter((p,i)=>p[0]!==mesh.points[i][0]).length>=2);

const cube=createPrimitive('cube');
assert.doesNotThrow(()=>validateStructuralSurface(cube));
assert.throws(()=>validateStructuralSurface({...cube,faces:cube.faces.slice(1)}),/open/);
assert.throws(()=>validateStructuralSurface(appendPrimitive(cube,cube)),/disconnected/);
const inverted={...cube,points:cube.points.map(p=>[-p[0],p[1],p[2]])};
assert.throws(()=>validateStructuralSurface(inverted),/inverted/);
const twisted={...cube,points:cube.points.map((p,i)=>i===0?[.6,.45,.25]:p)};
assert.throws(()=>validateStructuralSurface(twisted,cube),/invert|intersect/);
const crossed=loftContours(emptyMesh(),[[-.8,.2],[.8,.45],[-.3,.3],[1,.27]]
  .map(([y,r])=>contourRing([0,y,0],r,r)),12,true);
assert.throws(()=>validateStructuralSurface(crossed),/intersect the surface/);
console.log('Reusable relationships, bounds, symmetry, neighbor tracking, transitions, and structural rejection passed.');
