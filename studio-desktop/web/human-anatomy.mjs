import {partCage} from './anatomy-library.mjs';
// Editable anatomical control cages. Coordinates are in the authored human
// painter's rest space; their deformations affect every intersecting art layer
// and the skeletal rest pivots, not an overlay or a screen-space decoration.
const face=(id,label,x,y,rx,ry)=>({id,label,group:'face',x,y,rx,ry,head:true});
const body=(id,label,x,y,rx,ry)=>({id,label,group:'body',x,y,rx,ry,head:false});
export const anatomyRegions=Object.freeze([
 face('forehead','Forehead',360,111,34,18),
 face('brow_l','Screen-left eyebrow',328,137,21,7),face('brow_r','Screen-right eyebrow',399,138,19,7),
 face('eye_l','Screen-left eye',328,156,22,10),face('eye_r','Screen-right eye',400,156,20,10),
 face('nose','Nose',373,177,20,23),
 face('cheek_l','Screen-left cheek',321,191,24,19),face('cheek_r','Screen-right cheek',414,189,19,21),
 face('mouth','Lips',374,213,25,10),face('jaw','Jawline',359,232,51,20),
 face('chin','Chin',359,247,26,10),face('ear','Visible ear',276,170,13,22),
 body('neck','Neck',350,270,31,25),
 body('shoulder_l','Screen-left shoulder',270,292,24,23),body('shoulder_r','Screen-right shoulder',426,297,24,23),
 body('upper_arm_l','Screen-left upper arm',239,365,25,54),body('upper_arm_r','Screen-right upper arm',452,365,24,54),
 body('forearm_l','Screen-left forearm',229,485,20,48),body('forearm_r','Screen-right forearm',454,485,23,48),
 body('hand_l','Screen-left hand',219,583,24,34),body('hand_r','Screen-right hand',431,579,22,27),
 body('torso','Torso',351,385,70,72),body('waist','Waist',351,485,64,20),
 body('hips','Hips / dress',358,605,96,73),body('hem','Skirt hem',359,983,103,23),
 body('shin_l','Screen-left ankle',320,1048,20,26),body('shin_r','Screen-right ankle',392,1048,20,26),
 body('foot_l','Screen-left foot',326,1100,28,16),body('foot_r','Screen-right foot',409,1100,30,16)
]);
export const anatomyHandles=Object.freeze({nw:[-1,-1],n:[0,-1],ne:[1,-1],w:[-1,0],center:[0,0],e:[1,0],sw:[-1,1],s:[0,1],se:[1,1]});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const LIMIT=.34;
export function validateAnatomy(group,geometry){
 if(!geometry||typeof geometry!=='object'||Array.isArray(geometry))throw Error('Invalid anatomical geometry.');
 for(const [id,shape] of Object.entries(geometry)){
  if(!anatomyRegions.some(r=>r.id===id&&r.group===group)||!shape||typeof shape!=='object'||Array.isArray(shape))
   throw Error('Unknown anatomical region.');
  for(const [handle,v] of Object.entries(shape)){
   if(!Object.prototype.hasOwnProperty.call(anatomyHandles,handle)||!Array.isArray(v)||v.length!==2||!v.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=LIMIT))
    throw Error('Invalid anatomical control point.');
  }
 }
 return geometry;
}
// Center moves the region. Perimeter handles independently reshape its local
// geometry. The outer boundary remains fixed, so the edit blends into adjacent
// tissue / clothing rather than tearing the layer at the cage edge.
export function updateAnatomy(geometry,id,handle,delta){
 const next=JSON.parse(JSON.stringify(geometry??{}));if(!handle){delete next[id];return next;}
 if(!Object.prototype.hasOwnProperty.call(anatomyHandles,handle))throw Error('Unknown anatomical handle.');
 const shape=next[id]??{},old=shape[handle]??[0,0];
 shape[handle]=old.map((v,i)=>clamp(v+delta[i],-LIMIT,LIMIT));
 next[id]=shape;return next;
}
function combinedCage(params,id){
 const built=partCage(params,id),custom=params.geometry?.[id]??{},next={...built};
 for(const [key,v] of Object.entries(custom)){const b=built[key]??[0,0];next[key]=v.map((n,i)=>clamp(n+b[i],-LIMIT,LIMIT));}
 return next;
}
export function projectAnatomy(params,transform,scale=1,ox=0,oy=0){
 return anatomyRegions.map(r=>{
  const [x,y]=transform(r.x,r.y,r.head),[ex]=transform(r.x+r.rx,r.y,r.head),[,ey]=transform(r.x,r.y+r.ry,r.head);
  return {...r,x:x*scale+ox,y:y*scale+oy,rx:Math.abs(ex-x)*scale,ry:Math.abs(ey-y)*scale,shape:combinedCage(params[r.group],r.id)};
 });
}
const smooth=t=>t*t*(3-2*t);
function vectorAt(r,x,y,out){
 const u=(x-r.x)/r.rx,v=(y-r.y)/r.ry;
 if(Math.abs(u)>=2||Math.abs(v)>=2)return;
 const ix=Math.floor(u),iy=Math.floor(v),a=smooth(u-ix),b=smooth(v-iy),center=r.shape.center??[0,0];
 for(let j=0;j<2;j++)for(let i=0;i<2;i++){
  const gx=ix+i,gy=iy+j;if(Math.abs(gx)>1||Math.abs(gy)>1)continue;
  const h=gy===-1?['nw','n','ne'][gx+1]:gy===0?['w','center','e'][gx+1]:['sw','s','se'][gx+1];
  const k=(i?a:1-a)*(j?b:1-b),d=h==='center'?[0,0]:r.shape[h]??[0,0];
  out[0]+=k*clamp(center[0]+d[0],-LIMIT,LIMIT)*r.rx;
  out[1]+=k*clamp(center[1]+d[1],-LIMIT,LIMIT)*r.ry;
 }
}
const active=regions=>regions.filter(r=>Object.values(r.shape).some(v=>v.some(n=>Math.abs(n)>.00001)));
export function deformAnatomyPoint(regions,x,y){
 const out=[0,0];for(const r of active(regions))vectorAt(r,x,y,out);return [x+out[0],y+out[1]];
}
export function anatomyCage(regions,id){
 const r=regions.find(r=>r.id===id);if(!r)return null;
 return {...r,handles:Object.fromEntries(Object.entries(anatomyHandles).map(([h,[u,v]])=>[h,deformAnatomyPoint(regions,r.x+u*r.rx,r.y+v*r.ry)]))};
}
// Compute inverse texture coordinates once, reuse the exact mapping for all
// layers. Work only within each edited region's support bounding box, and
// interpolate premultiplied alpha, preventing dark seams between layers.
export function makeAnatomyWarp(regions,width,height){
 const edits=active(regions);if(!edits.length)return null;
 const rects=edits.map(r=>({left:clamp(Math.floor(r.x-r.rx*2-2),0,width),top:clamp(Math.floor(r.y-r.ry*2-2),0,height),right:clamp(Math.ceil(r.x+r.rx*2+2),0,width),bottom:clamp(Math.ceil(r.y+r.ry*2+2),0,height)}));
 const left=Math.min(...rects.map(r=>r.left)),top=Math.min(...rects.map(r=>r.top)),right=Math.max(...rects.map(r=>r.right)),bottom=Math.max(...rects.map(r=>r.bottom)),w=right-left,h=bottom-top;
 if(w<1||h<1)return null;
 const map=new Float32Array(w*h*2);map.fill(NaN);const out=[0,0];
 for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
  if(!rects.some(r=>x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom))continue;
  let sx=x,sy=y;
  for(let it=0;it<7;it++){out[0]=out[1]=0;for(const r of edits)vectorAt(r,sx,sy,out);const nx=x-out[0],ny=y-out[1];if(Math.abs(sx-nx)+Math.abs(sy-ny)<.025){sx=nx;sy=ny;break;}sx=(sx+nx)*.5;sy=(sy+ny)*.5;}
  const i=((y-top)*w+x-left)*2;map[i]=sx;map[i+1]=sy;
 }
 return {left,top,w,h,map,width,height};
}
export function applyAnatomyWarp(ctx,warp){
 if(!warp)return;
 const {left,top,w,h,map,width,height}=warp;
 const src=ctx.getImageData(0,0,width,height).data,patch=ctx.getImageData(left,top,w,h),dst=patch.data;
 for(let i=0;i<map.length;i+=2){
  const x=map[i],y=map[i+1];if(!Number.isFinite(x))continue;
  const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;let a=0,r=0,g=0,b=0;
  for(let j=0;j<2;j++)for(let k=0;k<2;k++){
   const px=x0+k,py=y0+j;if(px<0||py<0||px>=width||py>=height)continue;
   const s=(py*width+px)*4,weight=(k?fx:1-fx)*(j?fy:1-fy)*src[s+3];
   a+=weight;r+=weight*src[s];g+=weight*src[s+1];b+=weight*src[s+2];
  }
  const d=i*2;dst[d]=a?r/a:0;dst[d+1]=a?g/a:0;dst[d+2]=a?b/a:0;dst[d+3]=a;
 }
 ctx.putImageData(patch,left,top);
}
