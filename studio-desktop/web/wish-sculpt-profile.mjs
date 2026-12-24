// Continuous anatomical depth for artist-reviewed contours. The observed
// lateral envelope and feature coordinates remain editable; depth is inferred.
// Unlike a distance-field loft, the cap meets the cranial volume with zero
// slope and zero curvature. No abrupt "forehead shelf" at a taper threshold.
const clamp=x=>Math.max(0,Math.min(1,x));
export const smoother=x=>{x=clamp(x);return x*x*x*(10+x*(-15+6*x));};
const mix=(a,b,t)=>a+(b-a)*t;
// Quadratic smooth union, conservative: never cuts the orbital protection.
export function softEnvelope(a,b,width){
 if(!Number.isFinite(b))return a;
 if(width<=0)return Math.max(a,b);
 const h=Math.max(width-Math.abs(a-b),0)/width;
 return Math.max(a,b)+h*h*width*.25;
}
export function cranialDepth(t,span){
 // Rounded dome, broad temporal region, narrowing mandibular depth.
 // Cap parameters are anatomical defaults, not measurements of hidden depth.
 const top=smoother(t/.245),bottom=smoother((1-t)/.20);
 const fullness=.51+.015*Math.sin(Math.PI*clamp(t))-.055*smoother((t-.69)/.31);
 return span*Math.max(.012,top*bottom*fullness);
}
export function sculptProfile(profile,aspect){
 const [l,t,r,b]=profile.box,span=(r-l)*aspect,height=b-t;
 const section=v=>{
  const q=profile.section(v),p=clamp((v-t)/height);
  return {...q,rz:cranialDepth(p,span)};
 };
 return {...profile,section};
}
// Numerical outcome check for the generated profile, in normalized units.
// Compare first derivatives just before/after the former cap threshold.
export function depthContinuity(profile,aspect){
 const [l,t,r,b]=profile.box,span=(r-l)*aspect,h=b-t,dt=h/10000;
 const probes=[.10,.142857,.245,.69,.80,.857143,.90].map(p=>{
  const v=t+h*p,a=profile.section(v-dt).rz,c=profile.section(v).rz,d=profile.section(v+dt).rz;
  return {progress:p,slopeJump:Math.abs((d-2*c+a)/dt)*h/span};
 });
 return {schema:'wish-cranial-continuity/1',probes,maximum:Math.max(...probes.map(p=>p.slopeJump)),shape:'continuous dome and jaw depth; inferred side and rear'};
}
