import {invalidateAttention,stageAttention} from './stage-attention.mjs';
import {meshSurface} from './mesh-topology.mjs';
import {buildMeshContact,constrainBody,intersectMesh} from './stage3d-contacts.mjs';
export const motionNames={jump:'Jump',slide:'Slide',drop:'Drop'};
export const powerNames={none:'None',aura:'Aura',impact:'Impact ring',orbit:'Orbit sparks',flight:'Flight',speed:'Speed',strength:'Strength',shield:'Shield',solar:'Solar light'};
export const worldNames={courtyard:'Courtyard',rooftop:'Rooftop',arena:'Training arena',city:'City district',island:'Island',frontier:'Frontier',resort:'Creator resort'};

const footprint=o=>{
  const a=o.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
  return [(o.width*c+o.depth*s)/2,(o.width*s+o.depth*c)/2];
};
const overlaps=(a,x,z,b)=>{
  const [ax,az]=footprint(a),[bx,bz]=footprint(b);
  return Math.abs(x-b.x)<ax+bx&&Math.abs(z-b.z)<az+bz;
};

let cache=new WeakMap();
export function invalidateMotion(){cache=new WeakMap();invalidateAttention();}
export function blockingPosition(object,time){
  const keys=object.blocking??[];
  if(!keys.length)return [object.x,object.y,object.z];
  let earlier={time:0,location:[object.x,object.y,object.z]};
  for(const key of keys){
    if(key.time>time){
      const t=Math.max(0,(time-earlier.time)/(key.time-earlier.time)),amount=t*t*(3-2*t);
      return earlier.location.map((v,i)=>v+(key.location[i]-v)*amount);
    }
    earlier=key;
  }
  return earlier.location;
}

// Blocking yaw uses the same eased clock as translation and takes the short arc.
export function blockingRotation(object,time){
  let earlier={time:0,rotation:object.rotation};
  for(const key of object.blocking??[]){
    const rotation=key.rotation??object.rotation;
    if(key.time>time){
      const t=Math.max(0,(time-earlier.time)/(key.time-earlier.time)),amount=t*t*(3-2*t);
      const delta=((rotation-earlier.rotation+540)%360)-180;
      return earlier.rotation+delta*amount;
    }
    earlier={time:key.time,rotation};
  }
  return earlier.rotation;
}

export function stageObjectRotation(object,time){
  return blockingRotation(object,time)+(stageAttention(object,time)?.headYaw??0);
}

export function objectElevation(object,time){
  if(!object.drop)return object.y;
  const seconds=Math.max(0,time-object.drop.start);
  return Math.max(0,object.y-.5*object.drop.gravity*seconds*seconds);
}

export function stageObjectPosition(stage,object,time){
  return object.drop?[object.x,objectElevation(object,time),object.z]:motionPosition(stage,object,time);
}

// Stage collision bodies are yaw-expanded boxes. The fixed 60 Hz scene clock also
// evaluates trim/export and trail samples without relying on playback history.
const stepSize=1/60;
function bodyAt(object,time){
  const motion=object.motion;
  return {position:blockingPosition(object,time),velocity:[motion.vx,motion.kind==='jump'?motion.launch:0,motion.vz]};
}

function staticContacts(object,body,obstacles) {
  const {position:p,velocity:v}=body,{bounce,friction}=object.motion;
  let [x,y,z]=p;
  const boxes=obstacles.filter(item=>!item.meshContact), meshes=obstacles.filter(item=>item.meshContact);
  const [halfX,halfZ]=footprint(object);
  const corners=[[0,0],[-halfX*.96,-halfZ*.96],[-halfX*.96,halfZ*.96],[halfX*.96,-halfZ*.96],[halfX*.96,halfZ*.96]];
  const sweep=(from,to)=>meshes.some(mesh=>{
    const hit=intersectMesh(mesh,from,to);
    return hit!==null&&hit>.0001;
  });
  const wall=(px,pz)=>boxes.some(b=>y<b.y+b.height-.001&&y+object.height>b.y&&overlaps(object,px,pz,b))||
    meshes.length&&corners.some(([dx,dz])=>[.1,.5,.9].some(level=>{
      const h=y+object.height*level;
      return sweep([x+dx,h,z+dz],[px+dx,h,pz+dz]);
    }));
  if(wall(x+v[0]*stepSize,z))v[0]*=-bounce;
  else x+=v[0]*stepSize;
  if(wall(x,z+v[2]*stepSize))v[2]*=-bounce;
  else z+=v[2]*stepSize;
  v[1]-=9.81*stepSize;
  const newY=y+v[1]*stepSize;
  let surface=boxes.reduce((floor,b)=>{
    const top=b.y+b.height;
    return y>=top-.001&&overlaps(object,x,z,b)?Math.max(floor,top):floor;
  },0);
  if(v[1]<=0)for(const [dx,dz] of corners){
    for(const mesh of meshes){
      const top=y+.007, bottom=newY-.007;
      const hit=intersectMesh(mesh,[x+dx,top,z+dz],[x+dx,bottom,z+dz]);
      if(hit!==null)surface=Math.max(surface,top+(bottom-top)*hit);
    }
  }
  if(newY<=surface+.0001){
    y=surface;v[1]=v[1]<-.45?-v[1]*bounce:0;
    const drag=1-stepSize*friction*8;
    v[0]*=drag;v[2]*=drag;
  }else{
    const ceiling=boxes.find(b=>v[1]>0&&y+object.height<=b.y&&newY+object.height>=b.y&&overlaps(object,x,z,b));
    let maximum=ceiling?ceiling.y-object.height:Infinity;
    if(v[1]>0)for(const [dx,dz] of corners)for(const mesh of meshes){
      const hit=intersectMesh(mesh,[x+dx,y+object.height,z+dz],[x+dx,newY+object.height,z+dz]);
      if(hit!==null&&hit>.0001)maximum=Math.min(maximum,y+(newY-y)*hit);
    }
    y=Math.min(newY,maximum);
    if(maximum<Infinity)v[1]*=-bounce;
  }
  body.position=[x,y,z];
}

function dynamicContact(a,b,ap,bp){
  const [ax,az]=footprint(a),[bx,bz]=footprint(b);
  const gap=bp.position.map((value,i)=>value-ap.position[i]);
  gap[1]+=(b.height-a.height)/2;
  const overlap=[ax+bx-Math.abs(gap[0]),(a.height+b.height)/2-Math.abs(gap[1]),az+bz-Math.abs(gap[2])];
  if(overlap.some(value=>value<=0))return;
  const axis=overlap.indexOf(Math.min(...overlap)), direction=gap[axis]<0?-1:1;
  const ma=a.motion.mass??a.width*a.height*a.depth,mb=b.motion.mass??b.width*b.height*b.depth;
  const weight=mb/(ma+mb),distance=(overlap[axis]+.0001)*direction;
  ap.position[axis]-=distance*weight;bp.position[axis]+=distance*(1-weight);
  ap.position[1]=Math.max(0,ap.position[1]);bp.position[1]=Math.max(0,bp.position[1]);
  const approach=(ap.velocity[axis]-bp.velocity[axis])*direction;
  if(approach>0){
    const impulse=approach*(1+Math.min(a.motion.bounce,b.motion.bounce))*direction;
    ap.velocity[axis]-=impulse*weight;bp.velocity[axis]+=impulse*(1-weight);
  }
}

export function motionPosition(stage,object,time) {
  const motion=object.motion;
  if(!motion||time<motion.start)return blockingPosition(object,time);
  let sim=cache.get(stage);
  if(!sim){
    const moving=stage.objects.filter(o=>o.motion);
    sim={step:0,moving,static:stage.objects.filter(o=>o.collider&&!o.motion&&!o.drop).map(o=>[o,
        o.colliderShape==='mesh'&&meshSurface(o)?.length?buildMeshContact(o):null]),
      history:new Map(moving.map(o=>[o,[blockingPosition(o,0)]])),bodies:new Map()};
    cache.set(stage,sim);
  }
  const amount=Math.max(0,time)/stepSize, steps=Math.ceil(amount);
  while(sim.step<steps){
    const tick=++sim.step*stepSize;
    const active=[];
    const solids=sim.static.map(([o,meshContact])=>{
      const [x,y,z]=blockingPosition(o,tick);
      return {...o,x,y,z,meshContact};
    });
    for(const o of sim.moving){
      if(tick<o.motion.start-1e-8)continue;
      if(!sim.bodies.has(o))sim.bodies.set(o,bodyAt(o,o.motion.start));
      const body=sim.bodies.get(o);
      if(tick>o.motion.start+1e-8)staticContacts(o,body,solids);
      if(o.collider)active.push(o);
    }
    for(let i=0;i<active.length;i++)for(let j=0;j<i;j++){
      const a=active[i],b=active[j];
      dynamicContact(a,b,sim.bodies.get(a),sim.bodies.get(b));
    }
    for(const o of sim.moving)if(o.motion.constraint&&sim.bodies.has(o)){
      const rule=o.motion.constraint,target=stage.objects.find(item=>item.id===rule.anchor);
      if(target)constrainBody(sim.bodies.get(o),rule,sim.bodies.get(target)?.position??blockingPosition(target,tick));
    }
    for(const o of sim.moving)sim.history.get(o).push(sim.bodies.get(o)?.position.slice()??blockingPosition(o,tick));
  }
  const frames=sim.history.get(object), lo=frames[Math.floor(amount)],hi=frames[steps];
  return lo.map((value,i)=>value+(hi[i]-value)*(amount%1));
}

const districts={
  city:{colors:['#34434f','#556c7a'],zones:['Transit Plaza','Market','Residences','Civic Square','Workshop','Skyline Court']},
  island:{colors:['#285b69','#67946c'],zones:['Harbor','Market','Beach Lodges','Tide Garden','Boat Workshop','Overlook']},
  frontier:{colors:['#574251','#8d705e'],zones:['Trailhead','Trading Post','Cabins','Camp Commons','Outfitter','Lookout']},
  resort:{colors:['#285b69','#67946c'],zones:['Arrival Plaza','Character Studio','World Gallery','Hero Arena','Fabrication Lab','Guest Lodging']}
};

export function workshopLayout(kind,create) {
  const obstacle=(name,x,y,z,width,height,depth,color)=>Object.assign(create('box',name),
    {x,y,z,width,height,depth,color,collider:true});
  if(districts[kind]){
    const {colors,zones}=districts[kind];
    return [obstacle(worldNames[kind]+' site',0,0,0,12,.08,11,colors[0]),
      obstacle('Main walkway',0,.08,0,11,.04,.85,'#2e3543'),
      obstacle('Arrival walkway',0,.08,0,.85,.04,10,'#2e3543'),
      ...zones.flatMap((zone,i)=>{
        const x=(i%3-1)*3.7,z=i<3?-3:3, height=(i%3+1)*.46+.5;
        return [
          obstacle(zone+' footprint',x,.08,z,2.8,.12,2.75,colors[0]),
          obstacle(zone,x,.2,z,2.18,height,1.75,colors[1]),
          Object.assign(create('sign',zone+' sign'),{lettering:zone,x,y:.25+height/2,z:z+.89,width:1.58,height:.32,depth:.055})
        ];
      })];
  }
  const pedestal=obstacle('Practice platform',0,0,0,4,.28,4,'#66728b');
  const columns=Array.from({length:4},(_,i)=>obstacle('Column '+(i+1),i%2?3:-3,0,i<2?-3:3,.6,3,.6,'#7c828d'));
  if(kind==='courtyard')return [pedestal,...columns,obstacle('Courtyard wall',0,0,-5,12,3,.35,'#978071')];
  if(kind==='rooftop')return [
    obstacle('Roof deck',0,0,0,12,.45,10,'#525b6d'),
    obstacle('Parapet',0,.45,-4.8,12,.95,.3,'#8894a1'),
    obstacle('Service room',3,.45,-2,3,2.3,2,'#6d7284')
  ];
  return [pedestal,...columns,obstacle('Obstacle wall',-1.7,0,-3,3,1.35,.45,'#95715f'),
    obstacle('Landing pad',3,0,0,2,.75,2,'#727e8a')];
}

export function thunderCues(storm,duration) {
  if(!storm?.strength)return [];
  const cues=[];
  for(let t=storm.start;t<duration;t+=storm.interval)cues.push(t);
  return cues;
}

export function stormFlash(storm,time) {
  if(!storm?.strength||time<storm.start)return 0;
  const t=(time-storm.start)%storm.interval;
  return storm.strength/100*(Math.exp(-t*27)+.45*Math.exp(-Math.abs(t-.14)*45));
}
