import assert from 'node:assert/strict';
import {buildHead,headFrames,newHead} from '../web/mesh-head.mjs';
import {createPrimitive} from '../web/mesh-primitives.mjs';
import {meshEdit} from '../web/mesh-topology.mjs';
import {blankStage3D,newObject3D,validateStage3D} from '../web/stage3d-project.mjs';
import {meshBoundsFrame,newWorkplane,newWorkplanes,planeCoordinates,planeIntersection,
  planePoint,planeUnits,resolveWorkplane,snapPlaneCoordinates,validateWorkplanes} from '../web/mesh-workplanes.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
for(const axis of ['XY','XZ','YZ']){
  const spec={...newWorkplane(1),axes:axis,origin:[.2,-.3,.4],rotation:[20,12,-35],interval:.36,count:3};
  const base=resolveWorkplane(spec,{}), high=resolveWorkplane(spec,{},2);
  close(planeCoordinates(base,high.origin)[2],.72);
  const vertex=planePoint(high,.7,-.21);
  planeCoordinates(high,vertex).forEach((n,i)=>close(n,[.7,-.21,0][i]));
  const source=vertex.map((n,i)=>n+high.normal[i]);
  const hit=planeIntersection(high,source,high.normal.map(n=>-n));
  hit.forEach((n,i)=>close(n,vertex[i]));
  assert.equal(planeIntersection(high,source,high.right),null);
  assert.equal(planeIntersection(high,source,high.normal),null);
}
const steps=snapPlaneCoordinates(-.114,.147,.05);
close(steps[0],-.1);close(steps[1],.15);
close(planeUnits.in*10,.254);

const box=createPrimitive('cube');
const cuboid=meshEdit(box,'scale-all',[],[1.2,.4,.8]);
const attached={...newWorkplane(1),axes:'XZ',target:'bounds',anchor:.5};
close(resolveWorkplane(attached,{bounds:meshBoundsFrame(cuboid)}).origin[1],.2);
const tall=meshEdit(cuboid,'scale-all',[],[1,1.5,1]);
close(resolveWorkplane(attached,{bounds:meshBoundsFrame(tall)}).origin[1],.3);
const head=newHead(),ring={...attached,target:'ring4',anchor:0};
const grown={...head,height:1.8,width:1.2};
const initial=resolveWorkplane(ring,{ring4:headFrames(head)[4]});
const following=resolveWorkplane(ring,{ring4:headFrames(grown)[4]});
close(following.origin[1]/initial.origin[1],grown.height/head.height);
const annotated={...buildHead(grown),workplanes:{...newWorkplanes(),nextId:2,units:'cm',planes:[ring]}};
const model={...newObject3D('mesh','head'),topology:annotated};
const reopened=validateStage3D(JSON.parse(JSON.stringify({...blankStage3D(),objects:[model]})),1);
assert.deepEqual(reopened.objects[0].topology.workplanes,annotated.workplanes);
assert.throws(()=>validateWorkplanes({...newWorkplanes(),nextId:2,planes:[{...attached,spacing:0}]}),/Invalid/);
assert.throws(()=>validateWorkplanes({...newWorkplanes(),nextId:2,planes:[{...attached,image:{src:'https://example.com/guide.png'}}]}),/Invalid reference/);
console.log('Orthogonal and rotated placement, snapping, parallel intervals, bounds/Head attachment, and persistence passed.');
