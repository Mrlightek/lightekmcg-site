import assert from 'node:assert/strict';
import {createThirdEye,thirdEyeAttachment} from '../web/stage-third-eye.mjs';
import {eyeCameraViews,newEyeState} from '../web/stage-eye-state.mjs';
import {preparedStageMesh} from '../web/stage-mesh-preparation.mjs';
import {defaultCamera3D,newObject3D} from '../web/stage3d-project.mjs';
import {buildHead,newHead} from '../web/mesh-head.mjs';

const head={...newObject3D('mesh','head','Head'),x:0,y:0,z:0,topology:buildHead({...newHead(),subdivisions:0}),eyeState:newEyeState()};
for(const eye of ['left','right'])head.eyeState[eye].lid=0;
const attachment={object:'head',enabled:true,position:[0,1,.5],rotation:[0,0,0]};
const target={...newObject3D('mesh','target','Target'),x:0,y:0,z:5,
  geometry:[-.5,0,0,.5,0,0,0,1,0]};
const screen={...newObject3D('box','screen','Screen'),x:2,y:0,z:3,width:1.6,height:3,
  blocking:[{time:0,location:[2,0,3]},{time:1,location:[0,0,3]}]};
const moving={...newObject3D('box','entrant','Entrant'),x:8,y:0,z:6,
  blocking:[{time:0,location:[8,0,6]},{time:.5,location:[2,0,6]},{time:1,location:[2,0,6]}]};
const stage={objects:[head,target,screen,moving]},scene={stage3d:stage,shots:[{camera3d:{attachment}}]};
const engine=createThirdEye();
const inspect=time=>engine.sample(stage,attachment,time,2);
const named=(report,id)=>report.objects.find(row=>row.id===id);
const view={time:0,progress:0,scale:1,shot:{focal:35,camera3d:{...defaultCamera3D,attachment}}};
assert.deepEqual(eyeCameraViews(stage,view).map(channel=>channel.eye.open),[0,0]);
assert.deepEqual(thirdEyeAttachment(scene,view),attachment);
assert.deepEqual(thirdEyeAttachment(scene,{shot:{}}),attachment);
const first=inspect(0);
assert.equal(first.snapshot.object,'head');
assert.equal(named(first.snapshot,'entrant').prediction,'entering view');
assert.equal(named(first.snapshot,'target').visibility,'clear');
assert.equal(named(first.snapshot,'target').lastObserved.time,0);
assert.ok(named(first.snapshot,'target').relative[2]>0);
assert.ok(first.jobs.some(job=>job.object===moving));
const job=first.jobs.find(item=>item.object===target);
assert.equal(job.info.status,'queued');
await engine.prepare(stage,job);
assert.equal(job.info.status,'ready');
assert.equal(job.info.vertices,3);
assert.equal(preparedStageMesh(target),preparedStageMesh(target));
assert.ok(!inspect(.1).jobs.some(item=>item.object===target));
const midway=inspect(.25).snapshot;
assert.ok(named(midway,'entrant').velocity[0]<0);
assert.deepEqual(named(midway,'entrant').direction,[-1,0,0]);
const later=inspect(1).snapshot;
assert.equal(named(later,'target').visibility,'occluded');
assert.equal(named(later,'target').blocker,'screen');
assert.equal(named(later,'target').lastObserved.time,.25);
assert.equal(named(inspect(.05).snapshot,'target').lastObserved.time,.05);
assert.equal(engine.snapshot().objects.some(row=>row.id==='head'),false);
assert.equal(engine.snapshot().objects.some(row=>'open' in row),false);
console.log('Third Eye optics, relative spatial data, movement, lookahead, occlusion, memory and mesh preparation passed.');
