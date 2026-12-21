import assert from 'node:assert/strict';
import {buildHead,newHead} from '../web/mesh-head.mjs';
import {defaultModelCameraDetail,presetModelParameters,storeModelConfiguration} from '../web/mesh-configurations.mjs';
import {cameraDetailRequests,modelAtCameraDetail,planModelCameraDetail,prepareCameraDetail} from '../web/model-camera-detail.mjs';
import {blankStage3D,newObject3D,validateStage3D} from '../web/stage3d-project.mjs';

let mesh=buildHead(newHead());
for(const name of ['Low','Medium','High']){
  mesh=storeModelConfiguration(mesh,name,null,presetModelParameters(mesh,name));
}
const object={...newObject3D('mesh','head','Head for camera detail'),topology:mesh,
  cameraDetail:{...defaultModelCameraDetail(mesh),mode:'camera'}};
const stage=validateStage3D({...blankStage3D(),objects:[object]});
const view=(distance,progress=0)=>({shot:{focal:35,move:'push',moveAmount:25,
  camera3d:{distance,azimuth:7,elevation:5,targetX:0,targetY:.7,targetZ:0}},scale:1+.25*progress,progress,time:progress});
const select=camera=>planModelCameraDetail(stage,object,camera);
assert.equal(select(view(25)).name,'Low');
assert.equal(select(view(9)).name,'Medium');
assert.equal(select(view(5)).name,'High');
assert.ok([6,7,8,14,15,16,17,18,19,20].some(n=>select(view(n)).name!==select(view(n,1)).name));
const [first]=cameraDetailRequests(stage,view(25));
assert.equal(cameraDetailRequests(stage,view(27))[0],first);
assert.equal(modelAtCameraDetail(stage,object,view(25)),object,'authored mesh remains available while preparing');
await first;
const low=modelAtCameraDetail(stage,object,view(25)).topology;
assert.ok(low.points.length<mesh.points.length);
await prepareCameraDetail(stage,view(5));
const high=modelAtCameraDetail(stage,object,view(5)).topology;
assert.ok(high.points.length>low.points.length);
assert.deepEqual(cameraDetailRequests(stage,view(23)),[]);
assert.equal(modelAtCameraDetail(stage,object,view(25)).topology,low);
assert.equal(object.topology,mesh);
object.cameraDetail={...object.cameraDetail,pin:'object'};
assert.equal(select(view(25)).name,'High');
object.cameraDetail={...object.cameraDetail,mode:'manual',manual:'Low'};
assert.equal(select(view(3)).name,'Low');
await prepareCameraDetail(stage,view(3));
assert.equal(modelAtCameraDetail(stage,object,view(3)).topology.head.samples,low.head.samples);
assert.throws(()=>validateStage3D({...stage,objects:[{...object,cameraDetail:{...object.cameraDetail,manual:'missing'}}]}),/saved model configurations/);
console.log('Projected camera selection, animated crossings, manual override, object pin, and shared cached configurations passed.');
