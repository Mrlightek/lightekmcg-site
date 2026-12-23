// Semantic groom: local measured silhouette + inferred three-dimensional
// scalp, layered tapered lock meshes and actual longitudinal fiber tubes.
// This is a mesh groom for the native 60k-triangle film binding, not a
// strand-per-human-hair simulation. The rear is explicitly inferred.
import {chainProfile,normalField} from './wish-surface.mjs';
const PI=Math.PI,TAU=PI*2;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const round=x=>Math.round(x*1e6)/1e6;
const norm=v=>{const l=Math.hypot(...v);return l>1e-9?v.map(x=>x/l):[0,1,0];};
const sub=(a,b)=>a.map((x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const add=(a,b,t=1)=>a.map((x,i)=>x+t*b[i]);
const inside=(p,x,y)=>{let hit=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const swatch=(samples,q,fallback)=>{if(!samples.length)return fallback;const s=samples.slice().sort((a,b)=>dot(a,[.2126,.7152,.0722])-dot(b,[.2126,.7152,.0722])),a=s.slice(Math.floor(s.length*clamp(q-.08)),Math.max(1,Math.ceil(s.length*clamp(q+.08))));return [0,1,2].map(k=>a.reduce((n,p)=>n+p[k],0)/Math.max(1,a.length));};
async function palette(actor,regions,shapes){
 const colors={root:[],front:[],back:[]},masks=[...regions].filter(([r])=>/^(ear_|earring_|necklace|bracelet_|rings_|eye_|iris_|lash_|brow_|nose$|upper_lip|lower_lip)/.test(r)).map(([,r])=>r.polygon);
 for(const role of ['hair_back','hair_front','hair_curl']){
  const art=actor.layers[role]?.art,guide=regions.get(role);if(!art||!guide)continue;
  const im=new Image();im.src=art;await im.decode();const c=canvas(180,180),ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(im,0,0,180,180);const p=ctx.getImageData(0,0,180,180).data,top=shapes.get(role).box[1],end=shapes.get(role).box[3];
  for(let y=0;y<180;y++)for(let x=0;x<180;x++){
   const u=(x+.5)/180,v=(y+.5)/180,i=(y*180+x)*4;
   if(p[i+3]<180||!inside(guide.polygon,u,v)||masks.some(g=>inside(g,u,v)))continue;
   const rgb=[p[i],p[i+1],p[i+2]].map(n=>n/255);
   const t=clamp((v-top)/Math.max(.01,end-top));
   if(t<.23)colors.root.push(rgb);
   (role==='hair_back'?colors.back:colors.front).push(rgb);
  }
 }
 const fallback=[.17,.095,.055],all=[...colors.front,...colors.back],root=swatch(colors.root.length?colors.root:all,.25,fallback);
 const front=swatch(colors.front.length?colors.front:all,.55,root),back=swatch(colors.back.length?colors.back:all,.40,root);
 const highlight=swatch(colors.front.length?colors.front:all,.85,front);
 return {root,front,back,highlight,samples:all.length};
}
// Procedural longitudinal micro-pigment and tangent-space micro-ridges. No
// raster from the source art is emitted: only robust, masked color swatches.
function fiberMaterial(name,root,tip,variant=0){
 const w=192,h=192,c=canvas(w,h),g=c.getContext('2d'),img=g.createImageData(w,h),nc=canvas(w,h),ng=nc.getContext('2d'),nm=ng.createImageData(w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/(w-1),v=y/(h-1),t=smooth(v/.54),phase=TAU*(u*19+.06*Math.sin(v*7+variant)),fine=TAU*(u*47+.08*Math.sin(v*11));
  const ridge=.075*Math.sin(phase)+.035*Math.sin(fine)+.07*Math.sin(TAU*(u*3+variant*.19))+.03*Math.sin(v*17+variant);
  const i=(y*w+x)*4;
  for(let k=0;k<3;k++)img.data[i+k]=Math.round(255*clamp(mix(root[k],tip[k],t)*(1+ridge)));
  img.data[i+3]=255;
  const xSlope=.105*Math.cos(phase)+.038*Math.cos(fine),ySlope=.025*Math.sin(v*13);
  const n=norm([-xSlope,-ySlope,1]);for(let k=0;k<3;k++)nm.data[i+k]=Math.round((n[k]*.5+.5)*255);nm.data[i+3]=255;
 }
 g.putImageData(img,0,0);ng.putImageData(nm,0,0);
 return {name,base:[1,1,1,1],metallic:0,roughness:.43+variant*.02,baseMap:c.toDataURL('image/png'),normalMap:nc.toDataURL('image/png'),surfaceType:'hair'};
}
function signedVolume(points,indices){let v=0;for(let i=0;i<indices.length;i+=3){const [a,b,c]=indices.slice(i,i+3).map(j=>points[j]);v+=dot(a,cross(b,c))/6;}return v;}
function finish(name,points,indices,uv,joints,weights){
 if(signedVolume(points,indices)<0)for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
 return {name,node:0,skin:0,points,indices,uv,normals:normalField(points,indices),joints,weights};
}
function section(shape,v){
 const [,, ,end]=shape.box,start=shape.box[1],d=Math.min(.004,(end-start)*.035);
 const a=[[-2,1],[-1,4],[0,6],[1,4],[2,1]].reduce((s,[k,w])=>{const q=shape.slice(clamp(v+k*d,start+1e-6,end-1e-6));return [s[0]+q[0]*w/16,s[1]+q[1]*w/16];},[0,0]);
 return {center:(a[0]+a[1])/2,width:Math.max(.002,a[1]-a[0])};
}
function proxy(shapes,aspect){
 const profiles=[['head'],['torso','hips'],['garment_bodice','garment_skirt']].filter(g=>shapes.has(g[0])).map(g=>chainProfile(g.filter(r=>shapes.has(r)),shapes,aspect));
 return (x,y)=>{
  const u=x/aspect+.5,v=.5-y;let front=-Infinity,back=Infinity;
  for(const p of profiles){
   if(v<=p.box[1]||v>=p.box[3])continue;
   const q=p.section(v),d=(u-q.center)/Math.max(.0001,q.rx);if(Math.abs(d)>=1)continue;
   const z=q.rz*Math.sqrt(1-d*d);
   front=Math.max(front,q.z+z);back=Math.min(back,q.z-z);
  }return {front,back};
 };
}
// A closed fitted scalp with a measured crown and an asymmetric front
// hairline. Its upper surface remains under the separate sculpted locks.
function crownSurface(head,rear,aspect){
 const [hl,ht,hr,hb]=head.box,box=rear?.box??head.box,top=Math.min(box[1],ht-.018),center=((hl+hr)*.5-.5)*aspect;
 const rx=Math.max((hr-hl)*aspect*.52,(box[2]-box[0])*aspect*.41),rz=Math.max(.035,(hr-hl)*aspect*.49),depth=(hb-top)*.57;
 function limit(theta){
  const front=Math.max(0,Math.cos(theta)),back=Math.max(0,-Math.cos(theta));
  return 1.00+.43*(1-front)+.34*back+.06*Math.sin(theta);
 }
 function at(theta,a,offset=0){
  const n=norm([Math.sin(a)*Math.sin(theta),Math.cos(a),Math.sin(a)*Math.cos(theta)]);
  const p=[center+rx*Math.sin(a)*Math.sin(theta),.5-top-depth*(1-Math.cos(a)),rz*Math.sin(a)*Math.cos(theta)-.004];
  return {p:add(p,n,offset),n};
 }
 function frontAt(x,v){
  const a=Math.acos(clamp(1-(v-top)/depth,-1,1)),r=Math.sin(a);
  if(r<.0001)return -Infinity;
  const u=(x-center)/(rx*r);if(Math.abs(u)>=1)return -Infinity;
  const theta=Math.asin(u);return a<=limit(theta)+.04?rz*r*Math.cos(theta)-.004:-Infinity;
 }
 return {top,center,rx,rz,depth,limit,at,frontAt};
}
function scalp(cap,j){
 const points=[],indices=[],uv=[],joints=[],weights=[],n=48,rows=10;
 function put(p,t){points.push(p.map(round));uv.push(t);joints.push([j,j,j,j]);weights.push([1,0,0,0]);return points.length-1;}
 const peak=put(cap.at(0,0,-.002).p,[.5,0]),rings=[];
 for(let r=1;r<=rows;r++){
  const ids=[];for(let k=0;k<n;k++){
   const theta=TAU*k/n-PI,a=cap.limit(theta)*r/rows;
   ids.push(put(cap.at(theta,a,-.003).p,[k/n,r/rows]));
  }rings.push(ids);
 }
 const base=put([cap.center,.5-(cap.top+cap.depth*.9),-.008],[.5,1]);
 for(let k=0;k<n;k++){
  const q=(k+1)%n;indices.push(peak,rings[0][k],rings[0][q]);
  for(let r=1;r<rows;r++)indices.push(rings[r-1][k],rings[r][k],rings[r][q],rings[r-1][k],rings[r][q],rings[r-1][q]);
  indices.push(base,rings.at(-1)[q],rings.at(-1)[k]);
 }
 return finish('hair_scalp',points,indices,uv,joints,weights);
}
// Low-pass the measured scanline envelope before sweeping. This suppresses
// guide polygon corners and abrupt proxy-depth transitions without moving
// the root or hem. All actual mesh rings sample the continuous centerline.
function smoothPath(samples){
 let a=samples;
 for(let pass=0;pass<4;pass++){
  a=a.map((s,i)=>{
   if(i===0||i===a.length-1)return s;
   const p=[-2,-1,0,1,2].map(k=>a[clamp(i+k,0,a.length-1)]),w=[1,4,6,4,1];
   return {...s,p:[0,1,2].map(k=>p.reduce((v,q,j)=>v+q.p[k]*w[j]/16,0)),rx:p.reduce((v,q,j)=>v+q.rx*w[j]/16,0),rz:p.reduce((v,q,j)=>v+q.rz*w[j]/16,0)};
  });
 }return a;
}
// A swept closed solid, with an elliptical cross-section and separate
// longitudinal fiber tubes. Each lock has one editable mesh and two
// articulated bend joints. Fiber UV.v follows the actual strand direction.
function swept(name,samples,root,mid,tip,side,fibers=2){
 const points=[],indices=[],uv=[],joints=[],weights=[],frames=samples.map((s,i)=>{
  const t=norm(sub(samples[Math.min(samples.length-1,i+1)].p,samples[Math.max(0,i-1)].p));
  const normal=norm(s.n??[0,0,side]),a=norm(cross(t,normal)),b=norm(cross(a,t));
  return {t,a,b};
 });
 function put(p,u,t){
  const i=points.length;points.push(p.map(round));uv.push([u,t]);
  const a=root===mid?0:smooth((t-.22)/.37),b=root===tip?0:smooth((t-.57)/.39);
  joints.push([root,mid,tip,root]);weights.push([1-a,a*(1-b),a*b,0]);return i;
 }
 function tube(path,radii,sides,step=1){
  const count=path.length-1,start=put(path[0],.5,0),rings=[];
  for(let i=1;i<count;i+=step){
   const {a,b}=frames[i],r=radii[i],t=i/count,ring=[];
   for(let k=0;k<=sides;k++){
    const angle=TAU*(k%sides)/sides,groove=sides>4?1+.045*Math.cos(angle*3):1;
    ring.push(put(add(add(path[i],a,r[0]*Math.cos(angle)*groove),b,r[1]*Math.sin(angle)*groove),k/sides,t));
   }rings.push(ring);
  }
  const end=put(path.at(-1),.5,1);
  for(let k=0;k<sides;k++){
   const q=k+1;indices.push(start,rings[0][k],rings[0][q]);
   for(let i=1;i<rings.length;i++)indices.push(rings[i-1][k],rings[i][k],rings[i][q],rings[i-1][k],rings[i][q],rings[i-1][q]);
   indices.push(end,rings.at(-1)[q],rings.at(-1)[k]);
  }
 }
 tube(samples.map(s=>s.p),samples.map(s=>[s.rx,s.rz]),8);
 // Fine surface fibers follow the same smoothed centerline; the coarser
 // mesh resolution is intentional for a CPU-friendly authoring groom.
 for(let f=0;f<fibers;f++){
  const phi=mix(.25*PI,.75*PI,(f+.5)/fibers);
  const path=samples.map((s,i)=>{const {a,b}=frames[i],angle=phi+.10*Math.sin(i*.28+f);return add(add(s.p,a,s.rx*Math.cos(angle)*.95),b,s.rz*Math.sin(angle)*1.00);});
  const radii=samples.map(s=>{const v=Math.max(.00013,Math.min(.0013,s.rx*.09,s.rz*.22));return [v,v*.78];});
  tube(path,radii,3,3);
 }
 return finish(name,points,indices,uv,joints,weights);
}
function quaternion(a,axis){return [0,1,2,3].map(i=>i===3?Math.cos(a/2):i===axis?Math.sin(a/2):0);}
function rotateZ(p,c,a){const x=p[0]-c[0],y=p[1]-c[1],co=Math.cos(a),si=Math.sin(a);return [c[0]+x*co-y*si,c[1]+x*si+y*co,p[2]];}
function rotateY(p,c,a){const x=p[0]-c[0],z=p[2]-c[2],co=Math.cos(a),si=Math.sin(a);return [c[0]+x*co+z*si,p[1],c[2]-x*si+z*co];}
function headAngle(t){const k=Math.min(3,Math.floor(t)),a=[0,.10,0,-.10,0];return mix(a[k],a[k+1],t-k);}
// Deterministic, fixed-step damped inertia; bake onto real joints so the
// viewport and native film skin evaluators execute the identical curves.
// A conservative centerline envelope reduces swing near head/body support.
// Roots are weighted to the semantic hair joint, never to the moving bends.
function secondary(lock,clearance,headPivot){
 const times=[],m=[],p=[],dt=1/120;let a=0,b=0,av=0,bv=0;
 const {samples,mid,tip,midP,tipP,side,index}=lock;
 let limited=0;
 for(let i=0;i<=480;i++){
  const t=i*dt,h=headAngle(t),velocity=i?(h-headAngle((i-1)*dt))/dt:0;
  av+=(-36*a-8*av-velocity*(15+index%4*.7))*dt;a=clamp(a+av*dt,-.13,.13);
  bv+=(-25*b-6*bv+(a-b)*19-velocity*8)*dt;b=clamp(b+bv*dt,-.18,.18);
  if(i%5)continue;
  let factor=1;
  // Restrict bend where centerline/radius would enter a rest-body envelope.
  // This is a sampled proxy guard, not an all-strand physical collision solve.
  function safe(f){
   for(let k=4;k<samples.length;k+=2){
    const s=samples[k],u=k/(samples.length-1);if(u<.34)continue;
    const w=smooth((u-.22)/.37),z=smooth((u-.57)/.39);
    const q=rotateY(rotateZ(rotateZ(s.p,tipP,b*f*z),midP,a*f*w),headPivot,h);
    const d=clearance(q[0],q[1]),limit=Math.min(s.rz*.52,.008);
    if(side>0&&Number.isFinite(d.front)&&q[2]<d.front+limit||side<0&&Number.isFinite(d.back)&&q[2]>d.back-limit)return false;
   }return true;
  }
  while(factor>.0625&&!safe(factor)){factor*=.5;limited++;}
  if(!safe(factor))factor=0;
  times.push(t);m.push(quaternion(a*factor,2));p.push(quaternion(b*factor,2));
 }
 return {channels:[{node:mid,path:'rotation',mode:'LINEAR',times,values:m},{node:tip,path:'rotation',mode:'LINEAR',times,values:p}],limited};
}
export async function buildWishHair(actor,shapes,regions,aspect,ids,addJoint,headPivot){
 const roles=['hair_back','hair_front','hair_curl'].filter(r=>shapes.has(r)&&ids.has(r)&&!actor.layers[r].controlOnly);
 if(!roles.length)return null;
 const head=shapes.get('head'),rear=shapes.get('hair_back'),clearance=proxy(shapes,aspect),tones=await palette(actor,regions,shapes);
 const [hl,ht,hr,hb]=head.box,center=(hl+hr)/2,headWidth=(hr-hl)*aspect;
 const blonde=tones.front.map((v,k)=>mix(v,tones.highlight[k],.38)),deep=tones.root.map((v,k)=>mix(v,blonde[k],.18)),rearTip=tones.back.map((v,k)=>mix(v,blonde[k],.74));
 const materials=[fiberMaterial('Root / scalp pigment',deep,deep,0),fiberMaterial('Warm lowlight fibers',tones.root,blonde.map(v=>v*.81),1),fiberMaterial('Measured midtone fibers',deep,blonde,2),fiberMaterial('Measured highlight fibers',deep,tones.highlight,3),fiberMaterial('Inferred rear hair pigment',deep,rearTip,1),fiberMaterial('Curl continuation fibers',blonde.map(v=>v*.72),blonde,2),fiberMaterial('Swept crown highlights',tones.root,blonde.map(v=>v*.65),1)];
 const parts=[],locks=[],channels=[],frontPaths=[],consumed=roles.slice();
 const scalpj=ids.get('head'),cap=crownSurface(head,rear??shapes.get(roles[0]),aspect);parts.push({part:scalp(cap,scalpj),material:materials[0]});
 // The crown is covered by overlapping curved locks radiating away from a
 // swept part rather than left as an exposed smooth helmet. Root pigment
 // and direction continue onto the long sections.
 const crownCount=10;
 for(let k=0;k<crownCount;k++){
  const thetaEnd=mix(-PI,PI,(k+.5)/crownCount),samples=[],steps=18;
  for(let j=0;j<=steps;j++){
   const t=j/steps,theta=thetaEnd+.48*(1-t)*Math.sin(thetaEnd-.45),alpha=mix(.065,cap.limit(thetaEnd)*1.02,t),taper=Math.max(.1,Math.min(1,smooth(t/.14),smooth((1-t)/.11)));
   const {p,n}=cap.at(theta,alpha,.0028),rx=Math.max(.0012,cap.rx*Math.sin(alpha)*TAU/crownCount*.56)*taper,rz=Math.max(.0008,.0037*taper);
   samples.push({p,n,rx,rz});
  }
  const name='hair_crown_'+String(k+1).padStart(2,'0'),part=swept(name,samples,scalpj,scalpj,scalpj,1,0);
  parts.push({part,material:materials[k<5?6:0]});
 }
 // A bounded groom fits the existing native triangle budget. Use the measured
 // region width/length to vary lock count, without requiring a fixed hairstyle.
 for(const role of roles){
  const s=shapes.get(role),isRear=role==='hair_back',curl=role==='hair_curl',side=isRear?-1:1;
  const [l,t,r,b]=s.box,span=b-t,count=isRear?10:curl?4:9,steps=isRear?28:curl?24:30;
  for(let k=0;k<count;k++){
   const frac=(k+.5)/count,phase=k*.91+(curl?1.6:0),samples=[];
   for(let j=0;j<=steps;j++){
    const u=j/steps,start=t+Math.min(span*.05,.008)*(k%4)/3,end=b-Math.min(span*.07,.016)*(k%5)/4;
    const v=mix(start,end,u),q=section(s,v),width=q.width*aspect;
    let x,z,rx,rz,n=[0,0,side];
    const taper=Math.max(.12,Math.min(1,smooth(u/.09),smooth((1-u)/.17)));
    if(isRear){
     const theta=mix(PI*.53,PI*1.47,frac)+.075*Math.sin(u*TAU*1.28+phase)*smooth(u/.18);
     const radial=width*.46,rootScale=mix(.38,1,smooth(u/.26));
     x=(q.center-.5)*aspect+radial*Math.sin(theta)*rootScale;
     const hDepth=v<hb?Math.max(.025,head.radius(center,clamp(v,ht+1e-5,hb-1e-5))):.035;
     z=-(hDepth+.021)*Math.abs(Math.cos(theta))-.016-.039*smooth((v-hb)/.15);
     rx=Math.max(.0014,radial*PI/count*.83)*taper;rz=rx*.72;
     n=norm([Math.sin(theta)*.73,0,Math.cos(theta)]);
    }else{
     const wave=.135*Math.sin(u*TAU*(curl?1.30:1.55)+phase*.34)*smooth(u/.12)*Math.sin(PI*frac);
     const f=clamp(frac+wave,.035,.965);
     x=(q.center-.5)*aspect+(f-.5)*width;
     // Preserve the observed front sweep while progressively opening 3D
     // depth. A second curl layer attaches over the longer main locks.
     rx=Math.max(.0016,width/count*(curl?.38:.85))*taper;rz=Math.max(.0012,rx*(curl?.68:.72));
     z=.023+.032*smooth((v-ht)/.13)+.018*Math.sin(u*TAU*(curl?1.1:1.4)+phase*.35)*smooth(u/.12)+.004*Math.sin(phase);
     if(curl)z+=mix(-.014,.006,smooth(u/.42));
     else z=Math.max(z,cap.frontAt(x,v)+rz+.0028);
     if(v<ht)z=Math.max(z,headWidth*.37*smooth((v-t)/Math.max(.012,ht-t)));
    }
    const d=clearance(x,.5-v);
    if(side>0&&Number.isFinite(d.front))z=Math.max(z,d.front+rz+.005+(curl?mix(0,.006,smooth(u/.45)):0));
    if(side<0&&Number.isFinite(d.back))z=Math.min(z,d.back-rz-.005);
    if(curl&&frontPaths.length){
     const parent=frontPaths[Math.min(frontPaths.length-1,Math.floor(frac*frontPaths.length))];
     const nearest=parent.reduce((a,b)=>Math.abs(b.p[1]-(.5-v))<Math.abs(a.p[1]-(.5-v))?b:a);
     const blend=smooth(u/.42);
     // Grow overlay curl from *inside* the measured main lock instead of
     // placing a visible new dark root at mid-length.
     x=mix(nearest.p[0],x,blend);z=mix(nearest.p[2]-nearest.rz*.40,z,blend);
    }
    samples.push({p:[x,.5-v,z],rx,rz,n});
   }
   const smoothed=smoothPath(samples);if(role==='hair_front')frontPaths.push(smoothed);
   const serial=k+1,name=k===0?role:role+'_lock_'+String(serial).padStart(2,'0'),root=ids.get(role),midP=smoothed[Math.round(steps*.36)].p,tipP=smoothed[Math.round(steps*.72)].p;
   const mid=addJoint(name+'_bend',root,midP),tip=addJoint(name+'_tip',mid,tipP);
   const material=isRear?(k%5===0?materials[2]:materials[4]):curl?materials[5]:materials[1+(k%5===0?0:k%3===0?2:1)];
   const fibers=isRear?1:2,part=swept(name,smoothed,root,mid,tip,side,fibers);
   parts.push({part,material});const lock={name,role,root,mid,tip,midP,tipP,side,index:k,samples:smoothed,fibers};
   const motion=secondary(lock,clearance,headPivot);channels.push(...motion.channels);
   locks.push({part:name,role,rootJoint:root,bendJoint:mid,tipJoint:tip,centerline:smoothed.map(s=>s.p.map(round)),fiberCount:fibers,limitedSamples:motion.limited});
  }
 }
 return {parts,consumed,channels,metadata:{schema:'wish-hair-groom/1',status:'technical study',scalp:'fitted inferred mesh',crownLocks:crownCount,strandType:'closed tapered mesh locks with separate longitudinal fiber tubes',palettes:tones,locks,fiberCount:locks.reduce((n,l)=>n+l.fiberCount,0),motion:'fixed-step damped inertia with conservative sampled centerline guard; baked joint curves',hidden:'inferred rear hair and scalp depth',artistic:'pending'}};
}
