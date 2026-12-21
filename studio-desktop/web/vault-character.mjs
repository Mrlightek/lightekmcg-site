// Reconstruct the standing and rear-view costume from the approved artwork.
// Independent rig parts, no generated face or outside service. Hidden surfaces
// are newly authored local fabric, not claimed to be original unseen artwork.
import {validateChibiRig,drawChibi} from './chibi-rig.mjs';
import {prepareGuardianMaterial,regaliaOrb} from './guardian-material.mjs';
const CV=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const C=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const rand=i=>{let a=Math.sin(i*87.13+17.1)*43758.5453;return a-Math.floor(a)};
function srcArt(image){const c=CV(600,656);c.getContext('2d').drawImage(image,0,0,600,656);return c;}
function polygon(c,points){c.beginPath();for(let i=0;i<points.length;i++){const [x,y]=points[i];if(!i)c.moveTo(x,y);else c.lineTo(x,y);}c.closePath();}
function crop(source,box,mask){
 const [x,y,w,h]=box,cv=CV(w,h),c=cv.getContext('2d');
 if(mask){c.save();c.translate(-x,-y);polygon(c,mask);c.clip();c.translate(x,y);}
 c.drawImage(source,x,y,w,h,0,0,w,h);if(mask)c.restore();return cv;
}
function cloth(source,w,h,shape,kind='robe',seed=0){
 const cv=CV(w,h),c=cv.getContext('2d');
 // Use the actual velvet sample and a continuous directional weave with
 // physically inspired fold normals. The outline is a vector garment panel.
 const tex=CV(112,232),g=tex.getContext('2d');g.drawImage(source,280,350,90,270,0,0,112,232);const pixels=g.getImageData(0,0,112,232).data;
 const im=c.createImageData(w,h),d=im.data,phase=seed*.73;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const u=x/w,v=y/h,flow=u*5.3+Math.sin(v*2.6+phase)*.30+Math.sin(v*6+u*2)*.09;
   const a=Math.sin(flow*Math.PI*2),crest=C(a)**9;
   const sx=Math.floor(C(u*.83+.035*Math.sin(v*3+phase)+.08)*111),sy=Math.floor(C(v*.93+.015*Math.sin(u*8)+.03)*231),j=(sy*112+sx)*4,i=(y*w+x)*4;
   const edgeShade=.54+.46*Math.sin(u*Math.PI)**.42,grain=.96+.04*Math.sin(x*2.9+y*1.5)*Math.sin(y*3.1);
   const lit=(.96+.10*a+.03*crest)*edgeShade*grain;
   const tint=kind==='boot'?.52:1;
   for(let k=0;k<3;k++)d[i+k]=C((pixels[j+k]*.88+([2,4,12][k]+[3,9,19][k]*crest))*lit*tint,0,255);
   d[i+3]=255;
 }
 c.putImageData(im,0,0);c.globalCompositeOperation='destination-in';c.fillStyle='#fff';c.beginPath();shape(c,w,h);c.fill();c.globalCompositeOperation='source-over';return cv;
}
function tail(c,w,h){c.moveTo(w*.29,0);c.bezierCurveTo(w*.71,-3,w*.76,h*.08,w*.68,h*.31);c.bezierCurveTo(w*.68,h*.57,w*.91,h*.82,w,h*.92);c.bezierCurveTo(w*.78,h*.98,w*.52,h*.91,w*.37,h);c.bezierCurveTo(w*.24,h*.93,w*.07,h*.89,0,h*.93);c.bezierCurveTo(w*.28,h*.57,w*.19,h*.20,w*.29,0);c.closePath();}
function limb(c,w,h){c.moveTo(w*.19,1);c.quadraticCurveTo(w*.52,-3,w*.83,4);c.bezierCurveTo(w*.96,h*.26,w*.82,h*.70,w*.70,h);c.quadraticCurveTo(w*.48,h*.95,w*.28,h);c.bezierCurveTo(w*.12,h*.61,w*.02,h*.34,w*.19,1);c.closePath();}
function boot(c,w,h){c.moveTo(w*.20,0);c.lineTo(w*.62,0);c.quadraticCurveTo(w*.65,h*.43,w*.72,h*.64);c.quadraticCurveTo(w*.80,h*.69,w*.96,h*.77);c.quadraticCurveTo(w*1.02,h*.95,w*.79,h*.97);c.lineTo(w*.12,h*.96);c.quadraticCurveTo(0,h*.91,w*.06,h*.78);c.quadraticCurveTo(w*.16,h*.38,w*.20,0);c.closePath();}
function hood(c,w,h){c.moveTo(w*.50,0);c.bezierCurveTo(w*.82,-2,w*.89,h*.42,w*.95,h*.72);c.quadraticCurveTo(w*.67,h*.99,w*.5,h);c.quadraticCurveTo(w*.30,h,w*.02,h*.75);c.bezierCurveTo(w*.13,h*.40,w*.18,h*.04,w*.50,0);c.closePath();}
function mantle(c,w,h){c.moveTo(w*.38,0);c.lineTo(w*.62,0);c.bezierCurveTo(w*.77,h*.04,w*.98,h*.09,w*.94,h*.25);c.bezierCurveTo(w*.82,h*.47,w*.69,h*.64,w*.70,h);c.quadraticCurveTo(w*.47,h*.93,w*.28,h);c.bezierCurveTo(w*.31,h*.68,w*.11,h*.42,w*.03,h*.25);c.quadraticCurveTo(w*.07,h*.1,w*.38,0);c.closePath();}
const data=cv=>cv.toDataURL('image/png');
const part=(name,bone,image,x,y,w,h,z,depth=.5)=>({name,bone,art:data(image),x,y,w,h,z,depth});
const bone=(name,parent,x,y)=>({name,parent,pivot:[x,y]});
export function guardianRig(image,{rear=false,walking=false,bpm=95,seconds=30}={}){
 const src=srcArt(image),w=420,h=750;
 // Use the original hood, eyes and velvet mantle, and keep the original gloved
 // grip bound to the staff. Do not warp the kneeling knee into a walking leg.
 const head=crop(src,[204,35,173,206],[[204,171],[216,145],[225,112],[240,78],[257,53],[280,37],[304,39],[325,59],[341,91],[352,129],[362,152],[377,179],[352,214],[304,239],[260,225],[218,202]]);
 const chest=crop(src,[144,156,233,210],[[144,304],[161,249],[180,220],[206,184],[237,170],[267,184],[302,188],[342,164],[369,159],[373,214],[367,348],[350,363],[310,355],[275,333],[239,314],[208,314],[171,316]]);
 const sleeve=crop(src,[401,178,77,326],[[402,187],[419,190],[449,218],[468,256],[476,311],[458,344],[461,386],[468,440],[454,490],[431,504],[410,467],[407,419],[408,348],[403,285]]);
 const staff=crop(src,[368,0,59,640],[[368,0],[427,0],[427,77],[402,97],[400,142],[422,149],[426,188],[401,224],[402,635],[373,640],[373,218],[365,186],[369,149],[375,140],[375,90],[368,79]]);
 const lk=cloth(src,108,360,tail,'robe',1),rk=cloth(src,115,354,tail,'robe',4);
 const back=cloth(src,226,410,tail,'robe',12);
 const hip=cloth(src,166,181,mantle,'robe',3);
 const th=cloth(src,70,147,limb,'robe',8),sh=cloth(src,58,146,limb,'robe',4),shoe=crop(src,[202,505,78,137],[[202,541],[218,514],[245,505],[266,527],[260,553],[265,581],[277,617],[273,632],[250,640],[209,639],[202,629]]);
 const rearHood=cloth(src,154,183,hood,'robe',6),rearBody=cloth(src,242,265,mantle,'robe',5);
 const bones=[bone('root',null,205,403),bone('torso','root',205,402),bone('head','torso',205,210),bone('staff','torso',291,261),
 bone('cape_l','torso',153,259),bone('cape_r','torso',252,261),bone('hem_l','root',169,414),bone('hem_r','root',239,414)];
 for(const [side,x] of [['l',179],['r',231]]){bones.push(bone('thigh_'+side,'root',x,419),bone('shin_'+side,'thigh_'+side,x,553),bone('foot_'+side,'shin_'+side,x,686));}
 const p=[part('back_cape','cape_r',back,84,250,238,463,-12,.2),
 part('thigh_far','thigh_l',th,144,408,70,152,-8),part('shin_far','shin_l',sh,150,540,59,156,-7),part('boot_far','foot_l',shoe,148,657,68,80,-6),
 part('thigh_near','thigh_r',th,196,407,70,152,-5),part('shin_near','shin_r',sh,202,540,59,156,-4),part('boot_near','foot_r',shoe,201,657,68,80,-3),
 part('waistcoat','root',hip,121,330,175,193,0),
 part('hem_l','hem_l',lk,95,365,125,317,1),part('hem_r','hem_r',rk,201,365,133,326,2),
 part('right_sleeve','cape_r',rear?rearBody:sleeve,rear?218:269,rear?190:182,rear?94:75,rear?222:310,3),
 part('mantle','torso',rear?rearBody:chest,rear?83:91,163,rear?244:224,rear?257:238,4),
 part('hood','head',rear?rearHood:head,136,50,145,177,5),
 part('staff','staff',staff,rear?284:277,8,62,721,6,.8)];
 // Rear hood is fabric only, so no front face is ever shown in the OTS shot.
 // The two limbs use the existing two-bone IK engine with a beat-locked gait.
 const step=60/bpm,cycle=step*2,tracks={},ik={};
 const swing=(base,a)=>[[0,base],[cycle*.25,base+a],[cycle*.5,base],[cycle*.75,base-a],[cycle,base]];
 tracks.cape_r={rotate:swing(0,1.9)};tracks.cape_l={rotate:swing(0,-1.6)};
 tracks.hem_l={rotate:swing(0,walking?7:1.8)};tracks.hem_r={rotate:swing(0,walking?-7:-2.3)};
 if(walking)for(const [side,x,phase] of [['l',179,0],['r',231,.5]]){
  const rows=[];for(let k=0;k<=32;k++){const f=k/32,p=(f+phase)%1,stance=p<.62,v=stance?p/.62:(p-.62)/.38;
   const footX=x+(stance?47-94*v:-47+94*v),footY=stance?681:681-43*Math.sin(v*Math.PI);
   rows.push([f*cycle,footX/w,footY/h,1,-1]);}
  ik['foot_'+side]=rows;
 }
 const animations={performance:{duration:cycle,loop:true,tracks,...(walking?{ik}:{})}};
 const rig={format:'chibirig',version:1,mode:'authored',canvas:{w,h},bones,parts:p,animations,clips:[{name:'performance',start:0,duration:Math.max(seconds,180)}],meta:{source:'Lightek original Gatekeeper illustration; locally reconstructed concealed surfaces',view:rear?'rear':'front-three-quarter',cadence:bpm}};
 validateChibiRig(rig);return rig;
}
export function guardianAnchor(rear=false){return {bone:'staff',point:[rear?315:308,40]};}
export function guardianOrbArt(image){const mat=prepareGuardianMaterial('vault-guardian',image),orb=regaliaOrb(mat,0,1),cv=CV(400,400),ctx=cv.getContext('2d');ctx.drawImage(orb,10,10,380,380);return cv.toDataURL('image/png');}
export function guardianDetail(image){const source=srcArt(image),c=CV(276,560),g=c.getContext('2d');
 // Compose the physical grip and silver-blue staff, close on its material.
 g.drawImage(source,271,0,206,445,0,0,276,560);return c.toDataURL('image/png');}

export function guardianBootArt(image){const source=srcArt(image),boot=crop(source,[202,505,78,137],[[202,541],[218,514],[245,505],[266,527],[260,553],[265,581],[277,617],[273,632],[250,640],[209,639],[202,629]]),v=CV(166,147),c=v.getContext('2d');c.drawImage(boot,72,8,78,137);c.drawImage(boot,4,0,78,137);return v.toDataURL('image/png');}
