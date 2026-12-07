export const gripNames={orbit:'Free orbit',rail:'Dolly rail',crane:'Technocrane',steadicam:'Steadicam'};
export const gripDefaults={grip:'orbit',travelX:2,travelY:1,travelZ:-1,aperture:16,focusNear:7,focusFar:7,boom:15,swing:12,sway:.045,inertia:1,roll:0};
export const radians=degrees=>degrees*Math.PI/180;
export const subtract=(a,b)=>a.map((v,i)=>v-b[i]);
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
export const unit=a=>{const length=Math.hypot(...a)||1;return a.map(v=>v/length);};

export function cameraPose(camera,shot,progress,time) {
  const aim=[camera.targetX,camera.targetY,camera.targetZ];
  const grip=camera.grip??'orbit', amount=(shot.moveAmount??12)/100;
  const orbit=grip==='orbit';
  const arc=(shot.move==='left'?-1:shot.move==='right'?1:0)*amount*200*progress;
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
  const forward=unit(subtract(aim,origin)),right=unit(cross(forward,[0,1,0]));
  const up=cross(right,forward),roll=radians(camera.roll??0),c=Math.cos(roll),s=Math.sin(roll);
  return {origin,forward,right:right.map((v,i)=>v*c+up[i]*s),up:up.map((v,i)=>v*c-right[i]*s),framing:1+amount*dolly};
}

export function blockingCheck(stage,first,second,camera,shot) {
  if(!first||!second||first===second)return 'Choose two distinct performers for continuity.';
  const {origin,forward,right,up}=cameraPose(camera,shot,0,0);
  const a=[first.x,first.y+first.height*.86,first.z],b=[second.x,second.y+second.height*.86,second.z];
  const side=point=>Math.sign(cross(subtract(b,a),subtract(point,a))[1]);
  const reference=stage.axisSide??1;
  const actual=side(origin),endSide=side(cameraPose(camera,shot,1,1).origin);
  const eyeline=[a,b].every(point=>{
    const ray=subtract(point,origin),depth=dot(ray,forward),lens=shot.focal/18;
    return depth>0&&Math.abs(dot(ray,right))*lens<depth&&Math.abs(dot(ray,up))*lens<depth*9/16;
  });
  const firstGaze=unit([Math.sin(radians(first.rotation)),0,Math.cos(radians(first.rotation))]);
  const secondGaze=unit([Math.sin(radians(second.rotation)),0,Math.cos(radians(second.rotation))]);
  const axis=unit([b[0]-a[0],0,b[2]-a[2]]);
  const matched=dot(firstGaze,axis)>.75&&dot(secondGaze,axis)<-.75;
  const spacing=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const clearance=spacing>(Math.hypot(first.width,first.depth)+Math.hypot(second.width,second.depth))*.5;
  return (actual!==endSide?'Camera move crosses the 180° axis':actual===reference?'180° side matches':actual?'Camera crosses the 180° axis':'Camera lies on the axis')+
    (eyeline?' · Both eye positions in frame':' · An eyeline is outside frame')+
    (matched?' · Eyelines meet':' · Eyelines do not meet')+(clearance?'':' · Performer footprints overlap');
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
