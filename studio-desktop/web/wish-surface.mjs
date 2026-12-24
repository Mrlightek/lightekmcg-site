// Continuous semantic surface assembly. Section boundaries are editable mesh
// boundaries, not separately capped anatomical objects. UV, normal and joint
// data are identical on each shared ring, including after skinning.
import {artworkRoles,cutoutParents} from './artwork.mjs';

const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const round=n=>Math.round(n*1e6)/1e6;
const mix=(a,b,t)=>a+(b-a)*t;
const hair=/^hair_/;
const dress=/^garment_/;
const sleeve=/^sleeve_/;
const fabric=r=>dress.test(r)||sleeve.test(r);
const fullBounds=roles=>[Math.min(...roles.map(r=>r.box[0])),Math.min(...roles.map(r=>r.box[1])),Math.max(...roles.map(r=>r.box[2])),Math.max(...roles.map(r=>r.box[3]))];

// Only adjacent, related semantic regions are joined. A missing region splits
// the chain instead of inventing a connection between unmeasured body parts.
export function surfaceChains(shapes){
 const candidates=[['torso','hips'],['garment_bodice','garment_skirt'],['hair_back'],['hair_front','hair_curl'],['head'],['ear_L'],['ear_R']];
 for(const side of ['R','L'])candidates.push(
   ['thigh_'+side,'shin_'+side,'foot_'+side],
   ['upper_arm_'+side,'forearm_'+side,'hand_'+side],
   ['sleeve_upper_'+side,'sleeve_lower_'+side]);
 const groups=[];
 for(const candidate of candidates){
  let run=[];
  for(const role of candidate){
   if(!shapes.has(role)){if(run.length)groups.push(run);run=[];continue;}
   const box=shapes.get(role).box,last=run.length?shapes.get(run.at(-1)).box:null;
   if(last&&(box[1]>last[3]+.018||box[0]>last[2]+.035||box[2]<last[0]-.035)){
    groups.push(run);run=[];
   }
   run.push(role);
  }
  if(run.length)groups.push(run);
 }
 return groups;
}

// The geometry provider supplies a width measurement and an inferred
// depth profile per image scanline; a smooth union avoids horizontal cuffs.
export function chainProfile(roles,shapes,aspect){
 const entries=roles.map(r=>shapes.get(r)),box=fullBounds(entries),[x0,y0,x1,y1]=box,kind=roles[0],span=y1-y0;
 const boundaries=[y0];
 for(let i=1;i<entries.length;i++){
  const a=entries[i-1].box,b=entries[i].box;
  boundaries.push(clamp((a[3]+b[1])/2,boundaries.at(-1)+span*.035,y1-span*.035*(entries.length-i)));
 }
 boundaries.push(y1);
 const support=shapes.get('head');
 function raw(v){
  let active=entries.filter(s=>v>=s.box[1]&&v<=s.box[3]);
  if(!active.length)active=[entries.reduce((a,b)=>Math.min(Math.abs(v-b.box[1]),Math.abs(v-b.box[3]))<Math.min(Math.abs(v-a.box[1]),Math.abs(v-a.box[3]))?b:a)];
  const spans=active.map(s=>s.slice(clamp(v,s.box[1]+.000001,s.box[3]-.000001)));
  return [Math.min(...spans.map(x=>x[0])),Math.max(...spans.map(x=>x[1]))];
 }
 function section(v){
  // Smooth over the measured overlap; the kernel is small relative to the
  // part length, and leaves the actual silhouette intact between joints.
  const step=Math.min(.009,span*.028),sample=[[-2,1],[-1,4],[0,6],[1,4],[2,1]];
  const [lo,hi]=sample.reduce((a,[t,w])=>{const s=raw(clamp(v+t*step,y0+1e-6,y1-1e-6));return [a[0]+s[0]*w/16,a[1]+s[1]*w/16];},[0,0]);
  const progress=clamp((v-y0)/span);let center=(lo+hi)/2;
  // A measured pinna belongs to the ear shell, not the cranial side.
  // Reduce only the lateral cranial envelope at its attachment, never
  // the facial landmarks or the opposite (possibly unobserved) side.
  let left=lo,right=hi;
  if(kind==='head')for(const side of ['L','R']){
   const ear=shapes.get('ear_'+side);if(!ear)continue;
   const [el,et,er,eb]=ear.box,fade=smooth((v-et+.014)/.025)*smooth((eb+.014-v)/.025);
   if(side==='L')right=Math.max(left+.01,right-(er-el)*.32*fade);
   else left=Math.min(right-.01,left+(er-el)*.32*fade);
  }
  center=(left+right)/2;
  // A rounded cap tapers only the endpoint. There are no caps or radius
  // discontinuities at internal section boundaries.
  const taper=Math.sqrt(Math.max(.0004,Math.min(1,progress*22,(1-progress)*22)));
  let rx=Math.max(.00035,(right-left)*.5*taper),worldRadius=rx*aspect;
  let z=0,rz=worldRadius*.84;
  if(kind==='torso'){rz=worldRadius*.61;z=-.003;}
  if(kind==='head'){rz=support.radius(center,v);}
  if(dress.test(kind)){rz=worldRadius*.83;z=.001;}
  if(sleeve.test(kind)){rz=worldRadius*1.08;z=.002;}
  if(/^upper_arm_/.test(kind)&&shapes.has('sleeve_upper_'+kind.slice(-1))){
   const sleeves=['sleeve_upper_','sleeve_lower_'].map(k=>shapes.get(k+kind.slice(-1))).filter(Boolean);
   const active=sleeves.filter(s=>v>=s.box[1]&&v<=s.box[3]);
   if(active.length){
    const l=Math.min(...active.map(s=>s.slice(v)[0])),r=Math.max(...active.map(s=>s.slice(v)[1]));
    const bottom=Math.max(...sleeves.map(s=>s.box[3])),covered=1-smooth((v-bottom+.018)/.018);
    center=mix(center,(l+r)/2,covered*.9);rx=mix(rx,Math.min(rx,(r-l)*.37),covered);rz=mix(rz,rx*aspect*.65,covered);
   }
  }
  if(/^thigh_/.test(kind)){
   const ankle=boundaries.at(-2),foot=smooth((v-ankle)/Math.max(.02,y1-ankle));
   z=.016*foot;rz*=1+.52*foot;
  }
  if(kind==='hair_back'){
   const past=smooth((v-support.box[3])/.09);z=mix(-worldRadius*.50,-.059,past);rz=worldRadius*.83;
  }
  if(/^ear_/.test(kind)){z=clamp(support.front(center,v)*.48,0,.04);rz=worldRadius*.59;}
  if(kind==='hair_front'){
   const headBottom=support.box[3],above=smooth((v-y0)/Math.max(.02,support.box[1]-y0));
   z=.002+.030*above+.012*smooth((v-headBottom)/.10);
   rz=worldRadius*.61;
  }
  return {v,center,rx,rz:Math.max(.0005,rz),z};
 }
 function vertex(v,theta,q=section(v)){
  let u=q.center+q.rx*Math.sin(theta),z=q.z+q.rz*Math.cos(theta);
  if(kind==='torso'){
   const cloth=[shapes.get('garment_bodice'),shapes.get('garment_skirt')].filter(s=>s&&v>s.box[1]&&v<s.box[3]);
   for(const guide of cloth){
    const [lo,hi]=guide.slice(v),covered=smooth((u-lo)/.012)*smooth((hi-u)/.012)*smooth((v-guide.box[1])/.014)*smooth((guide.box[3]-v)/.014);
    z=mix(z,q.z+(z-q.z)*.54,covered);
   }
  }
  if(/^ear_/.test(kind)&&Math.cos(theta)>0){
   const progress=(v-y0)/span,sideOffset=Math.sin(theta);
   // The front pinna is cupped around a concha with a helix and a lobe,
   // instead of a uniformly convex plug. Hidden depth remains inferred.
   const cup=Math.exp(-3*((sideOffset-.12)/.65)**2-3*((progress-.48)/.34)**2);
   z-=q.rz*.69*cup*Math.cos(theta);
  }
  if(hair.test(kind)){
   // Scalp connection is inferred from the actual head cross-section.
   // The anterior lock follows the curved scalp rather than floating at a
   // constant offset; the rear cap is behind the face, not a mirrored mask.
   const [hx0,hy0,hx1,hy1]=support.box;
   const inHead=v>hy0&&v<hy1&&u>hx0&&u<hx1;
   if(inHead){
    const [left,right]=support.slice(v),near=smooth((u-left)/.012)*smooth((right-u)/.012);
    if(kind==='hair_front'){
     const edge=clamp(support.front(u,v)*.78+.006,0,.067);
     z+=near*edge*.67;
    }else{
     z=mix(z,Math.min(z,support.front(u,v)-.012),near);
    }
   }
   // Sculpted low-frequency locks plus subtle lengthwise ridges. Their
   // amplitude tends to zero at the rounded ends.
   const ridge=(.0017*Math.sin(theta*7+v*28)+.0010*Math.sin(theta*13-v*17))*Math.min(1,q.rz/.012);
   z+=ridge*Math.cos(theta);
  }
  return [round((u-.5)*aspect),round(.5-v),round(z)];
 }
 return {box,boundaries,section,vertex,roles};
}

const makeCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
async function drawLayer(g,url,box,w,h){
 const im=new Image();im.src=url;await im.decode();
 const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
 g.drawImage(im,box[0]*iw,box[1]*ih,(box[2]-box[0])*iw,(box[3]-box[1])*ih,0,0,w,h);
}

// A periodic angular chart blends measured frontal artwork toward inferred
// side and back pigment. No hard front/back image seam remains on the profile.
const rankFace=r=>r.startsWith('eye_')?0:r.startsWith('iris_')?1:r.startsWith('lash_')?3:2;
export const headSurfaceMaterial=(actor,profile,faceRoles)=>material(actor,profile,faceRoles);
async function material(actor,profile,faceRoles=[]){
 const {roles,box,section}=profile,kind=roles[0],w=faceRoles.length?768:384,h=w,source=makeCanvas(w,h),g=source.getContext('2d',{willReadFrequently:true});
 for(const role of roles){
  for(const [child,layer] of Object.entries(actor.layers))if(cutoutParents[child]===role&&layer.underpaint&&!(kind==='head'&&child.startsWith('ear_')))await drawLayer(g,layer.underpaint,box,w,h);
 }
 for(const role of roles)await drawLayer(g,actor.layers[role].art,box,w,h);
 for(const role of faceRoles.sort((a,b)=>rankFace(a)-rankFace(b)))await drawLayer(g,actor.layers[role].art,box,w,h);
 const image=g.getImageData(0,0,w,h).data,nearest=new Int32Array(w*h).fill(-1),queue=new Int32Array(w*h);
 let end=0,head=0;const sum=[0,0,0],rows=Array.from({length:h},()=>[0,0,0,0]);
 for(let i=0;i<w*h;i++)if(image[4*i+3]>140){
  nearest[i]=i;queue[end++]=i;const row=rows[Math.floor(i/w)];
  for(let k=0;k<3;k++){sum[k]+=image[4*i+k];row[k]+=image[4*i+k];}row[3]++;
 }
 if(!end)throw Error('No measured pigment for '+kind);
 let mean=sum.map(v=>v/end);
 const complexion=faceRoles.length||/^ear_/.test(kind);
 const isSkin=i=>image[i+3]>140&&image[i]>65&&image[i]>image[i+1]*1.06&&image[i]>image[i+2]*1.11;
 if(complexion){
  const tones=[0,0,0];let count=0;
  for(let i=0;i<image.length;i+=4)if(isSkin(i)){for(let k=0;k<3;k++)tones[k]+=image[i+k];count++;}
  if(count>100)mean=tones.map(v=>v/count);
 }
 let endPigment=null;
 if(kind==='hair_back'&&actor.layers.hair_front){
  const c=makeCanvas(96,96),s=c.getContext('2d',{willReadFrequently:true});
  for(const role of ['hair_front','hair_curl'])if(actor.layers[role])await drawLayer(s,actor.layers[role].art,[0,0,1,1],96,96);
  const p=s.getImageData(0,0,96,96).data,tones=[0,0,0];let n=0;
  for(let y=12;y<96;y++)for(let x=0;x<96;x++){const i=(y*96+x)*4;
   if(p[i+3]>150&&p[i]>p[i+2]*1.22&&p[i]>115){for(let k=0;k<3;k++)tones[k]+=p[i+k];n++;}
  }
  if(n>5)endPigment=tones.map(v=>v/n);
 }

 while(head<end){const i=queue[head++];for(const j of [i%w?i-1:-1,i%w<w-1?i+1:-1,i-w,i+w])if(j>=0&&j<w*h&&nearest[j]<0){nearest[j]=nearest[i];queue[end++]=j;}}
 const chart=makeCanvas(w,h),ctx=chart.getContext('2d'),data=ctx.createImageData(w,h);
 const [x0,y0,x1,y1]=box;
 const color=(x,y,k)=>{
  const at=clamp(Math.round(y),0,h-1)*w+clamp(Math.round(x),0,w-1),i=nearest[at]*4;
  // Missing pigment on the head/ear cannot inherit a hair or eye stripe.
  // Keep every known frontal texel but fill unknown pigment with measured
  // complexion, not a repeated row of a neighboring accessory.
  if(complexion&&image[at*4+3]<140)return isSkin(i)?mix(mean[k],image[i+k],.40):mean[k];
  return image[i+k];
 };
 let patch=[w*.35,h*.30,w*.26,h*.22],score=-1;
 if(fabric(kind)){
  const pw=Math.round(w*.23),ph=Math.round(h*.27);
  for(let yy=0;yy+ph<h;yy+=12)for(let xx=0;xx+pw<w;xx+=12){
   let opaque=0,n=0,lum=0,sq=0;
   for(let dy=0;dy<ph;dy+=5)for(let dx=0;dx<pw;dx+=5){
    const i=4*((yy+dy)*w+xx+dx);n++;
    if(image[i+3]>150){opaque++;const v=(image[i]+image[i+1]+image[i+2])/3;lum+=v;sq+=v*v;}
   }
   if(opaque/n<.85)continue;
   const value=(sq/opaque-(lum/opaque)**2)*opaque/n;
   if(value>score){score=value;patch=[xx,yy,pw,ph];}
  }
 }
 const mirror=t=>1-Math.abs(2*(t-Math.floor(t))-1);
 for(let y=0;y<h;y++){
  const v=mix(y0,y1,y/(h-1)),q=section(v),local=[0,0,0];let count=0;
  for(let j=Math.max(0,y-13);j<=Math.min(h-1,y+13);j++){for(let k=0;k<3;k++)local[k]+=rows[j][k];count+=rows[j][3];}
  for(let k=0;k<3;k++)local[k]=count?mix(mean[k],local[k]/count,complexion?.10:.45):mean[k];
  for(let x=0;x<w;x++){
   const theta=(x/(w-1)*2-1)*Math.PI,front=smooth((Math.cos(theta)-.02)/(faceRoles.length?.24:.62));
   const px=(q.center+q.rx*Math.sin(theta)-x0)/(x1-x0)*(w-1);
   const wave=hair.test(kind)?1+.115*Math.sin(theta*14+v*36)+.055*Math.sin(theta*29-v*22):
    fabric(kind)?1+.035*Math.sin(theta*34+y*.21):1+.022*Math.sin(theta*4+y*.1);
   for(let k=0;k<3;k++){
    let inferred=local[k]*wave;
    if(endPigment){
     const fade=smooth((y/(h-1)-.12)/.70),streak=.58+.22*Math.sin(theta*9+v*14)+.13*Math.sin(theta*17-v*19);
     inferred=mix(local[k],endPigment[k],fade*streak)*wave;
    }

    if(fabric(kind)){
     // A repeated, measured fabric swatch is an inferred textile, not a
     // mirror of the original body's front outline.
     const tileX=patch[0]+patch[2]*mirror((theta+Math.PI)/(Math.PI*2)*3);
     const tileY=patch[1]+patch[3]*mirror(y/(h-1)*2.4);
     inferred=mix(local[k],color(tileX,tileY,k),.72)*wave;
    }
    data.data[(y*w+x)*4+k]=clamp(mix(inferred,color(px,y,k),front),0,255);
   }
   data.data[(y*w+x)*4+3]=255;
  }
 }
 ctx.putImageData(data,0,0);
 return {baseMap:chart.toDataURL('image/png'),base:[1,1,1,1],metallic:fabric(kind)?.06:0,roughness:hair.test(kind)?.45:fabric(kind)?.57:.64};
}

export function normalField(points,indices){
 const sums=new Map(),keys=points.map(p=>p.join(','));
 for(const key of keys)if(!sums.has(key))sums.set(key,[0,0,0]);
 for(let i=0;i<indices.length;i+=3){
  const tri=indices.slice(i,i+3),[a,b,c]=tri.map(k=>points[k]),u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]);
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  for(const k of tri){const s=sums.get(keys[k]);n.forEach((v,j)=>s[j]+=v);}
 }
 return keys.map(key=>{const n=sums.get(key),d=Math.hypot(...n);return d?n.map(v=>round(v/d)):[0,0,1];});
}
export async function joinedSurface(actor,roles,shapes,aspect,ids){
 const profile=chainProfile(roles,shapes,aspect),{box,boundaries,vertex}=profile;
 const [,, ,y1]=box,y0=box[1],// A reviewed facial sculpt reserves more triangles for the face.
 // Long smooth limb/cloth cross-sections can share the budget at 24
 // circumferential samples; old actors retain their established 36.
 n=actor.modelGuide?.sculpt?.schema==='glamour-sculpt/1'&&/^(thigh_|upper_arm_|sleeve_|garment_)/.test(roles[0])?24:36,points=[],uv=[],joints=[],weights=[],indices=[],sectionFaces=roles.map(()=>[]);
 const texture=await material(actor,profile);
 // Influence transitions are evaluated in source-space at every shared ring.
 // Each duplicate vertex receives the same joint IDs, in the same order.
 function influence(v){
  const i=roles.findIndex((r,k)=>v<=boundaries[k+1]+1e-9),k=Math.max(0,i<0?roles.length-1:i);
  let pair=[ids.get(roles[k]),ids.get(roles[k])],t=0;
  for(let j=1;j<boundaries.length-1;j++){
   const at=boundaries[j],width=Math.min(.025,(at-boundaries[j-1])*.30,(boundaries[j+1]-at)*.30);
   if(Math.abs(v-at)<width+1e-9){pair=[ids.get(roles[j-1]),ids.get(roles[j])];t=smooth((v-at+width)/(2*width));break;}
  }
  return {joints:[pair[0],pair[1],pair[0],pair[0]],weights:[1-t,t,0,0]};
 }
 function make(v,theta,u,cap=false){
  const q=profile.section(v),p=cap?[round((q.center-.5)*aspect),round(.5-v),round(q.z)]:vertex(v,theta,q);
  const i=points.length;points.push(p);uv.push([u,clamp((v-y0)/(y1-y0))]);const f=influence(v);joints.push(f.joints);weights.push(f.weights);return i;
 }
 const rings=[],rowSections=[];
 // Exact boundary rings are used by both neighboring semantic parts.
 for(let s=0;s<roles.length;s++){
  const a=boundaries[s],b=boundaries[s+1],rows=Math.max(7,Math.round(52*(b-a)/(y1-y0)));
  for(let j=s?1:0;j<=rows;j++){
   const v=mix(a,b,j/rows),vv=clamp(v,y0+.0001*(y1-y0),y1-.0001*(y1-y0)),ring=[];
   for(let k=0;k<=n;k++)ring.push(make(vv,(2*k/n-1)*Math.PI,k/n));
   rings.push(ring);rowSections.push(s);
  }
 }
 const face=(s,a,b,c)=>{indices.push(a,b,c);sectionFaces[s].push(a,b,c);};
 for(let j=1;j<rings.length;j++)for(let k=0;k<n;k++){
  const a=rings[j-1][k],b=rings[j][k],c=rings[j][k+1],d=rings[j-1][k+1],s=rowSections[j];
  face(s,a,b,c);face(s,a,c,d);
 }
 for(const j of [0,rings.length-1]){
  const top=j===0,v=top?y0:y1,s=top?0:roles.length-1;
  const center=make(v,0,.5,true);
  for(let k=0;k<n;k++){const a=rings[j][k],b=rings[j][k+1];if(top)face(s,center,a,b);else face(s,center,b,a);}
 }
 const normals=normalField(points,indices),group=roles.join('+'),welds=new Map();
 const links=points.map((p,i)=>{const k=p.join(',');if(!welds.has(k))welds.set(k,i);return welds.get(k);});
 return roles.map((role,i)=>{
  const used=[...new Set(sectionFaces[i])],lookup=new Map(used.map((v,k)=>[v,k]));
  const part={name:role,node:0,skin:0,surfaceGroup:group,surfaceLinks:used.map(v=>links[v]),points:used.map(v=>points[v]),uv:used.map(v=>uv[v]),
    normals:used.map(v=>normals[v]),joints:used.map(v=>joints[v]),weights:used.map(v=>weights[v]),indices:sectionFaces[i].map(v=>lookup.get(v))};
  if(role==='head'){
   const cy=.5-box[1]-(box[3]-box[1])*.72;
   part.morphs=[{name:'Jaw open',deltas:part.points.map(p=>[0,round(-.007*clamp((cy-p[1])/.05)),0])}];
  }
  return {part,material:{...texture,name:artworkRoles[role]}};
 });
}
