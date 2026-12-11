import {meshSurface} from './mesh-topology.mjs';
const sub=(a,b)=>a.map((n,i)=>n-b[i]);
const dot=(a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

export function triangleFraction(start,end,face) {
  const [a,b,c]=face,d=sub(end,start),ab=sub(b,a),ac=sub(c,a),p=cross(d,ac),det=dot(ab,p);
  if(Math.abs(det)<1e-10)return null;
  const offset=sub(start,a),u=dot(offset,p)/det;
  if(u<-.0001||u>1.0001)return null;
  const q=cross(offset,ab),v=dot(d,q)/det,t=dot(ac,q)/det;
  return v>=-.0001&&u+v<=1.0001&&t>=0&&t<=1?t:null;
}

export function buildMeshContact(object) {
  const geometry=meshSurface(object);
  const angle=object.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  let bottom=Infinity;
  for(let i=1;i<geometry.length;i+=3)bottom=Math.min(bottom,geometry[i]);
  const point=i=>{
    const x=geometry[i]*object.width,z=geometry[i+2]*object.depth;
    return [x*c+z*s,(geometry[i+1]-bottom)*object.height,-x*s+z*c];
  };
  const faces=[],grid=new Map();
  for(let i=0;i<geometry.length;i+=9){
    const face=[point(i),point(i+3),point(i+6)];
    faces.push(face);
    const [a,b]=[Math.floor(Math.min(...face.map(p=>p[0]))),Math.floor(Math.max(...face.map(p=>p[0])))];
    const [c,d]=[Math.floor(Math.min(...face.map(p=>p[2]))),Math.floor(Math.max(...face.map(p=>p[2])))];
    for(let x=a;x<=b;x++)for(let z=c;z<=d;z++){
      const key=x+','+z;
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(face);
    }
  }
  return {grid,faces};
}

export function intersectMesh(object,first,last){
  const origin=[object.x,object.y,object.z],a=sub(first,origin),b=sub(last,origin);
  const {grid,faces}=object.meshContact;
  const left=Math.floor(Math.min(a[0],b[0])),right=Math.floor(Math.max(a[0],b[0]));
  const near=Math.floor(Math.min(a[2],b[2])),far=Math.floor(Math.max(a[2],b[2]));
  let candidates=faces;
  if((right-left+1)*(far-near+1)<=16){
    const seen=new Set();
    for(let x=left;x<=right;x++)for(let z=near;z<=far;z++){
      for(const face of grid.get(x+','+z)??[])seen.add(face);
    }
    candidates=seen;
  }
  let nearest=Infinity;
  for(const face of candidates){
    const hit=triangleFraction(a,b,face);
    if(hit!==null&&hit<nearest)nearest=hit;
  }
  return Number.isFinite(nearest)?nearest:null;
}

export function constrainBody(body,rule,anchor) {
  const delta=sub(body.position,anchor),length=Math.hypot(...delta);
  if(!length||rule.kind==='tether'&&length<=rule.length)return;
  const axis=delta.map(n=>n/length),speed=dot(body.velocity,axis);
  body.position=anchor.map((n,i)=>n+axis[i]*rule.length);
  body.position[1]=Math.max(0,body.position[1]);
  if(rule.kind==='rod'||speed>0)body.velocity=body.velocity.map((n,i)=>n-axis[i]*speed);
}
