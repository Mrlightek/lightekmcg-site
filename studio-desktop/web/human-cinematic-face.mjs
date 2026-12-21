// Locally authored 2.5D human surface. Rest-space anatomical relief,
// linear-light skin reflectance, independent lids/iris/teeth/lips. No images,
// external models, or pretrained AI. The existing rig owns all animation.
import {partProfile} from './anatomy-library.mjs';
const sat=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const hex=v=>'#'+v.map(x=>Math.round(sat(x,0,255)).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>hex(rgb(a).map((v,i)=>v+(rgb(b)[i]-v)*sat(t)));
const alpha=(color,a)=>color+Math.round(sat(a)*255).toString(16).padStart(2,'0');
const G=(x,y,cx,cy,sx,sy)=>Math.exp(-.5*((x-cx)/sx)**2-.5*((y-cy)/sy)**2);
const linear=x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;};
const srgb=x=>255*(x<=.0031308?x*12.92:1.055*Math.pow(Math.max(0,x),1/2.4)-.055);
function gradient(c,x,y,x2,y2,stops){const g=c.createLinearGradient(x,y,x2,y2);for(const [t,v] of stops)g.addColorStop(t,v);return g;}
function shape(c,d,fill,stroke,width=.6){const p=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(p);}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.lineCap='round';c.lineJoin='round';c.stroke(p);}return p;}
function oval(c,x,y,w,h,fill,stroke,width=.6,rot=0){c.beginPath();c.ellipse(x,y,w,h,rot,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}}
function glow(c,x,y,rx,ry,color,opacity){c.save();c.translate(x,y);c.scale(1,ry/rx);const g=c.createRadialGradient(0,0,0,0,0,rx);g.addColorStop(0,alpha(color,opacity));g.addColorStop(1,alpha(color,0));oval(c,0,0,rx,rx,g);c.restore();}
const seeded=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const noise=(x,y)=>{let h=Math.imul(x+183,374761393)^Math.imul(y+347,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h>>>8)&65535)/65535;};
export function cinematicFacePath(face){
 const age=sat((face.age-35)/55),jaw=(face.jaw-1)*45;
 const preset=face.parts?.jaw??'classic';
 const width=preset==='round'?5:preset==='angular'?3:preset==='tapered'?-6:0;
 const chin=preset==='round'?3:preset==='angular'?4:preset==='tapered'?-4:0;
 // Asymmetric cheek planes terminate at the existing head pivot. The silhouette
 // differs from the depth field intentionally (back skull and near ear occlude).
 return `M290 116 C288 88 311 65 343 58 C375 49 411 63 428 86 C439 103 441 126 439 149 C438 176 ${434+width} 200 ${418+width+jaw*.45} 217 C${410+width+jaw*.6} ${232+age*3} 390 ${248+chin} 373 253 C356 258 341 250 329 243 C${307-jaw*.6-width} ${231+age*4} ${294-width} 218 287 190 C281 171 278 143 290 116Z`;
}
// Face relief sampled once per material state. Broad lobes describe skull,
// orbital rims, zygoma, muzzle, brow and jaw, not isolated contour outlines.
// Smooth normals, shadowed cavities, skin scatter and microtexture share one
// continuous field. Pores are deterministic and band limited by resolution.
export function surface(face,expression){
 const age=sat((face.age-35)/55),n=partProfile(face,'nose'),nw=face.nose*n.width,nl=n.length;
 const eyeL=partProfile(face,'eye_l'),eyeR=partProfile(face,'eye_r'),lip=partProfile(face,'mouth');
 const crease=(x,y,cx,cy,slope,curve,w,thick)=>G(x,y,cx,cy+slope*(x-cx)+curve*(x-cx)**2,w,thick);
 return (x,y)=>{
  const u=(x-361)/88,v=(y-157)/111;
  let z=52*Math.sqrt(Math.max(.005,1-u*u-v*v))+
     10*G(x,y,352,104,36,29)+5*G(x,y,399,104,28,24)
     +13*G(x,y,323,176,22*face.cheeks,16)+10*G(x,y,409,179,20*face.cheeks,17)
     -8*G(x,y,306,197,12,20)-5*G(x,y,429,197,11,19)
     +4.8*G(x,y,329,139,19,7)+4.4*G(x,y,400,139,17,7)
     -5.6*G(x,y,328,157,eyeL.width*15,8.6)-5.4*G(x,y,400,157,eyeR.width*14,8.1)
     +2.9*G(x,y,329,165,17,3.0)+2.7*G(x,y,400,164,16,3)
     +24*n.depth*G(x,y,371,159,10.3*nw,25*nl)
     +15.8*n.depth*G(x,y,373,171+10*nl,12*nw,9*nl)
     +6.1*G(x,y,358,184,5.8*nw,5*nl)+5.2*G(x,y,388,184,5.5*nw,4.8*nl)
     -1.9*G(x,y,369,194,2.7,5)+3.3*G(x,y,374,207,21*lip.width,8)
     +5.4*G(x,y,361,240,21,12)-2.5*G(x,y,370,229,15,4.6)
     -4.0*age*G(x,y,307,209,11,15)-3.0*age*G(x,y,429,209,9,15);
  // Wrinkles are shallow valleys with neighboring raised ridges, rather than
  // even black strokes. Variation in length/depth is anatomical and age-based.
  const f=age*(.7+.3*age);
  z+=f*(-.8*crease(x,y,347,109,.03,.0044,27,.65)+.32*crease(x,y,347,107.7,.03,.0044,28,1.1)
       -.56*crease(x,y,353,120,-.05,.003,25,.8)+.26*crease(x,y,353,118.7,-.05,.003,25,1)
       -1.5*crease(x,y,328,175,.025,-.016,16,1.2)+.72*crease(x,y,328,172.8,.025,-.016,17,1.7)
       -1.3*crease(x,y,400,174,.025,-.015,14,1.1)+.6*crease(x,y,400,172,.025,-.015,15,1.6)
       -1.25*G(x,y,341,210,4,12)-1.1*G(x,y,405,210,4,13)
       -1.2*G(x,y,333,220,5,12)-.95*G(x,y,413,220,4.3,11)
       -.45*crease(x,y,299,165,-.24,.009,7,1)-.4*crease(x,y,424,161,.27,.014,6,.82)
       -1.05*crease(x,y,361,240,.035,-.003,14,.72));
  const lift=Math.max(0,expression),tension=Math.max(0,-expression);
  return z+lift*(5*G(x,y,329,175,22,10)+4.5*G(x,y,406,174,20,10)-1.6*G(x,y,342,202,6,13)-1.5*G(x,y,405,202,6,14))+
    tension*(3.0*G(x,y,357,134,6,9)+2.7*G(x,y,371,134,6,9)-2.1*G(x,y,364,135,2,11)+2.4*G(x,y,365,237,11,7));
 };
}
const cache=new Map();
function skinSurface(face,skin,light,expression){
 const key=JSON.stringify([face.age,face.cheeks,face.nose,face.jaw,face.parts,skin,light,expression]);
 if(cache.has(key)){const v=cache.get(key);cache.delete(key);cache.set(key,v);return v;}
 const x0=267,y0=50,w=183,h=213,S=2.5,W=Math.ceil(w*S),H=Math.ceil(h*S);
 const cn=document.createElement('canvas');cn.width=W;cn.height=H;const ctx=cn.getContext('2d'),im=ctx.createImageData(W,H),data=im.data;
 const tile=skin.map,bytes=tile&&Uint8Array.from(atob(tile.detail),c=>c.charCodeAt(0));
 const z=new Float32Array(W*H),getZ=surface(face,expression),base=rgb(skin.tone).map(linear),kl=rgb(light.key).map(linear),fl=rgb(light.fill).map(linear);
 const max=Math.max(...kl,.001),kLight=kl.map(v=>.70+.30*v/max),fillLight=fl.map(v=>v/Math.max(...fl,.001));
 const age=sat((face.age-35)/55),strength=light.strength;
 // Physical key and bounce in linear-light. Area softness is integrated over
 // two samples; normals give geometry-dependent specular, no painted shine.
 const L=[-.72,-.40,.566],L2=[-.40,-.28,.872],F=[.72,-.23,.653];
 for(let j=0;j<H;j++)for(let i=0;i<W;i++)z[j*W+i]=getZ(x0+i/S,y0+j/S);
 const depth=(i,j)=>z[Math.max(0,Math.min(H-1,j))*W+Math.max(0,Math.min(W-1,i))];
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const x=x0+i/S,y=y0+j/S,p=j*W+i;
  let dx=(depth(i+2,j)-depth(i-2,j))*S/4,dy=(depth(i,j+2)-depth(i,j-2))*S/4;
  // Registered detail follows the head before anatomical warps and bone poses.
  let reliefDetail=0;
  if(bytes){
    const u=(i*3*tile.size/W),v=(j*3*tile.size/W),a=Math.floor(u),b=Math.floor(v);
    for(let r=0;r<2;r++)for(let c=0;c<2;c++){
      const k=3*((b+r)%tile.size*tile.size+(a+c)%tile.size);
      const weight=skin.texture*(1-Math.abs(u-a-c))*(1-Math.abs(v-b-r))/320;
      dx+=weight*(bytes[k+1]-128);dy+=weight*(bytes[k+2]-128);
      reliefDetail+=weight*(bytes[k]-128);
    }
  }
  // Tiny correlated surface normals produce specular skin texture. Grain is
  // much finer than the facial features and does not outline the face.
  const n1=Math.sin(x*5.7+y*4.1)*Math.sin(y*5.2-x*3.5);
  dx+=n1*skin.texture*.035;dy+=Math.cos(x*7.2-y*3.6)*Math.sin(y*6.1)*skin.texture*.025;
  const len=Math.hypot(dx,dy,1),nx=-dx/len,ny=-dy/len,nz=1/len;
  const dot=a=>sat(nx*a[0]+ny*a[1]+nz*a[2]);
  const d1=dot(L),d2=dot(L2),df=dot(F),diff=.72*d1+.28*d2;
  const half=[L[0],L[1],L[2]+1],hl=Math.hypot(...half),spec=Math.pow(sat((nx*half[0]+ny*half[1]+nz*half[2])/hl),22);
  const broad=Math.pow(sat((nx*half[0]+ny*half[1]+nz*half[2])/hl),5);
  const orbital=G(x,y,328,154,18,7)+G(x,y,400,154,17,7);
  const upperLid=G(x,y,328,150,17,3)+G(x,y,400,150,16,3);
  const nostril=G(x,y,360,188,4.6,2.5)+G(x,y,386,187,4.6,2.4);
  const cheek=G(x,y,329,182,19,15)+.8*G(x,y,410,181,19,15),tip=G(x,y,373,182,13,9);
  const underEye=G(x,y,328,170,18,5.5)+.88*G(x,y,400,169,17,5.2);
  const temple=G(x,y,286,144,12,25)+G(x,y,439,143,12,25);
  const pigment=(Math.sin(x*.18+y*.11)*Math.cos(y*.19-x*.075)+.62*Math.sin(x*.075-y*.10))*.024*skin.texture;
  const freckles=Math.pow(Math.max(0,Math.sin(x*.46+y*.28)*Math.sin(y*.51-x*.35)),11)*age*.09*cheek;
  const grain=(noise(i,j)-.5)*skin.texture*.018;
  const occlusion=sat(1-orbital*.12-upperLid*.12-nostril*.36-underEye*age*.09-temple*.12,.50,1);
  const ambient=.11+.16*df,lit=.12+strength*1.75*diff;
  const warmScatter=.008*(cheek+tip)*skin.warmth*(.35+.65*diff);
  const gloss=(spec*.022+broad*.006)*strength*(.55+.5*tip);
  const rim=Math.pow(df,4)*(1-diff)*light.rim*.04;
  for(let k=0;k<3;k++){
   // Diffuse hue follows the selected complexion. Darker skin retains deep
   // reds and selective specular; contact shadows do not go gray or purple.
   const color=base[k]*(lit*kLight[k]+ambient*(.98+.13*fillLight[k]))*occlusion*(1+pigment+grain-freckles+reliefDetail);
   const warm=warmScatter*(k===0?1:k===1?.13:-.08);
   data[p*4+k]=srgb(sat(color+warm+gloss*(.72+.28*kLight[k])+rim*(.5+.5*fillLight[k])));
  }
  data[p*4+3]=255;
 }
 ctx.putImageData(im,0,0);const entry={cn,x0,y0,w,h};cache.set(key,entry);if(cache.size>8)cache.delete(cache.keys().next().value);return entry;
}
export function paintCinematicHead(c,face,skin,light,expression=0){
 const t=skin.tone,deep=mix(t,'#21191d',.67),shade=mix(t,'#37221e',.38),mid=mix(t,'#b77f53',.30),hi=mix(t,light.key,.37);
 const ear=partProfile(face,'ear');c.save();c.translate(276,170);c.scale(ear.width,ear.height);c.translate(-276,-170);
 shape(c,'M288 145 C275 136 266 145 265 153 C262 164 268 183 278 190 C286 196 291 186 291 176Z',gradient(c,264,143,290,188,[[0,hi],[.23,mid],[.53,t],[1,shade]]));
 glow(c,274,166,8,17,deep,.55);shape(c,'M278 149 C268 149 267 160 274 177 C277 183 282 182 283 175 C277 171 273 163 278 157Z',gradient(c,269,158,283,177,[[0,shade],[.5,mid],[1,deep]]));
 shape(c,'M276 151 Q270 157 274 170',null,alpha(hi,.50),1.1);glow(c,281,185,5,7,hi,.55);
 c.restore();
 const path=cinematicFacePath(face);c.save();c.clip(new Path2D(path));
 const material=skinSurface(face,skin,light,expression);c.drawImage(material.cn,material.x0,material.y0,material.w,material.h);
 // Occluding nostril apertures register to each independent nose profile.
 const np=partProfile(face,'nose');c.save();c.translate(373,171);c.scale(face.nose*np.width,np.length);c.translate(-373,-171);
 glow(c,373,190,15,4.8,deep,.40);glow(c,355,184,5.7,5,deep,.20);glow(c,390,183,6,5,deep,.19);
 shape(c,'M352.8 186.1 C354 182.9 358.3 182.3 362.7 184.5 C363.8 186.1 361 188.2 358.4 188.4 C355.8 188.9 353.4 188.1 352.8 186.1Z',gradient(c,356,182,359,189,[[0,shade],[.36,deep],[1,mix(deep,'#150c0a',.64)]]));
 shape(c,'M381.6 184.4 C384.1 182.9 388.4 183.4 390.3 185.2 C391.1 187.8 388.7 188.7 386.2 188.2 C383.9 188.0 381.8 186.8 381.6 184.4Z',gradient(c,383,183,388,189,[[0,shade],[.53,deep],[1,mix(deep,'#190f0f',.55)]]));
 glow(c,357,181.8,5,2.3,hi,.13);glow(c,386,182.2,4.7,2.1,hi,.10);glow(c,372,190.5,5,1.9,mid,.19);
 c.restore();
 glow(c,374,203,7,7,deep,.12);glow(c,373,229,20,5,deep,.14);
 // Stochastic natural facial hairs in the same face-space, not a hard beard
 // overlay shape. Remains behind the independently animated mouth.
 if(face.beard!=='none'){
  const hair=face.beard==='goatee'?'M342 211 Q374 224 402 213 L397 246 Q373 260 346 244Z':'M284 173 Q292 211 319 222 Q331 229 343 214 Q374 226 403 211 Q433 204 437 177 Q440 221 408 244 Q371 269 333 250 Q290 232 284 173Z';
  c.save();c.clip(new Path2D(hair));const rand=seeded(1397);glow(c,365,238,74,45,deep,.90);glow(c,312,224,34,43,deep,.66);glow(c,415,222,32,39,deep,.67);
  for(let i=0;i<6500;i++){
   const x=281+159*rand(),y=174+87*rand(),a=.15+.60*rand(),len=.5+2.5*rand();
   shape(c,`M${x} ${y} q${(x-368)*.009} ${len*.57} -.4 ${len}`,null,alpha(i%8?mix(deep,'#191410',.48):hi,a),.15+.38*rand());
  }c.restore();
  shape(c,'M340 202 C350 195 363 195 373 201 C385 194 396 196 404 203 L401 208 Q373 200 343 208Z',alpha(deep,.5));
 }
 c.restore();
}
export function paintCinematicBrow(c,face,skin,hair,light,side,x,baseW){
 const p=partProfile(face,'brow_'+side),age=sat((face.age-35)/55),w=baseW*.90;
 const rand=seeded(side==='l'?1241:1423),hairColor=mix(hair.hair,'#211915',.57),bright=mix(hair.hair,light.key,.17);
 const orient=side==='l'?-1:1;
 glow(c,x,138-p.arch*.61,w,2.7+p.thick*.86,hairColor,.66);
 for(let i=0;i<190;i++){
  const t=rand(),u=(t-.5)*2,xx=x+u*w,arc=138-p.arch*.72*(1-u*u)+orient*u*.9;
  const taper=Math.pow(sat(1-Math.abs(u)),.63);
  const yy=arc+(rand()-.42)*p.thick*3.2*taper,angle=orient*(2.2+Math.abs(u)*3.8),len=.5+rand()*1.8*p.thick;
  if(rand()<age*.14)continue;
  shape(c,`M${xx} ${yy} q${angle*.4} ${-len*.57} ${angle} ${-len}`,null,alpha(i%7?hairColor:bright,.34+rand()*.47),.23+rand()*.32);
 }
}
export function paintCinematicEye(c,face,skin,light,side,x,baseW,gaze='normal',aperture=1){
 const p=partProfile(face,'eye_'+side),age=sat((face.age-35)/55),w=baseW*p.width*.98,cy=156;
 const t=skin.tone,shade=mix(t,'#2c1b1c',.43),deep=mix(t,'#211619',.72),hi=mix(t,light.key,.30);
 const inner=side==='l'?1:-1,tilt=(side==='l'?-1:1)+p.tilt*.65;
 const a=aperture===0?0:Math.min(1.45,face.eyes*(.50+.50*p.top)*(1-age*.12))*aperture;
 const U=(8.3*a),D=(5*p.bottom*face.eyes*(1-age*.09)*aperture);
 const L=x-w,R=x+w,A=cy+tilt,Z=cy;
 const upper=`M${L} ${A} C${x-w*.70} ${cy-U*1.12} ${x-w*.26} ${cy-U*1.16} ${x} ${cy-U} C${x+w*.40} ${cy-U*.94} ${x+w*.77} ${cy-U*.23} ${R} ${Z}`;
 const lower=`C${x+w*.70} ${cy+D*.57} ${x+w*.31} ${cy+D*1.12} ${x} ${cy+D} C${x-w*.50} ${cy+D*.95} ${x-w*.79} ${cy+D*.30} ${L} ${A}`;
 // Upper lid and lower flesh rim are separate from the wet eyeball surface.
 // The closed variant covers the same physical orbital socket.
 const hood=age*.6+(p.top<.8?.45:0);
 if(aperture===0){
  const d=`M${L-1} ${A-1} C${x-w*.5} ${cy-6} ${x+w*.48} ${cy-7} ${R+1} ${Z-1} Q${x} ${cy+6} ${L-1} ${A-1}Z`;
  shape(c,d,gradient(c,x,cy-7,x,cy+6,[[0,alpha(shade,.35)],[.45,mix(t,hi,.26)],[1,alpha(shade,.7)]]));
  shape(c,`M${L} ${A} Q${x} ${cy+4.3} ${R} ${Z}`,null,alpha(deep,.93),.65);return;
 }
 glow(c,x,cy+2,w+1.7,5.3,shade,.32);
 const eye=upper+' '+lower+'Z';
 shape(c,eye,gradient(c,x,cy-U,x,cy+D,[[0,'#705f59'],[.26,'#baa99e'],[.56,'#e3dace'],[.79,'#c1b2a6'],[1,'#88736a']]));
 c.save();c.clip(new Path2D(eye));
 const dx=gaze==='left'?-5:gaze==='right'?5:inner*.6,dy=gaze==='down'?2.7:-.55,ix=x+dx,iy=cy+dy,r=7.2+(face.age<16?1.0:0);
 const iris=face.iris,edge=mix(iris,'#191614',.76),innerI=mix(iris,'#9b6a41',.32);
 oval(c,ix,iy,r,r,edge);
 const radial=c.createRadialGradient(ix,iy,1.6,ix,iy,r);radial.addColorStop(0,mix(iris,'#241712',.45));radial.addColorStop(.39,innerI);radial.addColorStop(.69,mix(iris,light.key,.23));radial.addColorStop(.93,iris);radial.addColorStop(1,edge);
 oval(c,ix,iy,r-.32,r-.32,radial);
 const random=seeded(side==='l'?241:487);
 for(let i=0;i<120;i++){
  const a=random()*6.283,rr=2.3+random()*1.8,rr2=5.8-random()*.2,m=a+(random()-.5)*.21;
  shape(c,`M${ix+Math.cos(a)*rr} ${iy+Math.sin(a)*rr} Q${ix+Math.cos(m)*4.9} ${iy+Math.sin(m)*4.9} ${ix+Math.cos(a)*rr2} ${iy+Math.sin(a)*rr2}`,null,
   alpha(i%3===0?edge:mix(iris,light.key,.38),.14+random()*.33),.10+random()*.12);
 }
 oval(c,ix,iy,3.05,3.12,'#171313');glow(c,ix,iy-2,r+1,r*.8,'#17130f',.22);
 oval(c,ix-1.8,iy-1.9,.92,.66,'#f5e7d0');oval(c,ix+2.5,iy+2.2,.30,.21,alpha('#bbd1d6',.58));
 glow(c,L+1,A,4,3,'#874d47',.4);glow(c,R-1,Z,4.2,3,'#8f5a53',.3);
 c.restore();
 const topSkin=`M${L} ${A} C${x-w*.8} ${cy-U-2.5} ${x-w*.4} ${cy-U-4.5} ${x} ${cy-U-3.4-hood} C${x+w*.50} ${cy-U-3.4} ${x+w*.8} ${cy-1.9} ${R} ${Z} ${lower.replace(/^C/,'C')}`;
 // A thin root of eyelashes, contact shadow, lower lid meniscus and tear duct.
 shape(c,upper,null,alpha(deep,.78),.64);shape(c,`M${R-.5} ${Z+.22} ${lower}`,null,alpha(mix(t,'#ce9d8b',.35),.69),.53);
 const fold=`M${L+2.0} ${A-1.7} Q${x-1} ${cy-U*2.0-2.9} ${R-2.3} ${Z-1.5}`;
 shape(c,fold,null,alpha(shade,.20+hood*.15),.53);
 const eyelash=seeded(side==='l'?5:8);
 for(let i=0;i<26;i++){const f=eyelash(),xx=L+f*(w*2),yy=cy-U*Math.sin(f*Math.PI),s=.6+eyelash()*1.05;
  shape(c,`M${xx} ${yy} q${(f-.5)*.6} -${s*.5} ${(f-.5)*1.3} -${s}`,null,alpha(deep,.2+eyelash()*.35),.20);}
 glow(c,x,cy+D+2.3,w*.8,2.0,hi,.25);
}
export function paintCinematicMouth(c,face,skin,light,shapeName='neutral'){
 const p=partProfile(face,'mouth'),cy=211,x=374,t=skin.tone,age=sat((face.age-35)/55);
 const smile=shapeName==='smile',frown=shapeName==='frown',rounded=shapeName==='rounded',open=shapeName==='open',teeth=shapeName==='teeth',pressed=shapeName==='pressed';
 const w=23*p.width*(rounded?.47:smile?1.10:1),corner=smile?-3.1:frown?2.8:0,lip=face.lips*p.thick;
 const up=5.5*lip,lo=6.5*lip,opening=open?8.2:rounded?6.2:teeth?3.4:pressed?0:smile?2.05:.2;
 const L=x-w,R=x+w,center=x-1.4,peak=up*(.55+p.bow*.25),cornerY=cy+corner;
 const color=mix(t,'#935954',.48),upper=mix(color,'#392023',.34),lower=mix(color,'#c28b73',.46),dark=mix(t,'#261516',.77);
 // The upper and lower lip contours meet a continuous aperture. Rest mouth
 // is closed, avoiding the old permanent black hole. The same mesh anchors
 // move across all expressive/viseme drawings.
 const upperPath=`M${L} ${cornerY} C${L+w*.22} ${cy-up*.5} ${center-w*.43} ${cy-up*1.1} ${center-w*.20} ${cy-peak} Q${center} ${cy-up*.44} ${center+w*.19} ${cy-peak} C${center+w*.42} ${cy-up*1.01} ${R-w*.17} ${cornerY-.5} ${R} ${cornerY} Q${center+w*.15} ${cy+opening*.02-1.05} ${center} ${cy-.2} Q${center-w*.19} ${cy-1.05} ${L} ${cornerY}Z`;
 const openingPath=`M${L+.55} ${cornerY} Q${center-w*.48} ${cy-1.0} ${center} ${cy-.1} Q${center+w*.48} ${cy-1.05} ${R-.55} ${cornerY} Q${x+w*.48} ${cy+opening*1.35} ${x} ${cy+opening} Q${x-w*.48} ${cy+opening*1.35} ${L+.55} ${cornerY}Z`;
 const lowerPath=`M${L} ${cornerY} Q${x-w*.48} ${cy+opening*1.35} ${x} ${cy+opening} Q${x+w*.48} ${cy+opening*1.35} ${R} ${cornerY} C${R-w*.24} ${cy+opening+lo*.15} ${x+w*.42} ${cy+opening+lo} ${x-.7} ${cy+opening+lo} C${x-w*.45} ${cy+opening+lo*.97} ${L+w*.22} ${cy+opening+lo*.17} ${L} ${cornerY}Z`;
 glow(c,x,cy+opening+lo+2,w*.80,3.2,dark,.18);
 shape(c,upperPath,gradient(c,x,cy-up,x,cy+1,[[0,alpha(mix(t,upper,.72),.66)],[.22,upper],[.65,color],[1,mix(upper,dark,.76)]]));
 shape(c,lowerPath,gradient(c,x,cy+opening,x,cy+opening+lo,[[0,mix(color,dark,.4)],[.39,lower],[.7,mix(lower,t,.35)],[1,alpha(t,.84)]]));
 if(opening>.65&&!pressed){
  shape(c,openingPath,gradient(c,x,cy-1,x,cy+opening+2,[[0,'#321c1b'],[.45,'#241313'],[1,'#6e3439']]));
  c.save();c.clip(new Path2D(openingPath));
  if(open||smile||teeth){
   // Individual rounded incisor shapes, warm bounce, no pure-white band.
   const tw=w*.70,count=8;
   for(let i=0;i<count;i++){const k=(i-(count-1)/2)/(count/2),xx=x+k*tw,ww=tw/(count/2)*.48,depth=teeth?3.3:3.7;
    shape(c,`M${xx-ww} ${cy-2.2+Math.abs(k)*1.5} Q${xx} ${cy-3+Math.abs(k)*1.5} ${xx+ww} ${cy-2.4+Math.abs(k)*1.5} L${xx+ww*.85} ${cy+depth-Math.abs(k)*1.5} Q${xx} ${cy+depth+.45-Math.abs(k)*1.5} ${xx-ww*.85} ${cy+depth-Math.abs(k)*1.5}Z`,
     gradient(c,xx,cy-2,xx,cy+depth,[[0,'#a28a78'],[.30,'#d5c7af'],[.83,'#ddd1b9'],[1,'#a58f7a']]));
   }
  }
  if(open||rounded)oval(c,x,cy+opening+.3,w*.43,opening*.24,gradient(c,x,cy+opening-2,x,cy+opening+3,[[0,'#ad6b66'],[1,'#5e2d30']]));
  c.restore();
 }else shape(c,`M${L+.45} ${cornerY} Q${center-w*.48} ${cy-1.05} ${center} ${cy-.1} Q${center+w*.48} ${cy-1.0} ${R-.4} ${cornerY}`,null,alpha(dark,.7),pressed?.67:.49);
 // Fine, curved lip relief and asymmetric specular, no lipstick-like outline.
 const rand=seeded(2491);
 for(let i=0;i<65;i++){
  const u=rand()*1.7-.85,xx=x+u*w,yy=cy+opening+lo*(.23+.34*rand())*(1-u*u),len=(.32+rand()*1.4)*(1+age*.35);
  shape(c,`M${xx} ${yy} q${u*1.0} ${len*.4} ${u*.5} ${len}`,null,alpha(i%3===0?dark:mix(lower,light.key,.24),.12+rand()*.19),.15+.1*rand());
 }
 glow(c,x-w*.12,cy+opening+lo*.46,w*.54,1.5,mix(lower,light.key,.22),.19);
 glow(c,L,cornerY,2,2.2,dark,.24);glow(c,R,cornerY,2,2.0,dark,.24);
}
