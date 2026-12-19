import {validateGuardianBackdrop,prepareGuardianBackdrop,cachedGuardianBackdrop} from './guardian-backdrop.mjs';
import {pressureEmission,paintPressure,paintRigidWord,paintTitleStrike} from './guardian-pulse.mjs';
import {guardianFinish,prepareGuardianMaterial,regaliaOrb,regaliaLetter} from './guardian-material.mjs';
import {guardianMorphState,prepareGuardianMorph,paintGuardianMorph} from './guardian-morph.mjs';
// Original-art 2.5D performance + plasma and liquid lettering for Studio's
// existing motion-graphics scene contract. No pre-rendered character/video.
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
const tau=Math.PI*2;
const finite=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const embedded=v=>typeof v==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<=4e6;
const caches=new Map();
const textureCache=new Map();
function make(w,h){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas}
function rng(a){return ((Math.sin(a*115.143+27.32)*43758.5453123)%1+1)%1}
function color(r,g,b,a){return 'rgba('+r+','+g+','+b+','+clamp(a)+')'}
const walkSequence=['orb','material','stand','walk','kneel','title','hold'];
const kneelSequence=['orb','material','kneel','title','hold'];
export function guardianChoreography(mode,seconds){
 const reference=mode==='kneel'?{orb:0,material:1.8,kneel:4.10,title:4.55,hold:6.25}:
 {orb:0,material:1.9,stand:4,walk:4.35,kneel:7.35,title:9.35,hold:10.65};
 const length=mode==='kneel'?8:12;
 const cues=Object.fromEntries(Object.entries(reference).map(([key,value])=>[key,Math.round(value*seconds/length*100)/100]));
 if(mode!=='kneel')cues.walk=Math.max(cues.walk,Math.round((cues.stand+.30)*100)/100);
 return cues;
}
export function validateGuardian(card){
  if(!embedded(card.hall)||!embedded(card.art)||!card.choreography||card.seconds<6||card.seconds>20||
    !finite(card.plasma,.15,1)||!finite(card.gel,.15,1)||!finite(card.approach,.25,1)||
    card.heading.length>16||!/^[A-Za-z0-9 &.-]+$/.test(card.heading))throw Error('Invalid illustrated ident art or effects.');
  if(card.backdrop!==undefined)validateGuardianBackdrop(card.backdrop);
  if(card.finish!==undefined&&!['classic','regalia','pulse','strike'].includes(card.finish))throw Error('Invalid ident material finish.');
  if(card.poseMode!==undefined&&!['walk','kneel'].includes(card.poseMode))throw Error('Invalid ident performance mode.');
  const sequence=card.poseMode==='kneel'?kneelSequence:walkSequence;
  if(card.poseMode!==undefined&&Object.keys(card.choreography).some(key=>!sequence.includes(key)))throw Error('Invalid ident timing for the chosen performance mode.');
  let previous=-1;
  for(const name of sequence){
    const t=card.choreography[name];
    if(!finite(t,0,card.seconds-.08)||t<=previous)throw Error('Ident timing must be in performance order.');
    previous=t;
  }
  if(card.choreography.orb!==0||sequence.slice(1).some((k,i)=>card.choreography[k]-card.choreography[sequence[i]]<.25))throw Error('Ident needs time between action cues.');
  if(card.sound!==undefined&&(!card.sound||typeof card.sound.source!=='string'||
    !/^data:audio\/(wav|wave|x-wav|mpeg|mp4|ogg|webm|aiff|aac);base64,[A-Za-z0-9+/=]+$/.test(card.sound.source)||
    card.sound.source.length>8e6||!finite(card.sound.gain,0,1)||typeof card.sound.label!=='string'||!card.sound.label.trim()||card.sound.label.length>180))throw Error('Invalid ident soundtrack.');
  return card;
}
// The reusable template and loaded project use the exact same contract.
export function guardianTemplate(hall,art,poseMode='walk'){
 const seconds=poseMode==='kneel'?8:12;
 return validateGuardian({kind:'guardian',heading:'LIGHTEK',lines:[],seconds,hall,art,poseMode,finish:'strike',
 plasma:.92,gel:.84,approach:1,choreography:guardianChoreography(poseMode,seconds)});
}
// The precomposed score is synchronized only to this exact eight-second
// choreography. Other timings remain editable and can use custom audio.
export function strikeCueCompatible(card){
 if(card?.kind!=='guardian'||card.finish!=='strike'||card.poseMode!=='kneel'||card.seconds!==8)return false;
 const expected=guardianChoreography('kneel',8);
 return Object.entries(expected).every(([k,v])=>Math.abs(card.choreography?.[k]-v)<.0001);
}
export function guardianPose(card,t){
  const q=card.choreography;
  if(card.poseMode==='kneel')return {upright:0,travel:1,phase:0,walk:0,
    reveal:ease((t-q.material)/(q.kneel-q.material)),word:ease((t-q.title)/(q.hold-q.title))};
  const stand=ease((t-q.material)/(q.stand-q.material));
  const kneel=ease((t-q.kneel)/(q.title-q.kneel));
  const travel=ease((t-q.walk)/(q.kneel-q.walk));
  const moving=ease((t-q.walk)/.35)*ease((q.kneel-t)/.42);
  const cycle=clamp((t-q.walk)/(q.kneel-q.walk))*tau*1.65;
  return {upright:stand*(1-kneel),travel,phase:cycle,walk:moving,
    reveal:ease((t-q.material)/Math.min(1.30,(q.stand-q.material)*.83)),
    word:ease((t-q.title)/(q.hold-q.title))};
}
async function artwork(source){
  if(caches.has(source))return caches.get(source);
  const image=new Image();image.src=source;await image.decode();
  caches.set(source,image);
  
  return image;
}
export async function loadGuardian(card){
 await Promise.all([artwork(card.hall),artwork(card.art)]);
 if(card.backdrop)await prepareGuardianBackdrop(card.backdrop,caches.get(card.hall));
 if(guardianFinish(card)!=='classic')prepareGuardianMaterial(card.art,caches.get(card.art));
 if(card.poseMode==='kneel'){prepareGuardianMorph(card.art,caches.get(card.art));return;}
 const tex=buildArt(card);
 if(!tex.ready){
   if(!tex.loading)tex.loading=(async()=>{for(const k of ['body','standingBody','staff','boot']){const i=new Image();i.src=tex[k].toDataURL('image/png');await i.decode();tex[k]=i}tex.ready=true})();
   await tex.loading;
 }
}
// Original art shares calibrated 1199 x 1312 landmark coordinates. Staff
// and grip are kept rigid; a cloned strip from adjacent cloth covers only the
// previously occluded shaft. The final pose uses the unmodified source.
function buildArt(card){
  if(textureCache.has(card.art))return textureCache.get(card.art);
  const original=caches.get(card.art);if(!original)return;
  const w=1199,h=1312,body=make(w,h),staff=make(w,h),boot=make(145,203),b=body.getContext('2d'),s=staff.getContext('2d');
  b.drawImage(original,0,0,w,h);
  const points=[[739,0],[842,0],[838,280],[850,308],[850,400],[805,421],[801,1232],[816,1260],[816,1281],[755,1281],[754,1251],[771,1226],[768,411],[751,405],[750,299],[768,282],[768,132],[740,126]];
  function polygon(ctx,ps){ctx.beginPath();ctx.moveTo(...ps[0]);for(const p of ps.slice(1))ctx.lineTo(...p);ctx.closePath()}
  s.save();polygon(s,points);s.clip();s.drawImage(original,0,0,w,h);s.restore();
  const data=b.getImageData(0,0,w,h),st=s.getImageData(0,0,w,h).data,out=data.data;
  // Remove only the region occupied by shaft and staff top. Copy the adjacent
  // underlying garment with a soft blend; do not invent new face/hood art.
  for(let y=0;y<h;y++)for(let x=735;x<851;x++){
    const k=(y*w+x)*4;if(st[k+3]===0)continue;
    if(y<283){out[k+3]=0;continue}
    const xa=Math.max(0,x-100),xb=Math.min(w-1,x+85),a=(y*w+xa)*4,z=(y*w+xb)*4;
    const f=clamp((x-755)/92),left=out[a+3],right=out[z+3];
    for(let j=0;j<3;j++)out[k+j]=left&&right?mix(out[a+j],out[z+j],f):left?out[a+j]:out[z+j];
    out[k+3]=Math.max(left,right);
  }
  b.putImageData(data,0,0);
  // Second boot is the existing shoe texture, mirrored and partially hidden
  // beneath the robe. A single still cannot expose unseen original anatomy.
  const bc=boot.getContext('2d');bc.save();bc.translate(145,0);bc.scale(-1,1);
  bc.beginPath();bc.moveTo(32,0);bc.lineTo(110,0);bc.lineTo(117,58);bc.lineTo(143,154);bc.quadraticCurveTo(147,192,116,202);bc.lineTo(7,202);bc.quadraticCurveTo(-4,185,9,152);bc.lineTo(30,75);bc.closePath();bc.clip();
  bc.drawImage(original,408,1084,145,203,0,0,145,203);bc.restore();
  // Reconstruct the hidden standing drape using only adjacent original cloth.
  // Remove the raised knee's highlight roll and the pooled right knee fold.
  const standingBody=make(w,h),sc=standingBody.getContext('2d');
  const stand=sc.createImageData(w,h);stand.data.set(data.data);
  for(let y=660;y<1240;y++)for(let x=365;x<752;x++){
    const left=ease(1-((x-446)/113)**2-((y-728)/123)**2);
    const right=ease(1-((x-651)/120)**2-((y-1170)/110)**2);
    if(left<.001&&right<.001)continue;
    const a=Math.max(left,right),fromY=left>=right?Math.min(1100,y+155):y-180;
    const src=(fromY*w+x)*4,dst=(y*w+x)*4;
    if(data.data[src+3]<200||data.data[dst+3]<200)continue;
    for(let k=0;k<3;k++)stand.data[dst+k]=mix(data.data[dst+k],data.data[src+k],a*.96);
  }
  sc.putImageData(stand,0,0);
  const dataSet={body,standingBody,staff,boot,original};textureCache.set(card.art,dataSet);
  
  return dataSet;
}
// Continuous texture warp along body landmarks. The head and mantle translate
// together, while fabric around knees, trailing hem and feet has local motion.
const sourceY=[0,300,540,616,690,790,1000,1130,1312];
const standY=[-245,55,295,410,542,737,1000,1138,1312];
function remapY(y,s){
 let k=sourceY.findIndex(a=>a>=y);if(k<=0)k=1;
 const f=clamp((y-sourceY[k-1])/(sourceY[k]-sourceY[k-1]));
 return mix(y,mix(standY[k-1],standY[k],f),s);
}
function remapX(x,y,p){
 const s=p.upright,from=clamp((y-560)/690),hem=ease(from);
 const narrow=(.14*ease((y-605)/240)+.29*hem)*s;
 const center=602;
 const legL=Math.exp(-(((x-458)/135)**2)),legR=Math.exp(-(((x-674)/132)**2));
 const weight=ease((y-650)/430);
 const swing=Math.sin(p.phase)*p.walk*s;
 const cloth=(Math.sin(p.phase-.53)*p.walk*10+Math.sin(p.phase*.5)*p.walk*4)*s;
 const knee=69*s*Math.exp(-(((x-439)/135)**2+((y-742)/210)**2));
 return center+(x-center)*(1-narrow)+knee+weight*(swing*(legL*22-legR*20)+cloth*(x-center)/420);
}
function gaitY(x,y,p){
 return p.walk*p.upright*ease((y-830)/475)*(
 -Math.max(0,Math.sin(p.phase))*32*Math.exp(-(((x-463)/94)**2))
 -Math.max(0,-Math.sin(p.phase))*23*Math.exp(-(((x-680)/103)**2)));
}
// A mesh, not a camera-only zoom: source strips are resampled in local
// regions, retaining the actual painted face, fold detail, footwear and staff.
let reusableActor, reusableReveal;
function actorLayer(){if(!reusableActor)reusableActor=make(1199,1590);const c=reusableActor.getContext("2d");c.clearRect(0,0,1199,1590);return reusableActor;}
function actorImage(card,p){
 if(card.poseMode==='kneel'){const original=caches.get(card.art);return original?{canvas:original,offset:0}:null}
 const tex=buildArt(card);if(!tex)return null;
 if(p.upright<.001&&p.reveal>=.999&&p.walk===0)return {canvas:tex.original,offset:0};
 const canvas=actorLayer(),c=canvas.getContext('2d'),top=265;
 const s=p.upright,foot=-Math.max(0,-Math.sin(p.phase))*36*p.walk*s;
 const bodyMix=ease((s-.28)/.7);
 if(s>.015){
   c.globalAlpha=ease(s/.4)*.97;c.drawImage(tex.boot,591+10*Math.sin(p.phase)*p.walk,1107+top+foot,127,181);c.globalAlpha=1;
 }
 // A non-linear y remap plus an x mesh with local stagger of each leg.
 // A finer grid at the knee keeps texture contiguous without rigid polygons.
 const dx=80,dy=10;
 for(let y=0;y<1312;y+=dy){
    const sy=Math.min(dy,1312-y);
    for(let x=0;x<1199;x+=dx){
      const sw=Math.min(dx,1199-x),xx=remapX(x,y+sy/2,p),right=remapX(x+sw,y+sy/2,p);
      const yy=top+remapY(y,s)+gaitY(x+sw/2,y,p),bottom=top+remapY(y+sy,s)+gaitY(x+sw/2,y+sy,p);
      const args=[x,y,sw,sy,xx,yy,Math.max(.1,right-xx+.45),Math.max(.1,bottom-yy+.45)];
      c.drawImage(bodyMix>.999?tex.standingBody:tex.body,...args);
      if(bodyMix>.001&&bodyMix<.999){c.globalAlpha=bodyMix;c.drawImage(tex.standingBody,...args);c.globalAlpha=1;}
    }
 }
 // Keep the staff straight and the grip intact as it rises with the shoulder.
 // The mirrored shoe is exposed only beneath the hem in the standing pose.
 if(s>.36){c.save();c.globalAlpha=ease((s-.36)/.55);c.beginPath();c.rect(582,top+1165+foot,147,147);c.clip();c.drawImage(tex.boot,591-13*Math.sin(p.phase)*p.walk,top+1106+foot,127,186);c.restore();}
 const staffLift=-245*s+2.6*Math.sin(p.phase)*p.walk;
 c.drawImage(tex.staff,0,top+staffLift);
 if(s<.09){c.globalAlpha=1-ease(s/.09);c.drawImage(tex.original,0,top);c.globalAlpha=1;}
 return {canvas,offset:top};
}
function glow(c,x,y,r,stops,sx=1,sy=1){
 c.save();c.translate(x,y);c.scale(sx,sy);const g=c.createRadialGradient(0,0,0,0,0,r);
 for(const [at,col] of stops)g.addColorStop(at,col);
 c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2);c.restore();
}
function hash(x,y,z){
 let n=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,1274126177)|0;
 n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;
}
function noise(x,y,z){
 const a=Math.floor(x),b=Math.floor(y),d=Math.floor(z),u=ease(x-a),v=ease(y-b),w=ease(z-d);
 return mix(mix(mix(hash(a,b,d),hash(a+1,b,d),u),mix(hash(a,b+1,d),hash(a+1,b+1,d),u),v),
    mix(mix(hash(a,b,d+1),hash(a+1,b,d+1),u),mix(hash(a,b+1,d+1),hash(a+1,b+1,d+1),u),v),w);
}
const plasmaSize=236;
let orbCanvas,orbCtx;
function classicPlasmaTexture(t){
 if(!orbCanvas){orbCanvas=make(plasmaSize,plasmaSize);orbCtx=orbCanvas.getContext('2d')}
 const im=orbCtx.createImageData(plasmaSize,plasmaSize),d=im.data,rot=t*.72,co=Math.cos(rot),si=Math.sin(rot);
 for(let i=0;i<plasmaSize;i++)for(let j=0;j<plasmaSize;j++){
  const x=(j+.5-plasmaSize/2)/(plasmaSize*.493),y=(i+.5-plasmaSize/2)/(plasmaSize*.493),rr=x*x+y*y,k=(i*plasmaSize+j)*4;
  if(rr>1)continue;const z=Math.sqrt(1-rr),u=x*co+z*si,v=z*co-x*si;
  const n=noise(u*4+3,y*4+8,v*4+t*.68),m=noise(u*7+n*2.5,y*7-n*2.1,v*7-t*.37);
  const fine=noise(u*18+m*3,y*18+n*4,v*18+t*.55);
  const ridge=Math.exp(-Math.abs(Math.sin((n*.77+m*.42)*22+fine*1.2))*17);
  const seam=Math.exp(-Math.abs(Math.sin(n*19+m*4+v*1.5))*30);
  const turbulent=.56*n+.34*m+.1*fine;
  const inner=Math.max(0,1-rr*1.5)*(.35+.65*noise(u*3,y*3,v*3-t*.7));
  const rim=Math.pow(1-z,2.2),lit=clamp(.42+.55*z-.23*y+.15*x);
  const cloud=clamp((n*.65+m*.35-.34)*1.55);
  const center=Math.exp(-((u*.82+y*.31)**2+(y*.91-u*.18)**2)*2.6);
  const bright=clamp((turbulent-.32)*1.03+ridge*.65+seam*.36+rim*.43+inner*.26+center*cloud*.39);
  d[k]=Math.min(255,9+bright*133+ridge*81+rim*48);d[k+1]=Math.min(255,22+bright*206+ridge*70+rim*79);
  d[k+2]=Math.min(255,69+bright*170+lit*35+rim*85);d[k+3]=Math.round(255*ease(z/.065));
 }
 orbCtx.putImageData(im,0,0);return orbCanvas;
}
function plasmaTexture(t,card){
 if(guardianFinish(card)!=='classic')return regaliaOrb(prepareGuardianMaterial(card.art,caches.get(card.art)),t,card.plasma*(['pulse','strike'].includes(guardianFinish(card))?.90+.27*pressureEmission(t,card.choreography.material):1));
 return classicPlasmaTexture(t);
}
function arc(c,x,y,r,t,id,alpha){
 const ang=rng(id+13)*tau+t*(.31+rng(id)*.17),phase=t*.7+id,span=r*(.38+.92*rng(id+34));
 const steps=16,points=[];
 for(let i=0;i<steps;i++){const k=i/(steps-1),rad=r*.87+span*k;
    const a=ang+.23*Math.sin(phase+k*6)*(1-k)+.10*(rng(id*21+i)-.5)*Math.sin(k*Math.PI);
    points.push([x+rad*Math.cos(a),y+rad*Math.sin(a)]);}
 function stroke(w,col){c.lineWidth=w;c.strokeStyle=col;c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.stroke()}
 c.save();c.globalCompositeOperation='screen';c.lineJoin='round';c.lineCap='round';stroke(10,color(13,71,255,alpha*.08));stroke(4,color(13,91,255,alpha*.25));stroke(1.8,color(28,111,255,alpha*.70));stroke(.68,color(226,243,255,alpha*.92));
 for(let j=0;j<3;j++){const i=4+j*4,[a,b]=points[i];c.beginPath();c.moveTo(a,b);for(let k=1;k<=5;k++){const th=ang+(j-1)*.72+.35*Math.sin(k*3.2+phase);c.lineTo(a+k*r*.045*Math.cos(th),b+k*r*.045*Math.sin(th))}c.strokeStyle=color(146,203,255,alpha*.36);c.lineWidth=.55;c.stroke();}
 c.restore();
}
function drawPlasma(c,x,y,r,t,energy,alpha,card){
 if(alpha<.003||r<1)return;
 const pulse=['pulse','strike'].includes(guardianFinish(card)),regalia=guardianFinish(card)!=='classic',emission=pulse?pressureEmission(t,card.choreography.material):0;
 c.save();c.globalAlpha=alpha;
 glow(c,x,y,r*2.8,[[0,color(20,99,255, (regalia?.35:.62)*energy)],[.30,color(11,55,219,(regalia?.17:.33)*energy)],[1,'#02081900']]);
 glow(c,x,y,r*1.65,[[0,color(60,135,255,.43*energy)],[.56,color(38,95,245,.33*energy)],[1,'#02081900']]);
 if(pulse&&emission>.001)glow(c,x,y,r*1.65,[[0,color(29,88,246,.49*emission*energy)],[.64,color(45,112,255,.36*emission*energy)],[1,'#0000']]);
 c.drawImage(plasmaTexture(t,card),x-r,y-r,r*2,r*2);
 // Depth-projected, continuously flowing fine filaments inside the plasma.
 c.save();c.beginPath();c.arc(x,y,r*.99,0,tau);c.clip();c.globalCompositeOperation='screen';
 for(let j=0;j<(pulse?0:regalia?4:11);j++){
   const a=t*.42+j*.71; c.beginPath();let started=false;
   for(let i=0;i<91;i++){const b=i/90*tau,px=Math.cos(b),py=Math.sin(b)*Math.cos(a),pz=Math.sin(b)*Math.sin(a);
     const ang=t*.29+j*.29,xx=px*Math.cos(ang)-pz*Math.sin(ang),zz=px*Math.sin(ang)+pz*Math.cos(ang);
     if(zz<-.04){started=false;continue}
     const u=x+r*(xx+.018*Math.sin(b*16+j+t*4)),v=y+r*(py+.022*Math.cos(b*13-j+t*5));
     started?c.lineTo(u,v):c.moveTo(u,v);started=true;
   }
   c.strokeStyle=color(131,194,255,regalia?.06+energy*.15:.24+energy*.22);c.lineWidth=.7+energy*.5;c.stroke();
 }
 c.restore();
 for(let j=0;j<(pulse?0:regalia?6:8);j++){const a=(.48+.48*Math.sin(t*3.4+j*4.1)**2)*energy*(regalia?.76:1);arc(c,x,y,r,t,j,a)}
 for(let j=0;j<(pulse?0:34);j++){
   const a=rng(j+123)*tau+t*.35,rr=r*(1.03+rng(j+149)*.48+.05*Math.sin(t*2.1+j));
   c.fillStyle=color(138,195,255,.18+.47*rng(j+110));c.beginPath();c.arc(x+rr*Math.cos(a),y+rr*Math.sin(a),.65+1.2*rng(j+132),0,tau);c.fill();
 }
 c.restore();
}
// High contrast custom-spaced serif; liquid movement is constrained to the
// glyph surface rather than obscuring the word with neon blur.
let glyphCanvas,gelCanvas,letterSide,glyphName,glyphDistance;
const GW=960,GH=194;
function distField(mask,inside){
 const d=new Float32Array(mask.length);for(let i=0;i<d.length;i++)d[i]=(mask[i]>128)===inside?1e5:0;
 for(let y=1;y<GH-1;y++)for(let x=1;x<GW-1;x++){let k=y*GW+x;d[k]=Math.min(d[k],d[k-1]+1,d[k-GW]+1,d[k-GW-1]+1.414,d[k-GW+1]+1.414)}
 for(let y=GH-2;y>0;y--)for(let x=GW-2;x>0;x--){let k=y*GW+x;d[k]=Math.min(d[k],d[k+1]+1,d[k+GW]+1,d[k+GW-1]+1.414,d[k+GW+1]+1.414)}
 return d;
}
function glyphs(name,regalia){
 const key=name+'|'+regalia;if(glyphName===key&&glyphCanvas)return;
 glyphName=key;glyphCanvas=make(GW,GH);gelCanvas=make(GW,GH);
 const c=glyphCanvas.getContext('2d');c.font=regalia?'700 142px Georgia, serif':'600 140px Georgia, serif';c.textBaseline='alphabetic';
 const letters=[...name.toUpperCase()],g=regalia?13:17,span=letters.reduce((s,v)=>s+c.measureText(v).width,0)+g*(letters.length-1),scale=Math.min(1,888/span);
 c.translate(480-span*scale/2,150);c.scale(scale,1);c.fillStyle='#fff';
 let x=0;for(const v of letters){c.fillText(v,x,0);x+=c.measureText(v).width+g}
 const a=c.getImageData(0,0,GW,GH).data,mask=new Uint8Array(GW*GH);
 for(let i=0;i<mask.length;i++)mask[i]=a[i*4+3];
 const i=distField(mask,true),o=distField(mask,false);
 glyphDistance=i.map((v,k)=>v-o[k]);
}
function field(x,y){if(x<0||x>=GW-1||y<0||y>=GH-1)return -30;return glyphDistance[Math.floor(y)*GW+Math.floor(x)]}
function gelWord(c,card,w,h,t,p){
 if(p.word<=.001)return;
 if(['pulse','strike'].includes(guardianFinish(card))){paintRigidWord(c,card,prepareGuardianMaterial(card.art,caches.get(card.art)),w,h,t,p.word);return;}
 const regalia=guardianFinish(card)==='regalia';glyphs(card.heading,regalia);
 const mat=regalia?prepareGuardianMaterial(card.art,caches.get(card.art)):null,shade=[0,0,0];
 const g=gelCanvas.getContext('2d'),q=p.word,E=card.gel,img=g.createImageData(GW,GH),d=img.data;
 // Signed-distance rounded optical gel. A rippling surface displaces the
 // expanding liquid boundary, with coherent lighting and a narrow Fresnel rim.
 for(let y=1;y<GH-1;y++)for(let x=1;x<GW-1;x++){
  const front=ease((q*1.23-Math.abs(x-GW/2)/(GW*.51))*8);
  if(front<.002)continue;
  const flow=(1-q)*9+1.25*(.3+E);
  const sx=x+flow*Math.sin(y*.068+t*2.4+x*.014),sy=y+flow*Math.sin(x*.028-t*2.7+y*.036);
  const z=field(sx,sy)-(1-q)*8.6,k=(y*GW+x)*4;
  if(z<-.9)continue;
  const opacity=ease((z+.9)/1.8)*front;
  const nx=field(sx+1.2,sy)-field(sx-1.2,sy),ny=field(sx,sy+1.2)-field(sx,sy-1.2);
  const edge=Math.exp(-Math.abs(z)/2.7),bevel=Math.exp(-Math.abs(z-4)/4.5);
  const normal=clamp(.48-.13*nx-.22*ny),spec=Math.pow(normal,3)*bevel;
  const ripple=.5+.5*Math.sin(x*.021+y*.043+Math.sin(y*.061-t*2.4)*1.5-t*3.1);
  const stream=Math.exp(-(((y-70-20*Math.sin(x*.011-t*1.7))/15)**2));
  const light=.32+.34*ripple+.3*stream;
  if(regalia){regaliaLetter(mat,sx,sy,z,nx,ny,t,E,shade);d[k]=shade[0];d[k+1]=shade[1];d[k+2]=shade[2];}
  else{d[k]=clamp(12+light*76+edge*130+spec*120,0,255);
  d[k+1]=clamp(39+light*120+edge*88+spec*95,0,255);
  d[k+2]=clamp(124+light*99+edge*55+spec*70,0,255);}
  d[k+3]=Math.round(opacity*255);
 }
 g.putImageData(img,0,0);
 const x=w*.5,y=h*.867,ww=w*.91,hh=ww*GH/GW;
 c.save();c.translate(x-ww/2,y-hh/2);
 c.globalAlpha=ease(q/.36);
 if(regalia){
   // A registered extrusion and cast shadow create depth, instead of the
   // previous soft halo making the letters appear like flat neon.
   if(!letterSide)letterSide=make(GW,GH);const side=letterSide.getContext('2d');
   side.clearRect(0,0,GW,GH);side.drawImage(gelCanvas,0,0);
   side.globalCompositeOperation='source-in';
   const metal=side.createLinearGradient(0,0,GW,GH);
   metal.addColorStop(0,'#233b71');metal.addColorStop(.34,'#061020');metal.addColorStop(.62,'#182e63');metal.addColorStop(1,'#030611');
   side.fillStyle=metal;side.fillRect(0,0,GW,GH);side.globalCompositeOperation='source-over';
   const dx=w*.0085,dy=w*.017;const depth=10;
   c.shadowColor='rgba(0,0,0,.92)';c.shadowBlur=w*.020;c.shadowOffsetX=w*.013;c.shadowOffsetY=w*.020;
   c.drawImage(letterSide,dx,dy,ww,hh);c.shadowBlur=0;c.shadowOffsetX=0;c.shadowOffsetY=0;
   for(let i=depth;i>=1;i--)c.drawImage(letterSide,dx*i/depth,dy*i/depth,ww,hh);
   c.shadowColor='rgba(22,68,217,.40)';c.shadowBlur=w*.003; c.drawImage(gelCanvas,0,0,ww,hh);
 }else{c.shadowColor='#165dfd';c.shadowBlur=12+9*E;c.drawImage(gelCanvas,0,0,ww,hh);c.shadowBlur=0;c.drawImage(gelCanvas,0,0,ww,hh);}
 c.restore();
}
function materialMask(layer,p,t,direct=false){
 if(p.reveal>.998)return;
 const c=layer.getContext('2d');const w=layer.width,h=layer.height;
 c.globalCompositeOperation='destination-in';
 const cy=direct?265+1312-.44*1199/.84:h*.455;
 const r=Math.max(1,h*p.reveal*1.05),g=c.createRadialGradient(w*.5,cy,r*.63,w*.5,cy,r);g.addColorStop(0,'#fff');g.addColorStop(.83,'#fffe');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(0,0,w,h);c.globalCompositeOperation='source-over';
}
export function paintGuardian(c,card,w,h,t){
 const p=guardianPose(card,t),ch=card.choreography,E=card.plasma;
 const hall=(card.backdrop&&cachedGuardianBackdrop(card.backdrop))||caches.get(card.hall);c.fillStyle='#02050c';c.fillRect(0,0,w,h);if(!hall)return;
 c.drawImage(hall,0,0,w,h);
 c.fillStyle=color(0,4,12,.28*(1-ease(t/2.8)));c.fillRect(0,0,w,h);
 const direct=card.poseMode==='kneel',approach=direct?1:p.travel*card.approach;
 const scale=mix(.52,.84,approach),size=scale*w/1199;
 const ground=h*(.66+.135*approach);
 const bob=(1-Math.cos(2*p.phase))*2.9*p.walk*p.upright;
 const bx=w*.5-w*.013*p.walk*Math.sin(p.phase),by=ground-1312*size-bob;
 const orbX=w*.5,orbY=ground-w*.44;
 const alpha=1-p.reveal,pulse=['pulse','strike'].includes(guardianFinish(card));
 const r=w*(.037+.154*ease(t/.93))*(1-.33*p.reveal);
 if(pulse)paintPressure(c,hall,w,h,orbX,orbY,t,ch.material,E);
 glow(c,orbX,ground,r*3.25,[[0,color(28,90,250,(.45+(pulse?.24*pressureEmission(t,ch.material):0))*alpha*E)],[1,'#172d6b00']],1,.17);
 // Floor contact shadow follows the actual cloth/foot plane, rather than the image box.
 glow(c,bx,ground,w*(.26+.135*approach),[[0,'#000b'],[.54,'#0005'],[1,'#0000']],1,.13);
 if(direct){
   const original=caches.get(card.art);
   if(original&&p.reveal>.0005){
     const morph=guardianMorphState(p.reveal);
     glow(c,orbX,orbY,w*.52,[[0,color(31,102,254,.14*morph.plasma*E)],[1,'#0000']]);
     if(morph.complete)c.drawImage(original,bx-1199*size/2,by,1199*size,1312*size);
     else paintGuardianMorph(c,card.art,original,plasmaTexture(t,card),{x:bx-1199*size/2,y:by,w:1199*size,h:1312*size},p.reveal,t,E);
     // External filaments collapse into the deforming surface during its first
     // third. No circular orb is drawn once the shape starts transforming.
     const discharge=(1-ease(p.reveal/.30))*E;
     for(let j=0;j<7&&!pulse&&discharge>.003;j++)arc(c,orbX,orbY,r,t,j,discharge*.67);
   }else if(p.reveal<=.0005)drawPlasma(c,orbX,orbY,r,t,E,ease(t/.36),card);
 }else if(p.reveal>.001){
   const art=actorImage(card,p);
   if(art){
     if(!reusableReveal)reusableReveal=make(1199,1590);const draw=reusableReveal,dc=draw.getContext('2d');dc.clearRect(0,0,1199,1590);
     dc.drawImage(art.canvas,0,265-art.offset);
     materialMask(draw,p,t,direct);
     c.save();c.globalAlpha=ease(p.reveal/.22);c.drawImage(draw,bx-1199*size/2,by-265*size,1199*size,1590*size);c.restore();
     if(p.reveal<.985){
       const a=4*p.reveal*(1-p.reveal);glow(c,orbX,orbY,r*3,[[0,color(65,146,255,.27*a*E)],[1,'#0000']]);
       for(let j=0;j<5&&!pulse;j++)arc(c,orbX,orbY,r*(1+p.reveal),t,j+21,a*.56*E);
     }
   }
 }
 if(!direct&&alpha>.004)drawPlasma(c,orbX,orbY,r,t,E,alpha*ease(t/.36),card);
 // Fine controlled atmospheric particles catch the blue light. They remain
 // behind the wordmark and never become a screen-wide flash.
 for(let i=0;i<36;i++){const x=(rng(i+100)*w+t*(3+11*rng(i+60)))%w,y=(rng(i+200)*h+h-t*(4+12*rng(i+170)))%h;c.fillStyle=color(122,174,255,.10+.15*rng(i+84));c.beginPath();c.arc(x,y,.55+1.2*rng(i+36),0,tau);c.fill()}
 const vignette=c.createRadialGradient(w*.5,h*.47,w*.22,w*.5,h*.46,h*.69);
 vignette.addColorStop(0,'#0000');vignette.addColorStop(.60,'#01040b0c');vignette.addColorStop(1,'#01030a98');c.fillStyle=vignette;c.fillRect(0,0,w,h);
 if(guardianFinish(card)==='strike')paintTitleStrike(c,w,h,t,ch.title,E);
 gelWord(c,card,w,h,t,p);
 if(t<.38){c.fillStyle=color(0,0,0,1-ease(t/.38));c.fillRect(0,0,w,h)}
}
