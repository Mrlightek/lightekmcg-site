// Deterministic, bounded, random-access live secondary motion. Data lives on
// the canonical rig, not in a particular animation clip. All angles radians.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const norm=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const mul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export function hairRotation(a){
 const q=(i,t)=>[0,1,2,3].map(k=>k===3?Math.cos(t/2):k===i?Math.sin(t/2):0);
 return mul(mul(q(2,a[2]),q(1,a[1])),q(0,a[0]));
}
function rotate(p,c,a){
 let [x,y,z]=p.map((v,i)=>v-c[i]);let co=Math.cos(a[0]),si=Math.sin(a[0]);[y,z]=[y*co-z*si,y*si+z*co];
 co=Math.cos(a[1]);si=Math.sin(a[1]);[x,z]=[x*co+z*si,z*co-x*si];
 co=Math.cos(a[2]);si=Math.sin(a[2]);[x,y]=[x*co-y*si,x*si+y*co];return [x+c[0],y+c[1],z+c[2]];
}
function driver(m){const up=norm(m.slice(4,7)),fwd=norm(m.slice(8,11));return [fwd[1]+m[14]*4,fwd[0]+m[12]*2,up[0]-m[12]*4];}
function intrusion(p,profiles){
 let hit=0;
 for(const rows of profiles){
  if(p[1]>rows[0][0]||p[1]<rows.at(-1)[0])continue;
  const i=clamp(Math.floor((rows[0][0]-p[1])/(rows[0][0]-rows.at(-1)[0])*(rows.length-1)),0,rows.length-2),a=rows[i],b=rows[i+1],t=clamp((a[0]-p[1])/(a[0]-b[0]),0,1);
  const [,x,rx,z,rz]=mix(a,b,t);const d=Math.hypot((p[0]-x)/rx,(p[2]-z)/rz);hit=Math.max(hit,Math.max(0,1-d)*Math.min(rx,rz));
 }return hit;
}
// Same weighted point evaluated by the body and pair guards.
function movedSample(l,s,a,b,f=1){
 const [u,x,y,z]=s,p=[x,y,z],w=smooth((u-.22)/.37),t=smooth((u-.57)/.39);
 const ma=a.map(v=>v*f),ta=b.map(v=>v*f);
 return mix(p,mix(rotate(p,l.midP,ma),rotate(rotate(p,l.tipP,ta),l.midP,ma),t),w);
}
export function hairSamplePosition(lock,sample,angles,f=1){return movedSample(lock,sample,angles.get(lock.mid),angles.get(lock.tip),f);}
export function hairContactGap(config,c,angles,f=1){
 const a=config.locks[c.a],b=config.locks[c.b],p=movedSample(a,a.samples[c.ia],angles.get(a.mid),angles.get(a.tip),f),q=movedSample(b,b.samples[c.ib],angles.get(b.mid),angles.get(b.tip),f);
 return Math.hypot(...p.map((v,k)=>v-q[k]));
}
export function liveHairAngles(config,time,sampleDriver,posedProbe){
 const dt=1/60,steps=48,start=Math.max(0,time-steps*dt),history=[];
 let previous=driver(sampleDriver(start));
 for(let i=1;i<=steps;i++){
  const t=Math.min(time,start+i*dt),prior=Math.min(time,start+(i-1)*dt),now=driver(sampleDriver(t)),h=t-prior;
  if(h>1e-8)history.push({h,v:now.map((n,k)=>clamp((n-previous[k])/h,-8,8))});
  previous=now;if(t>=time)break;
 }
 // Compare to the same authored pose without secondary movement. This
 // prevents added penetration into animated shoulders/arms without pretending
 // to repair contacts that were already introduced by the primary animation.
 const baselines=new Map(config.locks.map(l=>[l,l.samples.map(s=>Math.max(s[4],posedProbe?posedProbe(l,s.slice(1,4)):0))]));
 const bodySafe=(l,s,i,p)=>intrusion(p,config.profiles)<=s[4]+.002&&(!posedProbe||posedProbe(l,p)<=baselines.get(l)[i]+.002);
 const angles=new Map();
 for(const l of config.locks){
  const a=[0,0,0],b=[0,0,0],av=[0,0,0],bv=[0,0,0];
  for(const {h,v} of history)for(let k=0;k<3;k++){
   av[k]+=(-l.stiffness*a[k]-l.damping*av[k]-v[k]*l.inertia)*h;a[k]=clamp(a[k]+av[k]*h,-.21,.21);
   bv[k]+=(-22*b[k]-7*bv[k]+(a[k]-b[k])*20-v[k]*l.inertia*.55)*h;b[k]=clamp(b[k]+bv[k]*h,-.29,.29);
  }
  let factor=1;
  // Compare weighted centerline against the rest-body clearance, permitting
  // existing contacts but not additional intrusion. This is a conservative
  // proxy guard, not per-strand self-collision.
  const safe=f=>l.samples.every((s,i)=>bodySafe(l,s,i,movedSample(l,s,a,b,f)));
  while(factor>1/32&&!safe(factor))factor/=2;if(!safe(factor))factor=0;
  angles.set(l.mid,a.map(v=>v*factor));angles.set(l.tip,b.map(v=>v*factor));
 }
 // A shared reduction keeps adjacent locks coherent. Root motion remains
 // untouched. Recheck the body guard as well when reducing a pose.
 const contacts=config.contacts??[];
 const safe=f=>contacts.every(c=>hairContactGap(config,c,angles,f)>=c.min)&&config.locks.every(l=>l.samples.every((s,i)=>bodySafe(l,s,i,movedSample(l,s,angles.get(l.mid),angles.get(l.tip),f))));
 let f=1;while(f>1/32&&!safe(f))f/=2;if(!safe(f))f=0;
 if(f!==1)for(const [j,a] of angles)angles.set(j,a.map(v=>v*f));
 return angles;
}
export function hairIntrusion(p,profiles){return intrusion(p,profiles);}
export function validateHairDynamics(c,nodes){
 const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b,vec=(v,n,a=-10,b=10)=>Array.isArray(v)&&v.length===n&&v.every(x=>finite(x,a,b)),idx=i=>Number.isInteger(i)&&i>=0&&i<nodes.length;
 if(!c||c.schema!=='ls-live-hair/1'||!idx(c.driver)||!Array.isArray(c.locks)||!c.locks.length||c.locks.length>64||!Array.isArray(c.profiles)||c.profiles.length>(c.profileJoints===undefined?4:8))throw Error('Invalid live hair configuration.');
 for(const p of c.profiles)if(!Array.isArray(p)||p.length<2||p.length>64||p.some((r,i)=>!vec(r,5)||r[2]<=0||r[4]<=0||i&&r[0]>=p[i-1][0]))throw Error('Invalid hair collision profile.');
 if(c.profileJoints!==undefined&&(!Array.isArray(c.profileJoints)||c.profileJoints.length!==c.profiles.length||!c.profileJoints.every(idx)||new Set(c.profileJoints).size!==c.profileJoints.length))throw Error('Invalid posed hair collision profile joints.');
 const used=new Set();
 for(const l of c.locks){
  if(!idx(l.mid)||!idx(l.tip)||nodes[l.tip].parent!==l.mid||used.has(l.mid)||used.has(l.tip)||l.mid===c.driver||l.tip===c.driver||!vec(l.midP,3)||!vec(l.tipP,3)||!finite(l.stiffness,10,100)||!finite(l.damping,2,24)||!finite(l.inertia,0,20)||!Array.isArray(l.samples)||l.samples.length>40||!l.samples.length||l.samples.some(s=>!vec(s,5)||s[0]<0||s[0]>1||s[4]<0))throw Error('Invalid live hair lock.');
  used.add(l.mid);used.add(l.tip);
 }
 if(c.profileJoints!==undefined&&(c.profileJoints.some(j=>used.has(j))||c.locks.some(l=>!idx(nodes[l.mid].parent))))throw Error('Invalid posed hair collision binding.');
 if(c.contacts!==undefined&&(!Array.isArray(c.contacts)||c.contacts.length>512||c.contacts.some(p=>!p||!Number.isInteger(p.a)||!Number.isInteger(p.b)||p.a<0||p.a>=p.b||p.b>=c.locks.length||!Number.isInteger(p.ia)||!Number.isInteger(p.ib)||p.ia<0||p.ia>=c.locks[p.a].samples.length||p.ib<0||p.ib>=c.locks[p.b].samples.length||!finite(p.min,0,.1)||p.min>Math.hypot(...c.locks[p.a].samples[p.ia].slice(1,4).map((v,k)=>v-c.locks[p.b].samples[p.ib][k+1]))+1e-6)))throw Error('Invalid hair contact constraint.');
}
// The inspector edits the same persisted contract the evaluators consume.
export function editHairLock(rig,joint,property,value){
 const bounds={stiffness:[10,100],damping:[2,24],inertia:[0,20]}[property];
 if(!bounds||!Number.isFinite(value)||value<bounds[0]||value>bounds[1])throw Error('Invalid hair dynamics control.');
 const cfg=rig.hairDynamics;if(!cfg?.locks.some(l=>l.mid===joint||l.tip===joint))throw Error('Choose a groom lock.');
 const hairDynamics={...cfg,locks:cfg.locks.map(l=>l.mid===joint||l.tip===joint?{...l,[property]:value}:l)};
 validateHairDynamics(hairDynamics,rig.nodes);return {...rig,hairDynamics};
}
