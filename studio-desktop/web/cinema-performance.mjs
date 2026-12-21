// Native multiplane performance and optical controls. Renderer and inspector
// consume the same portable objects; character articulation uses ChibiRig.
import {validateChibiRig,chibiArtSources,drawChibi,chibiMatrices} from './chibi-rig.mjs';
import {applyPoint} from './chibi-ik.mjs';
const finite=(n,a,b)=>typeof n==='number'&&Number.isFinite(n)&&n>=a&&n<=b;
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
export function track(keys,t,f,d=0){
 if(!keys?.length)return d;
 const i=keys.findIndex(k=>k.at>t);
 if(i===0)return keys[0][f]??d;if(i<0)return keys[keys.length-1][f]??d;
 const a=keys[i-1],b=keys[i];return mix(a[f]??d,b[f]??d,smooth((t-a.at)/(b.at-a.at)));
}
function keys(rows,duration,fields){
 return Array.isArray(rows)&&rows.length>0&&rows.length<=128&&rows[0].at===0&&rows.every((k,i)=>finite(k.at,0,duration)&&(!i||k.at>rows[i-1].at)&&fields.every(([f,a,b])=>finite(k[f],a,b)));
}
export const rigImages=p=>p.characterRig?chibiArtSources(p.characterRig):[];
export function validateCinemaPerformance(card){
 for(const p of card.planes){
   if(p.characterRig){validateChibiRig(p.characterRig);if(!finite(p.motionRate??1,.1,3)||p.rigAnchor!==undefined&&(!p.characterRig.bones.some(b=>b.name===p.rigAnchor.bone)||!Array.isArray(p.rigAnchor.point)||p.rigAnchor.point.length!==2||!p.rigAnchor.point.every(n=>finite(n,0,1700))))throw Error('Invalid animated character plane.');}
   if(p.planeFX!==undefined){const v=p.planeFX;if(!v||!['wind','orb','reflection','dissolve'].includes(v.kind)||!finite(v.amount,0,1)||!finite(v.rate,.01,20))throw Error('Invalid native plane effect.');if(v.kind==='dissolve'&&(!finite(v.start,0,card.seconds)||!finite(v.end,v.start+.05,card.seconds)))throw Error('Invalid fracture interval.');}
 }
 if(card.optics!==undefined){const o=card.optics;if(!o||!keys(o.focus,card.seconds,[['depth',0,2],['aperture',0,1]])||!finite(o.handheld??0,0,.02)||!finite(o.orbit??0,0,.3))throw Error('Invalid focus or camera motion.');
 if(o.whips!==undefined&&(!Array.isArray(o.whips)||o.whips.length>64||o.whips.some(v=>!finite(v.at,0,card.seconds)||!finite(v.direction,-1,1)||!finite(v.amount,0,.15))))throw Error('Invalid whip-pan cues.');}
 if(card.lightCues!==undefined&&(!Array.isArray(card.lightCues)||card.lightCues.length>256||card.lightCues.some(v=>!finite(v.at,0,card.seconds)||!finite(v.duration,.05,60)||!finite(v.amount,0,1)||!['flare','shaft','dust','beacon'].includes(v.kind)||!/^#[0-9a-f]{6}$/i.test(v.color))))throw Error('Invalid light cue.');
}
export function opticalCamera(card,t){
 let x=track(card.camera,t,'x',.5),y=track(card.camera,t,'y',.5),zoom=track(card.camera,t,'zoom',1),smear=0;
 const o=card.optics;if(o){
 const angle=(t/card.seconds-.5)*Math.PI;
 x+=Math.sin(angle)*(o.orbit??0);y+=Math.cos(angle)*(o.orbit??0)*.22;
 const sh=o.handheld??0;x+=Math.sin(t*7.17)*Math.sin(t*2.2)*sh;y+=Math.cos(t*6.43)*Math.sin(t*3.17)*sh*.6;
 for(const q of o.whips??[]){const age=t-q.at;if(age>=.62)x+=q.amount*q.direction;else if(age>=0){const env=Math.sin(Math.PI*age/.62)**2;x+=q.amount*q.direction*smooth(age/.62);smear=Math.max(smear,env*q.amount*90);}}
 }
 return {x,y,zoom,smear,focus:track(o?.focus,t,'depth',1),aperture:track(o?.focus,t,'aperture',0)};
}
export function pulseAt(card,t){let v=0;for(const q of card.pulses??[]){const age=t-q.at;if(age>=0&&age<.7)v=Math.max(v,q.strength*Math.exp(-age*6.3));}return v;}
const rnd=(i)=>{const n=Math.sin(i*91.137+7.77)*43758.5453;return n-Math.floor(n);};
// Continuous material disintegration. A spatially coherent threshold field
// and soft moving combustion edge remove the plate; no rectangular tile wipe.
const fractureBuffers=new WeakMap();
function fractureField(i,j){const v=rnd(i*1237+j*911+197);return v;}
function fractureNoise(x,y){
 const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
 return mix(mix(fractureField(i,j),fractureField(i+1,j),u),mix(fractureField(i,j+1),fractureField(i+1,j+1),u),v);
}
function disintegration(image,prog,amount){
 const W=256,H=Math.max(64,Math.min(512,Math.round(W*image.height/image.width))),key=image;
 let b=fractureBuffers.get(key);
 if(!b){
   const make=()=>{const v=document.createElement('canvas');v.width=W;v.height=H;return v;};
   const mask=make(),surface=make(),edge=make(),mc=mask.getContext('2d'),ec=edge.getContext('2d'),threshold=new Float32Array(W*H);
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){
     const u=x/W,v=y/H,radial=Math.hypot((u-.55)*1.4,(v-.49)*.85),
       field=.47*fractureNoise(u*5+8,v*6+2)+.22*fractureNoise(u*12+3,v*13+7)+.11*fractureNoise(u*23+2,v*27+4)+.09*fractureNoise(u*50,v*50);
     threshold[y*W+x]=Math.max(.03,Math.min(.97,radial*.62+field*.63));
   }
   let lo=1,hi=0;for(const q of threshold){lo=Math.min(lo,q);hi=Math.max(hi,q);}
   for(let k=0;k<threshold.length;k++)threshold[k]=.06+.88*(threshold[k]-lo)/(hi-lo);
   b={mask,surface,edge,mc,ec,sc:surface.getContext('2d'),threshold,mi:mc.createImageData(W,H),ei:ec.createImageData(W,H)};fractureBuffers.set(key,b);
 }
 const {mc,ec,sc,mi,ei,threshold,mask,edge,surface}=b;
 const soft=.028+amount*.04;
 for(let k=0;k<threshold.length;k++){const i=k*4,d=threshold[k]-prog,alpha=smooth((d+soft)/(.08+soft));
   mi.data[i]=mi.data[i+1]=mi.data[i+2]=255;mi.data[i+3]=Math.round(alpha*255);
   ei.data[i]=255;ei.data[i+1]=177;ei.data[i+2]=84;ei.data[i+3]=Math.round(115*amount*Math.exp(-Math.pow(d/.028,2))*alpha);
 }
 mc.putImageData(mi,0,0);ec.putImageData(ei,0,0);
 sc.clearRect(0,0,W,H);sc.globalCompositeOperation='source-over';sc.drawImage(image,0,0,W,H);sc.globalCompositeOperation='destination-in';sc.drawImage(mask,0,0);sc.globalCompositeOperation='source-atop';sc.drawImage(edge,0,0);sc.globalCompositeOperation='source-over';
 return surface;
}
export function paintPlane(c,p,image,cache,box,t,pulse,lens){
 const {x,y,w,h}=box,fx=p.planeFX,r=fx?.rate??1,amount=fx?.amount??0;
 c.save();
 const blur=lens.aperture*Math.abs(p.depth-lens.focus)*12+lens.smear;
 if(blur>.3&&typeof c.filter!=='string'){
   // Older WebKit lacks Canvas filter. Render a reduced-resolution plane,
   // then use the same resampling path for preview and export.
   const ratio=1/(1+Math.min(20,blur)*.46),tmp=document.createElement('canvas');
   tmp.width=Math.max(1,Math.round(w*ratio));tmp.height=Math.max(1,Math.round(h*ratio));
   const g=tmp.getContext('2d');g.scale(tmp.width/w,tmp.height/h);
   paintPlane(g,p,image,cache,{x:w/2,y:h/2,w,h},t,pulse,{...lens,aperture:0,smear:0});
   c.imageSmoothingEnabled=true;c.drawImage(tmp,x-w/2,y-h/2,w,h);c.restore();return;
 }
 if(blur>.3)c.filter='blur('+Math.min(20,blur).toFixed(2)+'px)';
 c.translate(x-w/2,y-h/2);
 if(p.characterRig){
   drawChibi(c,p.characterRig,cache,w,h,t*(p.motionRate??1));
 }else if(fx?.kind==='wind'){
   // Horizontal sliced deformation anchors the roots and deforms local
   // cloth/grass tips rather than drifting the whole image plane.
   const sw=image.width,sh=image.height,n=32;
   for(let i=0;i<n;i++){const v=i/n,amp=amount*w*.028*(1-v)**1.65,dx=amp*(Math.sin(t*r+v*7)+.28*Math.sin(t*r*1.81-v*11));
     c.drawImage(image,0,sh*v,sw,sh/n+1,dx,h*v,w,h/n+1.2);}
 }else if(fx?.kind==='orb'){
   c.translate(w/2,h/2);c.rotate(t*r*.12);const s=1+amount*pulse*.10;c.scale(s,s);
   c.shadowColor='#176dff';c.shadowBlur=14+50*pulse*amount;
   c.drawImage(image,-w/2,-h/2,w,h);
 }else if(fx?.kind==='reflection'){
   c.globalAlpha*=.46+.36*pulse;c.translate(0,h);c.scale(1,-1);
   const n=24;for(let i=0;i<n;i++){const v=i/n,dx=Math.sin(t*r+v*18)*amount*w*.034;
     c.drawImage(image,0,image.height*v,image.width,image.height/n+1,dx,h*v,w,h/n+1);}
 }else if(fx?.kind==='dissolve'){
   const prog=smooth((t-fx.start)/(fx.end-fx.start))**(1/r);
   if(prog<.001)c.drawImage(image,0,0,w,h);
   else if(prog<.999)c.drawImage(disintegration(image,prog,amount),0,0,w,h);
 }else c.drawImage(image,0,0,w,h);
 c.restore();
}
export function rigLightPoint(p,box,t){
 if(!p.characterRig||!p.rigAnchor)return null;
 const {point,bone}=p.rigAnchor,m=chibiMatrices(p.characterRig,t*(p.motionRate??1)).get(bone);if(!m)return null;
 const [x,y]=applyPoint(m,point);return [box.x-box.w/2+x/p.characterRig.canvas.w*box.w,box.y-box.h/2+y/p.characterRig.canvas.h*box.h];
}
export function paintOpticalCues(c,card,w,h,t,pulse){
 for(const cue of card.lightCues??[]){const age=t-cue.at;if(age<0||age>=cue.duration)continue;
   const progress=age/cue.duration,env=smooth(progress*5)*smooth((1-progress)*4)*cue.amount;
   c.save();c.globalCompositeOperation='screen';
   if(cue.kind==='flare'){
     const x=w*(-.22+1.44*progress),y=h*.46,r=w*.58;
     c.globalAlpha=env;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#fff0cd');g.addColorStop(.075,cue.color+'bc');g.addColorStop(.25,cue.color+'64');g.addColorStop(1,cue.color+'00');c.fillStyle=g;c.fillRect(0,0,w,h);
     const streak=c.createLinearGradient(0,y-6,0,y+6);streak.addColorStop(0,cue.color+'00');streak.addColorStop(.5,cue.color+'55');streak.addColorStop(1,cue.color+'00');c.fillStyle=streak;c.fillRect(0,y-6,w,12);
   }else if(cue.kind==='shaft'){
     c.globalAlpha=env*.8;
     for(let i=0;i<6;i++){const x=w*(.40+i*.043),y=h*(.21+rnd(i)*.04),tx=w*(.06+i*.17),grad=c.createLinearGradient(x,y,tx,h*.85);
       grad.addColorStop(0,cue.color+'00');grad.addColorStop(.17,cue.color+'4a');grad.addColorStop(.60,cue.color+'32');grad.addColorStop(1,cue.color+'00');c.fillStyle=grad;
       for(let j=0;j<9;j++){const spread=w*(.035+j*.013);c.save();c.globalAlpha*=.19*(1-j*.065);c.beginPath();c.moveTo(x-2,y);c.lineTo(x+3,y);c.lineTo(tx+spread,h*.88);c.lineTo(tx-spread,h*.88);c.closePath();c.fill();c.restore();}
     }
   }else if(cue.kind==='dust'){
     c.globalAlpha=env*.6;for(let i=0;i<30;i++){const z=rnd(i+90),x=w*((rnd(i)+progress*(.04+z*.14))%1),y=h*(.59+rnd(i+40)*.39-progress*.05);c.fillStyle=cue.color;c.beginPath();c.arc(x,y,.7+z*2.1,0,2*Math.PI);c.fill();}
   }else{
     const x=w*.5,y=h*.44,r=w*(.42+.25*pulse),g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,cue.color+'9f');g.addColorStop(.14,cue.color+'56');g.addColorStop(1,cue.color+'00');c.globalAlpha=env;c.fillStyle=g;c.fillRect(0,0,w,h);
   }
   c.restore();
 }
}
