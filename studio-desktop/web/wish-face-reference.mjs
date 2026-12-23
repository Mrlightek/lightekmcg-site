// WDD: one wardrobe photograph and one independently registered face reference.
// The three reviewed landmarks define an affine correspondence; it is a visual
// conditioning composite, NOT a biometric match or unseen face reconstruction.
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const image=async url=>{const im=new Image();im.src=url;await im.decode();return im;};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const point=p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1);
function landmarks(points,w,h){
 if(!Array.isArray(points)||points.length!==3||!points.every(point))throw Error('Mark both pupil centers, then the center of the closed lips on each photo.');
 const [l,r,m]=points.map(([x,y])=>[x*w,y*h]),u=[r[0]-l[0],r[1]-l[1]],mid=[(r[0]+l[0])/2,(r[1]+l[1])/2];
 const v=[m[0]-mid[0],m[1]-mid[1]],span=Math.hypot(...u),det=u[0]*v[1]-u[1]*v[0];
 if(span<Math.min(w,h)*.065||u[0]<span*.65||det<span*span*.40||det>span*span*1.9||Math.abs(v[0]*u[0]+v[1]*u[1])>span*span*.45)
   throw Error('Use an upright, near-frontal view and mark pupils from image left to right, then the lip center.');
 return {l,r,m,u,v,mid,span,det};
}
export function wishFaceRegistration(source,target,sourceSize,targetSize){
 const s=landmarks(source,...sourceSize),t=landmarks(target,...targetSize);
 const [ux,uy]=s.u,[vx,vy]=s.v,[U,V]=t.u,[X,Y]=t.v;
 const a=(U*vy-X*uy)/s.det,c=(-U*vx+X*ux)/s.det;
 const b=(V*vy-Y*uy)/s.det,d=(-V*vx+Y*ux)/s.det;
 const e=t.mid[0]-a*s.mid[0]-c*s.mid[1],f=t.mid[1]-b*s.mid[0]-d*s.mid[1];
 const fit=source.map(([x,y],i)=>{const p=[x*sourceSize[0],y*sourceSize[1]];return Math.hypot(a*p[0]+c*p[1]+e-target[i][0]*targetSize[0],b*p[0]+d*p[1]+f-target[i][1]*targetSize[1]);});
 return {matrix:[a,b,c,d,e,f],anchorError:Math.max(...fit),target:t};
}
export async function alignWishFace(wardrobe,face,{wardrobePoints,facePoints,weight=.82}={}){
 if(!Number.isFinite(weight)||weight<.25||weight>1)throw Error('Face reference contribution must be 25–100%.');
 const [dst,src]=await Promise.all([image(wardrobe),image(face)]);
 const scale=Math.min(1,1600/Math.max(dst.naturalWidth,dst.naturalHeight)),w=Math.round(dst.naturalWidth*scale),h=Math.round(dst.naturalHeight*scale);
 const sourceSize=[src.naturalWidth,src.naturalHeight],targetSize=[w,h],fit=wishFaceRegistration(facePoints,wardrobePoints,sourceSize,targetSize);
 const c=canvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(dst,0,0,w,h);
 const overlay=canvas(w,h),og=overlay.getContext('2d',{willReadFrequently:true});
 og.setTransform(...fit.matrix);og.drawImage(src,0,0);og.resetTransform();
 const {mid,u,v,span,det}=fit.target;
 // Use the same oblique face axes as both eye/mouth anchors. Only the central
 // face is borrowed; hair, jewelry, wardrobe and the rest of the image stay put.
 const radius=span*1.65,center=[mid[0]+v[0]*.30,mid[1]+v[1]*.30];
 const x0=clamp(Math.floor(center[0]-radius),0,w-1),x1=clamp(Math.ceil(center[0]+radius),x0+1,w);
 const y0=clamp(Math.floor(center[1]-radius),0,h-1),y1=clamp(Math.ceil(center[1]+radius),y0+1,h);
 const W=x1-x0,H=y1-y0,base=ctx.getImageData(x0,y0,W,H),aligned=og.getImageData(x0,y0,W,H),B=base.data,A=aligned.data;
 function axes(x,y){const dx=x-mid[0],dy=y-mid[1];return [(dx*v[1]-dy*v[0])/det,(-dx*u[1]+dy*u[0])/det];}
 // Robust, bounded exposure correction from skin-dominant cheek zones only.
 const diffs=[[],[],[]];
 for(let j=0;j<H;j+=2)for(let i=0;i<W;i+=2){
  const [x,y]=axes(x0+i,y0+j),k=4*(j*W+i);
  if(Math.abs(x)>.34&&Math.abs(x)<.62&&y>.3&&y<.66&&A[k+3]>240&&B[k+3]>240&&A[k]>A[k+1]&&B[k]>B[k+1])
   for(let z=0;z<3;z++)diffs[z].push(B[k+z]-A[k+z]);
 }
 const bias=diffs.map(v=>{v.sort((a,b)=>a-b);return v.length>15?clamp(v[Math.floor(v.length/2)]*.72,-40,40):0;});
 let changed=0,core=0;
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const [x,y]=axes(x0+i,y0+j),k=4*(j*W+i),r=Math.hypot(x/.88,(y-.25)/1.14);
  let t=clamp((1-r)/.32,0,1);t=t*t*(3-2*t)*weight*(A[k+3]/255);
  if(t<=0)continue;if(t>.5)core++;
  for(let z=0;z<3;z++)B[k+z]=B[k+z]*(1-t)+clamp(A[k+z]+bias[z],0,255)*t;
  changed++;
 }
 if(core<span*span*.18)throw Error('The face reference does not cover the selected target region.');
 ctx.putImageData(base,x0,y0);
 return {art:c.toDataURL('image/png'),receipt:{schema:'character-face-registration/1',method:'reviewed-three-point-affine-feather',sourceSize,targetSize,
  anchorErrorPx:fit.anchorError,faceContribution:weight,exposureOffset:bias,blendedPixels:changed,corePixels:core,review:'pending',identityVerified:false}};
}
