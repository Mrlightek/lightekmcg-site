import {bodyProfiles} from './character-components.mjs';
import {paintWardrobe,paintFootwear} from './component-wardrobe.mjs';
// Native photo-measured glamour character painter. No inference service, image
// generator, source-photo compositing, or dependency on the benchmark bitmap.
import {validateChibiRig,drawChibi} from './chibi-rig.mjs';
import {samplePhotoPalette,decodeLayer} from './chibi-layered.mjs';
import {mouthShapes} from './performance-library.mjs';
import {paintFaceRelief,sequinResponse} from './glam-finish.mjs';
import {glamLandmarks,glamColors,glamControls,newGlamRecipe,validateGlamRecipe} from './glam-schema.mjs';
export {glamLandmarks,glamColors,glamControls,newGlamRecipe,validateGlamRecipe} from './glam-schema.mjs';
const W=1024,H=1536,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),range=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
const hex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v),clone=x=>JSON.parse(JSON.stringify(x));
// Clicked source pixel coordinates, viewer-left/right. Align on eye baseline,
// use dimensionless measurements, and limit stylization to editable artist ranges.
// Photo pixels are used only for median color patches and never stored in output.
export function measureGlamPhoto(frame,marks,samples,wardrobeFrame=frame,wardrobeSamples={}){
 const {width:w,height:h}=frame;
 for(const k of glamLandmarks){const p=marks?.[k];if(!Array.isArray(p)||p.length!==2||!range(p[0],0,w-1)||!range(p[1],0,h-1))throw Error('Mark every facial landmark before creating artwork.');}
 const L=marks.eyeLeft,R=marks.eyeRight,dx=R[0]-L[0],dy=R[1]-L[1],D=Math.hypot(dx,dy);
 if(dx<w*.035||D<w*.05||D>w*.65||Math.abs(dy/dx)>.48)throw Error('Choose an upright, near-frontal face with ordered pupil marks.');
 const origin=[(L[0]+R[0])/2,(L[1]+R[1])/2],project=([x,y])=>[((x-origin[0])*dx+(y-origin[1])*dy)/(D*D),(-(x-origin[0])*dy+(y-origin[1])*dx)/(D*D)];
 const P=Object.fromEntries(glamLandmarks.map(k=>[k,project(marks[k])]));
 const faceWidth=P.cheekRight[0]-P.cheekLeft[0],noseHeight=P.nose[1],mouthWidth=P.mouthRight[0]-P.mouthLeft[0],mouthY=(P.mouthLeft[1]+P.mouthRight[1])/2,chinHeight=P.chin[1];
 if(!range(faceWidth,1.2,3.4)||!range(noseHeight,.20,1.15)||!range(mouthWidth,.35,1.35)||!range(mouthY,noseHeight+.12,1.85)||!range(chinHeight,mouthY+.12,2.4))throw Error('Review cheek, nose, mouth and chin marks; their measured order or proportions are invalid.');
 const palette={...(Object.keys(samples??{}).length?samplePhotoPalette(frame,samples,4):{}),...(Object.keys(wardrobeSamples).length?samplePhotoPalette(wardrobeFrame,wardrobeSamples,4):{})};
 if(glamColors.some(k=>!hex(palette[k])))throw Error('Sample all seven material colors.');
 const r=newGlamRecipe();r.source='photo-measured';r.palette=Object.fromEntries(glamColors.map(k=>[k,palette[k]]));
 r.measurements={eyeDistance:D/w,faceWidth,noseHeight,mouthWidth,chinHeight};
 Object.assign(r.controls,{headWidth:clamp(faceWidth/2.0,...glamControls.headWidth),eyeSpacing:clamp(2/faceWidth,...glamControls.eyeSpacing),
 noseY:clamp(noseHeight/.58,...glamControls.noseY),mouthWidth:clamp(mouthWidth/.78,...glamControls.mouthWidth),mouthY:clamp(mouthY/1.02,...glamControls.mouthY),chinLength:clamp(chinHeight/1.48,...glamControls.chinLength)});
 return validateGlamRecipe(r);
}
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const rgb=h=>[parseInt(h.substring(1,3),16),parseInt(h.substring(3,5),16),parseInt(h.substring(5,7),16)];
const mix=(a,b,t)=>'#'+rgb(a).map((v,i)=>Math.round(v+(rgb(b)[i]-v)*clamp(t,0,1)).toString(16).padStart(2,'0')).join('');
const rgba=(a,v)=>'rgba('+rgb(a).join(',')+','+v+')';
const path=(c,d,fill,stroke=null,width=1)=>{const p=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(p);}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.lineJoin='round';c.lineCap='round';c.stroke(p);}return p;};
const ellipse=(c,x,y,rx,ry,fill,rot=0)=>{c.beginPath();c.ellipse(x,y,rx,ry,rot,0,Math.PI*2);c.fillStyle=fill;c.fill();};
function linear(c,x,y,X,Y,stops){const a=c.createLinearGradient(x,y,X,Y);for(const [p,v] of stops)a.addColorStop(p,v);return a;}
function glow(c,x,y,rx,ry,col,alpha){c.save();c.translate(x,y);c.scale(1,ry/rx);const g=c.createRadialGradient(0,0,0,0,0,rx);g.addColorStop(0,rgba(col,alpha));g.addColorStop(1,rgba(col,0));ellipse(c,0,0,rx,rx,g);c.restore();}
const randomized=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
function crop(c){const g=c.getContext('2d'),d=g.getImageData(0,0,W,H).data;let l=W,t=H,r=-1,b=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(d[(y*W+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 if(r<l)throw Error('An authored layer is empty.');l=Math.max(0,l-2);t=Math.max(0,t-2);r=Math.min(W-1,r+2);b=Math.min(H-1,b+2);
 const w=r-l+1,h=b-t+1,q=canvas(w,h);q.getContext('2d').drawImage(c,l,t,w,h,0,0,w,h);
 const art=q.toDataURL('image/png');q.width=1;q.height=1;c.width=1;c.height=1;
 return {art,x:l,y:t,w,h};}
// Sample a Catmull-Rom centerline and cross-sections with actual tapered
// geometry. Every line runs along a curl, not across it.
function curlSections(pts){
 const out=[];for(let i=0;i<pts.length-1;i++)for(let s=0;s<18;s++){const t=s/18,t2=t*t,t3=t*t*t,p=pts[Math.max(0,i-1)],a=pts[i],b=pts[i+1],q=pts[Math.min(pts.length-1,i+2)];
  const at=k=>.5*((2*a[k])+(-p[k]+b[k])*t+(2*p[k]-5*a[k]+4*b[k]-q[k])*t2+(-p[k]+3*a[k]-3*b[k]+q[k])*t3);
  out.push([at(0),at(1),Math.max(1,at(2))]);}out.push(pts[pts.length-1]);
 return out.map((p,i)=>{const a=out[Math.max(0,i-1)],b=out[Math.min(out.length-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],m=Math.hypot(dx,dy)||1;return [...p,-dy/m,dx/m];});
}
function drawRibbon(c,pts,pal,seed,volume=1,finish=null){
 // Taper the exposed root into the underlying cap/lock. The sampled
 // cross-sections retain full width through the bend and taper at the tip.
 const [root,next]=pts,rootBlend=[root[0]+(next[0]-root[0])*.19,root[1]+(next[1]-root[1])*.19,root[2]*.85];
 const tapered=finish?[[root[0],root[1],1.5],[rootBlend[0],rootBlend[1],root[2]*.55],...pts.slice(1)]:[[root[0],root[1],root[2]*.06],rootBlend,...pts.slice(1)];
 const section=curlSections(tapered.map(([x,y,w])=>[x,y,w*volume])),at=(s,v)=>[s[0]+s[3]*s[2]*v,s[1]+s[4]*s[2]*v];
 const outer=new Path2D();let [x,y]=at(section[0],-1);outer.moveTo(x,y);for(const s of section)outer.lineTo(...at(s,-1));for(const s of [...section].reverse())outer.lineTo(...at(s,1));outer.closePath();
 const dark=mix(pal.hairDark,'#1c1211',.45),light=mix(pal.hairLight,finish?'#ffe5a8':'#ffdc93',finish ? .86 : .48),mid=finish?mix(pal.hairLight,'#f4b359',.45):mix(pal.hairLight,pal.hairDark,.26);
 c.fillStyle=dark;c.fill(outer);c.save();c.clip(outer);
 // Adjacent cross-section strips create a softly shaded 3D-looking ribbon.
 for(let j=0;j<46;j++){const a=-1+2*j/46,b=a+2.06/46,u=(a+b)/2,shine=Math.exp(-Math.pow((u+.32)/.39,2)),edge=Math.pow(Math.abs(u),1.5);
  const col=mix(mix(mid,dark,edge*(finish ? .80 : .68)),light,clamp(shine*(finish?finish.hairShine*.94:.78)+(finish ? .27*Math.exp(-(((u+.87)/.11)**2)):0),0,1)),p=new Path2D();p.moveTo(...at(section[0],a));for(const s of section)p.lineTo(...at(s,a));for(const s of [...section].reverse())p.lineTo(...at(s,b));p.closePath();const yg=linear(c,0,section[0][1],0,section[section.length-1][1],finish?[[0,dark],[.085,mix(col,dark,.60)],[.18,mix(col,dark,.19)],[.28,mix(col,light,shine*.28)],[.41,mix(col,dark,.19)],[.52,mix(col,light,shine*.42)],[.64,mix(col,dark,.14)],[.75,mix(col,light,shine*.40)],[.86,col],[.96,mix(col,light,shine*.22)],[1,mix(col,dark,.18)]]:[[0,mix(col,dark,.44)],[.19,col],[.37,mix(col,light,.20)],[.54,mix(col,dark,.13)],[.72,mix(col,light,.28)],[.90,col],[1,mix(col,dark,.22)]]);
  c.fillStyle=yg;c.fill(p);}
 const rng=randomized(seed);
 for(let j=0;j<(finish?165:95);j++){const u=rng()*2-1,offset=(rng()-.5)*.065;let p=new Path2D();section.forEach((s,i)=>{const q=at(s,clamp(u+offset*Math.sin(i*.14+j),-1,1));i?p.lineTo(...q):p.moveTo(...q);});
  const hi=j%4===0;c.strokeStyle=rgba(hi?light:dark,hi?.12+rng()*.17:.07+rng()*.12);c.lineWidth=(finish ? .25 : .35)+rng()*(finish ? .9 : 1.3);c.stroke(p);}
 c.restore();
 if(finish){
  for(let j=0;j<12;j++){const u=(j%2?1:-1)*(1.01+(j%6)*.019);const p=new Path2D();section.forEach((s,i)=>{const f=i/(section.length-1),fade=Math.sin(Math.PI*f),q=at(s,u+fade*.022*Math.sin(f*18+j));i?p.lineTo(...q):p.moveTo(...q);});c.strokeStyle=rgba(j%3?light:dark,.055+j%3*.045);c.lineWidth=.55+j%3*.17;c.stroke(p);}
 }
}

export async function compileGlamCharacter(recipe,{sculptedMaterials=false}={}){
 const r=validateGlamRecipe(clone(recipe)),P=r.palette,C=r.controls,F=r.finish,parts=[],bones=[],coverage={};
 const modular=r.components,straight=modular&&bodyProfiles[modular.body].shape==='straight',dress=!modular||['evening','cocktail'].includes(modular.outfit);
 const skin=mix(P.skin,'#cf8555',.19),skinHi=mix(skin,'#ffd2a2',F ? .59 : .49),skinMid=mix(skin,'#e0a06c',.25),skinDark=mix(skin,'#672f25',.60),skinShadow=mix(skin,'#2e1f25',.71);
 const gold=mix(P.accent,'#edb85d',.25),goldLight=mix(gold,'#fff0b8',.72),goldDark=mix(gold,'#5e351a',.60),outfit=mix(P.garment,'#171421',.38),clothHi=mix(outfit,'#a296a9',.23);
 const flesh=(g,x,y,X,Y)=>linear(g,x,y,X,y,[[0,skinDark],[.17,skinMid],[.36,skinHi],[.52,skin],[.78,skinDark],[1,skinShadow]]);
 const metal=(g,x,y,X,Y)=>linear(g,x,y,X,Y,[[0,goldDark],[.23,goldLight],[.40,gold],[.55,goldDark],[.70,goldLight],[1,gold]]);
 const faceX=x=>520+(x-520)*C.headWidth,faceY=y=>263+(y-263)*C.chinLength;
 const bodyX=x=>520+(x-520)*C.bodyWidth;
 const add=(name,parent,pivot,z,paint,variants=null,group='anatomy')=>{
  const render=fn=>{const q=canvas(W,H),g=q.getContext('2d');fn(g);return crop(q);};
  const part={name,bone:name,z,depth:(z+100)/200,...render(paint)};if(variants)part.variants=Object.fromEntries(Object.entries(variants).map(([name,fn])=>[name,render(fn)]));
  bones.push({name,parent,pivot});parts.push(part);coverage[name]={group,construction:'painted independently'};
 };
 // Skin shading is a continuous material field through every limb joint.
 // Each independently clipped plate samples the same rest-space field, so
 // overlapping elbows/knees do not show mismatched flat-color cut marks.
 function limbField(g,d,anchors,flip=false){
  const p=new Path2D(d);g.save();g.clip(p);
  for(let y=Math.floor(anchors[0][0]);y<=anchors[anchors.length-1][0];y++){
   let i=1;while(i<anchors.length-1&&y>anchors[i][0])i++;
   const [ay,ax,aw]=anchors[i-1],[by,bx,bw]=anchors[i],t=clamp((y-ay)/(by-ay),0,1);
   const cx=ax+(bx-ax)*t,wide=aw+(bw-aw)*t;
   if(sculptedMaterials){
    const side=(flip?-1:1),height=.52+.13*Math.sin(y*.010)+.08*Math.sin(y*.025),stops=[];
    for(let j=0;j<=12;j++){const u=j/12*2-1,nz=Math.sqrt(Math.max(0,1-u*u)),key=Math.max(0,-.44*u+.89*nz),broad=Math.max(0,.63*u+.77*nz),spec=Math.pow(Math.max(0,-.25*u+.96*nz),19),shade=clamp(.19+.60*key+.12*broad,0,1),pig=mix(skinShadow,skin,shade),col=mix(pig,skinHi,clamp(spec*.35+height*.14+Math.exp(-((u+.92)*(u+.92))/.025)*.13,0,1));stops.push([j/12,col]);}
    g.fillStyle=linear(g,cx-wide*side,y,cx+wide*side,y,stops);
   }else g.fillStyle=linear(g,cx+(flip?wide:-wide),y,cx+(flip?-wide:wide),y,[[0,skinDark],[.13,skinMid],[.32,skinHi],[.49,skinMid],[.69,skin],[.88,skinDark],[1,skinShadow]]);
   g.fillRect(-W,y,2*W,1.15);
  }g.restore();
 }
 // The underlying body includes neckline, torso, hips and all joints even
 // when dress panels are installed. Limb shapes extend through joint centers.
 function bodyMap(g,fn){g.save();g.translate(520,0);g.scale(C.bodyWidth,1);g.translate(-520,0);fn(g);g.restore();}
 function faceMap(g,fn){g.save();g.translate(520,263);g.scale(C.headWidth,C.chinLength);g.translate(-520,-263);fn(g);g.restore();}
 function fleshShape(g,d,box){const [x,y,X,Y]=box;const p=path(g,d,flesh(g,x,y,X,Y));g.save();g.clip(p);glow(g,(x+X)/2-10,y+35,Math.max(30,(X-x)/2),Math.max(50,(Y-y)*.85),skinHi,.28);g.restore();}
 add('torso',null,[520,750],0,g=>bodyMap(g,g=>{
  fleshShape(g,straight?'M471 385 Q482 450 443 472 Q391 478 371 519 Q389 591 401 638 L398 733 Q380 789 370 829 Q368 900 430 923 Q520 953 610 923 Q672 901 669 829 L642 738 L639 638 Q654 580 669 519 Q640 482 596 474 Q561 455 561 385 Z':'M471 385 Q482 450 443 472 Q399 481 371 519 Q387 578 410 618 Q427 651 418 702 Q386 762 370 829 Q368 900 430 923 Q520 958 610 923 Q672 901 669 829 Q651 759 620 707 Q612 660 631 621 Q654 580 669 518 Q638 483 596 474 Q561 455 561 385 Z',[360,435,680,845]);
  if(F){glow(g,520,413,63,39,skinDark,.74);glow(g,489,457,34,48,skinHi,.37);glow(g,558,453,34,53,skinDark,.19);}
  glow(g,488,505,67,40,skinHi,.33);glow(g,570,506,55,39,skinHi,.23);
  path(g,'M444 487 Q489 480 513 502 M592 487 Q554 481 529 503',null,rgba(skinDark,.35),2.4);
 }),null,'body foundation');
 // Back hair mass is drawn independently of the face and behind the neck.
 if(r.hair!=='crop')add('hair_back','head',[520,253],-40,g=>{
  const q=r.hair==='short-wave'?.65:1;
  const d='M338 183 Q339 27 500 24 Q676 12 712 218 Q727 340 697 '+(415+105*q)+' Q660 '+(465+145*q)+' 571 '+(452+130*q)+' Q415 '+(490+150*q)+' 328 '+(449+110*q)+' Q280 '+(396+100*q)+' 305 315 Z';
  path(g,d,linear(g,290,0,730,520,[[0,mix(P.hairDark,'#140e15',.45)],[.28,P.hairDark],[.58,P.hairLight],[1,P.hairDark]]));
  const roots=[[[417,92,29],[370,190,46],[334,310,48],[355,405,40],[332,510*q+115,15]],[[578,69,38],[674,175,48],[650,293,45],[681,414,39],[634,508*q+94,8]],[[618,100,25],[696,233,29],[676,340,26],[707,470*q+70,6]]];
  roots.forEach((p,i)=>drawRibbon(g,p,P,r.seed+i,C.hairVolume,F));
 },null,'hair');
 const arms=[{s:'r',x:381,ex:327,wx:285,sign:-1},{s:'l',x:659,ex:708,wx:754,sign:1}];
 for(const {s,x,ex,wx,sign} of arms){
  const armField=[[470,x,49],[525,x,43],[630,(x+ex)/2,35],[700,ex,31],[790,(ex+wx)/2,27],[885,wx,24],[1000,wx,30]];
  add('arm_'+s,'torso',[bodyX(x),525],11,g=>bodyMap(g,g=>{
   limbField(g,`M${x-39} 493 Q${x-54} 511 ${x-43} 552 L${ex-31} 675 Q${ex-34} 717 ${ex-5} 731 Q${ex+26} 726 ${ex+32} 692 L${x+42} 558 Q${x+57} 508 ${x+23} 490 Z`,armField);
  }));
  add('forearm_'+s,'arm_'+s,[bodyX(ex),700],12,g=>bodyMap(g,g=>limbField(g,`M${ex-29} 675 Q${ex-42} 699 ${ex-27} 748 L${wx-22} 871 Q${wx-19} 898 ${wx+7} 900 Q${wx+29} 886 ${wx+26} 868 L${ex+31} 727 Q${ex+37} 682 ${ex+10} 672 Z`,armField)));
  add('hand_'+s,'forearm_'+s,[bodyX(wx),883],20,g=>bodyMap(g,g=>{
   // Palm and individually shaped, relaxed fingers; the wrist overlaps arm.
   g.save();g.translate(wx,878);g.scale(sign,1);
   limbField(g,'M-22 -17 Q-30 18 -24 48 Q-17 66 -13 92 Q-10 108 -3 101 L0 68 Q3 83 5 108 Q10 118 15 108 L18 71 L24 96 Q29 104 33 94 L32 62 Q37 82 42 78 Q48 75 44 57 L32 16 Q28 -12 15 -20 Z',[[-22,0,24],[10,0,25],[50,4,32],[120,13,35]],sign<0);
   path(g,'M-24 29 Q-38 39 -37 65 Q-35 76 -28 69 L-18 50',flesh(g,-38,35,-14,69));
   for(const [x,y,ang] of [[-4,94,-.1],[10,103,0],[27,91,.1],[40,76,.15]])ellipse(g,x,y,4.3,8,mix(P.lip,'#edd1b5',.5),ang);
   path(g,'M-15 34 Q3 24 26 41 M-5 61 Q12 58 26 63',null,rgba(skinDark,.38),1.5);if(F&&!modular){for(const [xx,yy] of [[-6,74],[10,72],[26,69]])path(g,`M${xx-4} ${yy} q4 -3 9 0`,null,metal(g,xx-5,yy,xx+6,yy),2.6);if(s==='r'){path(g,'M-24 -5 Q2 7 29 -6',null,goldDark,9);for(let j=0;j<7;j++){g.beginPath();g.ellipse(-20+j*7,-2+5*Math.sin(j/6*Math.PI),5.2,3.5,-.3,0,Math.PI*2);g.lineWidth=2.1;g.strokeStyle=metal(g,-24,-4,29,6);g.stroke();}}}
   g.restore();
  }));
 }
 for(const [s,x,k,ankle] of [['r',433,406,365],['l',607,613,598]]){
  const legField=[[780,x,70],[890,x,65],[1030,(x+k)/2,53],[1165,k,50],[1230,k-4,47],[1340,(k+ankle)/2,32],[1400,ankle,28],[1530,ankle,45]];
  add('leg_'+s,'torso',[bodyX(x),832],-20,g=>bodyMap(g,g=>{
   limbField(g,`M${x-62} 800 Q${x-79} 872 ${x-58} 960 L${k-48} 1171 Q${k-44} 1215 ${k+1} 1210 Q${k+51} 1205 ${k+51} 1166 L${x+55} 927 Q${x+68} 830 ${x+40} 799 Z`,legField);
  }));
  add('shin_'+s,'leg_'+s,[bodyX(k),1165],-19,g=>bodyMap(g,g=>limbField(g,`M${k-49} 1141 Q${k-57} 1210 ${k-42} 1271 L${ankle-25} 1395 Q${ankle-17} 1419 ${ankle+17} 1416 L${ankle+31} 1387 Q${k+37} 1289 ${k+50} 1210 Q${k+59} 1153 ${k+23} 1136 Z`,legField)));
  add('foot_'+s,'shin_'+s,[bodyX(ankle),1388],-18,g=>bodyMap(g,g=>{
   limbField(g,`M${ankle-28} 1372 Q${ankle-32} 1419 ${ankle-22} 1449 L${ankle-37} 1484 Q${ankle-47} 1513 ${ankle-9} 1519 L${ankle+43} 1518 Q${ankle+59} 1502 ${ankle+39} 1478 Q${ankle+22} 1447 ${ankle+30} 1380 Z`,legField);
   if(F){for(let j=0;j<5;j++){const x=ankle-26+j*13,wide=8.5-j*.8,y=1502-Math.abs(2-j)*1.5;ellipse(g,x,y,wide,13-j*.8,linear(g,x-wide,y,x+wide,y,[[0,skinDark],[.43,skinHi],[1,skinMid]]));ellipse(g,x,y+5,wide*.57,4.8-j*.4,mix(P.lip,'#f2c5ae',.62));}}
  }));
  add('shoe_'+s,'foot_'+s,[bodyX(ankle),1390],modular?5:-16,g=>bodyMap(g,g=>{
   if(modular){paintFootwear({g,ankle,r,path,linear,mix,rgba,ellipse});return;}
   path(g,`M${ankle-35} 1393 Q${ankle} 1402 ${ankle+32} 1393 L${ankle+30} 1407 Q${ankle} 1415 ${ankle-31} 1405 Z`,F?linear(g,ankle-35,1390,ankle+32,1405,[[0,'#251919'],[.4,'#130e11'],[.64,'#372421'],[1,'#120e10']]):metal(g,ankle-35,1390,ankle+32,1405));
   path(g,`M${ankle-39} 1501 Q${ankle-9} 1475 ${ankle+45} 1492 L${ankle+49} 1506 Q${ankle+5} 1492 ${ankle-29} 1512 Z`,metal(g,ankle-42,1480,ankle+45,1510));
   path(g,`M${ankle-38} 1510 Q${ankle} 1524 ${ankle+49} 1512 L${ankle+46} 1522 L${ankle-37} 1524 Z`,'#231815');
   ellipse(g,ankle-31,1400,6,8,goldLight);if(F){path(g,`M${ankle-30} 1405 Q${ankle-41} 1456 ${ankle-28} 1497`,null,'#211619',5.5);path(g,`M${ankle+29} 1405 Q${ankle+42} 1455 ${ankle+39} 1499`,null,'#211619',5);path(g,`M${ankle-27} 1499 Q${ankle+4} 1484 ${ankle+39} 1496`,null,goldLight,1.6);}
  }),null,'shoe');
 }
 // Glazed black textile; generate each gold sequin independently within leaf
 // contours, not a photo tile. A separate panel can be removed to expose skin.
 function textile(g,d,box,seed){
  const [x,y,X,Y]=box,p=path(g,d,linear(g,x,y,X,y,F?[[0,mix(outfit,'#070509',.78)],[.12,mix(outfit,'#76686a',.20)],[.24,mix(outfit,'#110e15',.37)],[.40,mix(outfit,'#080609',.72)],[.57,mix(outfit,'#17121a',.38)],[.74,mix(outfit,'#76686a',.20)],[.82,mix(outfit,'#120e14',.42)],[1,mix(outfit,'#070509',.83)]]:[[0,'#100e14'],[.16,clothHi],[.36,outfit],[.58,'#120f16'],[.79,clothHi],[1,'#100d14']]));
  g.save();g.clip(p);const rng=randomized(seed);
  for(let i=0;i<3300;i++){const xx=x+rng()*(X-x),yy=y+rng()*(Y-y);if(F){const shine=sequinResponse((xx-x)/(X-x),(yy-y)/(Y-y),rng()*Math.PI*2,F.sequinGloss),shade=mix(mix(outfit,'#08070b',.62),'#ada0a0',shine*.49);ellipse(g,xx,yy,.55+rng()*1.45,.35+rng()*1.25,rgba(shade,.48+rng()*.28),rng()*3);}else{g.fillStyle=rgba(i%3?clothHi:'#f4dabb',.10+rng()*.10);g.fillRect(xx,yy,.4+rng()*2,.4+rng()*1.7);}}
  for(let k=0;k<(F?12:17);k++){const xx=x-45+k*(F?50:36)+(F?(rng()-.5)*26:0),yy=y+((k%4)*27)+(F?(rng()-.5)*60:0);g.save();g.translate(xx,yy);g.rotate(-.46+(k%3)*.32);g.scale(.77+rng()*.35,.85+rng()*.32);
   for(let j=0;j<Math.ceil((Y-y)/94)+1;j++){const v=j*94;
    path(g,`M0 ${v+95} Q-10 ${v+37} 9 ${v}`,null,rgba(goldDark,.76),1.8);
    for(const side of [-1,1]){
     const leaf=new Path2D(`M1 ${v+61} Q${side*28} ${v+34} ${side*28} ${v+7} Q${side*2} ${v+14} 1 ${v+61} Z`);
     g.save();g.clip(leaf);g.fillStyle=rgba(gold,F ? .45 : .68);g.fill(leaf);
     for(let i=0;i<(F?215:75);i++){const a=(rng()*36-3)*side,b=v+5+rng()*59,rad=.75+rng()*1.95;if(F){const shine=sequinResponse(a/36,(b-v)/60,rng()*6.28,F.sequinGloss);ellipse(g,a,b,rad*1.15,rad*.77,mix(goldDark,goldLight,shine),-.4);if(shine>.83)ellipse(g,a-.45,b-.55,.75,.40,'#fff4d6');}else{ellipse(g,a,b,rad,rad*.62,i%5===0?goldLight:i%3===0?goldDark:gold,-.3);if(i%5===0)ellipse(g,a-.4,b-.4,.45,.32,'#fff1da');}}
     g.restore();
    }
   }g.restore();
  }
  if(F){
   const count=(X-x)>300?6:4;
   for(let j=0;j<count;j++){
    const a=j/(count-1),yy=y+25+a*(Y-y)*.94+(rng()-.5)*30,tilt=17+48*rng(),arc=18+65*rng();
    const xx=x+(X-x)*(.2+.19*rng()),xxx=x+(X-x)*(.64+.22*rng());
    const curve=`M${x-20} ${yy+tilt} C${xx} ${yy+arc} ${xxx} ${yy-arc*.62} ${X+20} ${yy-tilt}`;
    for(const [width,alpha] of [[34,.035],[25,.057],[17,.085],[9,.10],[4,.18]])path(g,curve,null,rgba('#08060a',alpha),width);
    const high=`M${x-20} ${yy+tilt-9} C${xx} ${yy+arc-11} ${xxx} ${yy-arc*.62-7} ${X+20} ${yy-tilt-9}`;
    for(const [width,alpha] of [[19,.025],[9,.035],[3,.09]])path(g,high,null,rgba('#e1c4aa',alpha),width);
   }
  }else for(let j=0;j<8;j++){const yy=y+28+j*(Y-y)/8;path(g,`M${x-10} ${yy+51} Q${x+(X-x)*.48} ${yy-30} ${X+10} ${yy-8}`,null,rgba('#100c15',.19),5+j%3*2);path(g,`M${x-10} ${yy+43} Q${x+(X-x)*.48} ${yy-36} ${X+10} ${yy-15}`,null,rgba(clothHi,.20),2);}
  if(sculptedMaterials){
   // Broad textile curvature and draped, specular crease ridges all share the
   // panel's alpha mask. Sequin positions stay deterministic and editable.
   const drape=linear(g,x,y,X,y,[[0,rgba('#050304',.55)],[.16,rgba('#46313a',.02)],[.31,rgba('#f0caa0',.13)],[.51,rgba('#050304',.18)],[.70,rgba('#77574e',.05)],[.86,rgba('#f5d4b4',.12)],[1,rgba('#050304',.50)]]);
   g.fillStyle=drape;g.fillRect(x,y,X-x,Y-y);
   const n=(X-x)>300?7:4;
   for(let j=0;j<n;j++){const f=j/Math.max(1,n-1),yy=y+24+f*(Y-y-46),bend=28+rng()*44,tilt=24+rng()*32,curve=`M${x-10} ${yy+tilt} C${x+(X-x)*.25} ${yy+bend} ${x+(X-x)*.71} ${yy-bend*.6} ${X+15} ${yy-tilt}`;
    for(const [width,a] of [[28,.05],[19,.075],[11,.12],[5,.15]])path(g,curve,null,rgba('#030204',a),width);
    const ridge=`M${x-10} ${yy+tilt-7} C${x+(X-x)*.25} ${yy+bend-10} ${x+(X-x)*.71} ${yy-bend*.6-7} ${X+15} ${yy-tilt-7}`;for(const [width,a] of [[13,.025],[6,.06],[2,.10]])path(g,ridge,null,rgba('#e9cdb8',a),width);
   }
  }
  g.restore();path(g,d,null,rgba(clothHi,.62),1.8);
 }
 if(dress){
 add('dress_skirt','torso',[520,750],4,g=>bodyMap(g,g=>textile(g,F?'M426 715 Q519 742 615 708 C632 752 678 769 694 850 Q704 946 658 1106 Q560 1118 516 1105 Q429 1119 356 1102 C319 1011 317 943 335 865 C345 791 402 764 426 715 Z':'M418 715 Q519 742 625 708 Q652 751 684 829 Q708 934 659 1106 Q563 1118 516 1105 Q429 1119 354 1102 Q318 975 344 869 Q360 774 418 715 Z',[315,705,711,1120],r.seed+20)),null,'garment');
 add('dress_bodice','torso',[520,750],6,g=>bodyMap(g,g=>{
  const d=(modular?modular.outfit==='evening':r.wardrobe==='one-shoulder')?'M405 548 Q474 504 588 479 Q638 446 670 482 Q664 543 633 610 Q612 655 623 717 Q524 769 417 724 Q433 679 414 637 Q385 579 405 548 Z':'M410 518 Q451 487 477 511 L520 549 L563 511 Q590 487 639 518 Q671 577 630 630 Q611 679 622 721 Q520 765 418 721 Q432 677 411 629 Q382 565 410 518 Z';
  textile(g,d,[385,453,681,767],r.seed+22);
 }),null,'garment');
 if(modular?modular.outfit==='evening':r.wardrobe==='one-shoulder'){
  add('sleeve_upper_l','arm_l',[bodyX(659),525],15,g=>bodyMap(g,g=>textile(g,F?'M610 481 Q665 456 698 485 Q719 511 703 557 L744 681 Q727 716 682 717 L642 640 L609 548 Q600 506 610 481 Z':'M628 480 Q665 456 698 485 Q719 511 703 557 L744 681 Q727 716 682 717 L647 640 L623 546 Q614 502 628 480 Z',[615,467,746,728],r.seed+27)),null,'garment');
  add('sleeve_lower_l','forearm_l',[bodyX(708),700],16,g=>bodyMap(g,g=>textile(g,'M679 685 Q707 666 741 681 Q753 722 758 765 L793 872 Q766 898 723 891 L691 778 Q671 713 679 685 Z',[668,668,795,901],r.seed+28)),null,'garment');
 }
 }else paintWardrobe({r,add,bodyMap,bodyX,path,linear,mix,rgba,ellipse});
 // Complete face plate, including covered scalp/cheeks. Eyes, lips, brow,
 // nose and hair are independently constructed on top rather than erased.
 add('head','torso',[520,faceY(424)],25,g=>faceMap(g,g=>{
  for(const [x,sign] of [[387,-1],[654,1]]){
   ellipse(g,x,278,25,43,flesh(g,x-26,247,x+27,311),sign*.15);
   ellipse(g,x,281,12,23,skinDark,sign*.15);ellipse(g,x+sign*3,288,7,17,skinMid,sign*.15);}
  const d=modular?.faceShape==='angular'?'M377 190 C380 127 418 91 472 81 C541 63 608 86 643 127 C670 159 676 211 670 261 C667 312 650 347 621 376 Q589 410 553 426 Q520 437 487 426 Q451 410 419 376 C390 347 376 312 375 260 C372 235 373 211 377 190 Z':F?'M377 190 C380 127 418 91 472 81 C541 63 608 86 643 127 C670 159 676 211 670 261 C665 311 642 353 601 388 C572 414 548 432 520 432 C492 432 465 415 439 389 C399 352 380 309 375 260 C372 235 373 211 377 190 Z':'M382 192 Q386 113 455 84 Q521 59 583 88 Q651 116 665 196 Q677 264 648 325 Q625 378 568 413 Q522 446 476 413 Q418 384 396 329 Q374 273 382 192 Z';
  const p=path(g,d,linear(g,380,160,673,320,[[0,skinDark],[.23,skinMid],[.50,skin],[.83,skinMid],[1,skinShadow]]));
  if(F){
   paintFaceRelief(g,p,P,F,r.seed);
   g.save();g.clip(p);
   glow(g,465,174,66,62,skinHi,.34);glow(g,458,305,44,29,skinHi,.44);glow(g,435,285,27,23,'#e99374',.23);
   glow(g,586,297,48,32,skinHi,.32);glow(g,610,310,32,27,'#da7252',.24);glow(g,629,320,32,55,skinDark,.28);
   glow(g,403,279,31,100,skinDark,.31);glow(g,411,318,29,48,skinDark,.22);glow(g,519,422,66,26,skinDark,.28);
   glow(g,521,392,33,14,skinHi,.20);glow(g,502,285,14,43,skinDark,.16);
   glow(g,518,273,13,42,skinHi,.35);glow(g,535,319,17,20,skinDark,.21);
   glow(g,502,346,14,16,skinHi,.18);glow(g,519,349,12,17,skinDark,.13);
   glow(g,454,232,52,27,'#563025',.29*F.makeup);glow(g,586,232,52,27,'#563025',.25*F.makeup);
   glow(g,452,271,35,14,skinHi,.16);glow(g,587,271,35,14,skinHi,.16);
   g.restore();return;
  }
  g.save();g.clip(p);
  glow(g,516,160,110,97,skinHi,.56);glow(g,459,295,70,65,skinHi,.53);glow(g,593,292,65,58,skinHi,.42);
  glow(g,389,278,39,125,skinShadow,.50);glow(g,654,277,47,125,skinShadow,.49);glow(g,520,424,78,32,skinDark,.42);
  glow(g,518,366,68,43,skinHi,.32);glow(g,436,311,47,32,mix(P.lip,'#dc7a59',.36),.34);glow(g,609,311,46,31,mix(P.lip,'#dc7a59',.36),.27);
  glow(g,522,290,25,82,skinHi,.39);glow(g,521,391,44,20,skinDark,.13);
  for(const ex of [451,589]){glow(g,ex,239,61,35,skinShadow,.53);glow(g,ex,271,58,22,skinDark,.28);glow(g,ex,222,47,17,skinHi,.18);}
  const rng=randomized(r.seed+200);
  for(let i=0;i<4000;i++){const x=385+rng()*275,y=95+rng()*333;ellipse(g,x,y,.25+rng()*.6,.35,rgba(i%2?skinHi:skinDark,.045+rng()*.05));}
  g.restore();
 }),null,'face plate');
 const eyeDistance=137*C.eyeSpacing,eyeX=[520-eyeDistance/2,520+eyeDistance/2];
 for(const [i,s] of ['l','r'].entries()){
  const ex=faceX(eyeX[i]),ey=faceY(248),sign=i?1:-1;
  function eye(mode){return g=>{
   g.save();g.translate(ex,ey);g.scale(C.eyeSize*(F?(i?.92:.88):1)*(F?sign:1),C.eyeSize*(F ? .76 : .84));g.rotate(F?-.15:sign*-.095);
   if(mode==='closed'||mode==='half'){
    const h=mode==='closed'?1:11;
    path(g,`M-49 0 Q-15 -${h+10} 10 -${h+6} Q37 -${h+5} 51 -3 Q23 ${h} -5 ${h+2} Q-33 ${h+4} -49 0 Z`,linear(g,-48,-17,52,10,[[0,skinDark],[.5,skinMid],[1,skinDark]]));
    path(g,'M-49 0 Q-11 12 18 7 Q40 3 51 -3',null,'#2a181c',4.1);
    if(!modular||modular.lashes)for(let j=0;j<8;j++){const x=-42+j*12,y=4+5*Math.sin(j*.41);path(g,`M${x} ${y} q${sign*(2+j*.35)} 8 ${sign*(4+j*.5)} 12`,null,'#26171a',1.5);}
   }else{
    const outline=F?'M-49 2 C-25 -22 -4 -29 17 -25 C34 -23 48 -17 55 -7 C34 14 13 20 -7 20 C-27 18 -40 11 -49 2 Z':'M-51 1 Q-21 -28 10 -23 Q35 -22 53 -7 Q29 23 -4 23 Q-29 19 -51 1 Z';
    if(F){glow(g,3,-24,57,28,'#512a29',.56*F.makeup);glow(g,2,-30,38,11,'#d19571',.29);path(g,'M-43 -13 C-27 -36 9 -43 40 -27',null,rgba('#5d312b',.37*F.makeup),1.7);}
    const p=path(g,outline,linear(g,0,-24,0,24,F?[[0,'#4a3031'],[.28,'#b7a298'],[.64,'#eee0d3'],[1,'#a47466']]:[[0,'#918583'],[.27,'#eee2dd'],[.72,'#fff5e6'],[1,'#d3a49f']]));
    g.save();g.clip(p);const ix=(mode==='left'?-12:mode==='right'?12:0)*(F?sign:1),iy=mode==='down'?7:-1,iris=mix(P.iris,'#88542e',.25);
    ellipse(g,ix,iy,F?25:21,F?25:22,'#392521');ellipse(g,ix,iy,F?22:18.2,F?23:19.4,linear(g,ix,iy-20,ix,iy+20,[[0,'#261719'],[.40,iris],[.77,mix(iris,'#d99c4e',.55)],[1,'#5c3021']]));
    for(let j=0;j<42;j++){const angle=j/42*2*Math.PI,from=F?10:9,to=F?22:18;path(g,`M${ix+Math.cos(angle)*from} ${iy+Math.sin(angle)*from} L${ix+Math.cos(angle+.015)*to} ${iy+Math.sin(angle+.015)*to}`,null,rgba(j%2?(modular?mix(P.iris,'#f4d296',.6):goldLight):'#38221c',.38),.65);}
    ellipse(g,ix,iy,F?11:9,F?12:10,'#130f14');ellipse(g,ix-5,iy-7,5.5,4.5,'#fffaf3');ellipse(g,ix+7,iy+5,2.1,1.7,'#ffe0bf');
    g.restore();path(g,outline,null,'#4b2928',F?1.3:2.2);if(F){ellipse(g,-47,2,4,3,'#b16b63',-.2);path(g,'M-42 8 Q-5 25 38 8',null,rgba('#ddb29a',.58),1.9);}
    if(!modular||modular.lashes){path(g,'M-53 0 Q-26 -29 9 -25 Q33 -25 53 -9 L61 -18 Q55 -4 50 0 Q27 -21 8 -19 Q-23 -23 -53 5 Z','#20141a');
    if(F){for(let j=0;j<24;j++){const a=j/23,x=-47+j*94/23,y=-4-20*Math.sin(a*Math.PI),length=4+6*Math.sin(a*Math.PI)+11*a+2*Math.sin(j*4.7);path(g,`M${x} ${y} q${3+8*a} -${length*.7} ${6+15*a} -${length-3*a}`,null,'#24161a',1.3+j/35);}}
    else for(let j=0;j<15;j++){const x=-47+j*6.7,y=-4-20*Math.sin((j/14)*Math.PI);const length=5+6*Math.sin(j/14*Math.PI)+7*j/14;path(g,`M${x} ${y} q${sign*4} -${length*.66} ${sign*(5+j*.42)} -${length}`,null,'#24161a',1.35+j/20);}
    }else path(g,'M-49 2 Q-25 -23 8 -23 Q37 -24 54 -7',null,'#302022',3);
    path(g,'M-42 11 Q-13 27 18 19 Q39 12 50 -1',null,rgba('#5d3330',.72),2.2);
   }g.restore();
  };}
  add('eye_'+s,'head',[ex,ey],38,eye('normal'),Object.fromEntries(['closed','half','left','right','down'].map(k=>[k,eye(k)])),'expression');
  const by=faceY(211);
  add('brow_'+s,'head',[ex,by],39,g=>{
   g.save();g.translate(ex,by);g.scale(sign*C.eyeSize,C.eyeSize*(modular?.faceShape==='angular'?1.35:1));
   const p=path(g,'M-52 -5 Q-20 -23 5 -20 Q28 -15 48 1 L44 5 Q20 -9 0 -10 Q-23 -11 -52 1 Z',linear(g,-52,-18,48,5,[[0,'#4d3128'],[.47,'#48271f'],[1,'#24171b']]));
   g.save();g.clip(p);for(let j=0;j<37;j++){const x=-52+j*2.8;path(g,`M${x} 3 q-4 -10 4 -15`,null,rgba('#a7744a',.24),.8);}g.restore();g.restore();
  },null,'expression');
 }
 const noseY=faceY(248+(309-248)*C.noseY);
 add('nose','head',[520,noseY],37,g=>{
  g.save();g.translate(520,noseY);g.scale(C.noseWidth,1);
  const p=path(g,'M-16 -40 Q-11 -27 -15 -12 Q-29 -3 -27 10 Q-22 21 -4 18 Q0 21 4 18 Q22 21 27 10 Q29 -2 15 -12 Q11 -27 16 -40 Q0 -49 -16 -40 Z',linear(g,0,-44,0,24,F?[[0,rgba(skin,0)],[.42,rgba(skinMid,.10)],[.68,rgba(skinMid,.33)],[.86,rgba(skinMid,.58)],[1,rgba(skinDark,.31)]]:[[0,rgba(skin,.0)],[.4,rgba(skinMid,.25)],[.77,skinMid],[1,skinDark]]));
  g.save();g.clip(p);glow(g,-5,0,20,18,skinHi,F ? .35 : .59);g.restore();
  path(g,'M-21 11 Q-15 6 -8 12 Q-14 15 -21 14 M8 12 Q15 6 21 11 Q21 15 14 15 Z',rgba(skinShadow,.66));
  glow(g,-5,0,12,8,'#ffdbb7',F ? .51 : .33);if(F){glow(g,-7,6,10,9,skinHi,.25);if(!modular){g.beginPath();g.ellipse(-25,5,7,10,-.24,.8,5.5);g.strokeStyle=metal(g,-32,-5,-17,15);g.lineWidth=3.1;g.stroke();}}g.restore();
 },null,'expression');
 if(modular?.jewelry)add('nose_ring','head',[520,noseY],41,g=>{g.translate(520,noseY);g.scale(C.noseWidth,1);g.beginPath();g.ellipse(-25,5,7,10,-.24,.8,5.5);g.strokeStyle=metal(g,-32,-5,-17,15);g.lineWidth=3.1;g.stroke();},null,'jewelry');
 const mouthY=faceY(248+115*C.mouthY),mouthX=520;
 function mouth(shape){return g=>{
  g.save();g.translate(mouthX,mouthY);g.scale(C.mouthWidth,modular?.faceShape==='angular'?.76:1);const lip=mix(P.lip,F?'#af634d':'#b35c63',F ? .63 : .2),dark=mix(lip,'#54242b',.62),hi=mix(lip,'#efaa9c',F ? .42 : .6);
  if(shape==='frown'){
   path(g,'M-50 4 Q-26 -17 0 -13 Q26 -17 50 4 Q21 -1 0 2 Q-21 -1 -50 4 Z',linear(g,0,-15,0,5,[[0,hi],[.4,lip],[1,dark]]));
   path(g,'M-50 4 Q0 -3 50 4 Q29 18 3 19 Q-30 18 -50 4 Z',linear(g,0,0,0,20,[[0,dark],[.55,hi],[1,lip]]));g.restore();return;
  }
  const open={smile:3,open:15,wide:12,rounded:19,pressed:1,frown:2,teeth:7,rest:0}[shape]??(shape==='closed'?0:12),width=shape==='rounded'?30:shape==='pressed'?42:51;
  const upper=F?`M-${width} 0 C-30 -4 -24 -15 -13 -15 C-6 -18 -3 -10 0 -10 C6 -10 10 -18 18 -15 C31 -11 39 -8 ${width} -4 C33 5 14 7 0 5 C-16 5 -30 4 -${width} 0 Z`:`M-${width} 0 Q-26 -13 -13 -17 Q-6 -19 0 -12 Q7 -19 14 -17 Q27 -13 ${width} -3 Q27 6 0 5 Q-25 8 -${width} 0 Z`;
  const lower=F?`M-${width} 0 C-31 4 -14 ${5+open} 0 ${5+open} C15 ${7+open} 35 ${4+open} ${width} -4 C34 ${15+open} 19 ${26+open} 0 ${26+open} C-20 ${25+open} -39 ${12+open} -${width} 0 Z`:`M-${width} 0 Q-30 ${9+open} 0 ${7+open} Q28 ${8+open} ${width} -3 Q30 ${23+open} 2 ${26+open} Q-31 ${25+open} -${width} 0 Z`;
  if(open){path(g,`M-${width} 0 Q0 -9 ${width} -3 Q32 ${open+14} 0 ${open+14} Q-33 ${open+14} -${width} 0 Z`,'#351922');if(open>7)path(g,`M-${width*.72} 1 Q0 7 ${width*.72} -1 L${width*.60} 8 Q0 14 -${width*.6} 9 Z`,'#fff0db');}
  path(g,upper,linear(g,0,-20,0,7,[[0,hi],[.34,lip],[.78,dark],[1,dark]]));path(g,lower,linear(g,0,4,0,30+open,[[0,dark],[.3,lip],[.57,hi],[.86,lip],[1,dark]]));
  glow(g,-9,16+open,26,5,hi,F ? .31 : .50);if(F){if(!open)path(g,`M-${width} 0 Q-26 6 0 5 Q27 9 ${width} -4`,null,rgba(dark,.8),1.7);glow(g,-14,15+open,14,4,'#ffbb9c',.35);path(g,'M-17 -13 Q-7 -16 1 -10 Q11 -15 17 -13',null,rgba('#eda189',.44),1.25);}for(let i=0;i<13;i++){const x=-27+i*4.4;path(g,`M${x} ${11+open} q1 4 0 7`,null,rgba(dark,.17),.8);}
  g.restore();
 };}
 add('mouth','head',[mouthX,mouthY],40,mouth('rest'),Object.fromEntries(mouthShapes.slice(1).map(k=>[k,mouth(k)])),'expression');
 // Side-part cap and individually layered waves; head is present underneath.
 add('hair_front','head',[479,130],45,g=>{
  if(r.hair==='crop'){
   const cap=path(g,'M373 213 Q358 157 378 111 Q412 48 502 49 Q589 38 639 91 Q679 122 673 213 L657 196 Q648 146 623 128 Q573 102 520 110 Q465 100 412 139 L391 207 Z',linear(g,374,58,674,221,[[0,P.hairDark],[.39,P.hairLight],[.62,P.hairDark],[1,P.hairDark]]));
   g.save();g.clip(cap);const rng=randomized(r.seed+514);
   for(let i=0;i<1700;i++){const x=365+rng()*320,y=45+rng()*180;path(g,`M${x} ${y} q-3 -5 2 -8 q5 0 5 4`,null,rgba(i%3?P.hairDark:P.hairLight,.45),.9+rng()*1.8);}
   g.restore();return;
  }
  const q=r.hair==='short-wave'?.58:1;
  const cap=path(g,F?'M331 206 Q314 90 423 39 Q493 -2 584 32 Q643 57 679 123 Q703 168 682 226 C656 154 620 134 589 119 C551 93 535 91 515 104 C477 125 452 144 425 187 Q399 221 380 269 Q333 255 331 206 Z':'M331 206 Q314 90 423 39 Q493 -2 584 32 Q643 57 679 123 Q703 168 682 226 Q648 150 601 132 Q548 86 516 105 Q480 121 442 160 Q400 221 380 269 Q333 255 331 206 Z',linear(g,325,43,684,229,[[0,P.hairLight],[.28,P.hairDark],[.52,mix(P.hairDark,P.hairLight,.45)],[.75,P.hairDark],[1,P.hairLight]]));
  g.save();g.clip(cap);const rootRng=randomized(r.seed+400);
  for(let j=0;j<175;j++){const a=j/174,x=550-100*a,y=49+12*a;
   path(g,`M${x} ${y} C${460-80*a} ${25+34*a} ${360-29*a} ${91+45*a} ${341+29*a} ${247+18*a}`,null,rgba(j%3?P.hairDark:mix(P.hairLight,'#ffe0a1',.6),.12+rootRng()*.27),.4+rootRng()*1.3);
   path(g,`M${550+75*a} ${51+20*a} Q${647+60*a} ${69+42*a} ${680+26*a} ${230-10*a}`,null,rgba(j%3?P.hairDark:P.hairLight,.12+rootRng()*.23),.5+rootRng());}
  g.restore();
  if(F){
   g.save();g.clip(cap);
   const rng=randomized(r.seed+832);
   for(let j=0;j<280;j++){
    const t=j/279,rootX=548+36*t,rootY=51+52*t;
    const color=mix(P.hairDark,t>.48?P.hairLight:'#f4bd80',.14+.38*rng());
    path(g,`M${rootX-3} ${rootY} C${510-53*t} ${26+67*t} ${405+21*t} ${38+61*t} ${331+50*t} ${210+42*t}`,null,rgba(color,.65),.75+rng()*1.1);
    path(g,`M${rootX+3} ${rootY} C${615+35*t} ${21+67*t} ${662+21*t} ${81+61*t} ${682-15*t} ${218+20*t}`,null,rgba(color,.59),.6+rng()*.95);
   }
   g.restore();
  }
  const sweep=F?[[[558,57,14],[501,56,29],[419,97,46],[374,183,53],[380,252,35],[345,327,49],[321,407,43],[374,470,46],[358,553,43],[333,613,34],[367,682,28],[401,713,16],[373,759,3]],[[555,43,13],[472,48,25],[374,117,43],[342,209,42],[339,284,34],[293,377,39],[282,454,30],[329,508,29],[308,579,25],[329,659,19],[354,706,2]],[[588,65,13],[643,113,30],[676,178,27],[665,260,15],[684,329,19],[670,403,18],[647,454,5]]]:[[[546,50,29],[471,83,47],[398,151,53],[382,235,43],[349,329,39],[375,420,47],[344,574,43],[375,687,8]],[[511,61,26],[426,102,40],[354,196,42],[321,290,32],[337,375,32],[301,523,36],[336,629,2]],[[585,64,22],[641,107,29],[673,192,25],[656,262,16],[678,387,13],[668,475,2]]];
  sweep.forEach((p,i)=>drawRibbon(g,p.map(([x,y,w])=>[x,y>260?260+(y-260)*q:y,w]),P,r.seed+301+i,C.hairVolume,F));
  // Fine parting seam and short flyaways, independently painted at the roots.
  path(g,'M552 52 Q589 55 621 93',null,rgba(mix(skin,P.hairDark,.45),.75),2.5);
  for(let i=0;i<22;i++)path(g,`M${550-i*.92} ${54+i*.4} Q${476-i*1.8} ${46+i*.9} ${402-i*.6} ${126+i*.6}`,null,rgba(mix(P.hairLight,'#ffe2ad',.45),.20),.7);
 },null,'hair');
 if(r.hair!=='crop')add('hair_curl','hair_front',[355,r.hair==='short-wave'?370:449],F?44:46,g=>{
  const q=r.hair==='short-wave'?.50:1;
  const locks=F?[[[366,285,18],[334,366,35],[351,431,42],[414,501,42],[394,570,37],[381,638,33],[432,689,23],[410,737,5]],[[318,309,12],[285,391,26],[277,470,32],[310,537,31],[291,607,23],[337,672,19],[339,726,2]]]:[[[350,362,35],[314,423,41],[348,493,45],[318,605,40],[351,688,34],[395,724,20],[373,766,2]],[[378,408,33],[396,483,36],[371,608,36],[416,669,23],[403,735,3]],[[320,409,22],[291,487,30],[306,610,30],[337,677,16],[322,717,2]]];
  locks.forEach((p,i)=>drawRibbon(g,p.map(([x,y,w])=>[x,y>362?362+(y-362)*q:y,w]),P,r.seed+405+i,C.hairVolume,F));
 },null,'hair');
 if(!modular||modular.jewelry)for(const [s,x] of [['l',390],['r',654]])add('earring_'+s,'head',[faceX(x),faceY(307)],47,g=>{
  const X=faceX(x),Y=faceY(326);g.save();g.translate(X,Y);g.scale(.8,1);
  g.beginPath();g.ellipse(0,26,32,51,-.12,0,Math.PI*2);g.lineWidth=10;g.strokeStyle=metal(g,-34,-26,33,70);g.stroke();
  g.beginPath();g.ellipse(-2,24,31,49,-.12,Math.PI*.9,Math.PI*1.8);g.lineWidth=2.2;g.strokeStyle=goldLight;g.stroke();ellipse(g,0,-22,6,7,gold);g.restore();
 },null,'jewelry');
 if(!modular||modular.jewelry)add('necklace','torso',[520,480],19,g=>{
  path(g,'M470 452 Q512 507 563 452',null,metal(g,468,451,563,489),2.5);
  path(g,'M519 479 L519 507 M508 488 L531 488',null,metal(g,507,480,532,510),5.1);
 },null,'jewelry');
 const duration=3,tracks={};
 const key=(n,k,values)=>{if(bones.some(b=>b.name===n))(tracks[n]??={})[k]=values;};
 for(const [n,a] of [['head',-5],['arm_r',-12],['forearm_r',-23],['hand_r',12],['arm_l',9],['forearm_l',-10],['hair_front',3.5],['hair_curl',-8],['hair_back',2.5],['earring_l',-6],['earring_r',6],['leg_r',-3],['shin_l',3]])key(n,'rotate',[[0,0],[1,a],[2,a*.75],[3,0]]);
 for(const n of ['eye_l','eye_r']){key(n,'scale',[[0,1,1],[.7,1,1],[.83,1,.08],[.98,1,1],[3,1,1]]);key(n,'gaze',[[0,0],[1.2,2],[2.3,0],[3,0]]);}
 key('mouth','shape',[[0,0],[1,1],[1.7,2],[2.3,0],[3,0]]);
 const rig=validateChibiRig({format:'chibirig',version:1,mode:'authored',canvas:{w:W,h:H},bones,parts,animations:{performance:{duration,loop:false,tracks}},clips:[{name:'performance',start:0,duration}],meta:{tool:'LS native glamour art compiler',glamRecipe:r,sourceKind:r.source,concealedSurfaces:'complete painted plates; unseen appearance inferred, not recovered',coverage}});
 const c=canvas(W,H),images=new Map();for(const p of parts)images.set(p.art,await decodeLayer(p.art));drawChibi(c.getContext('2d'),rig,images,W,H,0,{rest:true});
 return {rig,art:c.toDataURL('image/png'),receipt:{schema:'glam-art/1',finish:F?'analytic-relief':'classic',parts:parts.length,bones:bones.length,referenceMode:r.source,sourcePixelsCopied:0,expressionVariants:parts.reduce((v,p)=>v+Object.keys(p.variants??{}).length,0),concealedSurfaces:'inferred authored plates; not verified 3D anatomy'}};
}
