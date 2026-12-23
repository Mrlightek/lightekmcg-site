// Local-only conditioning and optional bounded refinement. No provider fallback.
import {alignWishFace} from './wish-face-reference.mjs';
import {prepareWishPose} from './wish-pose-conditioning.mjs';
const context=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true});};
export async function prepareWishPhoto(url,framing='full',faceReference=null){
 if(!['full','cropped'].includes(framing))throw Error('Select the source photo framing.');
 const registered=faceReference?.art?await alignWishFace(url,faceReference.art,faceReference):null;
 if(framing==='cropped'&&faceReference?.wardrobePoints?.length===3){
  const out=await prepareWishPose(registered?.art??url,faceReference.wardrobePoints);
  return {reference:out.reference,sourceSize:out.pose.sourceSize,conditioningSize:[512,768],framing,pose:out.pose,...(registered?{registration:registered.receipt}:{}),inferred:out.pose.inferred};
 }
 const im=new Image();im.src=registered?.art??url;await im.decode();
 const w=512,h=768,g=context(w,h);
 const maxHeight=framing==='cropped'?h*.69:h*.95;
 const scale=Math.min(w*.94/im.naturalWidth,maxHeight/im.naturalHeight);
 const dw=im.naturalWidth*scale,dh=im.naturalHeight*scale;
 g.fillStyle='#dddddd';g.fillRect(0,0,w,h);
 g.drawImage(im,(w-dw)/2,framing==='cropped'?h*.025:(h-dh)/2,dw,dh);
 return {reference:g.canvas.toDataURL('image/png'),sourceSize:[im.naturalWidth,im.naturalHeight],
  conditioningSize:[w,h],framing,...(registered?{registration:registered.receipt}:{}),inferred:framing==='cropped'?['unseen body','unseen wardrobe','footwear']:[]};
}
export function removeWishMatte(frame,threshold){
 if(!Number.isFinite(threshold)||threshold<0||threshold>140)throw Error('Invalid matte tolerance.');
 if(!threshold)return frame;
 const {width:w,height:h,data:d}=frame,seen=new Uint8Array(w*h),queue=new Uint32Array(w*h),samples=[];
 // Multiple border samples avoid a single corner's shadow dictating the matte.
 for(let i=0;i<8;i++){
   const x=Math.floor((w-1)*i/7),y=Math.floor((h-1)*i/7);
   for(const k of [x,(h-1)*w+x,y*w,y*w+w-1]){
    if(d[k*4+3]>127)samples.push([d[k*4],d[k*4+1],d[k*4+2]]);
   }
 }
 const distance=(k,s)=>Math.hypot(d[k]-s[0],d[k+1]-s[1],d[k+2]-s[2]);
 let count=0;
 function visit(i){
  if(seen[i])return;seen[i]=1;const k=i*4;
  if(!d[k+3]||samples.some(s=>distance(k,s)<=threshold)){d[k+3]=0;queue[count++]=i;}
 }
 for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}
 for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
 for(let j=0;j<count;j++){const i=queue[j];if(i%w)visit(i-1);if(i%w<w-1)visit(i+1);if(i>=w)visit(i-w);if(i<w*(h-1))visit(i+w);}
 return frame;
}
export async function refineWishTile(studio,source,region,prompt,seed){
 // Scale once; each operation runs ONE 512px inference so an old CPU need not
 // hold a 1024x1536 diffusion latent. The unretouched draft remains available.
 const g=context(1024,1536),im=new Image();im.src=source;await im.decode();g.drawImage(im,0,0,1024,1536);
 const positions={face:[256,0],torso:[256,470],wardrobe:[256,820],shoes:[256,1024]};
 if(!Object.prototype.hasOwnProperty.call(positions,region))throw Error('Choose a production detail region.');
 const [x,y]=positions[region],tile=context(512,512);
 tile.drawImage(g.canvas,x,y,512,512,0,0,512,512);
 const result=await studio.localImage({prompt,reference:tile.canvas.toDataURL('image/png'),size:'512x512',finish:'wdd-detail',redraw:29,seed,steps:16});
 if(result.receipt?.mode!=='img2img'||result.receipt?.finish!=='wdd-detail')throw Error('Detail provider did not return a verified image-to-image receipt.');
 const polished=new Image();polished.src=result.art;await polished.decode();
 tile.clearRect(0,0,512,512);tile.drawImage(polished,0,0);
 const d=tile.getImageData(0,0,512,512),old=g.getImageData(x,y,512,512);
 for(let j=0;j<512;j++)for(let i=0;i<512;i++){
  const t=Math.min(1,Math.min(i,511-i,j,511-j)/58);const a=t*t*(3-2*t),idx=(j*512+i)*4;
  for(let k=0;k<3;k++)d.data[idx+k]=d.data[idx+k]*a+old.data[idx+k]*(1-a);
  d.data[idx+3]=old.data[idx+3];
 }
 g.putImageData(d,x,y);
 return {art:g.canvas.toDataURL('image/png'),receipt:result.receipt,region};
}
// A technical composition check, not a semantic identity/artistic score.
// Assesses the largest connected foreground component, so isolated lettering
// or border specks cannot masquerade as the missing legs of a cropped image.
export function assessWishFraming(frame){
 const {width:w,height:h,data:d}=frame,seen=new Uint8Array(w*h),queue=new Uint32Array(w*h);
 let best=null;
 for(let i=0;i<seen.length;i++){
  if(seen[i]||d[i*4+3]<128)continue;
  let n=0,x0=w,x1=0,y0=h,y1=0;
  const bands=new Uint32Array(10),cols=new Uint32Array(w);
  function visit(j){if(!seen[j]&&d[j*4+3]>=128){seen[j]=1;queue[n++]=j;}}
  visit(i);
  for(let j=0;j<n;j++){
   const k=queue[j],x=k%w,y=(k-x)/w;
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   bands[Math.min(9,Math.floor(y/h*10))]++;if(y>=h*.87)cols[x]++;
   if(x)visit(k-1);if(x+1<w)visit(k+1);if(y)visit(k-w);if(y+1<h)visit(k+w);
  }
  if(!best||n>best.pixels)best={pixels:n,box:[x0,y0,x1,y1],bands:[...bands],bottomColumns:cols.filter(x=>x>=2).length};
 }
 if(!best)return {schema:'character-framing/1',result:'reject',reasons:['No connected foreground'],review:'pending'};
 const [x0,y0,x1,y1]=best.box,ratio=(y1-y0+1)/h,coverage=best.pixels/(w*h),reasons=[];
 if(ratio<.78||y0>h*.16||y1<h*.87)reasons.push('Dominant figure does not span a complete head-to-foot canvas.');
 if(coverage>.82||x0===0||x1===w-1||y0===0||y1===h-1)reasons.push('Matte touches the canvas boundary or includes too much background.');
 if(best.bottomColumns<w*.07||best.bands[8]<w*h*.006||best.bands[9]<w*h*.002)reasons.push('The lower-body and footwear region is not sufficiently occupied.');
 return {schema:'character-framing/1',result:reasons.length?'reject':'candidate',heightRatio:ratio,coverage,...best,reasons,review:'pending'};
}
