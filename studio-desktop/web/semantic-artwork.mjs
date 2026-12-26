import {artworkRoles,bodyArtworkRoles,cutoutParents,cutoutPivot,cutoutChain} from './artwork.mjs';
import {benchmarkGuide,benchmarkMatch,proposedGuide,wishBenchmark} from './character-wish-guide.mjs';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const point=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
const make=(w,h)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas.getContext('2d',{willReadFrequently:true});};
export const wishedFaceRoles=['brow_R','brow_L','eye_R','eye_L','iris_R','iris_L','lash_R','lash_L','nose','upper_lip','lower_lip'];
const needsFill=new Set([...wishedFaceRoles,'earring_R','earring_L','necklace','bracelet_R','bracelet_L','rings_R','rings_L']);
// Explicit target surfaces, not a claim that unobserved anatomy was recovered.
// A patch is attached to the surface behind a moving part, not to the moving
// part's own transform. Only reviewed guide overlaps can be filled.
const occlusionTargets={
 hair_back:['head','torso','garment_bodice'],hair_front:['head','torso','garment_bodice'],
 hair_curl:['head','torso','garment_bodice'],
 head:['torso'],upper_arm_R:['torso','garment_bodice'],upper_arm_L:['torso','garment_bodice'],
 forearm_R:['upper_arm_R'],forearm_L:['upper_arm_L'],hand_R:['forearm_R'],hand_L:['forearm_L'],
 thigh_R:['hips'],thigh_L:['hips'],shin_R:['thigh_R'],shin_L:['thigh_L'],
 foot_R:['shin_R'],foot_L:['shin_L'],shoe_R:['foot_R'],shoe_L:['foot_L']
};
const backOrder=['hair_back','thigh_R','shin_R','foot_R','thigh_L','shin_L','foot_L','shoe_R','shoe_L','hips','garment_skirt','upper_arm_R','forearm_R','hand_R','torso','garment_bodice','upper_arm_L','sleeve_upper_L','forearm_L','sleeve_lower_L','hand_L','sleeve_upper_R','sleeve_lower_R','head','hair_front','hair_curl','ear_R','ear_L','necklace','brow_R','brow_L','eye_R','eye_L','iris_R','iris_L','lash_R','lash_L','nose','upper_lip','lower_lip','earring_R','earring_L','bracelet_R','bracelet_L','rings_R','rings_L'];
export function validWishGuide(guide){
 return guide?.schema==='character-wish-guide/1'&&['measured-benchmark','silhouette-proposal','artist-adjusted'].includes(guide.source)&&
  ['pending','reviewed'].includes(guide.review)&&Array.isArray(guide.regions)&&guide.regions.length>0&&guide.regions.length<=Object.keys(artworkRoles).length&&
  new Set(guide.regions.map(r=>r.role)).size===guide.regions.length&&guide.regions.every(r=>own(artworkRoles,r.role)&&point(r.pivot)&&Array.isArray(r.polygon)&&r.polygon.length>=3&&r.polygon.length<=128&&r.polygon.every(point));
}
export function validWishRig(actor) {
 const g=actor.modelGuide;
 if(g?.schema!=='character-wish-rig/1')return true;
 return actor.illustrated===true&&validWishGuide(g.guide)&&Array.isArray(g.sourceSize)&&g.sourceSize.length===2&&g.sourceSize.every(v=>Number.isInteger(v)&&v>=160&&v<=3072)&&
  Object.keys(bodyArtworkRoles).every(k=>actor.layers?.[k]?.joint)&&
  Array.isArray(g.missingViews)&&g.missingViews.includes('occluded surfaces')&&
  Object.entries(actor.layers??{}).every(([k,v])=>v.joint&&(!cutoutParents[k]||actor.layers[cutoutParents[k]]))&&
  (g.overlapUnderpaint===undefined||Array.isArray(g.overlapUnderpaint)&&g.overlapUnderpaint.every(p=>p&&typeof p.role==='string'&&typeof p.target==='string'&&Number.isInteger(p.pixels)&&p.pixels>0&&actor.layers?.[p.role]?.occlusionPatches?.some(v=>v.target===p.target)))&&
  Object.values(actor.layers??{}).every(v=>(v.occlusionPatches??[]).every(p=>actor.layers[p.target]))&&g.approval==='pending';
}
function extent(image){
 const {width:w,height:h,data}=image;let minX=w,minY=h,maxX=0,maxY=0,count=0;
 for(let i=0;i<w*h;i++)if(data[i*4+3]>=128){const x=i%w,y=Math.floor(i/w);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);count++;}
 if(count<.04*w*h||count>.92*w*h||maxY-minY<h*.62||maxX-minX<w*.18)throw Error('A complete, upright transparent full-body cutout is required. Review the matte and head-to-shoes framing.');
 return [minX/w,minY/h,(maxX-minX+1)/w,(maxY-minY+1)/h];
}
export async function inspectWishSource(url){
 const im=new Image();im.src=url;await im.decode();
 const w=im.naturalWidth,h=im.naturalHeight;
 if(w<160||h<240||w>2048||h>3072||w>h)throw Error('Choose a full-body portrait cutout up to 2048 × 3072.');
 const ctx=make(w,h);ctx.drawImage(im,0,0);
 const source=ctx.getImageData(0,0,w,h),box=extent(source);
 const exact=await benchmarkMatch(url);
 if(exact)return {source,box,guide:benchmarkGuide(),benchmark:true};
 const guide=proposedGuide(box);
 // A generic silhouette does not establish that hair covers a shoulder.
 // Give the proposed arm ownership priority; preserve user-edited and
 // measured guide ordering by applying this only to a new automatic guide.
 const hairRoles=new Set(['hair_front','hair_curl']);
 const hairs=guide.regions.filter(r=>hairRoles.has(r.role));
 const regions=guide.regions.filter(r=>!hairRoles.has(r.role));
 const arm=regions.findIndex(r=>r.role==='upper_arm_R');
 regions.splice(arm,0,...hairs);
 return {source,box,guide:{...guide,regions},benchmark:false};
}
function polygon(ctx,r,w,h){
 ctx.clearRect(0,0,w,h);ctx.beginPath();
 r.polygon.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](x*w,y*h));
 ctx.closePath();ctx.fillStyle='#fff';ctx.fill();
}
// Reconstruct the hidden *2D* background from the closest parent boundary.
// Sample all directions instead of copying a single nearest pixel (which left
// visible radial streaks), then diffuse the interior while holding boundary
// colours fixed. These pixels are inferred and are not recovered anatomy.
const directions=[[0,-1],[-1,0],[1,0],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]],cardinal=directions.slice(0,4);
function inferredColor(data,owners,w,h,x,y,parent){
 let total=0,r=0,g=0,b=0;
 for(const [dx,dy] of directions)for(let d=2;d<=120;d+=2){
  const X=x+dx*d,Y=y+dy*d;if(X<0||Y<0||X>=w||Y>=h)break;
  const j=Y*w+X,k=j*4;if(owners[j]!==parent||data[k+3]<180)continue;
  const weight=1/Math.pow(d*Math.hypot(dx,dy)+4,1.7);
  r+=data[k]*weight;g+=data[k+1]*weight;b+=data[k+2]*weight;total+=weight;break;
 }
 return total?[r/total,g/total,b/total,255]:null;
}
function smoothPatch(layer,data,owners,parent,w,h,group,allowed=null){
 const d=layer.data,active=[];
 let x0=w,y0=h,x1=0,y1=0;
 for(let i=0;i<owners.length;i++){
  if(!group[owners[i]]||!data[i*4+3]||(allowed&&!allowed[i]))continue;
  const x=i%w,y=(i-x)/w,C=inferredColor(data,owners,w,h,x,y,parent);
  if(!C)continue;
  d.set(C,i*4);active.push(i);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
 }
 if(!active.length)return 0;
 // Jacobi passes eliminate nearest-neighbour stripes. Only inferred pixels
 // are ever altered. Keep actual source pixels at known parent boundaries.
 const X=Math.max(0,x0-1),Y=Math.max(0,y0-1),W=Math.min(w-1,x1+1)-X+1,H=Math.min(h-1,y1+1)-Y+1;
 let from=new Float32Array(W*H*3),to=new Float32Array(from.length),known=new Uint8Array(W*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=(Y+y)*w+X+x,j=y*W+x,k=i*4;
  if(d[k+3]){known[j]=1;from.set(d.subarray(k,k+3),j*3);}
  else if(owners[i]===parent&&data[k+3]>180){known[j]=1;from.set(data.subarray(k,k+3),j*3);}
 }
 const local=active.map(i=>((i/w|0)-Y)*W+(i%w-X));
 for(let pass=0;pass<56;pass++){
  to.set(from);
  for(const j of local){
   const x=j%W,y=(j-x)/W;let n=0,r=0,g=0,b=0;
   for(const [dx,dy] of cardinal){
    if(x+dx<0||x+dx>=W||y+dy<0||y+dy>=H)continue;
    const q=j+dx+dy*W;if(!known[q])continue;const p=q*3;n++;r+=from[p];g+=from[p+1];b+=from[p+2];
   }
   if(n){to[j*3]=r/n;to[j*3+1]=g/n;to[j*3+2]=b/n;}
  }
  [from,to]=[to,from];
 }
 active.forEach((i,j)=>{const k=local[j]*3;for(let c=0;c<3;c++)d[i*4+c]=from[k+c];});
 return active.length;
}
export async function separateWishArtwork(url,base,guide=null){
 const {source,box,guide:proposal,benchmark}=await inspectWishSource(url);
 guide=guide??proposal;
 if(!validWishGuide(guide))throw Error('Invalid character region guide.');
 const {width:w,height:h,data}=source,roles=Object.keys(artworkRoles),ids=new Map(roles.map((k,i)=>[k,i]));
 const owners=new Uint8Array(w*h);owners.fill(ids.get('torso'));
 const mask=make(w,h),out=make(w,h);out.putImageData(source,0,0);
 const original=out.canvas.toDataURL('image/png');
 // Disjoint ownership makes the rest pose lossless; the guide is ordered from
 // broad surfaces to smaller overlapping semantic details.
 for(const r of guide.regions){
  polygon(mask,r,w,h);const a=mask.getImageData(0,0,w,h).data,k=ids.get(r.role);
  for(let i=0;i<owners.length;i++)if(a[4*i+3]>=128)owners[i]=k;
 }
 const counts=Object.fromEntries(roles.map(k=>[k,0]));
 for(let i=0;i<owners.length;i++)if(data[4*i+3])counts[roles[owners[i]]]++;
 const byRole=new Map(guide.regions.map(r=>[r.role,r]));
 const descendant=(child,parent)=>{for(let r=child;r;r=cutoutParents[r])if(r===parent)return true;return false;};
 const layerImage=out.createImageData(w,h),pixels=new Uint32Array(data.buffer),dest=new Uint32Array(layerImage.data.buffer);
 const layers={},visible=[],inferred=[],overlapUnderpaint=[];
 function allocate(id){
  if(layers[id])return;
  const parent=cutoutParents[id];if(parent)allocate(parent);
  const k=ids.get(id),count=counts[id],region=byRole.get(id);
  dest.fill(0);
  if(count)for(let i=0;i<owners.length;i++)if(owners[i]===k)dest[i]=pixels[i];
  out.putImageData(layerImage,0,0);
  const layer={art:out.canvas.toDataURL('image/png'),x:0,y:0,scaleX:1,scaleY:1,depth:id.startsWith('hair')?5:id.startsWith('earring')?4:0,opacity:1,
   joint:{pivot:region?.pivot??cutoutPivot(id),rotation:0}};
  if(count)visible.push(id);else layer.controlOnly=true;
  if(count&&parent&&needsFill.has(id)){
   dest.fill(0);
   // Cover whole eye and mouth groups so adjacent features cannot expose a
   // second independently sampled patch with a different colour seam.
   const group=roles.map((r,i)=>i===k||(/^eye_/.test(id)&&descendant(r,id))||(id==='upper_lip'&&r==='lower_lip'));
   const restored=smoothPatch(layerImage,data,owners,ids.get(parent),w,h,group);
   if(restored){out.putImageData(layerImage,0,0);layer.underpaint=out.canvas.toDataURL('image/png');inferred.push(id);}
  }
  // The old detail underpaint remains unchanged. New overlaps are bounded by
  // the target's authored region and a narrow radius at body joints. Use
  // actual neighbouring target pixels; if none exist, record no patch.
  if(count&&region&&occlusionTargets[id]){
   const patches=[];
   // The torso guide overlaps the jacket guide. The more specific garment
   // region wins; do not sample bare skin into areas of opaque clothing.
   const garmentRegion=byRole.get('garment_bodice');
   let garmentMask=null;
   if(garmentRegion&&occlusionTargets[id].includes('garment_bodice')){
    polygon(mask,garmentRegion,w,h);
    garmentMask=mask.getImageData(0,0,w,h).data;
   }
   for(const target of occlusionTargets[id]){
    const targetRegion=byRole.get(target);
    if(!targetRegion||!counts[target])continue;
    polygon(mask,targetRegion,w,h);const a=mask.getImageData(0,0,w,h).data;
    const allowed=new Uint8Array(w*h),radius=Math.max(12,Math.min(w,h)*.07);
    const [px,py]=region.pivot.map((v,j)=>v*(j?h:w));
    for(let i=0;i<allowed.length;i++){
     if(a[i*4+3]<128||owners[i]!==k||(target==='torso'&&garmentMask?.[i*4+3]>=128))continue;
     if(!id.startsWith('hair')&&Math.hypot(i%w-px,Math.floor(i/w)-py)>radius)continue;
     allowed[i]=1;
    }
    dest.fill(0);
    const restored=smoothPatch(layerImage,data,owners,ids.get(target),w,h,roles.map((r,i)=>i===k),allowed);
    if(!restored)continue;
    out.putImageData(layerImage,0,0);
    patches.push({target,art:out.canvas.toDataURL('image/png')});
    overlapUnderpaint.push({role:id,target,pixels:restored});
   }
   if(patches.length)layer.occlusionPatches=patches;
   // For an articulated seam, carry a small overlapping cap of actual
   // adjacent texture along with the moving child. Caps only render when the
   // joint changes, preserving an exact rest-pose reconstruction.
   if(!id.startsWith('hair')&&!id.startsWith('shoe')&&id!=='head'){
    const parents=new Set(occlusionTargets[id].map(t=>ids.get(t)));
    const [px,py]=region.pivot.map((v,j)=>v*(j?h:w)),radius=Math.max(8,Math.min(w,h)*.035);
    let n=0;dest.fill(0);
    const x0=Math.max(0,Math.floor(px-radius)),x1=Math.min(w-1,Math.ceil(px+radius));
    const y0=Math.max(0,Math.floor(py-radius)),y1=Math.min(h-1,Math.ceil(py+radius));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
     const i=y*w+x;if(!parents.has(owners[i])||!data[i*4+3]||Math.hypot(x-px,y-py)>radius)continue;
     dest[i]=pixels[i];n++;
    }
    if(n){out.putImageData(layerImage,0,0);layer.jointOverlap=out.canvas.toDataURL('image/png');}
   }
  }
  layers[id]=layer;
 }
 for(const id of roles)if(counts[id]||own(bodyArtworkRoles,id))allocate(id);
 const required=wishedFaceRoles.filter(k=>!visible.includes(k));
 // A downstream joint is not evidence of its parent surface: a visible
 // forearm cannot make an empty upper-arm layer complete. Only a directly
 // attached covering plate that represents the same articulated surface
 // may satisfy the visible-plate check. Hidden anatomy is still unobserved.
 const coverings={hips:'garment_skirt',torso:'garment_bodice',upper_arm_R:'sleeve_upper_R',
  upper_arm_L:'sleeve_upper_L',forearm_R:'sleeve_lower_R',forearm_L:'sleeve_lower_L',
  foot_R:'shoe_R',foot_L:'shoe_L'};
 const bodyMissing=Object.keys(bodyArtworkRoles).filter(k=>!visible.includes(k)&&!visible.includes(coverings[k]));
 const head=byRole.get('head'),upper=byRole.get('upper_lip'),lower=byRole.get('lower_lip');
 const mouth=upper&&lower?[(upper.pivot[0]+lower.pivot[0])/2,(upper.pivot[1]+lower.pivot[1])/2]:[.5,.37];
 let width=upper?Math.max(...upper.polygon.map(p=>p[0]))-Math.min(...upper.polygon.map(p=>p[0])):.1;
 const actor={...base,art:original,layers,illustrated:true,layerMode:'flat',mouth,mouthWidth:clamp(width,.03,.35),
  modelGuide:{schema:'character-wish-rig/1',sourceSize:[w,h],guide,benchmark:benchmark?wishBenchmark.sourceSHA256:null,
   underpaintMethod:'harmonic-v2',visible,controlOnly:Object.keys(layers).filter(k=>layers[k].controlOnly),inferredUnderpaint:inferred,overlapUnderpaint,
   missingFace:required,missingBody:bodyMissing,missingViews:['profile','back','occluded surfaces'],approval:'pending'}};
 if(!validWishRig(actor))throw Error('Character contains an invalid joint or guide.');
 return actor;
}
// Draw from the same saved layer graph in the cast monitor and in the actual
// stage/export renderer. Editor offset, scale, and keyed rotations are inherited.
function expression(role,face,speech){
 const blink=clamp(face.blink||0),gaze=clamp(face.gaze||0,-1,1),brow=clamp(face.brow||0,-1,1),open=clamp(speech?.[0]||0);
 const wide=clamp(speech?.[1]??1,.6,1.4);
 if(/^eye_/.test(role))return [0,0,1,Math.max(.07,1-blink*.93),0];
 if(/^iris_/.test(role))return [gaze*.005,(face.gazeDown||0)*.004,1,1,0];
 if(/^brow_/.test(role))return [0,-brow*.008,1,1,0];
 // Lip articulation is a fixed-corner texture deformation in drawLip, not
 // translation of the entire lip polygon. Keep editor transforms independent.
 if(role==='upper_lip'||role==='lower_lip')return [0,0,1,1,0];
 return [0,0,1,1,0];
}
const guideRegion=(actor,role)=>actor.modelGuide?.guide?.regions.find(r=>r.role===role);
function corners(actor,role,w,h){
 const r=guideRegion(actor,role);if(!r)return null;
 const p=r.polygon.map(([x,y])=>[x*w,y*h]);
 const l=Math.min(...p.map(q=>q[0])),rr=Math.max(...p.map(q=>q[0])),span=rr-l;
 if(span<1)return null;
 const midpoint=arr=>[arr.reduce((v,q)=>v+q[0],0)/arr.length,arr.reduce((v,q)=>v+q[1],0)/arr.length];
 return [midpoint(p.filter(q=>q[0]<=l+span*.035)),midpoint(p.filter(q=>q[0]>=rr-span*.035))];
}
function eyeAngle(actor,role,w,h){
 const c=corners(actor,role,w,h);return c?Math.atan2(c[1][1]-c[0][1],c[1][0]-c[0][0]):0;
}
function mouthShape(actor,w,h){
 const a=corners(actor,'upper_lip',w,h),b=corners(actor,'lower_lip',w,h);
 if(!a||!b)return null;
 const L=[(a[0][0]+b[0][0])/2,(a[0][1]+b[0][1])/2],R=[(a[1][0]+b[1][0])/2,(a[1][1]+b[1][1])/2];
 return {L,R,span:R[0]-L[0]};
}
function mouthMotion(speech){
 return {open:clamp(speech?.[0]||0),wide:clamp(speech?.[1]??1,.6,1.4)};
}
function movingMouth(speech){const m=mouthMotion(speech);return m.open>.015||Math.abs(m.wide-1)>.015;}
function lipShift(role,shape,w,h,x,speech){
 const {open,wide}=mouthMotion(speech),u=clamp((x-shape.L[0])/Math.max(1,shape.span)),fall=Math.sin(Math.PI*u);
 const dy=(role==='upper_lip'?-Math.min(h*.003,shape.span*.055):Math.min(h*.014,shape.span*.25))*open*fall;
 return [(wide-1)*shape.span*.12*Math.sin(2*Math.PI*u)*-1,dy];
}
function verticalBounds(region,x,w,h){
 const hits=[],p=region.polygon;
 for(let i=0;i<p.length;i++){
  const [a,b]=p[i],[c,d]=p[(i+1)%p.length],l=a*w,r=c*w;
  if((l<=x&&x<r)||(r<=x&&x<l))hits.push((b+(d-b)*(x-l)/(r-l))*h);
 }
 return hits.length?[Math.min(...hits),Math.max(...hits)]:null;
}
function drawCavity(ctx,actor,w,h,speech){
 const shape=mouthShape(actor,w,h),{open}=mouthMotion(speech);if(!shape||open<.015)return;
 const upper=guideRegion(actor,'upper_lip'),lower=guideRegion(actor,'lower_lip');if(!upper||!lower)return;
 const top=[],bottom=[],{L,R,span}=shape;
 for(let i=0;i<=48;i++){
  const x=L[0]+span*i/48,a=verticalBounds(upper,x,w,h),b=verticalBounds(lower,x,w,h);
  if(!a||!b)continue;
  const [dx,dy]=lipShift('upper_lip',shape,w,h,x,speech),[,by]=lipShift('lower_lip',shape,w,h,x,speech);
  top.push([x+dx,a[1]+dy-1]);bottom.push([x+dx,b[0]+by+1]);
 }
 if(top.length<2)return;
 const minY=Math.min(...top.map(p=>p[1])),maxY=Math.max(...bottom.map(p=>p[1]));
 if(maxY<=minY)return;
 const grad=ctx.createLinearGradient(0,minY,0,maxY);
 grad.addColorStop(0,'#32131b');grad.addColorStop(.52,'#160a0e');grad.addColorStop(1,'#642d38');
 ctx.fillStyle=grad;ctx.beginPath();ctx.moveTo(...L);for(const p of top)ctx.lineTo(...p);ctx.lineTo(...R);
 for(const p of bottom.reverse())ctx.lineTo(...p);ctx.closePath();ctx.fill();
}
const lipPixels=new WeakMap();
function drawLip(ctx,actor,role,img,w,h,speech){
 const r=guideRegion(actor,role);
 if(!r||!movingMouth(speech)){ctx.drawImage(img,0,0,w,h);return;}
 const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height,shape=mouthShape(actor,iw,ih);
 if(!shape){ctx.drawImage(img,0,0,w,h);return;}
 // Inverse resample one compact texture patch per lip. Premultiplied bilinear
 // interpolation eliminates visible stripes from the earlier strip renderer.
 const x0=Math.max(0,Math.floor(Math.min(...r.polygon.map(p=>p[0]))*iw)-2),x1=Math.min(iw,Math.ceil(Math.max(...r.polygon.map(p=>p[0]))*iw)+2);
 const y0=Math.max(0,Math.floor(Math.min(...r.polygon.map(p=>p[1]))*ih)-2),y1=Math.min(ih,Math.ceil(Math.max(...r.polygon.map(p=>p[1]))*ih)+2);
 if(x1<=x0||y1<=y0)return;
 const sw=x1-x0,sh=y1-y0;
 let cached=lipPixels.get(img);
 const key=[x0,y0,sw,sh].join(':');
 if(!cached||cached.key!==key){
  const src=make(sw,sh);src.drawImage(img,x0,y0,sw,sh,0,0,sw,sh);cached={key,bytes:src.getImageData(0,0,sw,sh).data};lipPixels.set(img,cached);
 }
 const px=Math.ceil(shape.span*.08)+3,py=Math.ceil(Math.min(ih*.014,shape.span*.25))+3,left=x0-px,top=y0-py,W=sw+px*2,H=sh+py*2;
 const out=make(W,H),frame=out.createImageData(W,H),d=frame.data,source=cached.bytes;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const targetX=left+x+.5;let u=targetX;
  for(let i=0;i<4;i++)u=targetX-lipShift(role,shape,iw,ih,u,speech)[0];
  const [,dy]=lipShift(role,shape,iw,ih,u,speech),v=top+y+.5-dy;
  const fx=u-x0-.5,fy=v-y0-.5,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy;
  let alpha=0,red=0,green=0,blue=0;
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){
   const X=ix+i,Y=iy+j;if(X<0||X>=sw||Y<0||Y>=sh)continue;
   const k=(Y*sw+X)*4,t=(i?tx:1-tx)*(j?ty:1-ty)*source[k+3];
   alpha+=t;red+=source[k]*t;green+=source[k+1]*t;blue+=source[k+2]*t;
  }
  if(alpha>0){const k=4*(y*W+x);d[k]=red/alpha;d[k+1]=green/alpha;d[k+2]=blue/alpha;d[k+3]=alpha;}
 }
 out.putImageData(frame,0,0);
 ctx.drawImage(out.canvas,left*w/iw,top*h/ih,W*w/iw,H*h/ih);
}
function drawClosedLid(ctx,actor,role,w,h,blink){
 const c=corners(actor,role,w,h);if(!c)return;
 const [L,R]=c,span=Math.hypot(R[0]-L[0],R[1]-L[1]);
 const alpha=clamp((blink-.67)/.26);
 if(!alpha)return;
 ctx.save();ctx.globalAlpha*=alpha;ctx.lineCap='round';ctx.lineJoin='round';
 // Inferred closed crease; restrained dark brown, not a new photographed eye.
 const y=(L[1]+R[1])/2,mid=(L[0]+R[0])/2;
 ctx.beginPath();ctx.moveTo(...L);ctx.quadraticCurveTo(mid,y+span*.13,...R);
 ctx.strokeStyle='#5b3429';ctx.lineWidth=Math.max(1,span*.035);ctx.stroke();
 ctx.beginPath();ctx.moveTo(...L);ctx.quadraticCurveTo(mid,y+span*.10,...R);
 ctx.strokeStyle='#281820';ctx.lineWidth=Math.max(.8,span*.018);ctx.stroke();
 ctx.restore();
}
function transform(ctx,actor,role,w,h,time,face,speech){
 const chain=[];for(let r=role;r;r=cutoutParents[r])if(actor.layers[r])chain.unshift(r);
 for(const r of chain){
  const l=actor.layers[r],p=l.joint.pivot;
  const last=cutoutChain(actor.layers,r,time).at(-1);
  const [x,y,sx,sy,angle]=expression(r,face,speech);
  ctx.translate((l.x+x)*w,(l.y+y)*h);ctx.translate(p[0]*w,p[1]*h);
  ctx.rotate((last?.angle??0)+angle);
  const axis=/^eye_/.test(r)?eyeAngle(actor,r,w,h):0;
  ctx.rotate(axis);ctx.scale((l.scaleX??1)*sx,(l.scaleY??1)*sy);ctx.rotate(-axis);
  ctx.translate(-p[0]*w,-p[1]*h);
 }
}
function changed(actor,layer,role,face,speech,time){
 const [x,y,sx,sy]=expression(role,face,speech);
 return !!(layer.x||layer.y||layer.opacity!==1||Math.abs(cutoutChain(actor.layers,role,time).at(-1)?.angle??0)>1e-6||(layer.scaleX??1)!==1||(layer.scaleY??1)!==1||x||y||sx!==1||sy!==1);
}
export function drawWishArtwork(ctx,actor,images,w,h,t,face={},speech=[0,1],pan=0){
 for(const role of backOrder){
  const layer=actor.layers[role];if(!layer||layer.controlOnly)continue;
  const img=images.get(layer.art);if(!img)continue;
  const patch=images.get(layer.underpaint),blink=clamp(face.blink||0);
  const isLip=role==='upper_lip'||role==='lower_lip',isEye=/^eye_/.test(role),isEyeChild=/^(iris|lash)_/.test(role);
  const activated=(isLip&&movingMouth(speech))||changed(actor,layer,role,face,speech,t);
  if(activated)for(const fill of layer.occlusionPatches??[]){
   const texture=images.get(fill.art);if(!texture)continue;
   ctx.save();transform(ctx,actor,fill.target,w,h,t,face,speech);
   ctx.drawImage(texture,0,0,w,h);ctx.restore();
  }
  if(patch&&(role!=='lower_lip'||!movingMouth(speech))&&!(isEyeChild&&blink>.03)&&activated){
   ctx.save();if(cutoutParents[role])transform(ctx,actor,cutoutParents[role],w,h,t,face,speech);
   ctx.drawImage(patch,0,0,w,h);ctx.restore();
  }
  if(role==='upper_lip'&&movingMouth(speech)){
   ctx.save();transform(ctx,actor,'head',w,h,t,face,speech);
   if(actor.modelGuide.underpaintMethod!=='harmonic-v2'){const old=images.get(actor.layers.lower_lip?.underpaint);if(old)ctx.drawImage(old,0,0,w,h);}
   drawCavity(ctx,actor,w,h,speech);ctx.restore();
  }
  if(isEye&&blink>.67){
   ctx.save();transform(ctx,actor,'head',w,h,t,face,speech);drawClosedLid(ctx,actor,role,w,h,blink);ctx.restore();
  }
  if((isEye||isEyeChild)&&blink>=.93)continue;
  if(!layer.opacity)continue;
  ctx.save();ctx.globalAlpha*=layer.opacity*((isEye||isEyeChild)&&blink>.67?1-clamp((blink-.67)/.26):1);transform(ctx,actor,role,w,h,t,face,speech);
  if(actor.layerMode==='depth')ctx.translate(pan*layer.depth,0);
  const cap=activated?images.get(layer.jointOverlap):null;if(cap)ctx.drawImage(cap,0,0,w,h);
  let drawn=img;
  const mask=images.get(layer.mask);
  if(mask){
   const stencil=make(img.naturalWidth||img.width,img.naturalHeight||img.height);
   stencil.drawImage(img,0,0);stencil.globalCompositeOperation='destination-in';
   stencil.drawImage(mask,0,0,stencil.canvas.width,stencil.canvas.height);drawn=stencil.canvas;
  }
  if(isLip)drawLip(ctx,actor,role,drawn,w,h,speech);else ctx.drawImage(drawn,0,0,w,h);ctx.restore();
 }
}
export function wishArtSources(actor){
 return Object.values(actor.layers??{}).flatMap(l=>[l.art,l.mask,l.underpaint,l.jointOverlap,...(l.occlusionPatches??[]).map(p=>p.art)].filter(Boolean));
}
export async function decodeWishArtwork(actor){
 const images=new Map();
 await Promise.all([...new Set([actor.art,...wishArtSources(actor)])].map(async art=>{const im=new Image();im.src=art;await im.decode();images.set(art,im);}));
 return images;
}
