// Local-only conditioning and optional bounded refinement. No provider fallback.
const context=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true});};
export async function prepareWishPhoto(url,framing='full'){
 if(!['full','cropped'].includes(framing))throw Error('Select the source photo framing.');
 const im=new Image();im.src=url;await im.decode();
 const w=512,h=768,g=context(w,h);
 const maxHeight=framing==='cropped'?h*.69:h*.95;
 const scale=Math.min(w*.94/im.naturalWidth,maxHeight/im.naturalHeight);
 const dw=im.naturalWidth*scale,dh=im.naturalHeight*scale;
 g.fillStyle='#dddddd';g.fillRect(0,0,w,h);
 g.drawImage(im,(w-dw)/2,framing==='cropped'?h*.025:(h-dh)/2,dw,dh);
 return {reference:g.canvas.toDataURL('image/png'),sourceSize:[im.naturalWidth,im.naturalHeight],
  conditioningSize:[w,h],framing,inferred:framing==='cropped'?['unseen body','unseen wardrobe','footwear']:[]};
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
