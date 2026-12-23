// Composition input, never the delivered character. Explicitly inferred body
// anatomy/wardrobe is a full-length silhouette to guide native img2img instead
// of a cropped photograph floating above an empty lower canvas.
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const load=async src=>{const im=new Image();im.src=src;await im.decode();return im;};
import {wishFaceRegistration} from './wish-face-reference.mjs';
const W=512,H=768;
const eyeTarget=[[.43,.174],[.57,.174],[.5,.244]];
export const wishPoseTargets=eyeTarget.map(p=>p.slice());
function color(data,x,y,w,h){
 const sum=[0,0,0];let n=0;
 for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++){
  const X=clamp(x+i,0,w-1),Y=clamp(y+j,0,h-1),k=4*(Y*w+X);
  for(let z=0;z<3;z++)sum[z]+=data[k+z];n++;
 }
 return sum.map(v=>Math.round(v/n));
}
const rgb=(p,f=1)=>'rgb('+p.map(x=>clamp(Math.round(x*f),0,255)).join(',')+')';
function shape(g,fill,draw){g.beginPath();draw(g);g.closePath();g.fillStyle=fill;g.fill();}
export async function prepareWishPose(url,points){
 const im=await load(url),sw=im.naturalWidth,sh=im.naturalHeight;
 const fit=wishFaceRegistration(points,eyeTarget,[sw,sh],[W,H]);
 const c=canvas(W,H),g=c.getContext('2d',{willReadFrequently:true}),source=canvas(sw,sh),sg=source.getContext('2d',{willReadFrequently:true});
 sg.drawImage(im,0,0);const pixels=sg.getImageData(0,0,sw,sh).data;
 const left=points[0],right=points[1],lip=points[2],middle=[(left[0]+right[0])/2,(left[1]+right[1])/2],gap=right[0]-left[0];
 const skin=color(pixels,Math.round((middle[0]+gap*.58)*sw),Math.round((middle[1]+(lip[1]-middle[1])*.62)*sh),sw,sh);
 const fabric=color(pixels,Math.round(clamp(middle[0]+gap*.45,0,1)*sw),Math.round(clamp(lip[1]+(lip[1]-middle[1])*2.05,0,1)*sh),sw,sh);
 const hair=color(pixels,Math.round(clamp(middle[0]-gap*.93,0,1)*sw),Math.round(clamp(middle[1]-.10,0,1)*sh),sw,sh);
 g.fillStyle='#d9d8d5';g.fillRect(0,0,W,H);
 const skinShade=g.createLinearGradient(150,0,370,0);skinShade.addColorStop(0,rgb(skin,.76));skinShade.addColorStop(.48,rgb(skin,1.1));skinShade.addColorStop(1,rgb(skin,.84));
 const clothShade=g.createLinearGradient(170,0,350,0);clothShade.addColorStop(0,rgb(fabric,.58));clothShade.addColorStop(.45,rgb(fabric,1.16));clothShade.addColorStop(1,rgb(fabric,.66));
 // Complete figure, styled proportion and separated hands/feet. All invisible
 // leg and back surfaces remain explicitly inferred, not sourced from a photo.
 shape(g,skinShade,p=>{p.moveTo(195,502);p.lineTo(246,502);p.quadraticCurveTo(247,595,232,652);p.lineTo(223,714);p.quadraticCurveTo(194,731,182,714);p.quadraticCurveTo(193,656,188,608);p.closePath();});
 shape(g,skinShade,p=>{p.moveTo(266,502);p.lineTo(318,502);p.quadraticCurveTo(326,591,313,651);p.lineTo(325,714);p.quadraticCurveTo(304,730,281,718);p.lineTo(273,652);p.quadraticCurveTo(267,580,266,502);});
 shape(g,'#44362d',p=>{p.moveTo(184,707);p.quadraticCurveTo(207,717,224,709);p.lineTo(229,735);p.quadraticCurveTo(220,749,174,744);p.quadraticCurveTo(162,736,184,707);});
 shape(g,'#44362d',p=>{p.moveTo(281,709);p.quadraticCurveTo(303,718,324,708);p.quadraticCurveTo(346,733,345,743);p.quadraticCurveTo(305,752,277,740);p.closePath();});
 shape(g,rgb(hair,.74),p=>{p.moveTo(168,92);p.bezierCurveTo(142,20,218,7,258,12);p.bezierCurveTo(343,10,359,69,349,169);p.bezierCurveTo(349,220,373,273,338,320);p.lineTo(177,320);p.bezierCurveTo(141,276,157,204,168,92);});
 shape(g,skinShade,p=>{p.moveTo(179,244);p.bezierCurveTo(146,249,134,293,132,338);p.lineTo(115,431);p.quadraticCurveTo(99,465,104,486);p.quadraticCurveTo(123,510,138,479);p.lineTo(150,442);p.lineTo(185,343);p.lineTo(204,270);});
 shape(g,skinShade,p=>{p.moveTo(326,244);p.bezierCurveTo(362,250,375,294,378,339);p.lineTo(396,432);p.quadraticCurveTo(414,476,396,494);p.quadraticCurveTo(376,504,368,476);p.lineTo(360,441);p.lineTo(327,342);p.lineTo(309,270);});
 shape(g,skinShade,p=>{p.moveTo(218,190);p.lineTo(292,190);p.lineTo(298,243);p.lineTo(326,250);p.lineTo(309,286);p.lineTo(201,286);p.lineTo(178,251);p.lineTo(211,240);});
 shape(g,clothShade,p=>{p.moveTo(179,251);p.quadraticCurveTo(206,276,228,279);p.quadraticCurveTo(267,245,322,249);p.lineTo(329,324);p.quadraticCurveTo(299,367,316,402);p.quadraticCurveTo(352,467,326,540);p.lineTo(189,540);p.quadraticCurveTo(168,473,193,409);p.quadraticCurveTo(209,366,183,328);p.closePath();});
 shape(g,skinShade,p=>{p.moveTo(170,82);p.bezierCurveTo(178,18,333,19,344,83);p.bezierCurveTo(365,152,326,222,258,233);p.bezierCurveTo(198,225,153,160,170,82);});
 // Project the actual registered face and upper-body photograph into a
 // feathered silhouette. Avoid importing rectangular background into the
 // guide. Head and fabric are sampled from real source pixels.
 const mapped=canvas(W,H),mg=mapped.getContext('2d',{willReadFrequently:true});mg.setTransform(...fit.matrix);mg.drawImage(im,0,0);mg.resetTransform();
 const frame=g.getImageData(0,0,W,H),m=mg.getImageData(0,0,W,H),d=frame.data,a=m.data;
 let borrowed=0;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const k=4*(y*W+x),head=Math.hypot((x-256)/92,(y-121)/119),torso=Math.hypot((x-256)/72,(y-337)/100);
  let f=clamp((1-head)/.20,0,1)*.96,b=clamp((1-torso)/.24,0,1)*.84;
  // Do not place the photo's background above the hairline or below the
  // visible crop; the scaffold covers those unknown pixels.
  let t=Math.max(f,b)*(a[k+3]/255);t=t*t*(3-2*t);
  if(t<.01)continue;
  for(let j=0;j<3;j++)d[k+j]=d[k+j]*(1-t)+a[k+j]*t;
  borrowed++;
 }
 g.putImageData(frame,0,0);
 return {reference:c.toDataURL('image/png'),pose:{schema:'character-pose-conditioning/1',sourceSize:[sw,sh],targetSize:[W,H],anchorErrorPx:fit.anchorError,
  borrowedPixels:borrowed,pose:'full-length-front',inferred:['unseen anatomy','occluded wardrobe','footwear','side and rear surfaces'],review:'pending'}};
}
