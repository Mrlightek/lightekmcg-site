import {stageAttention} from './stage-attention.mjs';
import {rotateStructuralPoint} from './mesh-structure.mjs';

export const eyeModes=['left','right','binocular'];
export const eyeSides=['left','right'];
export const eyeAngle=(n)=>n*180/Math.PI;
const radians=n=>n*Math.PI/180;
const bounded=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const vector=(v,min,max)=>Array.isArray(v)&&v.length===3&&v.every(n=>bounded(n,min,max));
const smooth=t=>t*t*(3-2*t);

export function newEyeState(){
  const eye=x=>({position:[x,0,0],rotation:[0,0,0],fov:55,focus:5,visible:true,lid:1,blinks:[]});
  return {gaze:[0,0],convergence:5,left:eye(.033),right:eye(-.033)};
}

export function validateEyeState(state,duration){
  if(state===undefined)return;
  if(!state||!Array.isArray(state.gaze)||state.gaze.length!==2||
    state.gaze.some(n=>!bounded(n,-45,45))||!bounded(state.convergence,.2,80))
    throw new Error('Invalid shared eye gaze or convergence.');
  for(const side of eyeSides){
    const eye=state[side];
    if(!eye||!vector(eye.position,-2,2)||!vector(eye.rotation,-65,65)||
      !bounded(eye.fov,20,105)||!bounded(eye.focus,.2,80)||typeof eye.visible!=='boolean'||
      !bounded(eye.lid,0,1)||!Array.isArray(eye.blinks)||eye.blinks.length>128||
      eye.blinks.some(cue=>!cue||!bounded(cue.start,0,duration)||!bounded(cue.duration,.12,2)))
      throw new Error('Invalid '+side+' eye settings.');
  }
}

// Optics and future anatomy can read the same evaluated lid and gaze state.
export function evaluateEyeState(state,side,time){
  const eye=state[side];
  let lid=eye.lid;
  for(const {start,duration} of eye.blinks){
    const phase=(time-start)/duration;
    if(phase<0||phase>1)continue;
    const openness=phase<.4?smooth(1-phase/.4):phase<=.58?0:smooth((phase-.58)/.42);
    lid=Math.min(lid,eye.lid*openness);
  }
  const [pitch,yaw]=state.gaze;
  const target=rotateStructuralPoint([0,0,state.convergence],[-pitch,yaw,0]);
  const [x,y,z]=target.map((n,i)=>n-eye.position[i]);
  return {...eye,open:eye.visible?lid:0,
    pitch:eyeAngle(Math.atan2(y,Math.hypot(x,z)))+eye.rotation[0],
    yaw:eyeAngle(Math.atan2(x,z))+eye.rotation[1]};
}

export const hasEyeRig=object=>!!(object?.eyeState||object?.topology?.head);

export function eyeViewMode(parent,mount){
  return eyeModes.includes(mount.eyeView)?mount.eyeView:(hasEyeRig(parent)?'binocular':'');
}

export function eyeCameraViews(stage,view){
  if(view.eye)return null;
  const camera=view.shot?.camera3d,mount=camera?.attachment;
  if(!mount?.enabled)return null;
  const parent=stage?.objects.find(object=>object.id===mount.object);
  if(!parent)return null;
  const mode=eyeViewMode(parent,mount);
  if(!eyeModes.includes(mode))return null;
  const authoredState=parent.eyeState??newEyeState();
  const attention=view.authored?null:stageAttention(parent,view.time);
  const state=attention?.gaze?{...authoredState,gaze:attention.gaze,convergence:attention.distance}:authoredState;
  const [pitch,yaw,roll]=mount.rotation,c=Math.cos(radians(roll)),s=Math.sin(radians(roll));
  const turn=([x,y,z])=>rotateStructuralPoint([c*x+s*y,-s*x+c*y,z],[-pitch,yaw,0]);
  const sides=mode==='binocular'?eyeSides:[mode];
  return sides.map(side=>{
    const eye=evaluateEyeState(state,side,view.time);
    const orient=point=>turn(rotateStructuralPoint(point,[-eye.pitch,eye.yaw,0]));
    const eyeRoll=radians(eye.rotation[2]),ec=Math.cos(eyeRoll),es=Math.sin(eyeRoll);
    const forward=orient([0,0,1]),right=orient([-ec,es,0]),up=orient([es,ec,0]);
    const position=turn(eye.position).map((n,i)=>n+mount.position[i]);
    const lens=(16/9)/Math.tan(radians(eye.fov)/2);
    return {...view,
      eye:{side,open:eye.open,lens,basis:{forward,right,up},focus:eye.focus,
        horizontal:eye.fov,vertical:eyeAngle(2*Math.atan(1/lens)),
        x:state.gaze[1]-eye.yaw,y:eye.pitch-state.gaze[0]},
      shot:{...view.shot,camera3d:{...camera,focusObject:undefined,focusNear:eye.focus,focusFar:eye.focus,
        aperture:camera.aperture??4,attachment:{...mount,position}}}};
  });
}

// Bounding angles of the two optical windows, including their shared center
// and the left/right periphery. Closing an eye does not resize this window.
export function eyeWindow(views){
  const eyes=views.map(view=>view.eye);
  const left=Math.min(...eyes.map(eye=>eye.x-eye.horizontal/2));
  const right=Math.max(...eyes.map(eye=>eye.x+eye.horizontal/2));
  const top=Math.max(...eyes.map(eye=>eye.y+eye.vertical/2));
  const bottom=Math.min(...eyes.map(eye=>eye.y-eye.vertical/2));
  return {left,top,width:right-left,height:top-bottom};
}
