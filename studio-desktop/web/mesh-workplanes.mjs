import {validateTracingSheet} from './mesh-tracing.mjs';
import {add,dot,scale,sub} from './mesh-topology.mjs';
import {rotateStructuralPoint} from './mesh-structure.mjs';

export const planeAxes={
  XY:[[1,0,0],[0,1,0],[0,0,1]],
  XZ:[[1,0,0],[0,0,-1],[0,1,0]],
  YZ:[[0,1,0],[0,0,1],[1,0,0]]
};
export const planeUnits={m:1,cm:.01,mm:.001,in:.0254};
export const newWorkplanes=()=>({units:'m',nextId:1,planes:[]});
export const newWorkplane=id=>({id,axes:'XY',origin:[0,0,0],rotation:[0,0,0],spacing:.1,
  count:1,interval:.25,anchor:0,target:'local'});
const vector=(p,max)=>Array.isArray(p)&&p.length===3&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=max);
const range=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const states=new WeakSet();

export function validateWorkplanes(state){
  if(state===undefined)return;
  if(states.has(state))return;
  if(!state||!Object.keys(planeUnits).includes(state.units)||!Number.isSafeInteger(state.nextId)||state.nextId<1||
    !Array.isArray(state.planes)||state.planes.length>8)throw new Error('Invalid construction planes.');
  const ids=new Set();
  for(const plane of state.planes){
    if(!plane||!Number.isInteger(plane.id)||plane.id<1||plane.id>=state.nextId||ids.has(plane.id)||
      !Object.keys(planeAxes).includes(plane.axes)||!vector(plane.origin,12)||!vector(plane.rotation,180)||
      !range(plane.spacing,.0001,6)||!Number.isInteger(plane.count)||!range(plane.count,1,8)||
      !range(plane.interval,.0001,12)||![-.5,0,.5].includes(plane.anchor)||
      !/^(local|bounds|ring[0-6])$/.test(plane.target))throw new Error('Invalid construction plane settings.');
    ids.add(plane.id);
    if(plane.image!==undefined)validateWorkplaneImage(plane.image);
    if(plane.sheets!==undefined){
      if(!plane.sheets||typeof plane.sheets!=='object'||Array.isArray(plane.sheets))throw new Error('Invalid tracing surfaces.');
      for(const [layer,sheet] of Object.entries(plane.sheets)){
        if(!/^[0-7]$/.test(layer)||Number(layer)>=plane.count)throw new Error('Keep each tracing sheet on an existing layer.');
        validateTracingSheet(sheet,validateWorkplaneImage);
      }
    }
  }
  states.add(state);
}

function validateWorkplaneImage(im){
  if(!im||typeof im.src!=='string'||im.src.length>1400000||
    !/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(im.src)||
    !range(im.aspect,.01,100)||!range(im.width,.001,24)||!range(im.opacity,0,1)||
    !range(im.u,-12,12)||!range(im.v,-12,12))throw new Error('Invalid reference image settings.');
}

export function meshBoundsFrame(mesh){
  if(!mesh.points.length)return {center:[0,0,0],dimensions:[0,0,0]};
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const p of mesh.points)p.forEach((n,i)=>{lo[i]=Math.min(lo[i],n);hi[i]=Math.max(hi[i],n);});
  return {center:scale(add(lo,hi),.5),dimensions:sub(hi,lo)};
}

export function resolveWorkplane(plane,targets,layer=0){
  const target=plane.target==='local'?null:targets[plane.target];
  if(plane.target!=='local'&&!target)return null;
  const parentRotation=target?.orientation??[0,0,0];
  const [right,up,normal]=planeAxes[plane.axes].map(axis=>
    rotateStructuralPoint(rotateStructuralPoint(axis,plane.rotation),parentRotation));
  const referenceNormal=planeAxes[plane.axes][2];
  const dimension=target?dot(referenceNormal.map(Math.abs),target.dimensions):0;
  const offset=rotateStructuralPoint(add(plane.origin,scale(referenceNormal,plane.anchor*dimension)),parentRotation);
  return {right,up,normal,origin:add(add(target?.center??[0,0,0],offset),scale(normal,layer*plane.interval))};
}

export const planePoint=(frame,u,v)=>add(frame.origin,add(scale(frame.right,u),scale(frame.up,v)));
export function planeCoordinates(frame,point){
  const delta=sub(point,frame.origin);
  return [dot(delta,frame.right),dot(delta,frame.up),dot(delta,frame.normal)];
}

export function planeIntersection(frame,origin,direction){
  const angle=dot(direction,frame.normal);
  if(Math.abs(angle)<1e-8)return null;
  const distance=dot(sub(frame.origin,origin),frame.normal)/angle;
  if(distance<0)return null;
  return add(origin,scale(direction,distance));
}

export function snapPlaneCoordinates(u,v,spacing){
  return [u,v].map(n=>Math.round(n/spacing)*spacing);
}
