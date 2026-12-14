import assert from 'node:assert/strict';
import {evaluateEyeState,eyeCameraViews,eyeWindow,newEyeState,validateEyeState} from '../web/stage-eye-state.mjs';
import {cameraStageProjection,dot} from '../web/stage3d-cinema.mjs';
import {defaultCamera3D} from '../web/stage3d-project.mjs';
import {observeCameraStage,planModelCameraDetail} from '../web/model-camera-detail.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const state=newEyeState();
const head={id:'head',name:'Head',x:1,y:0,z:0,rotation:0,width:1,height:1,depth:1,eyeState:state,
  blocking:[{time:0,location:[1,0,0],rotation:0},{time:2,location:[2,0,1],rotation:90}]};
const stage={objects:[head]};
const mount={object:'head',enabled:true,position:[0,1,0],rotation:[0,0,0],eyeView:'binocular'};
const view=(time,eyeView=mount.eyeView)=>({time,progress:0,scale:1,shot:{focal:35,
  camera3d:{...defaultCamera3D,attachment:{...mount,eyeView}}}});
const channels=(time,mode)=>eyeCameraViews(stage,view(time,mode));
const project=channel=>cameraStageProjection(channel.shot.camera3d,channel,stage);
for(const channel of channels(0)){
  const pose=project(channel),distance=5/pose.forward[2];
  close(pose.origin[0]+distance*pose.forward[0],1);
  close(pose.origin[1]+distance*pose.forward[1],1);
}
const shifted=project(channels(2)[0]);
close(shifted.origin[0],2);
close(shifted.origin[2],1-.033);

Object.assign(state,{gaze:[5,12],convergence:3});
Object.assign(state.left,{position:[.05,.02,0],rotation:[4,7,13],fov:64,focus:2,
  blinks:[{start:.5,duration:.4},{start:1.5,duration:.4}]});
Object.assign(state.right,{rotation:[0,-9,0],fov:46,focus:8,blinks:[{start:1.5,duration:.4}]});
const [left,right]=channels(0);
const rotated=project(left);
close(dot(rotated.right,rotated.forward),0);
close(dot(rotated.up,rotated.right),0);
assert.ok(rotated.forward[1]>0);
assert.ok(rotated.right[1]>0);
assert.equal(left.eye.horizontal,64);
assert.equal(right.eye.horizontal,46);
assert.equal(left.shot.camera3d.focusNear,2);
assert.equal(right.shot.camera3d.focusNear,8);
assert.ok(project(left).lens<project(right).lens);
assert.ok(eyeWindow([left,right]).width>left.eye.horizontal);
assert.equal(channels(0,'right')[0].eye.side,'right');
assert.equal(channels(0,'').length,2);
assert.ok(evaluateEyeState(state,'left',.56).open<1);
assert.deepEqual(channels(.7).map(channel=>channel.eye.open),[0,1]);
assert.deepEqual(channels(1.7).map(channel=>channel.eye.open),[0,0]);
assert.deepEqual(eyeWindow(channels(0)),eyeWindow(channels(1.7)));
assert.equal(observeCameraStage(stage,view(1.7)).observations[0].visible,false);
state.right.visible=false;
assert.equal(channels(0)[1].eye.open,0);
assert.doesNotThrow(()=>validateEyeState(state,2));
assert.throws(()=>validateEyeState({...state,right:{...state.right,fov:0}},2),/right eye/);
assert.throws(()=>validateEyeState({...state,left:{...state.left,blinks:[{start:2.5,duration:.4}]}},2),/left eye/);

const target={id:'leaf',x:0,y:.25,z:2,rotation:0,width:1.25,height:1.25,depth:.15,
  topology:{head:{},points:[[-.5,0,-.5],[.5,1,.5]]},
  cameraDetail:{mode:'auto',pin:'none',wide:'Low',medium:'Medium',close:'High',extreme:'High Vein Region'}};
const projection={origin:[0,1,0],forward:[0,0,1],right:[-1,0,0],up:[0,1,0],lens:3.1};
const eyeView=focus=>({...view(0),eye:{focus}});
const baseline=planModelCameraDetail(stage,target,eyeView(2),projection);
const defocused=planModelCameraDetail(stage,target,eyeView(8),projection);
const peripheral=planModelCameraDetail(stage,{...target,x:1.1},eyeView(2),projection);
assert.notEqual(defocused.level,baseline.level);
assert.equal(peripheral.level,defocused.level);
target.cameraDetail={...target.cameraDetail,mode:'manual',manual:'High'};
assert.equal(planModelCameraDetail(stage,target,eyeView(8),projection).name,'High');
console.log('Eye offsets, shared gaze, focus, peripheral detail, blink cues, handedness and project validation passed.');
