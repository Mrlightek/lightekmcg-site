import assert from 'node:assert/strict';
import {emptyMesh,meshEdit,meshBrush,meshSurface,meshTriangles} from '../web/mesh-topology.mjs';
import {blankStage3D,newObject3D,validateStage3D} from '../web/stage3d-project.mjs';
import {nativeMeshFrame} from '../web/metal-mesh.mjs';

// Final result: editable, triangulated raised surface with a native draw packet.
const input=[0,0,0];
let mesh=meshEdit(emptyMesh(),'point',[],input);
input[0]=9;
assert.deepEqual(mesh.points[0],[0,0,0],'point must own the authored input');
for(const xyz of [[1,0,0],[1,1,0],[0,1,0]])mesh=meshEdit(mesh,'point',[],xyz);
mesh=meshEdit(mesh,'face',[0,1,2,3]);
const original=JSON.stringify(mesh);
assert.throws(()=>meshEdit(mesh,'not-a-tool',[0]),/operation|tool/i);
assert.throws(()=>meshEdit(mesh,'move',[99],[1,0,0]),/select|vertex/i);
assert.throws(()=>meshEdit(mesh,'extrude',[0],[1,0],'face'),/offset|coordinate/i);
assert.throws(()=>meshBrush(mesh,[0,0,0],[0,0,1],1,.5,'unknown'),/brush/i);
assert.equal(JSON.stringify(mesh),original);
const solid=meshEdit(mesh,'extrude',[0],[0,0,.5],'face');
assert.equal(meshTriangles(solid).length,12);
const vertices=meshSurface({topology:solid});
assert.equal(Math.max(...vertices.filter((_,i)=>i%3===2)),.5);
const stage=validateStage3D({...blankStage3D(),objects:[{...newObject3D('mesh','solid'),topology:solid}]},1);
const packet=nativeMeshFrame(stage,{shot:{focal:35},scale:1,progress:0,time:0});
assert.equal(packet.draws.at(-1).count,36);
assert.equal(JSON.stringify(mesh),original);
console.log('Editable point-to-solid construction and native draw packet, validated tool inputs.');
