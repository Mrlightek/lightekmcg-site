import {partProfile} from './anatomy-library.mjs';
// LMMI authored skin material: a continuous facial relief, not a flat color
// gradient or a photographic overlay. The analytic planes are in character
// rest space, and the material is painted beneath all independent features.
const sat=n=>Math.max(0,Math.min(1,n));
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const G=(x,y,cx,cy,sx,sy)=>Math.exp(-.5*((x-cx)**2/sx**2+(y-cy)**2/sy**2));
function relief(x,y,face,expression=0){
 const u=(x-360)/83,v=(y-160)/111;
 const a=Math.max(0,(face.age-35)/55),nose=partProfile(face,'nose');
 // Broad age folds alter the actual lighting normals, as opposed to drawing
 // dark, evenly weighted lines over a flat face.
 const lineDist=(xx,curve,cx,width,thick)=>Math.exp(-.5*((x-cx)/width)**2-.5*((y-curve(xx))/thick)**2);
 const folds=a*(
   -.42*lineDist(x,x=>111+.0045*(x-346)**2+1.4*Math.sin((x-305)*.13),347,29,.95)
   -.27*lineDist(x,x=>122+.0035*(x-350)**2,351,28,.8)
   -1.10*lineDist(x,x=>176-.013*(x-329)**2,329,15,1.6)
   -.70*lineDist(x,x=>177-.016*(x-400)**2,400,14,1.5)
   -.28*lineDist(x,x=>190+.72*(x-350),343,7,1.7)
   -.36*lineDist(x,x=>195-.77*(x-402),402,8,1.5)
   -.26*lineDist(x,x=>156+.09*(x-302)**2,299,6,.9)
 );
 const lift=Math.max(0,expression),tension=Math.max(0,-expression);
 const expressive=lift*(5.5*G(x,y,331,174,22,10)+4.8*G(x,y,408,176,21,11)-1.8*G(x,y,345,200,8,16)-1.4*G(x,y,402,202,8,16))+
  tension*(-2.8*G(x,y,327,172,17,8)-2.2*G(x,y,400,172,17,8)+3.5*G(x,y,358,132,7,9)+3*G(x,y,374,133,6,9)-1.7*G(x,y,364,133,2,10)+2.6*G(x,y,369,235,13,8));
 return expressive+folds+44*Math.sqrt(Math.max(.012,1-u*u-v*v))
   + 5*G(x,y,335,119,32,23)+7*G(x,y,331,181,22*face.cheeks,14)
   + 6*G(x,y,410,181,19*face.cheeks,14)
   + 4.5*G(x,y,328,135,20,7)+4*G(x,y,400,137,18,7)
   - 6*G(x,y,328,155,21,10)-5*G(x,y,400,155,18,11)
   + 13*nose.depth*G(x,y,369,163,8*face.nose*nose.width,23*nose.length)+15*nose.depth*G(x,y,373,171+10*nose.length,10*face.nose*nose.width,8)
   + 4*G(x,y,357,184,7*face.nose,5)+3*G(x,y,387,184,6*face.nose,5)
   + 3*G(x,y,373,210,21,11)+6*G(x,y,358,241,22,11)
   - 4*a*G(x,y,306,202,11,16)-3*a*G(x,y,427,207,12,18)
   - 3*a*G(x,y,337,225,12,12)-2*a*G(x,y,406,222,12,12);
}
let cachedKey='',cachedSurface=null;
export function paintPortraitMaterial(ctx,face,skin,light,expression=0){
 const x0=269,y0=61,w=177,h=202,S=2;
 const signature=JSON.stringify([face.age,face.cheeks,face.nose,face.parts?.nose,skin,light,expression]);
 if(signature===cachedKey&&cachedSurface){ctx.drawImage(cachedSurface,x0,y0,w,h);return;}
 const surface=document.createElement('canvas');surface.width=w*S;surface.height=h*S;
 const c=surface.getContext('2d'),im=c.createImageData(w*S,h*S),d=im.data;
 const base=rgb(skin.tone),key=rgb(light.key),fill=rgb(light.fill),age=Math.max(0,(face.age-35)/55);
 const px=.65,py=.65,L=[-.58,-.47,.665],R=[.72,-.35,.6];
 for(let j=0;j<h*S;j++)for(let i=0;i<w*S;i++){
  const x=x0+i/S,y=y0+j/S;
  const dx=(relief(x+px,y,face,expression)-relief(x-px,y,face,expression))/(2*px);
  const dy=(relief(x,y+py,face,expression)-relief(x,y-py,face,expression))/(2*py);
  const len=Math.hypot(dx,dy,1),nx=-dx/len,ny=-dy/len,nz=1/len;
  const diffuse=sat(nx*L[0]+ny*L[1]+nz*L[2]),edge=sat(nx*R[0]+ny*R[1]+nz*R[2]);
  const lambert=.30+.93*diffuse*light.strength+.14*edge;
  const hs=Math.hypot(L[0],L[1],L[2]+1),spec=Math.pow(sat((nx*L[0]+ny*L[1]+nz*(L[2]+1))/hs),19);
  // Correlated pigmentation and subtle pores; no independent high-contrast speckles.
  const stain=(Math.sin(x*.24+y*.071)*Math.sin(y*.18-x*.081)+Math.sin(x*.059-y*.093)*.8)*1.8;
  let n=Math.imul(i+101,374761393)^Math.imul(j+371,668265263);n=Math.imul(n^(n>>>13),1274126177);
  const grain=(((n>>>24)&255)/255-.5)*skin.texture*4.1;
  const mottling=(Math.sin(x*.41+y*.21)*Math.cos(x*.37-y*.32)+Math.sin(x*.112+y*.087))*skin.texture*age;
  const underEye=G(x,y,328,171,19,6)+.8*G(x,y,400,170,17,6),temple=G(x,y,288,143,13,29)*.4+G(x,y,434,133,14,24)*.55;
  const pigment=(G(x,y,301,181,13,22)*1.8+G(x,y,397,229,22,15)*1.5+G(x,y,339,203,17,18))*(.4+age*.6);
  const blush=G(x,y,331,182,21,15)+.6*G(x,y,410,183,18,15)+.4*G(x,y,373,184,13,8);
  const rim=Math.pow(edge,4)*Math.max(0,1-diffuse)*light.rim;
  const off=(j*w*S+i)*4;
  for(let k=0;k<3;k++) d[off+k]=base[k]*lambert+(key[k]-base[k])*(.07+.30*diffuse)*light.strength
    + fill[k]*(1-diffuse)*.15 + (k===0?8:k===1?1:-1)*blush*skin.warmth
    + key[k]*(spec*.048+rim*.048) + stain*skin.texture*(.6+age*.7)-pigment*(k===0?2.2:k===1?3.5:3.4)+grain+mottling*(k===0?1.45:.9)-underEye*(k===0?3.1:k===1?6.5:4.1)*age-temple*(k===0?7:4);
  d[off+3]=255;
 }
 c.putImageData(im,0,0);cachedKey=signature;cachedSurface=surface;ctx.drawImage(surface,x0,y0,w,h);
}
