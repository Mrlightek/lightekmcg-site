import {rotateStructuralPoint} from './mesh-structure.mjs';
import {meshSurface} from './mesh-topology.mjs';
import {cameraMoveProgress} from './storyboard-camera.mjs';
import {blockingRotation,stageObjectPosition,stageObjectRotation} from './stage3d-motion.mjs';
import {poseRig} from './stage3d-assets.mjs';

export const lensKits={
  wide14:['14 mm Extreme Wide',14,5.6,1,9],wide18:['18 mm Interior Wide',18,4,1,9],
  prime24:['24 mm Wide Prime',24,4,1,9],prime35:['35 mm Narrative Prime',35,2.8,1,9],
  prime50:['50 mm Standard Prime',50,2,1,9],prime65:['65 mm Dialogue Prime',65,2.8,1,9],
  prime85:['85 mm Portrait Prime',85,2,1,11],prime100:['100 mm Detail Prime',100,4,1,9],
  prime135:['135 mm Long Prime',135,2.8,1,11],anam40:['40 mm Anamorphic 1.5×',40,2.8,1.5,9],
  anam50:['50 mm Anamorphic 2×',50,2.8,2,9],anam75:['75 mm Anamorphic 2×',75,2.8,2,9],
  zoom24:['24–70 mm Standard Zoom',35,2.8,1,9,24,70],zoom70:['70–200 mm Telephoto Zoom',100,2.8,1,9,70,200]
};

export const gripNames={orbit:'Free orbit',rail:'Dolly rail',crane:'Technocrane',steadicam:'Steadicam'};
export const gripDefaults={grip:'orbit',travelX:2,travelY:1,travelZ:-1,aperture:16,focusNear:7,focusFar:7,boom:15,swing:12,sway:.045,inertia:1,roll:0};
export const radians=degrees=>degrees*Math.PI/180;
export const subtract=(a,b)=>a.map((v,i)=>v-b[i]);
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
export const unit=a=>{const length=Math.hypot(...a)||1;return a.map(v=>v/length);};

export function cameraPose(camera,shot,progress,time,stage,eyeBasis,authored=false){
  const mount=camera.attachment;
  const parent=mount?.enabled&&stage?.objects.find(object=>object.id===mount.object);
  if(parent){
    const yaw=(authored?blockingRotation:stageObjectRotation)(parent,time),position=stageObjectPosition(stage,parent,time);
    const turn=point=>rotateStructuralPoint(point,[0,yaw,0]);
    const [pitch,localYaw,roll]=mount.rotation;
    const orient=point=>turn(rotateStructuralPoint(point,[-pitch,localYaw,0]));
    const origin=turn(mount.position).map((n,i)=>n+position[i]);
    const forward=eyeBasis?turn(eyeBasis.forward):orient([0,0,1]);
    const right=eyeBasis?turn(eyeBasis.right):orient([-1,0,0]);
    const up=eyeBasis?turn(eyeBasis.up):orient([0,1,0]);
    const c=Math.cos(radians(eyeBasis?0:roll)),s=Math.sin(radians(eyeBasis?0:roll));
    const dolly=shot.move==='push'?progress:shot.move==='pull'?1-progress:0;
    return {origin,forward,right:right.map((v,i)=>v*c+up[i]*s),up:up.map((v,i)=>v*c-right[i]*s),
      framing:1+((shot.moveAmount??12)/100)*dolly,attachmentObject:parent.id};
  }
  const aim=[camera.targetX,camera.targetY,camera.targetZ];
  if(shot.directorCoverage)aim[0]+=(shot.frameX??0)*.035;
  const grip=camera.grip??'orbit', amount=(shot.moveAmount??12)/100;
  const orbit=grip==='orbit';
  const arc=(['left','snapLeft'].includes(shot.move)?-1:['right','snapRight'].includes(shot.move)?1:0)
    *amount*(shot.directorCoverage?55:200)*cameraMoveProgress(shot.move,progress);
  const azimuth=radians(camera.azimuth+(orbit?arc:0));
  const elevation=radians(camera.elevation);
  const dolly=shot.move==='push'?progress:shot.move==='pull'?1-progress:0;
  const distance=camera.distance*(orbit?1-amount*dolly:1);
  const seed=[Math.sin(azimuth)*Math.cos(elevation)*distance,Math.sin(elevation)*distance,
    Math.cos(azimuth)*Math.cos(elevation)*distance];
  const travel=[0,0,0];
  if(!orbit){
    const p=Math.pow(progress,Math.max(.3,camera.inertia??1));
    const sway=grip==='steadicam'?Math.sin(time*8)*(camera.sway??.045)*Math.sin(Math.PI*p):0;
    travel[0]=(camera.travelX??2)*p+sway;
    travel[1]=grip==='rail'?0:(camera.travelY??1)*p;
    travel[2]=(camera.travelZ??-1)*p;
    if(grip==='crane'){
      const boom=radians((camera.boom??15)*p),swing=radians((camera.swing??12)*p);
      const arm=Math.max(.1,distance*.6);
      travel[0]+=arm*Math.sin(swing)*Math.cos(boom);
      travel[1]+=arm*Math.sin(boom);
      travel[2]+=arm*(Math.cos(swing)*Math.cos(boom)-1);
    }
  }
  const origin=aim.map((v,i)=>v+seed[i]+(orbit?0:travel[i]));
  if(shot.move==='tilt')aim[1]+=distance*Math.tan(radians(amount*90*progress));
  const forward=unit(subtract(aim,origin)),right=unit(cross(forward,[0,1,0]));
  const up=cross(right,forward),roll=radians(camera.roll??0),c=Math.cos(roll),s=Math.sin(roll);
  return {origin,forward,right:right.map((v,i)=>v*c+up[i]*s),up:up.map((v,i)=>v*c-right[i]*s),framing:1+amount*dolly};
}

export function cameraStageProjection(camera,{shot,scale,progress,time,eye,authored},stage){
  const pose=cameraPose(camera,shot,progress,time,stage,eye?.basis,authored);
  const zoom=camera.zoomTo===undefined?1:1+(camera.zoomTo/shot.focal-1)*progress;
  return {...pose,zoom,lens:eye?.lens??scale/pose.framing*zoom*(70/36)*(16/9)};
}

const modelBounds=new WeakMap();
const primitiveBounds=[[-.5,-.5,-.5],[.5,.5,.5]];
export function stageObjectBounds(object){
  const points=object.topology?.points,raw=object.geometry;
  const geometry=points?.length?points:raw?.length?raw:null;
  if(!geometry)return primitiveBounds;
  if(!modelBounds.has(geometry)){
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    if(geometry===points){
      for(const point of points)for(let axis=0;axis<3;axis++){
        min[axis]=Math.min(min[axis],point[axis]);max[axis]=Math.max(max[axis],point[axis]);
      }
    }else{
      for(let i=0;i<raw.length;i++){
        const axis=i%3;
        min[axis]=Math.min(min[axis],raw[i]);max[axis]=Math.max(max[axis],raw[i]);
      }
    }
    modelBounds.set(geometry,[min,max]);
  }
  return modelBounds.get(geometry);
}

export function defaultCameraAttachment(object){
  const [min,max]=stageObjectBounds(object);
  const height=(max[1]-min[1])*object.height;
  return {object:object.id,enabled:true,rotation:[0,0,0],position:[
    (min[0]+max[0])*object.width/2,
    height*(object.topology?.head?.rings?.length ? .59 : .5),
    max[2]*object.depth+.04
  ].map(value=>Math.max(-12,Math.min(12,Number(value.toFixed(4)))))};
}

function rayBox(a,b,extent){
  let near=.001,far=.999;
  for(let i=0;i<3;i++){
    const d=b[i]-a[i],[min,max]=extent[i];
    if(Math.abs(d)<1e-9){
      if(a[i]<min||a[i]>max)return false;
      continue;
    }
    const t=(min-a[i])/d,u=(max-a[i])/d;
    near=Math.max(near,Math.min(t,u));far=Math.min(far,Math.max(t,u));
    if(near>far)return false;
  }
  return true;
}

function rayTriangle(origin,direction,a,b,c){
  const first=subtract(b,a),second=subtract(c,a),p=cross(direction,second),det=dot(first,p);
  if(Math.abs(det)<1e-10)return false;
  const offset=subtract(origin,a),u=dot(offset,p)/det;
  if(u<0||u>1)return false;
  const q=cross(offset,first),v=dot(direction,q)/det,t=dot(second,q)/det;
  return v>=0&&u+v<=1&&t>.001&&t<.999;
}

export function visibilityBlocker(stage,from,to,excluded=[],time=0){
  for(const object of stage.objects){
    if(excluded.includes(object))continue;
    const [x,y,z]=stageObjectPosition(stage,object,time);
    const angle=radians(blockingRotation(object,time)),cos=Math.cos(angle),sin=Math.sin(angle);
    const local=([wx,wy,wz])=>{
      const dx=wx-x,dz=wz-z;
      return [cos*dx-sin*dz,wy-y,sin*dx+cos*dz];
    };
    const a=local(from),b=local(to);
    if(!object.rig){
      const [min,max]=stageObjectBounds(object);
      const bounds=[[min[0]*object.width,max[0]*object.width],[0,(max[1]-min[1])*object.height],
        [min[2]*object.depth,max[2]*object.depth]];
      if(!rayBox(a,b,bounds))continue;
    }
    const surface=meshSurface(object);
    const data=object.rig?poseRig(object.rig,object.clip??-1,Math.max(0,time-(object.clipStart??0))*(object.clipRate??1),
      object.pose,object.jointRolls,object.morphWeights,object.ik,object.jointYaws).map(part=>part.positions):surface?[surface]:null;
    if(!data){
      if(rayBox(a,b,[[-object.width/2,object.width/2],[0,object.height],[-object.depth/2,object.depth/2]]))return object;
      continue;
    }
    let bottom=object.rig?.fit.bottom;
    if(bottom===undefined){
      bottom=Infinity;
      for(let i=1;i<surface.length;i+=3)bottom=Math.min(bottom,surface[i]);
    }
    const toPoint=(positions,index)=>[positions[index]*object.width,(positions[index+1]-bottom)*object.height,positions[index+2]*object.depth];
    const ray=subtract(b,a);
    for(const part of data)for(let i=0;i<part.length;i+=9){
      if(rayTriangle(a,ray,toPoint(part,i),toPoint(part,i+3),toPoint(part,i+6)))return object;
    }
  }
  return null;
}

export function blockingCheck(stage,first,second,camera,shot) {
  if(!first||!second||first===second)return 'Choose two distinct performers for continuity.';
  const {origin,forward,right,up,attachmentObject}=cameraPose(camera,shot,0,shot.start??0,stage);
  const a=[first.x,first.y+first.height*.86,first.z],b=[second.x,second.y+second.height*.86,second.z];
  const side=point=>Math.sign(cross(subtract(b,a),subtract(point,a))[1]);
  const reference=stage.axisSide??1;
  const actual=side(origin),endSide=side(cameraPose(camera,shot,1,(shot.start??0)+1,stage).origin);
  const eyeline=[a,b].every(point=>{
    const ray=subtract(point,origin),depth=dot(ray,forward),lens=shot.focal/18;
    return depth>0&&Math.abs(dot(ray,right))*lens<depth&&Math.abs(dot(ray,up))*lens<depth*9/16;
  });
  const firstGaze=unit([Math.sin(radians(first.rotation)),0,Math.cos(radians(first.rotation))]);
  const secondGaze=unit([Math.sin(radians(second.rotation)),0,Math.cos(radians(second.rotation))]);
  const axis=unit([b[0]-a[0],0,b[2]-a[2]]);
  const matched=dot(firstGaze,axis)>.75&&dot(secondGaze,axis)<-.75;
  const blocker=visibilityBlocker(stage,a,b,[first,second],shot.start??0);
  const parent=stage.objects.find(object=>object.id===attachmentObject);
  const cameraBlocker=visibilityBlocker(stage,origin,a,[first,parent],shot.start??0)||
    visibilityBlocker(stage,origin,b,[second,parent],shot.start??0);
  const spacing=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const clearance=spacing>(Math.hypot(first.width,first.depth)+Math.hypot(second.width,second.depth))*.5;
  return (actual!==endSide?'Camera move crosses the 180° axis':actual===reference?'180° side matches':actual?'Camera crosses the 180° axis':'Camera lies on the axis')+
    (eyeline?' · Both eye positions in frame':' · An eyeline is outside frame')+
    (blocker?' · Eyeline blocked by '+blocker.name:matched?' · Eyelines meet':' · Eyelines do not meet')+
    (cameraBlocker?' · Camera view blocked by '+cameraBlocker.name:'')+(clearance?'':' · Performer footprints overlap');
}

export function groupBlocking(objects,formation,spacing) {
  const cast=objects.filter(object=>object.rig||object.performer);
  const center=cast.reduce((sum,o)=>[sum[0]+o.x/cast.length,sum[1]+o.z/cast.length],[0,0]);
  cast.forEach((object,i)=>{
    const place=i-(cast.length-1)/2;
    const angle=place*Math.PI/Math.max(cast.length,2);
    const x=formation==='arc'?Math.sin(angle)*spacing*cast.length/Math.PI:place*spacing;
    const z=formation==='arc'?(1-Math.cos(angle))*spacing*cast.length/Math.PI:
      formation==='stagger'?(i%2)*spacing*.6:0;
    const nextX=Math.max(-12,Math.min(12,center[0]+x)),nextZ=Math.max(-12,Math.min(12,center[1]+z));
    for(const key of object.blocking??[]){
      key.location[0]=Math.max(-12,Math.min(12,key.location[0]+nextX-object.x));
      key.location[2]=Math.max(-12,Math.min(12,key.location[2]+nextZ-object.z));
    }
    object.x=nextX;object.z=nextZ;
    object.rotation=formation==='arc'?-angle*180/Math.PI:0;
  });
  return cast.length;
}

export const dailyAngles=[
  ['Master',0,12,8,30],['Left single',35,10,5,50],['Right single',-35,10,5,50],
  ['Low angle',15,-10,5,40],['High angle',-15,55,7,35],['Reverse',180,12,8,35]
];
