import assert from 'node:assert/strict';
import {newThirdEyeSettings,scanLensNames,stageAttention,validateThirdEyeSettings} from '../web/stage-attention.mjs';
import {prepareStageAttention,scanThirdEye,createThirdEye} from '../web/stage-third-eye.mjs';
import {eyeCameraViews,newEyeState} from '../web/stage-eye-state.mjs';
import {newObject3D,blankStage3D,validateStage3D} from '../web/stage3d-project.mjs';
import {blockingRotation,invalidateMotion,stageObjectRotation} from '../web/stage3d-motion.mjs';
import {cameraView} from '../web/scene.mjs';

const head={...newObject3D('box','head','Head'),x:0,y:0,z:0,eyeState:newEyeState(),thirdEye:newThirdEyeSettings()};
const tree={...newObject3D('box','tree','Tree'),x:9,y:1,z:4,
  blocking:[{time:.9,location:[9,1,4]},{time:1.6,location:[3,1,4]},{time:2.3,location:[2,1,5]}]};
const rock={...newObject3D('box','rock','Rock'),x:-2,y:1,z:6};
const hill={...newObject3D('box','hill','Hill'),x:0,y:1,z:12};
const back={...newObject3D('box','back','Back'),x:-3,y:0,z:-3};
const stage={...blankStage3D(),objects:[head,tree,rock,hill,back]};
const mount={object:'head',enabled:true,position:[0,1,.5],rotation:[0,0,0],eyeView:'binocular'};
const shot={camera3d:{attachment:mount},focal:35,start:0};
const scene={stage3d:stage,shots:[shot],actors:[],duration:3};
const lensReport=time=>Object.fromEntries(scanThirdEye(stage,head,mount,time,scene.duration).map(scan=>[scan.type,scan]));
const ids=scan=>scan.hits.map(hit=>hit.id);

head.thirdEye.lenses.distant.distance=28;
const base=lensReport(0);
assert.deepEqual(Object.keys(base),Object.keys(scanLensNames));
assert.ok(ids(base.wide).includes('rock'));
assert.ok(!ids(base.directional).includes('rock'));
assert.ok(ids(base.distant).includes('hill'));
assert.ok(!ids(base.distant).includes('rock'));
assert.ok(ids(base.spatial).includes('back'));
assert.ok(!ids(base.wide).includes('back'));
assert.deepEqual(ids(base.motion),[]);
assert.ok(lensReport(1.1).motion.hits.some(hit=>hit.id==='tree'&&hit.changed));
const predictive=head.thirdEye.lenses.predictive;
Object.assign(predictive,{yaw:24,coverage:42});
assert.equal(lensReport(1.0).predictive.hits.find(hit=>hit.id==='tree')?.predicted,true);
head.thirdEye.lenses.directional.yaw=-22;
assert.ok(ids(lensReport(0).directional).includes('rock'));

const motion=head.thirdEye.lenses.motion;
motion.frequency=2;
assert.equal(lensReport(1.49).motion.at,1);
assert.equal(lensReport(1.51).motion.at,1.5);
motion.frequency=8;
motion.sensitivity=0;
assert.equal(lensReport(1.38).motion.at,1.375);
head.thirdEye.lenses.spatial.enabled=false;
assert.equal(lensReport(1).spatial,undefined);
assert.doesNotThrow(()=>validateStage3D(stage,3));
assert.throws(()=>validateThirdEyeSettings({...head.thirdEye,lenses:{...head.thirdEye.lenses,motion:{...motion,frequency:80}}}),/motion lens/);

head.thirdEye.respond=true;
for(const [name,lens] of Object.entries(head.thirdEye.lenses)){
  lens.enabled=name==='motion';
}
prepareStageAttention(scene,0);
assert.equal(stageAttention(head,0).target,null);
assert.equal(stageObjectRotation(head,0),0);
prepareStageAttention(scene,1.01);
const eyesFirst=stageAttention(head,1.01);
assert.equal(eyesFirst.target,'tree');
assert.equal(eyesFirst.headYaw,0);
assert.ok(eyesFirst.gaze[1]>5);
prepareStageAttention(scene,1.6);
const reaction=stageAttention(head,1.6);
assert.equal(reaction.target,'tree');
assert.equal(reaction.source,'motion');
assert.ok(reaction.headYaw>5);
assert.equal(stageObjectRotation(head,1.6),reaction.headYaw);
assert.equal(blockingRotation(head,1.6),0);
assert.deepEqual(head.eyeState.gaze,[0,0]);
assert.equal(head.blocking,undefined);
const optical=eyeCameraViews(stage,cameraView(scene,1.6));
assert.ok(optical[0].eye.basis.forward[0]>0);
assert.deepEqual(eyeCameraViews(stage,{...cameraView(scene,1.6),authored:true})[0].eye.basis.forward[0]<0,true);
prepareStageAttention(scene,2.8);prepareStageAttention(scene,1.6);
assert.deepEqual(stageAttention(head,1.6),reaction);
head.eyeState.left.lid=0;head.eyeState.right.lid=0;
invalidateMotion();
assert.deepEqual(eyeCameraViews(stage,cameraView(scene,1.6)).map(eye=>eye.eye.open),[0,0]);
assert.equal(createThirdEye().sample(stage,mount,1.6,3).snapshot.behavior.target,'tree');
const opposite={...newObject3D('box','opposite','Opposite'),x:-1,y:1,z:5,
  blocking:[{time:0,location:[-1,1,5]},{time:2,location:[-4,1,5]}]};
stage.objects.push(opposite);
const directional=head.thirdEye.lenses.directional;
Object.assign(directional,{enabled:true,yaw:-38,coverage:50,priority:9});
Object.assign(motion,{yaw:40,coverage:70,priority:5});
invalidateMotion();prepareStageAttention(scene,1.6);
assert.equal(stageAttention(head,1.6).target,'opposite');
directional.priority=0;
invalidateMotion();prepareStageAttention(scene,1.6);
assert.equal(stageAttention(head,1.6).target,'tree');
assert.ok(ids(lensReport(1.6).directional).includes('opposite'));

head.thirdEye.respond=false;invalidateMotion();
prepareStageAttention(scene,1.6);
assert.equal(stageAttention(head,1.6),null);
console.log('Six scan regions, direction, range, frequency, prediction, and independent automatic eye/head response passed.');
