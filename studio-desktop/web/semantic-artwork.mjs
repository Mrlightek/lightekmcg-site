import {artworkRoles,bodyArtworkRoles,cutoutParents,cutoutPivot,cutoutChain} from './artwork.mjs';
import {benchmarkGuide,benchmarkMatch,proposedGuide,wishBenchmark} from './character-wish-guide.mjs';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const point=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
const make=(w,h)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas.getContext('2d',{willReadFrequently:true});};
export const wishedFaceRoles=['brow_R','brow_L','eye_R','eye_L','iris_R','iris_L','lash_R','lash_L','nose','upper_lip','lower_lip'];
const needsFill=new Set([...wishedFaceRoles,'earring_R','earring_L','necklace','bracelet_R','bracelet_L','rings_R','rings_L']);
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
  g.approval==='pending';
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
 return {source,box,guide:exact?benchmarkGuide():proposedGuide(box),benchmark:exact};
}
function polygon(ctx,r,w,h){
 ctx.clearRect(0,0,w,h);ctx.beginPath();
 r.polygon.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](x*w,y*h));
 ctx.closePath();ctx.fillStyle='#fff';ctx.fill();
}
const inferredColor=(data,owners,w,h,x,y,role,parent)=>{
 // Nearest visible parent pixels around the boundary. This is only a flat
 // local color reconstruction, never an inferred 3D face or invisible anatomy.
 for(let d=2;d<=160;d+=2)for(const [dx,dy] of [[0,-d],[-d,0],[d,0],[0,d],[-d,-d],[d,-d],[-d,d],[d,d]]){
  const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;
  const i=Y*w+X;if(owners[i]===parent&&data[i*4+3]>180)return [data[i*4],data[i*4+1],data[i*4+2],255];
 }
 return null;
};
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
 const layers={},visible=[],inferred=[];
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
   dest.fill(0);let restored=0;
   // Cover the entire eye group, including iris and lashes, underneath a blink.
   const group=roles.map((r,i)=>i===k||(/^eye_/.test(id)&&descendant(r,id)));
   for(let i=0;i<owners.length;i++){
    if(!group[owners[i]]||!data[i*4+3])continue;
    const shade=inferredColor(data,owners,w,h,i%w,Math.floor(i/w),k,ids.get(parent));
    if(shade){layerImage.data.set(shade,i*4);restored++;}
   }
   if(restored){out.putImageData(layerImage,0,0);layer.underpaint=out.canvas.toDataURL('image/png');inferred.push(id);}
  }
  layers[id]=layer;
 }
 for(const id of roles)if(counts[id]||own(bodyArtworkRoles,id))allocate(id);
 const required=wishedFaceRoles.filter(k=>!visible.includes(k));
 const bodyMissing=Object.keys(bodyArtworkRoles).filter(k=>!visible.includes(k)&&!visible.some(v=>cutoutParents[v]===k));
 const head=byRole.get('head'),upper=byRole.get('upper_lip'),lower=byRole.get('lower_lip');
 const mouth=upper&&lower?[(upper.pivot[0]+lower.pivot[0])/2,(upper.pivot[1]+lower.pivot[1])/2]:[.5,.37];
 let width=upper?Math.max(...upper.polygon.map(p=>p[0]))-Math.min(...upper.polygon.map(p=>p[0])):.1;
 const actor={...base,art:original,layers,illustrated:true,layerMode:'flat',mouth,mouthWidth:clamp(width,.03,.35),
  modelGuide:{schema:'character-wish-rig/1',sourceSize:[w,h],guide,benchmark:benchmark?wishBenchmark.sourceSHA256:null,
   visible,controlOnly:Object.keys(layers).filter(k=>layers[k].controlOnly),inferredUnderpaint:inferred,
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
 if(role==='upper_lip')return [0,-open*.002,wide,1,0];
 if(role==='lower_lip')return [0,open*.014,wide,1,0];
 return [0,0,1,1,0];
}
function transform(ctx,actor,role,w,h,time,face,speech){
 const chain=[];for(let r=role;r;r=cutoutParents[r])if(actor.layers[r])chain.unshift(r);
 for(const r of chain){
  const l=actor.layers[r],p=l.joint.pivot;
  const last=cutoutChain(actor.layers,r,time).at(-1);
  const [x,y,sx,sy,angle]=expression(r,face,speech);
  ctx.translate((l.x+x)*w,(l.y+y)*h);ctx.translate(p[0]*w,p[1]*h);
  ctx.rotate((last?.angle??0)+angle);ctx.scale((l.scaleX??1)*sx,(l.scaleY??1)*sy);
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
  const patch=images.get(layer.underpaint);
  if(patch&&role!=='lower_lip'&&changed(actor,layer,role,face,speech,t)){
   ctx.save();if(cutoutParents[role])transform(ctx,actor,cutoutParents[role],w,h,t,face,speech);
   ctx.drawImage(patch,0,0,w,h);ctx.restore();
  }
  if(role==='upper_lip'){
   const lower=actor.layers.lower_lip,lowerPatch=images.get(lower?.underpaint);
   if(lowerPatch&&changed(actor,lower,'lower_lip',face,speech,t)){ctx.save();transform(ctx,actor,'head',w,h,t,face,speech);ctx.drawImage(lowerPatch,0,0,w,h);ctx.restore();}
  }
  if(role==='upper_lip'&&speech?.[0]>.02){
   const [x,y]=actor.mouth,r=actor.mouthWidth/2,opening=clamp(speech[0]);
   ctx.save();transform(ctx,actor,'head',w,h,t,face,speech);
   ctx.fillStyle='#371923';ctx.beginPath();ctx.ellipse(x*w,(y+opening*.005)*h,r*w*.88,opening*.010*h,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  if(!layer.opacity)continue;
  ctx.save();ctx.globalAlpha*=layer.opacity;transform(ctx,actor,role,w,h,t,face,speech);
  if(actor.layerMode==='depth')ctx.translate(pan*layer.depth,0);
  let drawn=img;
  const mask=images.get(layer.mask);
  if(mask){
   const stencil=make(img.naturalWidth||img.width,img.naturalHeight||img.height);
   stencil.drawImage(img,0,0);stencil.globalCompositeOperation='destination-in';
   stencil.drawImage(mask,0,0,stencil.canvas.width,stencil.canvas.height);drawn=stencil.canvas;
  }
  ctx.drawImage(drawn,0,0,w,h);ctx.restore();
 }
}
export function wishArtSources(actor){
 return Object.values(actor.layers??{}).flatMap(l=>[l.art,l.mask,l.underpaint].filter(Boolean));
}
export async function decodeWishArtwork(actor){
 const images=new Map();
 await Promise.all([...new Set([actor.art,...wishArtSources(actor)])].map(async art=>{const im=new Image();im.src=art;await im.decode();images.set(art,im);}));
 return images;
}
