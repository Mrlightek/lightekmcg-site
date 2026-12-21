// Local editable photo-layer compositor. Coordinates live in the source image,
// so masks and crops remain independent of output resolution.
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const embedded=s=>typeof s==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=4e6;
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
const rect=r=>Array.isArray(r)&&r.length===4&&r.every(x=>finite(x,0,1))&&r[2]>=.025&&r[3]>=.025&&r[0]+r[2]<=1.000001&&r[1]+r[3]<=1.000001;
export function validateGuardianBackdrop(b){
 if(!b||b.version!==1||!embedded(b.source)||!rect(b.skyCrop)||!rect(b.groundCrop)||
    !Array.isArray(b.mask)||b.mask.length>128||(b.mask.length!==0&&b.mask.length<3)||
    b.mask.some(p=>!Array.isArray(p)||p.length!==2||!p.every(x=>finite(x,0,1)))||
    !finite(b.grade,0,1)||!finite(b.floor,0,1))throw Error('Invalid editable background layers.');
 return b;
}
export function guardianBackdrop(source){
 return validateGuardianBackdrop({version:1,source,skyCrop:[.213,.023,.557,.637],groundCrop:[.022,.648,.483,.312],mask:[],grade:0,floor:1});
}
const images=new Map(),composites=new WeakMap();
export async function backdropImage(source){
 if(!images.has(source)){
  const promise=(async()=>{const i=new Image();i.src=source;await i.decode();if(i.width>8192||i.height>8192||!i.width||!i.height)throw Error('Choose an image no larger than 8192 × 8192 pixels.');return i;})();
  images.set(source,promise);if(images.size>6)images.delete(images.keys().next().value);
  promise.catch(()=>images.delete(source));
 }
 return images.get(source);
}
function gradMask(g,w,h,from,to,a,b){
 g.globalCompositeOperation='destination-in';const f=g.createLinearGradient(0,from,0,to);
 f.addColorStop(0,a);f.addColorStop(1,b);g.fillStyle=f;g.fillRect(0,0,w,h);g.globalCompositeOperation='source-over';
}
export function gradeBackdropPixel(r,g,b,strength=1){
 const warm=Math.max(0,r-Math.max(g,b)),tone=Math.min(255,.2126*r+.7152*g+.0722*b+warm*.48);
 const mid=smooth((tone-8)/37)*(1-.87*smooth((tone-65)/80)),shadow=smooth((tone-7)/15),base=tone*(.90+.07*smooth(tone/110));
 return [r+(base*(1-.42*mid)*shadow-r)*strength,g+((base*(1-.03*mid)+6*mid)*shadow-g)*strength,b+((base*(1+.55*mid)+25*mid)*shadow-b)*strength];
}
export function composeGuardianBackdrop(b,cover,chamber,w=1080,h=1920){
 validateGuardianBackdrop(b);
 const c=canvas(w,h),g=c.getContext('2d'),sky=canvas(w,h),s=sky.getContext('2d'),rocks=canvas(w,h),r=rocks.getContext('2d'),floor=canvas(w,h),f=floor.getContext('2d');
 const cw=cover.width,ch=cover.height,scale=w/1080,sy=h/1920;
 const [x,y,cropW,cropH]=b.skyCrop,skyH=w*ch*cropH/(cw*cropW);
 g.fillStyle='#070a10';g.fillRect(0,0,w,h);
 const crop=(ctx,a,dx,dy,dw,dh)=>ctx.drawImage(cover,a[0]*cw,a[1]*ch,a[2]*cw,a[3]*ch,dx,dy,dw,dh);
 crop(s,b.skyCrop,0,0,w,skyH);
 crop(r,b.groundCrop,0,1010*sy,w,696*sy);
 // Fade the two independently cropped source layers into one another and
 // restore the separately retained stage platform; no external raster edit.
 gradMask(r,w,h,1010*sy,1184*sy,'#fff0','#fff');
 gradMask(s,w,h,Math.min(955*sy,skyH*.8),Math.max(2,skyH),'#fff','#fff0');
 g.drawImage(rocks,0,0);g.drawImage(sky,0,0);
 f.drawImage(chamber,0,0,w,h);gradMask(f,w,h,1400*sy,1530*sy,'#fff0','#fff');
 g.globalAlpha=b.floor;g.drawImage(floor,0,0);g.globalAlpha=1;
 const tint=g.createLinearGradient(0,0,0,h);tint.addColorStop(0,'rgba(2,7,21,.07)');tint.addColorStop(.55,'rgba(7,15,39,.11)');tint.addColorStop(.82,'rgba(3,10,27,.14)');tint.addColorStop(1,'rgba(1,5,14,0)');
 g.fillStyle=tint;g.fillRect(0,0,w,h);
 if(b.mask.length&&b.grade>0){
  const m=canvas(w,h),mc=m.getContext('2d');mc.beginPath();
  b.mask.forEach(([xx,yy],i)=>{const a=(xx-x)/cropW*w,bb=(yy-y)/cropH*skyH;i?mc.lineTo(a,bb):mc.moveTo(a,bb)});mc.closePath();mc.fillStyle='#fff';mc.fill();
  const mask=mc.getImageData(0,0,w,h).data,im=g.getImageData(0,0,w,h),p=im.data;
  for(let i=0;i<p.length;i+=4){const a=mask[i+3]/255*b.grade;if(a){const z=gradeBackdropPixel(p[i],p[i+1],p[i+2],a);p[i]=z[0];p[i+1]=z[1];p[i+2]=z[2];}}
  g.putImageData(im,0,0);
 }
 return c;
}
export async function prepareGuardianBackdrop(b,chamber){
 const saved=composites.get(b);if(saved?.chamber===chamber)return saved.canvas;
 const image=await backdropImage(b.source),c=composeGuardianBackdrop(b,image,chamber);
 composites.set(b,{chamber,canvas:c});return c;
}
export const cachedGuardianBackdrop=b=>composites.get(b)?.canvas;
