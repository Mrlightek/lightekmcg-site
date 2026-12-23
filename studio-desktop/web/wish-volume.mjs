// Local WDD reconstruction study. Front geometry is constrained by the measured
// semantic guide; depths, occluded anatomy and the rear materials are inferred.
// This provider does not certify identity outside the supplied view.
import {artworkRoles,cutoutParents} from './artwork.mjs';
import {validWishRig} from './semantic-artwork.mjs';
import {validateRig} from './stage3d-assets.mjs';
import {surfaceChains,joinedSurface,chainProfile} from './wish-surface.mjs';
import {buildAnatomicalFace} from './wish-anatomy-face.mjs';
import {buildAnatomicalAccessories} from './wish-anatomy-accessories.mjs';
import {buildWishHair} from './wish-hair.mjs';

const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const round=n=>Math.round(n*1e6)/1e6;
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const inside=(poly,x,y)=>{let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
 const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
}return yes;};
const bounds=poly=>[Math.min(...poly.map(p=>p[0])),Math.min(...poly.map(p=>p[1])),Math.max(...poly.map(p=>p[0])),Math.max(...poly.map(p=>p[1]))];
const facial=/^(brow_|eye_|iris_|lash_|nose$|upper_lip$|lower_lip$)/;
const jewelry=/^(earring_|necklace$|bracelet_|rings_)/;
const hair=/^hair_/;
const clothing=/^(garment_|sleeve_|shoe_)/;
const detail=role=>facial.test(role)||jewelry.test(role)||/^shoe_/.test(role);
const segment=/^(upper_arm_|forearm_|thigh_|shin_|foot_|hand_|sleeve_|shoe_)/;
const childFor={upper_arm_R:'forearm_R',upper_arm_L:'forearm_L',forearm_R:'hand_R',forearm_L:'hand_L',
 thigh_R:'shin_R',thigh_L:'shin_L',shin_R:'foot_R',shin_L:'foot_L'};
function profile(role,span){
 if(role==='head')return [0,span*.53];
 if(role==='hair_back')return [-span*.29,span*.43];
 if(role==='hair_front')return [span*.38,span*.18];
 if(role==='hair_curl')return [.079,span*.21];
 if(role==='torso')return [0,Math.min(.052,span*.39)];
 if(role==='hips')return [0,Math.min(.057,span*.37)];
 if(role==='garment_bodice')return [.002,Math.min(.073,span*.58)];
 if(role==='garment_skirt')return [0,Math.min(.086,span*.46)];
 if(/^sleeve_/.test(role))return [0,span*.60];
 if(/^shoe_/.test(role))return [.017,span*.7];
 if(/^foot_/.test(role))return [.012,span*.56];
 if(/^ear_/.test(role))return [0,span*.35];
 return [0,span*.44];
}
function shape(region,aspect){
 const box=bounds(region.polygon),[x0,y0,x1,y1]=box;
 const [z,r]=profile(region.role,(x1-x0)*aspect);
 function slice(y){
  const xs=[];const poly=region.polygon;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
   const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y))xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));
  }
  return xs.length?[Math.min(...xs),Math.max(...xs)]:[x0,x1];
 }
 function radius(x,y){
  const [lo,hi]=slice(clamp(y,y0+1e-7,y1-1e-7)),t=clamp((x-lo)/Math.max(1e-6,hi-lo));
  const vertical=clamp((y-y0)/(y1-y0));
  // Cross-section is elliptical; cap the ends rather than extruding a slab.
  return r*Math.sqrt(Math.max(.012,4*t*(1-t)))*Math.sqrt(Math.min(1,vertical*7,(1-vertical)*7)+.005);
 }
 return {box,z,r,radius,slice,front:(x,y)=>z+radius(x,y)};
}
async function pixels(url,w,h,box){
 const im=new Image();im.src=url;await im.decode();
 const c=canvas(w,h),g=c.getContext('2d',{willReadFrequently:true});
 const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
 g.drawImage(im,box[0]*iw,box[1]*ih,(box[2]-box[0])*iw,(box[3]-box[1])*ih,0,0,w,h);
 return g.getImageData(0,0,w,h).data;
}
// Reuse the visible front art; fill only missing front texels with the nearest
// known pigment. Rear texels are explicitly separate inferred materials.
async function texture(actor,role,box){
 const w=192,h=192,p=await pixels(actor.layers[role].art,w,h,box);
 const children=Object.keys(actor.layers).filter(k=>cutoutParents[k]===role&&actor.layers[k].underpaint);
 for(const child of children){
  const a=await pixels(actor.layers[child].underpaint,w,h,box);
  for(let i=0;i<p.length;i+=4)if(p[i+3]<100&&a[i+3]>150)p.set(a.slice(i,i+4),i);
 }
 const known=new Int32Array(w*h).fill(-1),queue=new Int32Array(w*h);let end=0,head=0;
 const sum=[0,0,0];for(let i=0;i<w*h;i++)if(p[4*i+3]>160){known[i]=i;queue[end++]=i;for(let k=0;k<3;k++)sum[k]+=p[4*i+k];}
 if(!end)throw Error('No source pigment remains for '+role);
 const mean=sum.map(x=>x/end);
 while(head<end){const i=queue[head++];for(const j of [i%w?i-1:-1,i%w<w-1?i+1:-1,i-w,i+w]){
  if(j>=0&&j<w*h&&known[j]<0){known[j]=known[i];queue[end++]=j;}
 }}
 const c=canvas(w*2,h),g=c.getContext('2d'),out=g.createImageData(w*2,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,j=known[i],front=(y*w*2+x)*4,back=front+w*4;
  for(let k=0;k<3;k++){
   out.data[front+k]=p[4*j+k];
   // Directional microvariation, not a duplicated frontal face or garment.
   const wave=hair.test(role)?1+.14*Math.sin(x*.48+y*.055)+.06*Math.sin(x*1.7-y*.01):
     clothing.test(role)?1+.045*Math.sin(x*2.1+y*1.7):1+.025*Math.sin(x*.1+y*.13);
   const swatch=clothing.test(role)?p[4*known[(Math.floor(y*.75)%96+48)*w+(Math.floor(x*.8)%96+48)]+k]:mean[k];
   out.data[back+k]=clamp((clothing.test(role)?mean[k]*.45+swatch*.55:mean[k])*wave*(hair.test(role)?.94:1),0,255);
  }
  out.data[front+3]=out.data[back+3]=255;
 }
 g.putImageData(out,0,0);return {baseMap:c.toDataURL('image/png'),base:[1,1,1,1],metallic:jewelry.test(role)?.68:0,
  roughness:jewelry.test(role)?.29:hair.test(role)?.54:.66,name:artworkRoles[role]};
}
function grid(region,aspect,alpha){
 const [x0,y0,x1,y1]=bounds(region.polygon),w=(x1-x0)*aspect,h=y1-y0;
 const longest=detail(region.role)?22:hair.test(region.role)?32:25;
 const nx=Math.max(5,Math.round(longest*w/Math.max(w,h))),ny=Math.max(5,Math.round(longest*h/Math.max(w,h)));
 const dx=(x1-x0)/nx,dy=(y1-y0)/ny,mask=new Uint8Array(nx*ny);
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
  const u=x0+(x+.5)*dx,v=y0+(y+.5)*dy;
  mask[y*nx+x]=alpha?Number(alpha[Math.floor((y+.5)/ny*128)*128*4+Math.floor((x+.5)/nx*128)*4+3]>55):Number(inside(region.polygon,u,v));
 }
 // Resolve diagonal-only contacts; otherwise the side walls would touch in a
 // non-manifold edge. This small topology repair retains interior holes.
 let changed=true;while(changed){changed=false;for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
  const a=y*nx+x,b=a+1,c=a+nx,d=c+1;
  if(mask[a]&&mask[d]&&!mask[b]&&!mask[c]){mask[b]=1;changed=true;}
  if(mask[b]&&mask[c]&&!mask[a]&&!mask[d]){mask[a]=1;changed=true;}
 }}
 if(!mask.some(Boolean))throw Error('No resolvable surface for '+region.role);
 return {nx,ny,dx,dy,mask,x0,y0,x1,y1,has:(x,y)=>x>=0&&y>=0&&x<nx&&y<ny&&mask[y*nx+x]};
}
function mesh(region,g,s,aspect,head,torso,anchors,ids,support){
 const role=region.role,id=ids.get(role),points=[],uv=[],indices=[],lookup=new Map();
 const bounds=s.box;
 function depth(x,y,side){
  if(facial.test(role)){
   const front=head.front(x,y),offset=/^nose$/.test(role)?.006:/lip$/.test(role)?.003:/^iris_/.test(role)?.0025:/^lash_/.test(role)?.003:.0015;
   return front+(side?offset+Math.max(.0007,s.radius(x,y)*.22):-.0008);
  }
  if(/^shoe_/.test(role)&&support){
   const q=support.section(y),t=clamp((x-q.center)/Math.max(.0001,q.rx),-1,1);
   return q.z+q.rz*Math.sqrt(Math.max(.005,1-t*t))+(side?.0015:-.0013);
  }
  if(jewelry.test(role)){
   const base=role==='necklace'?torso.front(x,y)+.005:/^earring_/.test(role)?.044:.025;
   return base+(side?.002:-.002);
  }
  // Keep a nonzero perimeter so closed walls never collapse to zero area.
  return s.z+(side?1:-1)*Math.max(.0008,s.radius(x,y));
 }
 function vertex(x,y,side,backUV=!side){
  const k=[x,y,side,backUV].join(':');if(lookup.has(k))return lookup.get(k);
  const u=g.x0+x*g.dx,v=g.y0+y*g.dy;
  const p=[round((u-.5)*aspect),round(.5-v),round(depth(u,v,side))];
  const i=points.length;points.push(p);
  uv.push([((backUV?1:0)+.003+.994*(u-bounds[0])/(bounds[2]-bounds[0]))/2,.003+.994*(v-bounds[1])/(bounds[3]-bounds[1])]);
  lookup.set(k,i);return i;
 }
 const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
 if(!detail(role)){
  // Elliptical cross-sections with a rear UV hemisphere and smooth welded
  // seam. The front silhouette is registered at every cross-section.
  const n=32,rows=Math.max(12,Math.min(28,g.ny)),[x0,y0,x1,y1]=bounds;
  const ring=[];
  const make=(u,v,z,back)=>{const i=points.length;points.push([round((u-.5)*aspect),round(.5-v),round(z)]);
   uv.push([((back?1:0)+.003+.994*(u-x0)/(x1-x0))/2,.003+.994*(v-y0)/(y1-y0)]);return i;};
  function section(v,cap=false){
   const [lo,hi]=s.slice(v),center=(lo+hi)/2,rx=(hi-lo)/2;return {v,center,rx:Math.max(.00025,rx),rz:Math.max(.0008,s.radius(center,v))};
  }
  for(let j=0;j<=rows;j++){
   const v=y0+(y1-y0)*(.005+.99*j/rows),q=section(v);const a=[],b=[];
   for(let k=0;k<=n;k++){
    const t=2*Math.PI*k/n-Math.PI/2,u=q.center+q.rx*Math.sin(t),z=s.z+q.rz*Math.cos(t);
    a.push(make(u,v,z,k>n/2));
    // UV seam duplicates the left/right end vertices for the rear hemisphere.
    if(k===0||k===n/2||k===n)b[k]=make(u,v,z,true);
   }ring.push({a,b,q});
  }
  const index=(j,k,back)=>back?(ring[j].b[k]??ring[j].a[k]):ring[j].a[k];
  for(let j=0;j<rows;j++)for(let k=0;k<n;k++){const back=k>=n/2;
   quad(index(j,k,back),index(j+1,k,back),index(j+1,k+1,back),index(j,k+1,back));
  }
  for(const j of [0,rows]){const {q}=ring[j];for(let k=0;k<n;k++){const back=k>=n/2,center=make(q.center,q.v,s.z,back);
   const a=index(j,k,back),b=index(j,k+1,back);if(j===0)indices.push(center,a,b);else indices.push(center,b,a);
  }}
 }else for(let y=0;y<g.ny;y++)for(let x=0;x<g.nx;x++)if(g.has(x,y)){
  const coords=[[x,y],[x,y+1],[x+1,y+1],[x+1,y]];
  const f=coords.map(([a,b])=>vertex(a,b,true)),b=coords.map(([a,b])=>vertex(a,b,false));
  quad(...f);quad(...b.slice().reverse());
  for(const [j,[ox,oy]] of [[-1,0],[0,1],[1,0],[0,-1]].entries())if(!g.has(x+ox,y+oy)){
   const k=(j+1)%4;const v0=coords[j],v1=coords[k];
   // Side wall samples the inferred pigment, not a mirrored front image.
   quad(vertex(...v0,true,true),b[j],b[k],vertex(...v1,true,true));
  }
 }
 const joints=[],weights=[];
 const limb=role.replace(/^sleeve_upper_/,'upper_arm_').replace(/^sleeve_lower_/,'forearm_').replace(/^shoe_/,'foot_');
 const parent=ids.get(cutoutParents[limb]),child=ids.get(childFor[limb]);
 const anchor=anchors[ids.get(limb)??id],end=anchors[child]??[anchor[0],anchor[1]-.06,anchor[2]];
 const axis=end.map((v,i)=>v-anchor[i]),den=Math.max(.0001,axis[0]**2+axis[1]**2+axis[2]**2);
 for(const p of points){
  if(segment.test(role)&&parent!==undefined){
   const t=axis.reduce((n,v,i)=>n+v*(p[i]-anchor[i]),0)/den;
   const a=.48*(1-clamp(t/.25)),b=child===undefined?0:.48*clamp((t-.75)/.25);
   joints.push([id,parent,child??id,id]);weights.push([1-a-b,a,b,0]);
  }else {joints.push([id,id,id,id]);weights.push([1,0,0,0]);}
 }
 const morphs=[];
 function morph(name,fn){morphs.push({name,deltas:points.map(p=>fn(p).map(round))});}
 const cx=((bounds[0]+bounds[2])/2-.5)*aspect,rx=(bounds[2]-bounds[0])*aspect/2;
 const fall=p=>Math.max(0,1-((p[0]-cx)/Math.max(.0001,rx))**2);
 if(/lip$/.test(role)){
  morph('Jaw open',p=>[0,(role==='lower_lip'?-.009:.002)*fall(p),.002*fall(p)]);
  morph('Lip round',p=>[-.28*(p[0]-cx),0,.005*fall(p)]);
  morph('Lip spread',p=>[.18*(p[0]-cx),0,0]);
  morph('Lip seal',p=>[0,(role==='lower_lip'?.003:-.002)*fall(p),0]);
 }
 if(/^(eye_|iris_|lash_)/.test(role)){
  const cy=.5-(bounds[1]+bounds[3])/2;
  morph('Blink '+role.slice(-1),p=>[0,(cy-p[1])*.86,0]);
 }
 if(/^brow_/.test(role))morph('Brow '+role.slice(-1),()=>[0,.005,0]);
 if(role==='head'){
  const cy=.5-bounds[1]-(bounds[3]-bounds[1])*.72;
  morph('Jaw open',p=>[0,-.007*clamp((cy-p[1])/.05),0]);
 }
 const sums=new Map();
 const keys=points.map(p=>p.join(','));for(const k of keys)if(!sums.has(k))sums.set(k,[0,0,0]);
 for(let i=0;i<indices.length;i+=3){const a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]],u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]);
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];for(const k of indices.slice(i,i+3)){const sum=sums.get(keys[k]);n.forEach((q,j)=>sum[j]+=q);}}
 const normals=keys.map(k=>{const n=sums.get(k),length=Math.hypot(...n);return length?n.map(v=>round(v/length)):[0,0,1];});
 return {name:role,node:0,skin:0,points,normals,uv,indices,joints,weights,...(morphs.length?{morphs}:{})};
}
export async function buildWishVolume(actor,{hairProfile='sculpted'}={}){
 if(actor.modelGuide?.schema!=='character-wish-rig/1'||!validWishRig(actor))throw Error('Choose a measured semantic character.');
 const [w,h]=actor.modelGuide.sourceSize,aspect=w/h;
 const regions=new Map(actor.modelGuide.guide.regions.map(r=>[r.role,r]));
 if(!regions.has('head')||!regions.has('torso'))throw Error('Measure the head and torso before building volume.');
 const shapes=new Map([...regions].map(([k,v])=>[k,shape(v,aspect)]));
 // The rear hairstyle is not photographed. Infer a connected fall using the
 // measured front lock length, keeping the source guide immutable.
 const rear=shapes.get('hair_back'),front=shapes.get('hair_front'),torso=shapes.get('torso');
 if(rear&&front&&torso&&front.box[3]>rear.box[3]+.06){
  const [x0,y0,x1,y1]=rear.box,span=x1-x0,center=(x0+x1)/2;
  const end=Math.min(front.box[3]-.012,torso.box[3]+.025);
  if(end>y1+.04){
   // Preserve the crown above the neck, replace only the unobserved rear
   // hem with an inferred taper that stays inside the torso width.
   const cut=y1-(y1-y0)*.22,[lo,hi]=rear.slice(cut);
   const [left,right]=torso.slice(Math.min(end,torso.box[3]-.0001));
   const c=Math.max(left+.03,Math.min(right-.03,center));
   // Build a new guide by sampling the original measured scalp boundary
   // above the cut, then continue its two sides to a rounded lower hem.
   const rows=[];for(let j=0;j<18;j++){const y=y0+.0005+(cut-y0-.0005)*j/17;const [a,b]=rear.slice(y);rows.push([a,b,y]);}
   rows.push([lo*.55+(c-span*.27)*.45,hi*.55+(c+span*.27)*.45,cut+(end-cut)*.40],
    [c-span*.24,c+span*.23,cut+(end-cut)*.73],[c-span*.14,c+span*.13,end-.012],[c-.025,c+.025,end]);
   const inferred=[...rows.map(([a,b,y])=>[a,y]),...rows.slice().reverse().map(([a,b,y])=>[b,y])];
   shapes.set('hair_back',shape({...regions.get('hair_back'),polygon:inferred},aspect));
  }
 }

 const nodes=[],anchors=[],bind=[],parts=[],materials=[],ids=new Map();
 function joint(role){
  if(ids.has(role))return ids.get(role);
  const p=cutoutParents[role],parent=p?joint(p):-1;
  const [u,v]=actor.layers[role].joint.pivot;
  const z=facial.test(role)?shapes.get('head').front(u,v):shapes.get(role)?.z??0;
  const a=[round((u-.5)*aspect),round(.5-v),round(z)],id=nodes.length;
  nodes.push({name:role,parent,translation:a.map((q,i)=>q-(anchors[parent]?.[i]??0))});
  ids.set(role,id);anchors.push(a);bind.push([1,0,0,0,0,1,0,0,0,0,1,0,-a[0],-a[1],-a[2],1]);return id;
 }
 for(const role of Object.keys(actor.layers))joint(role);
 const visibleShapes=new Map([...shapes].filter(([role])=>actor.layers[role]&&!actor.layers[role].controlOnly));
 const anatomical=await buildAnatomicalFace(actor,shapes,regions,aspect,ids);
 const accessories=await buildAnatomicalAccessories(actor,shapes,aspect,ids,anatomical?.earAnchors);
 const appendJoint=(name,parent,p)=>{
  const a=p.map(round),id=nodes.length;nodes.push({name,parent,translation:a.map((x,i)=>x-anchors[parent][i])});anchors.push(a);
  bind.push([1,0,0,0,0,1,0,0,0,0,1,0,-a[0],-a[1],-a[2],1]);return id;
 };
 const groom=await buildWishHair(actor,shapes,regions,aspect,ids,appendJoint,anchors[ids.get('head')],hairProfile);
 const consumed=new Set([...(anatomical?.consumed??[]),...accessories.consumed,...(groom?.consumed??[])]);
 const groups=surfaceChains(visibleShapes).filter(group=>!group.some(r=>consumed.has(r))),built=new Set(),profiles=new Map();
 for(const role of accessories.consumed)built.add(role);
 if(groom){
  groom.consumed.forEach(r=>built.add(r));
  for(const {part,material} of groom.parts){
   let slot=materials.indexOf(material);if(slot<0){slot=materials.length;materials.push(material);}part.material=slot;parts.push(part);
  }
 }
 for(const {part,material} of accessories.parts){
  let slot=materials.indexOf(material);if(slot<0){slot=materials.length;materials.push(material);}part.material=slot;parts.push(part);
 }
 // Rebase each joint after changing its measured attachment point.
 for(const [role,a] of accessories.anchors)anchors[ids.get(role)]=a.map(round);
 for(const [side,g] of Object.entries(anatomical?.globes??{})){
  const {joint,irisRadius,...gaze}=g;anchors[joint]=g.center;nodes[joint].gaze=gaze;
 }
 for(const [id,node] of nodes.entries()){
  const a=anchors[id];node.translation=a.map((v,i)=>v-(anchors[node.parent]?.[i]??0));
  bind[id]=[1,0,0,0,0,1,0,0,0,0,1,0,-a[0],-a[1],-a[2],1];
 }
 if(anatomical){
  anatomical.consumed.forEach(role=>built.add(role));
  for(const {part,material} of anatomical.parts){
   let slot=materials.indexOf(material);if(slot<0){slot=materials.length;materials.push(material);}
   part.material=slot;parts.push(part);
  }
 }
 for(const group of groups){
  const profile=chainProfile(group,shapes,aspect);
  for(const role of group)profiles.set(role,profile);
  for(const {part,material} of await joinedSurface(actor,group,shapes,aspect,ids)){
   part.material=materials.length;parts.push(part);materials.push(material);built.add(part.name);
  }
 }
 for(const [role,r] of regions){
  if(!actor.layers[role]||actor.layers[role].controlOnly||built.has(role))continue;
  const s=shapes.get(role),alpha=detail(role)?await pixels(actor.layers[role].art,128,128,s.box):null;
  const g=grid(r,aspect,alpha);
  const p=mesh(r,g,s,aspect,shapes.get('head'),shapes.get('garment_bodice')??shapes.get('torso'),anchors,ids,profiles.get(role.replace(/^shoe_/,'foot_')));
  p.material=materials.length;parts.push(p);materials.push(await texture(actor,role,s.box));
 }
 if(actor.modelGuide.visible.some(r=>!parts.some(p=>p.name===r)))throw Error('Measure every visible semantic part before making a 3D study.');
 const channels=[['head',.10,1],['forearm_R',-.14,2],['forearm_L',.10,2],['torso',.025,2],['earring_R',.12,2],['earring_L',-.12,2]]
  .filter(([k])=>ids.has(k)).map(([k,a,axis])=>({node:ids.get(k),path:'rotation',mode:'LINEAR',times:[0,1,2,3,4],
   values:[0,a,0,-a,0].map(t=>[0,1,2,3].map(i=>i===3?Math.cos(t/2):i===axis?Math.sin(t/2):0))}));
 const bottom=Math.min(...parts.map(p=>Math.min(...p.points.map(v=>v[1]))));
 const rig={nodes,parts,materials,...(groom?{hairDynamics:groom.dynamics}:{}),skins:[{joints:nodes.map((_,i)=>i),bind}],fit:{center:[0,0,0],size:1,bottom},clips:[{name:'WDD articulation study',channels}]};
 const triangles=validateRig(rig);
 if(triangles>60000)throw Error('Volume exceeds the film binding triangle budget.');
 return {rig,reconstruction:{schema:'wish-character-volume/1',provider:'LS semantic volume',surfaces:parts.length,joints:nodes.length,triangles,
  front:'measured semantic guide and visible artwork',hidden:'inferred anatomical depth and rear pigment',surfaceAssembly:'shared-ring/1',surfaceGroups:anatomical?[...groups,anatomical.parts.filter(({part})=>part.surfaceGroup==='head+facial-anatomy+neck+trunk').map(({part})=>part.name)]:groups,...(anatomical?{facialAnatomy:anatomical.metadata}:{facialAnatomy:{schema:'wish-face-anatomy/1',status:'incomplete measured guide; legacy detail geometry',artistic:'pending'}}),accessoryAnatomy:accessories.metadata,...(groom?{hairGroom:groom.metadata}:{}),rearHair:shapes.get('hair_back')!==rear?'inferred from front lock length':'measured scalp envelope',missingViews:['profile','back','occluded surfaces'],
  approval:'pending',sourceGuide:actor.modelGuide.guide.source}};
}
