// Semantic groom: local measured silhouette + inferred three-dimensional
// scalp, layered tapered lock meshes and actual longitudinal fiber tubes.
// This is a mesh groom for the native 60k-triangle film binding, not a
// strand-per-human-hair simulation. The rear is explicitly inferred.
import {chainProfile,normalField} from './wish-surface.mjs';
import {hairIntrusion} from './hair-dynamics.mjs';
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
// Local structure tensor measures the direction of painted/photographic
// fibers; it supplies a soft guide, not a texture projection. The authored
// S-wave term retains continuous locks through ambiguous/occluded samples.
async function flowField(actor,role,guide){
 const art=actor.layers[role]?.art;if(!art||!guide)return ()=>0;
 const im=new Image();im.src=art;await im.decode();
 const w=280,h=420,c=canvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(im,0,0,w,h);const data=ctx.getImageData(0,0,w,h).data;
 const gray=new Float32Array(w*h),mask=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,j=i*4;gray[i]=.2126*data[j]+.7152*data[j+1]+.0722*data[j+2];mask[i]=data[j+3]>220&&inside(guide.polygon,x/w,y/h)?1:0;}
 return (u,v)=>{
  const x=Math.round(u*w),y=Math.round(v*h);let xx=0,xy=0,yy=0;
  for(let dy=-6;dy<=6;dy+=2)for(let dx=-6;dx<=6;dx+=2){
   const X=x+dx,Y=y+dy,i=Y*w+X;if(X<2||X>=w-2||Y<2||Y>=h-2||![i,i-1,i+1,i-w,i+w].every(k=>mask[k]))continue;
   const a=(gray[i+1]-gray[i-1])*w,b=(gray[i+w]-gray[i-w])*h,weight=Math.exp(-(dx*dx+dy*dy)/45);
   xx+=a*a*weight;xy+=a*b*weight;yy+=b*b*weight;
  }
  const strength=Math.hypot(xx-yy,2*xy)/(xx+yy+1);
  const a=.5*Math.atan2(2*xy,xx-yy);return clamp(-Math.tan(a),-2,2)*strength;
 };
}
// Procedural longitudinal micro-pigment and tangent-space micro-ridges. No
// raster from the source art is emitted: only robust, masked color swatches.
function fiberMaterial(name,root,tip,variant=0,stops=null){
 const w=256,h=192,c=canvas(w,h),g=c.getContext('2d'),img=g.createImageData(w,h),nc=canvas(w,h),ng=nc.getContext('2d'),nm=ng.createImageData(w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/(w-1),v=y/(h-1),t=smooth((v-.09)/.45),phase=TAU*(u*29+.06*Math.sin(v*7+variant)),fine=TAU*(u*73+.08*Math.sin(v*11));
  // Pigment varies across individual fibers and broader lock ridges; it
  // remains longitudinal, independent of the light/camera orientation.
  const ridge=.075*Math.sin(phase)+.037*Math.sin(fine)+.13*Math.sin(TAU*(u*3+variant*.19))+.065*Math.sin(TAU*(u*11+variant*.13))+.025*Math.sin(TAU*(u*47+.013*Math.sin(v*17)));
  const i=(y*w+x)*4;
  const at=v*(stops?.length-1||1),segment=stops?Math.min(stops.length-2,Math.floor(at)):0;
  const pigment=stops?stops[segment].map((n,k)=>mix(n,stops[segment+1][k],smooth(at-segment))):null;
  for(let k=0;k<3;k++)img.data[i+k]=Math.round(255*clamp((pigment?.[k]??mix(root[k],tip[k],t))*(1+ridge*(stops?1.32:1))));
  img.data[i+3]=255;
  const xSlope=.065*Math.cos(phase)+.025*Math.cos(fine),ySlope=.025*Math.sin(v*13);
  const n=norm([-xSlope,-ySlope,1]);for(let k=0;k<3;k++)nm.data[i+k]=Math.round((n[k]*.5+.5)*255);nm.data[i+3]=255;
 }
 g.putImageData(img,0,0);ng.putImageData(nm,0,0);
 return {name,base:[1,1,1,1],metallic:0,roughness:.32+variant*.023,baseMap:c.toDataURL('image/png'),normalMap:nc.toDataURL('image/png'),surfaceType:'hair'};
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
// Collect actual visible alpha extents rather than assuming the entire
// measured polygon is occupied. Use a small vertical median/average window
// to reject isolated antialiasing pixels while retaining the S-curl outline.
// Missing/occluded rows fall back to the semantic shape, not invented pixels.
async function measuredFrontEnvelope(actor,roles){
 const w=384,h=576,mask=new Uint8Array(w*h);
 for(const role of roles){
  const art=actor.layers[role]?.art;if(!art)continue;
  const im=new Image();im.src=art;await im.decode();
  const c=canvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,w,h);
  const a=ctx.getImageData(0,0,w,h).data;
  for(let i=0;i<mask.length;i++)if(a[i*4+3]>140)mask[i]=1;
 }
 const rows=Array.from({length:h},(_,y)=>{
  const xs=[];for(let x=0;x<w;x++)if(mask[y*w+x])xs.push(x);
  if(xs.length<2)return null;
  const trim=Math.floor(xs.length*.018),lo=(xs[trim]+.25)/w,hi=(xs[xs.length-1-trim]+.75)/w;
  return {lo,hi};
 });
 const measured=rows.flatMap((q,i)=>q?[i]:[]);
 if(!measured.length)return null;
 const top=measured[0]/h,bottom=(measured.at(-1)+1)/h;
 const masses=Array.from({length:h},(_,y)=>mask.subarray(y*w,(y+1)*w).reduce((n,v)=>n+v,0)),mass=masses.reduce((a,b)=>a+b,0);
 return {top,bottom,quantile(q){let n=0;for(let y=0;y<h;y++){n+=masses[y];if(n>=q*mass)return (y+.5)/h;}return bottom;},at(v,fallback){
  const y=clamp(Math.round(v*h-.5),0,h-1),values=[];
  for(let d=-3;d<=3;d++){const q=rows[clamp(y+d,0,h-1)];if(q)values.push([q,4-Math.abs(d)]);}
  if(!values.length)return fallback;
  const total=values.reduce((a,[,n])=>a+n,0),lo=values.reduce((a,[q,n])=>a+q.lo*n,0)/total,hi=values.reduce((a,[q,n])=>a+q.hi*n,0)/total;
  return {center:(lo+hi)/2,width:Math.max(.002,hi-lo)};
 }};
}
// Source appearance is used only to measure ridge positions and color
// statistics. No reference pixels are projected onto the three-dimensional
// hair. We retain confidence and fall back to the semantic curve on holes.
async function measuredRidges(actor,roles){
 const w=384,h=576,c=canvas(w,h),g=c.getContext('2d',{willReadFrequently:true});
 for(const role of roles){const art=actor.layers[role]?.art;if(!art)continue;const im=new Image();im.src=art;await im.decode();g.drawImage(im,0,0,w,h);}
 const data=g.getImageData(0,0,w,h).data;
 function sample(u,v,rx=.012,ry=.009){
  const x=Math.round(u*w),y=Math.round(v*h),colors=[];
  for(let dy=-Math.ceil(ry*h);dy<=Math.ceil(ry*h);dy+=2)for(let dx=-Math.ceil(rx*w);dx<=Math.ceil(rx*w);dx+=2){
   const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;
   const i=(Y*w+X)*4;if(data[i+3]<180)continue;
   colors.push([data[i]/255,data[i+1]/255,data[i+2]/255]);
  }
  return colors;
 }
 function ridge(u,v,width){
  // Search a small neighborhood, not a jump to the brightest global
  // pixel; the taper and the contour stay authoritative.
  let total=0,sum=0,n=0;
  for(let j=-4;j<=4;j++){
   const d=j/4*width*.14,a=sample(u+d,v,.004,.009);if(a.length<3)continue;
   const c=swatch(a,.6,[0,0,0]),lum=dot(c,[.2126,.7152,.0722]);
   const weight=Math.exp(-2*(j/4)**2)*(Math.max(0,lum-.16)**3+.003);
   total+=weight;sum+=d*weight;n++;
  }
  return n>=3?sum/Math.max(total,1e-9):0;
 }
 return {sample,ridge};
}
// Recover the visible forehead boundary from the semantic skin alpha.
// Use several neighboring columns and reject unsupported temple rays.
// This is a frontal fit; scalp thickness and rear curvature are inferred.
async function fitHairline(actor,cap,head,aspect){
 const art=actor.layers.head?.art;if(!art)return [];
 const im=new Image();im.src=art;await im.decode();
 const w=384,h=576,c=canvas(w,h),g=c.getContext('2d',{willReadFrequently:true});
 g.drawImage(im,0,0,w,h);const data=g.getImageData(0,0,w,h).data;
 const [hl,ht,hr,hb]=head.box,rows=Array(w).fill(null);
 for(let x=0;x<w;x++){
  const candidates=[];
  for(let dx=-2;dx<=2;dx++){
   const X=x+dx;if(X<0||X>=w)continue;
   for(let y=Math.max(0,Math.floor(ht*h)-2);y<Math.min(h-4,(ht+(hb-ht)*.60)*h);y++){
    if([0,1,2,3].every(k=>data[((y+k)*w+X)*4+3]>180)){candidates.push(y/h);break;}
   }
  }
  if(candidates.length>=3)rows[x]=candidates.sort((a,b)=>a-b)[Math.floor(candidates.length/2)];
 }
 const base=cap.limit,fit=[];
 for(let i=0;i<=16;i++){
  const theta=mix(-1.28,1.28,i/16);let best=null;
  for(let j=0;j<=80;j++){
   const a=base(theta)-.30+j*.60/80,p=cap.at(theta,a).p,
    u=p[0]/aspect+.5,v=.5-p[1],x=clamp(Math.round(u*w),0,w-1),target=rows[x];
   if(u<hl||u>hr||target===null)continue;
   const error=Math.abs(v-target)+Math.abs(a-base(theta))*.004;
   if(!best||error<best.error)best={a,error,target,u,v};
  }
  const confidence=best&&best.error<.012?1:0;
  fit.push({theta,base:base(theta),limit:confidence?best.a:base(theta),target:confidence?best.target:null,confidence});
 }
 const deltas=fit.map((r,i)=>{let total=0,value=0;for(let d=-1;d<=1;d++){const q=fit[clamp(i+d,0,fit.length-1)],weight=(d===0?2:1)*q.confidence;total+=weight;value+=(q.limit-q.base)*weight;}return total?value/total:0;});
 cap.limit=theta=>{
  if(Math.abs(theta)>1.28)return base(theta);
  const x=(theta+1.28)/2.56*16,i=Math.min(15,Math.floor(x)),f=x-i;
  return base(theta)+mix(deltas[i],deltas[i+1],f)*smooth((1.28-Math.abs(theta))/.17)*.92;
 };
 return fit.map(r=>({theta:round(r.theta),target:r.target===null?null:round(r.target),confidence:r.confidence,base:round(r.base),limit:round(cap.limit(r.theta))}));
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
function crownSurface(head,rear,aspect,fit=1){
 const [hl,ht,hr,hb]=head.box,box=rear?.box??head.box,top=Math.min(box[1]+(hb-ht)*.036,ht-.018),center=((hl+hr)*.5-.5)*aspect;
 const rx=Math.max((hr-hl)*aspect*.49,(box[2]-box[0])*aspect*.35)*fit,rz=Math.max(.035,(hr-hl)*aspect*.46)*Math.sqrt(fit),depth=(hb-top)*.54;
 function limit(theta){
  const front=Math.max(0,Math.cos(theta)),back=Math.max(0,-Math.cos(theta));
  return .91+.50*(1-front)+.34*back+.12*Math.sin(theta)+.055*Math.sin(theta*5);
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
  const theta=Math.asin(u);return a<=this.limit(theta)+.04?rz*r*Math.cos(theta)-.004:-Infinity;
 }
 function direction(theta,a){return [Math.sin(a)*Math.sin(theta),Math.cos(a),Math.sin(a)*Math.cos(theta)];}
 function fromDirection(d,offset){d=norm(d);return at(Math.atan2(d[0],d[2]),Math.acos(clamp(d[1],-1,1)),offset);}
 return {top,center,rx,rz,depth,limit,at,frontAt,direction,fromDirection};
}
function scalp(cap,j){
 const points=[],indices=[],uv=[],joints=[],weights=[],n=32,rows=8;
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
// Exact closest point on the actual triangulated outer scalp. The anchor
// is not a guessed world coordinate or a nearest-vertex approximation.
function rootOnScalp(part,p){
 let best=null,distance=Infinity;
 const base=part.points.length-1;
 function project(a,b,c){
  const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);
  if(d1<=0&&d2<=0)return a;
  const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);
  if(d3>=0&&d4<=d3)return b;
  const vc=d1*d4-d3*d2;
  if(vc<=0&&d1>=0&&d3<=0)return add(a,ab,d1/(d1-d3));
  const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);
  if(d6>=0&&d5<=d6)return c;
  const vb=d5*d2-d1*d6;
  if(vb<=0&&d2>=0&&d6<=0)return add(a,ac,d2/(d2-d6));
  const va=d3*d6-d5*d4;
  if(va<=0&&d4-d3>=0&&d5-d6>=0)return add(b,sub(c,b),(d4-d3)/(d4-d3+d5-d6));
  const denom=va+vb+vc;
  if(Math.abs(denom)<1e-15)return a;
  return add(add(a,ab,vb/denom),ac,vc/denom);
 }
 for(let i=0;i<part.indices.length;i+=3){
  const face=part.indices.slice(i,i+3);if(face.includes(base))continue;
  const q=project(...face.map(j=>part.points[j])),d=dot(sub(q,p),sub(q,p));
  if(d<distance){distance=d;best={p:q,triangle:face};}
 }
 if(!best)throw Error('No outer scalp anchor.');
 return best;
}
// Low-pass the measured scanline envelope before sweeping. This suppresses
// guide polygon corners and abrupt proxy-depth transitions without moving
// the root or hem. All actual mesh rings sample the continuous centerline.
function smoothPath(samples){
 let a=samples;
 for(let pass=0;pass<1;pass++){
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
function swept(name,samples,root,mid,tip,side,fibers=2,coreSides=8,pinJoint=root){
 const points=[],indices=[],uv=[],joints=[],weights=[],frames=samples.map((s,i)=>{
  const t=norm(sub(samples[Math.min(samples.length-1,i+1)].p,samples[Math.max(0,i-1)].p));
  const normal=norm(s.n??[0,0,side]),a=norm(cross(t,normal)),b=norm(cross(a,t));
  return {t,a,b};
 });
 function put(p,u,t){
  const i=points.length;points.push(p.map(round));uv.push([u,t]);
  const a=root===mid?0:smooth((t-.22)/.37),b=root===tip?0:smooth((t-.57)/.39);
  const pin=pinJoint===root?0:(1-a)*(1-smooth((t-.035)/.105));
  joints.push([root,mid,tip,pinJoint]);weights.push([1-a-pin,a*(1-b),a*b,pin]);return i;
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
 tube(samples.map(s=>s.p),samples.map(s=>[s.rx,s.rz]),coreSides);
 // Fine surface fibers follow the same smoothed centerline; the coarser
 // mesh resolution is intentional for a CPU-friendly authoring groom.
 for(let f=0;f<fibers;f++){
  const phi=mix(.12*PI,.88*PI,(f+.5)/fibers);
  const path=samples.map((s,i)=>{const {a,b}=frames[i],angle=phi+.10*Math.sin(i*.28+f);return add(add(s.p,a,s.rx*Math.cos(angle)*.95),b,s.rz*Math.sin(angle)*1.035);});
  const radii=samples.map(s=>{const v=Math.max(.00009,Math.min(.00065,s.rx*.055,s.rz*.16));return [v,v*.78];});
  tube(path,radii,3,5);
 }
 return finish(name,points,indices,uv,joints,weights);
}
export async function buildWishHair(actor,shapes,regions,aspect,ids,addJoint,headPivot,profile='sculpted'){
 if(!['curl-ridge','layered','sculpted','contour'].includes(profile))throw Error('Unknown groom geometry profile.');
 const ridgeProfile=profile==='curl-ridge',layered=ridgeProfile||profile==='layered',sculpted=profile!=='contour';
 const roles=['hair_back','hair_front','hair_curl'].filter(r=>shapes.has(r)&&ids.has(r)&&!actor.layers[r].controlOnly);
 if(!roles.length)return null;
 const head=shapes.get('head'),rear=shapes.get('hair_back'),clearance=proxy(shapes,aspect),tones=await palette(actor,regions,shapes),reviewed=actor.modelGuide?.sculpt?.schema==='glamour-sculpt/1';
 // An independent photo recipe supplies explicit root/tip pigment. Do not
 // estimate dark roots from a subsequently recolored (gold) lock plate.
 if(reviewed){
  const pal=actor.modelGuide.glamRecipe.palette,hex=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255),root=hex(pal.hairDark),light=hex(pal.hairLight);
  tones.root=root;tones.front=tones.front.map((v,i)=>mix(v,light[i],.62));tones.highlight=tones.highlight.map((v,i)=>mix(v,Math.min(1,light[i]*1.16),.50));
 }
 const [hl,ht,hr,hb]=head.box,center=(hl+hr)/2,headWidth=(hr-hl)*aspect;
 const blonde=tones.front.map((v,k)=>mix(v,tones.highlight[k],.56)),deep=tones.root.map((v,k)=>mix(v,blonde[k],reviewed?.06:.18)),rearTip=tones.back.map((v,k)=>mix(v,blonde[k],.55));
 const materials=[fiberMaterial('Root / scalp pigment',deep,deep,0),fiberMaterial('Warm lowlight fibers',tones.root,blonde.map(v=>v*.81),1),fiberMaterial('Measured midtone fibers',deep,blonde,2),fiberMaterial('Measured highlight fibers',deep,tones.highlight,3),fiberMaterial('Inferred rear hair pigment',deep,rearTip,1),fiberMaterial('Curl continuation fibers',deep,blonde.map(v=>v*.93),2),fiberMaterial('Swept crown highlights',deep,blonde.map(v=>v*.89),1)];
 const parts=[],locks=[],dynamics=[],consumed=roles.slice();
 const profileGroups=[['head'],['torso','hips'],['garment_bodice','garment_skirt'],
  ['upper_arm_R'],['forearm_R'],['upper_arm_L'],['forearm_L']].filter(g=>shapes.has(g[0])&&ids.has(g[0]));
 const profileJoints=profileGroups.map(g=>ids.get(g[0]));
 const profiles=profileGroups.map(g=>{
  const p=chainProfile(g.filter(r=>shapes.has(r)),shapes,aspect);
  return Array.from({length:33},(_,i)=>{const v=mix(p.box[1]+.00001,p.box[3]-.00001,i/32),q=p.section(v);return [.5-v,(q.center-.5)*aspect,Math.max(.0001,q.rx*aspect),q.z,Math.max(.0001,q.rz)].map(round);});
 });
 const scalpj=ids.get('head'),cap=crownSurface(head,rear??shapes.get(roles[0]),aspect,layered?.95:1);
 // The crown is covered by overlapping curved locks radiating away from a
 // swept part rather than left as an exposed smooth helmet. Root pigment
 // and direction continue onto the long sections.
 const frontShape=shapes.get('hair_front')??shapes.get(roles[0]),sweep=section(frontShape,frontShape.box[1]+(frontShape.box[3]-frontShape.box[1])*.50).center<center?1:-1;
 const flow=await flowField(actor,'hair_front',regions.get('hair_front')),lowerFlow=layered?await flowField(actor,'hair_curl',regions.get('hair_curl')):null;
 const visibleEnvelope=await measuredFrontEnvelope(actor,roles.filter(r=>r!=='hair_back'));
 const nearPart=section(frontShape,frontShape.box[1]+(frontShape.box[3]-frontShape.box[1])*.095),
  measuredPart=(nearPart.center+sweep*nearPart.width*.18-.5)*aspect;
 const partTheta=sweep*clamp(Math.abs(Math.asin(clamp((measuredPart-cap.center)/cap.rx,-.8,.8))),.29,.62),partLine=[];
 const upperEnvelope=layered?await measuredFrontEnvelope(actor,['hair_front']):null,
  lowerEnvelope=layered?await measuredFrontEnvelope(actor,['hair_curl']):null;
 const hairline=ridgeProfile||reviewed?await fitHairline(actor,cap,head,aspect):[],ridgeField=ridgeProfile?await measuredRidges(actor,roles.filter(r=>r!=='hair_back')):null;
 const scalpPart=scalp(cap,scalpj);
 if(layered){
  // Orient root pigment across the measured side part, not concentric
  // rings across the forehead. The cap remains a closed rigid surface.
  scalpPart.uv=scalpPart.points.map(p=>{
   const x=(p[0]-cap.center)/cap.rx,y=(p[1]-(.5-cap.top-cap.depth))/cap.depth,z=(p[2]+.004)/cap.rz;
   const angle=Math.atan2(x,z),a=Math.acos(clamp(y,-1,1)),fromPart=Math.abs(Math.sin(angle-partTheta))*Math.sin(a);
   return [clamp(.5+y*.46+.12*Math.sin(angle-partTheta)),clamp(fromPart*1.25)];
  });
  const rootTip=deep.map((v,k)=>mix(v,blonde[k],.36));
  materials.push(fiberMaterial('Combed root bed',ridgeProfile?tones.root:deep,ridgeProfile?tones.root.map((n,k)=>mix(n,tones.back[k],.3)):rootTip,1));
 }
 parts.push({part:scalpPart,material:layered?materials.at(-1):materials[0]});
 const rootBed=materials.at(-1),crownPigment=ridgeProfile?[
  fiberMaterial('Part-side dark root sweep',tones.root,tones.back,1,[tones.root,tones.root,tones.back,tones.back]),
  fiberMaterial('Swept root-to-gold transition',tones.root,blonde,2,[tones.root,tones.root,deep,tones.front.map((v,k)=>mix(v,tones.root[k],.38))])
 ]:null;
 // Parallel roots begin along the observed off-centre part. Curve across
 // the cap toward the temples, instead of radiating from a single pole.
 const crownCount=10;
 for(let k=0;k<crownCount;k++){
  const side=k<6?-sweep:sweep,rank=k<6?k:k-6,total=k<6?6:4,
   q=(rank+.5)/total,thetaEnd=side*mix(.24,PI*.98,q),
   root=cap.direction(partTheta,mix(.82,.025,q)),end=cap.direction(thetaEnd,cap.limit(thetaEnd)*1.10),samples=[],steps=15;
  for(let j=0;j<=steps;j++){
   const t=j/steps,dir=norm(root.map((v,i)=>mix(v,end[i],t))),bend=Math.sin(PI*t)*(layered?.06:.13);
   dir[0]+=side*bend;dir[1]+=(sculpted?.095:.06)*Math.sin(PI*t);
   const {p,n}=cap.fromDirection(dir,ridgeProfile?.0007+.0014*Math.sin(PI*t)+.0002*(rank%3):layered?.0014+.0028*Math.sin(PI*t)+.0003*(rank%3):sculpted?.0014+.004*Math.sin(PI*t)+.00065*(rank%3):.0022+.002*Math.sin(PI*t)+.0008*(rank%3)),taper=layered?Math.max(.20,Math.min(1,Math.sqrt(smooth(t/.045)),Math.sqrt(smooth((1-t)/.065)))):sculpted?Math.max(.18,Math.min(1,Math.sqrt(smooth(t/.08)),Math.sqrt(smooth((1-t)/.11)))):Math.max(.11,Math.min(1,smooth(t/.09),smooth((1-t)/.12)));
   const rx=(layered?.015+.012*Math.sin(PI*t)+.003*q:sculpted?.015+.015*Math.sin(PI*t)+.005*q:.012+.014*Math.sin(PI*t)+.005*q)*taper,rz=(ridgeProfile?.0014+.0007*Math.sin(PI*t):layered?.002+.0012*Math.sin(PI*t):sculpted?.002+.0023*Math.sin(PI*t):.0021+.0016*Math.sin(PI*t))*taper;
   samples.push({p,n,rx,rz});
  }
  if(k<6)partLine.push(samples[0].p.map(round));
  const name='hair_crown_'+String(k+1).padStart(2,'0'),part=swept(name,samples,scalpj,scalpj,scalpj,1,2,10);
  parts.push({part,material:ridgeProfile?crownPigment[k<6?1:0]:materials[layered?(k<6?6:1):k<6?6:k%2?1:6]});
 }
 // Short temple sweep bridges the measured side part to the opposite
 // temple, following the scalp rather than projecting over the eye.
 for(let k=0;k<2;k++){
  const samples=[],thetaEnd=sweep*mix(1.13,1.53,k),start=cap.direction(partTheta,mix(.68,.87,k)),end=cap.direction(sweep*mix(1.06,1.48,k),cap.limit(sweep*mix(1.06,1.48,k))*1.05);
  for(let j=0;j<=12;j++){
   const t=j/12,theta=mix(partTheta,thetaEnd,t),a=cap.limit(theta)-mix(.17,.035,k)-.058*Math.sin(PI*t);
   const dir=norm(start.map((v,i)=>mix(v,end[i],t)));dir[1]+=.04*Math.sin(PI*t);
   const {p,n}=sculpted?cap.at(theta,a,.0019+k*.001+.001*Math.sin(PI*t)):cap.fromDirection(dir,.0032+k*.001);
   const fade=sculpted?Math.max(.18,Math.min(1,Math.sqrt(smooth(t/.1)),Math.sqrt(smooth((1-t)/.11)))):Math.max(.12,Math.min(1,smooth(t/.15),smooth((1-t)/.14)));
   samples.push({p,n,rx:(sculpted?.010+.006*Math.sin(PI*t):.009+.007*Math.sin(PI*t))*fade,rz:(sculpted?.0023:.0036)*fade});
  }
  parts.push({part:swept('hair_temple_sweep_'+k,samples,scalpj,scalpj,scalpj,1,1),material:layered?rootBed:materials[k===0?6:1]});
 }
 // Individually tapered short growth along the irregular frontal hairline.
 // They are separate, editable closed geometry, rigidly pinned to the scalp.
 const edge=[];
 for(let k=0;k<12;k++){
  const theta=mix(-1.17,1.17,(k+.5)/12),samples=[];
  for(let j=0;j<=6;j++){
   const t=j/6,a=cap.limit(theta)+(ridgeProfile?.065*t-.054:sculpted?.09*t-.065:.075*t-.06),info=cap.at(theta+sweep*(sculpted?.17:.10)*t*t,a,sculpted?.0014+.00085*Math.sin(PI*t):.0019+.001*Math.sin(PI*t));
   samples.push({...info,rx:.0011*(1-.86*t),rz:.00048*(1-.8*t)});
  }
  const name='hair_edge_'+String(k+1).padStart(2,'0');parts.push({part:swept(name,samples,scalpj,scalpj,scalpj,1,0,4),material:materials[0]});edge.push(name);
 }
 // A bounded groom fits the existing native triangle budget. Use the measured
 // region width/length to vary lock count, without requiring a fixed hairstyle.
 for(const role of roles){
  const s=shapes.get(role),isRear=role==='hair_back',curl=role==='hair_curl',side=isRear?-1:1;
  // All front lanes grow from the same swept root envelope. The curl role
  // changes the measured lower silhouette, never introduces a second root.
  const main=roles.includes('hair_front')?shapes.get('hair_front'):s,overlay=roles.includes('hair_front')&&roles.includes('hair_curl')?shapes.get('hair_curl'):null;
  const [l,t,r,b]=isRear?s.box:[main.box[0],visibleEnvelope?.top??main.box[1],main.box[2],visibleEnvelope?.bottom??Math.max(main.box[3],overlay?.box[3]??main.box[3])],span=b-t,count=isRear?9:curl?4:10,steps=isRear?24:curl?25:31;
  const frontLaneCount=roles.includes('hair_front')&&roles.includes('hair_curl')?14:count;
  // Interleave the four curl-control lanes through the ten original lanes.
  const curlLanes=[2,5,8,11],mainLanes=Array.from({length:14},(_,i)=>i).filter(i=>!curlLanes.includes(i));
  const lengths=Array.from({length:frontLaneCount},(_,i)=>{
   const fallback=b-Math.min(span*(ridgeProfile?.012:.023),ridgeProfile?.004:.009)*((i*3)%11)/10;
   if(!layered||isRear||!upperEnvelope||!lowerEnvelope||frontLaneCount!==14)return fallback;
   if([1,4,7,10].includes(i))return clamp(upperEnvelope.quantile([.88,.92,.94,.96][[1,4,7,10].indexOf(i)]),t+span*.30,b-span*.15);
   if([2,5].includes(i))return clamp(lowerEnvelope.quantile(i===2?.70:.82),t+span*.52,b-span*.065);
   return fallback;
  });
  const scan=v=>{
   if(isRear)return section(s,v);
   const core=section(main,clamp(v,main.box[1]+.00001,main.box[3]-.00001));
   if(!overlay||v<=overlay.box[1]||v>=overlay.box[3])return core;
   const q=section(overlay,v),blend=smooth((v-overlay.box[1])/.055)*smooth((overlay.box[3]-v)/.035);
   const lo=Math.min(core.center-core.width/2,q.center-q.width/2),hi=Math.max(core.center+core.width/2,q.center+q.width/2);
   return {center:mix(core.center,(lo+hi)/2,blend),width:mix(core.width,hi-lo,blend)};
  };
  const envelopeAt=v=>{
   const d=Math.min(.004,span*.014),w=[1,4,6,4,1],q=[-2,-1,0,1,2].map(i=>scan(clamp(v+i*d,t+.00001,b-.00001)));
   const fallback={center:q.reduce((a,p,i)=>a+p.center*w[i]/16,0),width:q.reduce((a,p,i)=>a+p.width*w[i]/16,0)};
   return visibleEnvelope?.at(v,fallback)??fallback;
  };
  for(let k=0;k<count;k++){
   const lane=isRear||frontLaneCount===count?k:(curl?curlLanes[k]:mainLanes[k]),frac=(lane+.5)/(isRear?count:frontLaneCount),phase=lane*(isRear?.36:.075),samples=[];let drift=0;
   for(let j=0;j<=steps;j++){
    const u=j/steps,start=t+Math.min(span*.025,.005)*(lane%4)/3,end=layered&&!isRear?lengths[lane]:b-Math.min(span*(isRear?.12:.023),isRear?.039:.009)*((lane*3)%11)/10;
    // The lower swept lock ends coil back into the silhouette instead of
    // terminating in a row of straight pointed ribbons.
    const curlEnd=sculpted&&!isRear&&(layered?([1,4,7,10,2,5,8,11].includes(lane)):lane%3!==0),hook=curlEnd?smooth((u-.87)/.13):0,
      travel=curlEnd?(layered?(u<=.82?u/.82*.91:.91+.09*Math.sin(PI/2*clamp((u-.82)/.09))):mix(u,Math.min(1,u/.91),smooth((u-.7)/.17))):u;
    const v=mix(start,end,travel)-hook*Math.min(layered?.035:.019,span*(layered?.066:.034))*(lane%3===1?.78:1),q=isRear?section(s,v):envelopeAt(v),width=q.width*aspect;
    let x,z,rx,rz,n=[0,0,side];
    const taper=isRear?Math.max(.12,Math.min(1,smooth(u/.09),smooth((1-u)/.22))):Math.max(.18,Math.min(1,Math.sqrt(smooth(u/.065)),Math.sqrt(smooth((1-u)/(ridgeProfile?.038:.065)))));
    if(isRear){
     const theta=mix(PI*.53,PI*1.47,frac)+.20*Math.sin(u*TAU*1.95+phase)*smooth(u/.18);
     const radial=width*.34,rootScale=mix(.38,1,smooth(u/.26));
     x=(q.center-.5)*aspect+radial*Math.sin(theta)*rootScale;
     // On the lighter swept-back side the rear fibers remain close to the
     // measured skull; the long front curtain supplies the outer volume.
     if(sculpted&&(x-(center-.5)*aspect)*sweep>0)x=mix(x,(center-.5)*aspect,.095*smooth(u/.16)*smooth((1-u)/.36));
     const hDepth=v<hb?Math.max(.025,head.radius(center,clamp(v,ht+1e-5,hb-1e-5))):.035;
     z=-(hDepth+.021)*Math.abs(Math.cos(theta))-.016-.039*smooth((v-hb)/.15)+.021*Math.sin(u*TAU*1.95+phase)*smooth(u/.15);
     rx=Math.max(.0014,radial*PI/count*.77)*taper;rz=rx*.72;
     n=norm([Math.sin(theta)*.73,0,Math.cos(theta)]);
    }else{
     const active=layered?lengths.map((length,i)=>{
      const hero=[1,4,7,10,2,5,8,11].includes(i),base=hero?1.38:.88;
      return base*(.015+.985*smooth((length-v+span*.045)/(span*.12)));
     }):null;
     const total=active?.reduce((a,b)=>a+b,0)??1;
     const slotLeft=active?active.slice(0,lane).reduce((a,b)=>a+b,0)/total:Math.max(0,frac-.5/frontLaneCount);
     const slotRight=active?slotLeft+active[lane]/total:Math.min(1,frac+.5/frontLaneCount);
     const slot=(slotLeft+slotRight)/2;
     const baseX=q.center+(slot-.5)*q.width,field=layered&&lowerEnvelope?mix(flow(baseX,v),lowerFlow(baseX,v),smooth((v-lowerEnvelope.top)/(span*.12))):flow(baseX,v);
     drift=clamp(drift*.82+field*.006,-.025,.025);
     // Coherent broad S-curls: stronger in the middle, tapered at the
     // scalp and ends; phase variation leaves individual sweeping lanes.
     const waveU=layered?clamp((v-t)/span):u;
     const wphase=sculpted?waveU*TAU*2.65-.55:u*TAU*1.7+phase-.4;
     // Four coherent sculptural groups. Each centerline remains individually
     // editable; the group induces wide, phase-offset reversal of curvature.
     const groups=Math.max(1,Math.round(frontLaneCount/3.5)),g=frac*groups,
       group=Math.min(groups-1,Math.floor(g)),local=g-group,
       ridge=Math.sin(PI*local),curlPhase=waveU*TAU*2.65+group*.86-.7;
     const envelope=smooth(u/.16)*smooth((1-u)/.09);
     // Keep the outer envelope fixed: bend the interior lane coordinate
     // monotonically, so a broad S-curve cannot shift the whole hairstyle.
     const warp=f=>f+(sculpted?Math.sin(TAU*f)*.078*Math.sin(wphase)+Math.sin(PI*f)*.12*Math.sin(wphase+.7)+.018*Math.sin(TAU*f*2)*Math.sin(wphase+f*4):Math.sin(TAU*f)*.09*Math.sin(wphase)+Math.sin(PI*f)*.095*Math.sin(wphase+.7))*envelope;
     const margin=layered?.057:sculpted?.042:.04;
     // Stagger the prominent lock crests laterally across their backing
     // fibers. Curved groups can overlap in 3-D, but never leave the
     // measured outer contour.
     const hero=Math.pow(ridge,3);
     const weave=sculpted?(.16*Math.sin(curlPhase+.45)*hero*envelope+.09*hook*Math.sin(group*2.1+.65))*Math.sin(PI*frac):0;
     const broad=layered&&[1,4,7,10,2,5,8,11].includes(lane);
     const turn=layered?((ridgeProfile?(.13+.13*smooth((waveU-.45)/.18)):.11)*Math.sin(TAU*(2.4*waveU)+group*.95-.85)*smooth(u/.18)*smooth((1-u)/.15)+.20*hook*(.5-slot)*2)*Math.sin(PI*slot):0;
     const targetRidge=ridgeProfile?ridgeField.ridge(baseX,v,q.width):0;
     const ridgeShift=ridgeProfile?targetRidge/Math.max(q.width,.015)*smooth(u/.15)*smooth((1-u)/.10):0;
     const f=clamp(warp(layered?slot:frac)+(layered?turn:weave)+drift/Math.max(q.width,.04)*.06+ridgeShift,margin,1-margin);
     const left=warp(slotLeft),right=warp(slotRight);
     const projectedWidth=width*(right-left);
     x=(q.center-.5)*aspect+(f-.5)*width;
     // Perspective-safe fit: a near-camera swept lock occupies more screen
     // space than the source facial surface. Contract the offset gently
     // toward the head axis, fading the compensation along the distal curl.
     const correction=layered?.15*smooth(u/.10)*smooth((1-u)/.25)+.055*smooth((u-.6)/.35):sculpted?.10*smooth(u/.10)*smooth((1-u)/.29)+.035*smooth((u-.6)/.35):.085*smooth(u/.10)*smooth((1-u)/.33);
     x=mix(x,(center-.5)*aspect,correction);
     // Overlapping rounded cross-sections keep the observed curl volume
     // through the lower hem. The silhouette itself narrows the ends.
     rx=Math.max(.0011,projectedWidth*(layered?(broad?(ridgeProfile?1.30:1.22):ridgeProfile?.90:.99):sculpted?.79+.55*Math.pow(ridge,3):.92))*taper*(1-.18*correction);
     if(layered)rx=Math.min(rx,Math.max(.0011,width*(Math.min(f,1-f)+.035)));
     // Curl groups alternately lift and nest away from the camera. The
     // spacing follows the same measured contour rather than a flat ribbon.
     const legacyPhase=u*TAU*2.35+Math.floor(lane/3)*.94-.35;
     rz=Math.max(.0008,rx*(layered?(broad?1.16:.72)+.35*Math.cos(curlPhase):sculpted?.78+.72*Math.pow(ridge,3)+.32*Math.cos(curlPhase):.9+.17*Math.cos(legacyPhase)));
     z=.025+.028*smooth((v-ht)/.13)+(sculpted?0:.015*Math.sin(legacyPhase)*envelope)+.0035*Math.sin(phase)+.005*Math.sin(PI*frac);
     if(sculpted)n=norm([(layered?.28:.15)*Math.sin(curlPhase)*envelope,0,1]);
     z=Math.max(z,cap.frontAt(x,v)+rz+.0018);
     if(v<ht)z=Math.max(z,headWidth*.37*smooth((v-t)/Math.max(.012,ht-t)));
    }
    const d=clearance(x,.5-v);
    if(side>0&&Number.isFinite(d.front))z=Math.max(z,d.front+rz+.003);
    if(side<0&&Number.isFinite(d.back))z=Math.min(z,d.back-rz-.005);
    // Add the independent depth crest AFTER the body clearance calculation.
    // Otherwise the projected body envelope flattens the sculpted wave.
    if(sculpted&&!isRear){
     const g=frac*Math.max(1,Math.round(frontLaneCount/3.5)),group=Math.floor(g),ridge=Math.sin(PI*(g-group));
     const phase=(layered?clamp((v-t)/span):u)*TAU*2.65+group*.86-.7,gate=smooth(u/.13)*smooth((1-u)/.095);
     if(layered){
      const broad=[1,4,7,10,2,5,8,11].includes(lane);
      const relief=(broad?(ridgeProfile?.032:.022):.004)+(.007+(broad?(ridgeProfile?.013:.007):0))*Math.cos(phase);
      // Graduated layers emerge from under the upper sweep, rather than
      // having every lock equally exposed from its root to the hem.
      const reveal=lengths[lane]<t+(b-t)*.66?1:smooth((v-(upperEnvelope?.quantile(.75)??t))/(span*.20));
      z+=Math.max(0,relief)*gate*(broad?mix(.38,1,reveal):1)+.004*Math.sin(PI*hook);
     }else z+=(.003+.031*Math.pow(ridge,3))*(.67+.33*Math.cos(phase))*gate+.005*hook;
    }
    samples.push({p:[x,.5-v,z],rx,rz,n});
   }
   let scalpAnchor=null;
   if(layered){
    scalpAnchor=rootOnScalp(scalpPart,samples[0].p);
    const offset=sub(scalpAnchor.p,samples[0].p);
    for(let j=0;j<samples.length;j++)samples[j].p=add(samples[j].p,offset,1-smooth(j/steps/.16));
   }
   const smoothed=isRear||layered?smoothPath(smoothPath(samples)):smoothPath(samples);
   const serial=k+1,name=k===0?role:role+'_lock_'+String(serial).padStart(2,'0'),root=ids.get(role),midP=smoothed[Math.round(steps*.36)].p,tipP=smoothed[Math.round(steps*.72)].p;
   const mid=addJoint(name+'_bend',root,midP),tip=addJoint(name+'_tip',mid,tipP);
   let material=isRear?(k%5===0?materials[2]:materials[4]):layered?materials[[1,4,7,10,2,5,8,11].includes(lane)?(lane%3===1?3:2):1]:curl?materials[5]:materials[1+(k%5===0?0:k%3===0?2:1)];
   let pigmentStops=null;
   if(ridgeProfile&&!isRear){
    const broad=[1,4,7,10,2,5,8,11].includes(lane),fallback=broad?tones.front:blonde.map(v=>v*.78),colors=[];
    for(let j=0;j<=8;j++){
     const u=j/8,p=smoothed[Math.round(u*steps)].p;
     const samples=ridgeField.sample(p[0]/aspect+.5,.5-p[1],.017,.012),local=samples.length>=8?swatch(samples,broad?.68:.35,fallback):fallback;
     const rootFade=smooth((u-.03)/.20);
     colors.push(local.map((v,k)=>mix(tones.root[k],mix(fallback[k],v,.65),rootFade)));
    }
    pigmentStops=colors.map((c,i)=>c.map((v,k)=>round((colors[Math.max(0,i-1)][k]+v*2+colors[Math.min(8,i+1)][k])/4)));
    // Preserve the exact dark rooted endpoint rather than averaging it
    // with the lighter midshaft.
    pigmentStops[0]=tones.root.map(round);
    material=fiberMaterial('Measured curl ridge pigment '+name,tones.root,fallback,broad?2:1,pigmentStops);
   }
   const fibers=isRear?2:3,part=swept(name,smoothed,root,mid,tip,side,fibers,isRear||curl?8:10,layered?scalpj:root);
   parts.push({part,material});
   dynamics.push({mid,tip,midP:midP.map(round),tipP:tipP.map(round),stiffness:isRear?42:35+k%4*2,damping:9,inertia:6.5+k%3*.8,
    samples:smoothed.flatMap((s,j)=>{
     if(j<steps*.30||j%3!==0)return [];
     const tangent=norm(sub(smoothed[Math.min(steps,j+1)].p,smoothed[Math.max(0,j-1)].p)),a=norm(cross(tangent,s.n)),b=norm(cross(a,tangent));
     // Sample the body-facing surface and both side extents of the swept shell.
     return [s.p,add(s.p,b,-s.rz),add(s.p,a,s.rx),add(s.p,a,-s.rx)].map(p=>[j/steps,...p.map(round),hairIntrusion(p,profiles)]);
    })});
   locks.push({part:name,role,rootJoint:root,bendJoint:mid,tipJoint:tip,centerline:smoothed.map(s=>s.p.map(round)),fiberCount:fibers,...(pigmentStops?{pigmentStops}:{}),...(scalpAnchor?{scalpAnchor:{point:scalpAnchor.p.map(round),triangle:scalpAnchor.triangle,joint:scalpj}}:{}),...(sculpted&&!isRear?{curlGroup:Math.floor(frac*Math.max(1,Math.round(frontLaneCount/3.5))),returningTip:layered?([1,4,7,10,2,5,8,11].includes(lane)):lane%3!==0,...(layered?{layerEnd:round(lengths[lane]),layer:lengths[lane]<t+span*.66?'upper':lengths[lane]<b-span*.05?'middle':'long'}:{})}: {})});
  }
 }
 const contacts=[];
 // Closest rest center samples between neighboring locks. Existing sculpted
 // interleave is intentional; the live solver must not compress it further.
 for(let a=0;a<dynamics.length;a++)for(let b=a+1;b<dynamics.length;b++){
  let best=null;
  for(let ia=0;ia<dynamics[a].samples.length;ia+=4)for(let ib=0;ib<dynamics[b].samples.length;ib+=4){
   const p=dynamics[a].samples[ia],q=dynamics[b].samples[ib];
   const d=Math.hypot(p[1]-q[1],p[2]-q[2],p[3]-q[3]);
   if(!best||d<best.d)best={a,b,ia,ib,d};
  }
  if(best&&best.d>.004&&best.d<.028)contacts.push({a,b,ia:best.ia,ib:best.ib,min:round(best.d-.003)});
 }
 return {parts,consumed,dynamics:{schema:'ls-live-hair/1',driver:scalpj,profiles,profileJoints,locks:dynamics,contacts},metadata:{schema:'wish-hair-groom/1',status:'technical study',scalp:'fitted inferred mesh',crownLocks:crownCount,strandType:'closed tapered mesh locks with separate longitudinal fiber tubes',palettes:tones,locks,fiberCount:locks.reduce((n,l)=>n+l.fiberCount,0),crownFiberCount:crownCount*2+2,edgeFilaments:edge,partLine,flow:sculpted?'alpha-measured visible contour envelope with grouped three-dimensional sculpted S-wave crests, independent depth relief, continuous interleaved root-to-tip lanes and rounded ends':'alpha-measured visible contour envelope with continuous interleaved root-to-tip S-wave lanes and rounded ends',motion:'live deterministic fixed-step damped inertia, source animation driver, sampled joint-posed head/body/arm profiles and neighboring-lock collision guards',hidden:'inferred rear hair and scalp depth',artistic:'pending',geometryProfile:profile,...(sculpted?{sculptedCurls:'grouped-depth-relief/1'}:{}),...(layered?{layeredLocks:'measured-area-quantiles/1'}:{}),...(ridgeProfile?{curlRidge:'source-ridge-hairline/1'}:{}),...(ridgeProfile||reviewed?{hairlineFit:hairline}:{})}};
}
