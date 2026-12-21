// Analytic planar inverse kinematics for existing native 2.5D rig bones.
// Targets are normalized to the character canvas: portable across foundations.
export const ikChains=Object.freeze({
  hand_l:['arm_l','forearm_l','hand_l'],hand_r:['arm_r','forearm_r','hand_r'],
  foot_l:['thigh_l','shin_l','foot_l'],foot_r:['thigh_r','shin_r','foot_r']
});
export const availableIK=r=>Object.keys(ikChains).filter(k=>ikChains[k].every((n,i,a)=>r.bones.some(b=>b.name===n&&(!i||b.parent===a[i-1]))));
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const rad=180/Math.PI;
export const angleDelta=(a,b)=>((b-a+180)%360+360)%360-180;
export const applyPoint=(m,[x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
function inverse(m,[x,y]){
 const det=m[0]*m[3]-m[1]*m[2];if(Math.abs(det)<1e-8)return null;
 x-=m[4];y-=m[5];return [(m[3]*x-m[2]*y)/det,(-m[1]*x+m[0]*y)/det];
}
const angle=(x,y)=>Math.atan2(y,x)*rad;
export function solveTwoBone(base,mid,end,target,bend=1){
 const a=Math.hypot(mid[0]-base[0],mid[1]-base[1]),b=Math.hypot(end[0]-mid[0],end[1]-mid[1]);
 if(a<.001||b<.001)return null;
 let dx=target[0]-base[0],dy=target[1]-base[1],d=Math.hypot(dx,dy);
 if(d<1e-6){dx=0;dy=1;d=1;}
 const dist=clamp(d,Math.abs(a-b)+.001,a+b-.001),ux=dx/d,uy=dy/d;
 const along=(a*a+dist*dist-b*b)/(2*dist),height=Math.sqrt(Math.max(0,a*a-along*along))*Math.sign(bend||1);
 const joint=[base[0]+ux*along-uy*height,base[1]+uy*along+ux*height],tip=[base[0]+ux*dist,base[1]+uy*dist];
 return {joint,tip,upper:angle(joint[0]-base[0],joint[1]-base[1]),lower:angle(tip[0]-joint[0],tip[1]-joint[1]),reachable:Math.abs(d-dist)<.01};
}
export function validIK(r,tracks,duration){
 if(tracks===undefined)return;
 const possible=availableIK(r);
 if(!tracks||typeof tracks!=='object'||Array.isArray(tracks)||Object.entries(tracks).some(([k,rows])=>!possible.includes(k)||!Array.isArray(rows)||!rows.length||rows.length>240||rows.some((v,i)=>!Array.isArray(v)||v.length!==5||!v.every(Number.isFinite)||v[0]<0||v[0]>duration||(i&&v[0]<=rows[i-1][0])||v[1]<-.5||v[1]>1.5||v[2]<-.5||v[2]>1.5||v[3]<0||v[3]>1||Math.abs(v[4])!==1)))throw Error('Invalid character IK target keys.');
}
export function sampleIK(rows,t){
 if(!rows?.length)return null;
 if(t<=rows[0][0])return rows[0].slice(1);if(t>=rows[rows.length-1][0])return rows[rows.length-1].slice(1);
 for(let i=1;i<rows.length;i++)if(t<=rows[i][0]){
  const a=rows[i-1],b=rows[i],x=(t-a[0])/(b[0]-a[0]),s=x*x*(3-2*x);
  return [a[1]+(b[1]-a[1])*s,a[2]+(b[2]-a[2])*s,a[3]+(b[3]-a[3])*s,s<.5?a[4]:b[4]];
 }
}
export function solveIK(r,poses,targets,matrices){
 const by=new Map(r.bones.map(b=>[b.name,b]));
 for(const [endpoint,[x,y,weight,bend]] of targets){
  if(weight<=0||!ikChains[endpoint])continue;
  const [u,l,e]=ikChains[endpoint].map(n=>by.get(n));if(!u||!l||!e)continue;
  // Solve in the common upper parent space, accounting for torso/root transform.
  const world=matrices(),parent=u.parent?world.get(u.parent):[1,0,0,1,0,0];
  const upper=poses.get(u.name),lower=poses.get(l.name),end=poses.get(e.name);
  const base=inverse(parent,applyPoint(world.get(u.name),u.pivot));
  const mid=inverse(parent,applyPoint(world.get(l.name),l.pivot));
  const tip=inverse(parent,applyPoint(world.get(e.name),e.pivot));
  const dest=inverse(parent,[x*r.canvas.w,y*r.canvas.h]);
  if(!base||!mid||!tip||!dest)continue;
  const target=tip.map((n,i)=>n+(dest[i]-n)*clamp(weight,0,1));
  const solved=solveTwoBone(base,mid,tip,target,bend);if(!solved)continue;
  // Preserve existing scale and relative end orientation. The normal authoring
  // rig has rigid limb segments; no length stretching or foot snapping.
  const a0=angle(mid[0]-base[0],mid[1]-base[1]),b0=angle(tip[0]-mid[0],tip[1]-mid[1]);
  const du=angleDelta(a0,solved.upper),dl=angleDelta(b0,solved.lower)-du;
  upper.rotate+=du;lower.rotate+=dl;
  if(endpoint.startsWith('foot'))end.rotate-=du+dl;
 }
}
