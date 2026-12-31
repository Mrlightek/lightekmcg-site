// Photo-guided, independently painted chibi plates. Source pixels are used for
// robust material measurements only; no image cutouts, reference art or model.
import {newGlamRecipe,compileGlamCharacter} from './glam-character.mjs';
import {validatePhotoChibiGuide,photoChibiRegions} from './photo-chibi.mjs';
import {validateChibiRig,drawChibi,chibiArtSources} from './chibi-rig.mjs';
import {decodeLayer} from './chibi-layered.mjs';
import {mouthShapes} from './performance-library.mjs';
const W=1024,H=1536,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t;
const canvas=(w=W,h=H)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const hex=v=>'#'+v.map(x=>Math.round(clamp(x,0,255)).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>hex(rgb(a).map((x,i)=>lerp(x,rgb(b)[i],clamp(t))));
const rgba=(h,a)=>'rgba('+rgb(h).join(',')+','+clamp(a)+')';
const lum=c=>c[0]*.2126+c[1]*.7152+c[2]*.0722;
const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
const bounds=p=>[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))];
const mid=p=>{const [l,t,r,b]=bounds(p);return [(l+r)/2,(t+b)/2];};
const overlaps=(p,x,y)=>{let inside=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>y)!==(p[j][1]>y)&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])inside=!inside;return inside;};
function sampled(frame,p,skip=[]){
 const [l,t,r,b]=bounds(p),out=[],step=Math.max(1,Math.ceil(Math.max(r-l,b-t)/170));
 for(let y=Math.max(0,Math.floor(t));y<=Math.min(frame.height-1,b);y+=step)for(let x=Math.max(0,Math.floor(l));x<=Math.min(frame.width-1,r);x+=step)if(overlaps(p,x,y)&&!skip.some(q=>overlaps(q,x,y))){
 const i=(y*frame.width+x)*4;if(frame.data[i+3]>128)out.push([frame.data[i],frame.data[i+1],frame.data[i+2]]);}
 return out.sort((a,b)=>lum(a)-lum(b));
}
function quantile(a,lo,hi,fallback){if(a.length<8)return rgb(fallback);const c=a.slice(Math.floor((a.length-1)*lo),Math.max(1,Math.ceil(a.length*hi)));return [0,1,2].map(i=>median(c.map(v=>v[i])));}
function expose(c,ev){return hex(c.map(v=>255*(1-Math.pow(1-v/255,ev))));}
function path(g,d,fill,stroke=null,width=1){const p=typeof d==='string'?new Path2D(d):d;if(fill){g.fillStyle=fill;g.fill(p);}if(stroke){g.strokeStyle=stroke;g.lineJoin='round';g.lineCap='round';g.lineWidth=width;g.stroke(p);}return p;}
function linear(g,x,y,X,Y,stops){const a=g.createLinearGradient(x,y,X,Y);for(const [k,c] of stops)a.addColorStop(k,c);return a;}
function oval(g,x,y,rx,ry,c,rot=0){g.beginPath();g.ellipse(x,y,rx,ry,rot,0,Math.PI*2);g.fillStyle=c;g.fill();}
function glow(g,x,y,rx,ry,c,a){g.save();g.translate(x,y);g.scale(1,ry/rx);const r=g.createRadialGradient(0,0,0,0,0,rx);r.addColorStop(0,rgba(c,a));r.addColorStop(1,rgba(c,0));oval(g,0,0,rx,rx,r);g.restore();}
function smoothPolygon(pts){const p=new Path2D(),m=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];p.moveTo(...m(pts.at(-1),pts[0]));for(let i=0;i<pts.length;i++)p.quadraticCurveTo(...pts[i],...m(pts[i],pts[(i+1)%pts.length]));p.closePath();return p;}
function crop(c){const g=c.getContext('2d'),d=g.getImageData(0,0,W,H).data;let x=W,y=H,X=-1,Y=-1;for(let j=0;j<H;j++)for(let i=0;i<W;i++)if(d[(j*W+i)*4+3]>1){x=Math.min(x,i);y=Math.min(y,j);X=Math.max(X,i);Y=Math.max(Y,j);}if(X<x)throw Error('Illustration plate is empty.');const w=X-x+1,h=Y-y+1,q=canvas(w,h);q.getContext('2d').drawImage(c,x,y,w,h,0,0,w,h);const art=q.toDataURL('image/png');c.width=c.height=q.width=q.height=1;return {x,y,w,h,art};}
function render(fn){const c=canvas();fn(c.getContext('2d'));return crop(c);}
const random=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};

export function measurePhotoIllustration(frame,guide,recipe=newGlamRecipe(),{sampleWardrobe=true}={}){
 const g=validatePhotoChibiGuide(guide);if(!frame?.data||!Number.isInteger(frame.width)||!Number.isInteger(frame.height)||frame.width<64||frame.height<64||frame.width>1700||frame.height>1700||frame.data.length!==frame.width*frame.height*4)throw Error('Photo must be 64–1700 pixels per side.');
 const P=Object.fromEntries(photoChibiRegions.map(n=>[n,g.regions[n].map(([x,y])=>[x*frame.width,y*frame.height])])),pt=p=>[p[0]*frame.width,p[1]*frame.height];
 const L=pt(g.leftPupil),R=pt(g.rightPupil),chin=pt(g.chin),crown=pt(g.crown),center=[(L[0]+R[0])/2,(L[1]+R[1])/2],distance=R[0]-L[0];
 // Preserve source feature offsets and the asymmetry of the face. The chibi
 // projection enlarges the head while preserving a complete editable scalp.
 const sx=154/distance*g.headScale,sy=178/(chin[1]-center[1])*g.headScale, map=([x,y])=>[520+(x-center[0])*sx,426+(y-chin[1])*sy];
 const feature=['eye_l','eye_r','brow_l','brow_r','nose','mouth'],skinPixels=sampled(frame,P.head,feature.map(n=>P[n])),hairPixels=['hair_front','hair_back','hair_curl'].flatMap(n=>sampled(frame,P[n])).sort((a,b)=>lum(a)-lum(b)),lipPixels=sampled(frame,P.mouth);
 if(skinPixels.length<30||hairPixels.length<30)throw Error('Review the face and hair contours; too little visible material was found.');
 const skin=expose(quantile(skinPixels,.43,.67,recipe.palette.skin),1.4*g.brightness),hairDark=expose(quantile(hairPixels,.07,.22,recipe.palette.hairDark),1.13),hairLight=expose(quantile(hairPixels,.72,.95,recipe.palette.hairLight),1.48*g.brightness),lip=expose(quantile(lipPixels,.40,.70,recipe.palette.lip),1.16*g.brightness);
 const iris=hex(quantile([...sampled(frame,P.eye_l),...sampled(frame,P.eye_r)].sort((a,b)=>lum(a)-lum(b)),.13,.37,recipe.palette.iris));
 const coords=Object.fromEntries(photoChibiRegions.map(n=>[n,P[n].map(map)])),cb=bounds(coords.head);
 if(cb[2]-cb[0]<140||cb[2]-cb[0]>520||cb[3]-cb[1]<120||cb[3]-cb[1]>480||cb[0]<120||cb[2]>900||cb[1]<0||cb[3]>620||feature.some(n=>coords[n].some(([x,y])=>x<40||x>W-40||y<10||y>650)))throw Error('Review the face outline and landmark proportions before painting.');
 let garment=recipe.palette.garment,accent=recipe.palette.accent;
 if(sampleWardrobe){
  // Reviewable wardrobe estimate from the central area below the chin, not
  // a guarantee of garment segmentation. Custom color controls can override.
  const d=chin[1]-center[1],x0=clamp(center[0]-distance*.95,0,frame.width-1),x1=clamp(center[0]+distance*1.1,0,frame.width-1),y0=clamp(chin[1]+d*.85,0,frame.height-1),y1=clamp(chin[1]+d*3.1,0,frame.height-1);
  if(x1-x0>12&&y1-y0>12){
   const cloth=sampled(frame,[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],['hair_front','hair_curl','hair_back'].map(n=>P[n]));
   const shadow=cloth.filter(c=>lum(c)<110),metal=cloth.filter(c=>lum(c)>128&&c[0]>c[2]*1.10&&c[1]>c[2]*1.01&&(c[0]-c[2])<77);
   if(shadow.length>30)garment=hex(quantile(shadow,.25,.55,garment));
   if(metal.length>30)accent=expose(quantile(metal,.70,.90,accent),1.23);
  }
 }
 // Low-frequency complexion mesh, derived only from visible non-feature skin.
 // Missing cells (hair, eyes, lips, nose) are interpolated, not copied photo art.
 const fb=bounds(P.head),cols=22,rows=26,cells=[];
 for(let iy=0;iy<rows;iy++)for(let ix=0;ix<cols;ix++){
  const X=lerp(fb[0],fb[2],ix/(cols-1)),Y=lerp(fb[1],fb[3],iy/(rows-1)),samples=[];
  for(let dy=-5;dy<=5;dy+=2)for(let dx=-5;dx<=5;dx+=2){const x=Math.round(X+dx),y=Math.round(Y+dy);if(x>=0&&y>=0&&x<frame.width&&y<frame.height&&overlaps(P.head,x,y)&&!feature.some(n=>overlaps(P[n],x,y))){const k=(y*frame.width+x)*4;samples.push(lum([frame.data[k],frame.data[k+1],frame.data[k+2]]));}}
  cells.push(samples.length>=8?median(samples):null);
 }
 const typical=median(cells.filter(v=>v!==null)),grid=cells.map((v,i)=>{
  if(v!==null)return v;const x=i%cols,y=Math.floor(i/cols);let n=0,sum=0;cells.forEach((c,j)=>{if(c===null)return;const d=(j%cols-x)**2+(Math.floor(j/cols)-y)**2,weight=1/(1+d)**2;sum+=c*weight;n+=weight;});return n?sum/n:typical;
 });
 const field=grid.map((v,i)=>{const x=i%cols,y=Math.floor(i/cols);let sum=0,n=0;for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){const a=x+k,b=y+j;if(a>=0&&a<cols&&b>=0&&b<rows){sum+=grid[b*cols+a];n++;}}return clamp((sum/n)/(typical||1),.58,1.48);});
 return {palette:{...recipe.palette,skin,hairDark,hairLight,lip,iris,garment,accent},coords,pupils:[map(L),map(R)],chin:map(chin),crown:map(crown),complexionField:{cols,rows,values:field},hairFall:clamp((bounds(P.hair_curl)[3]-chin[1])/(chin[1]-center[1]),.3,2.5),hairSide:mid(P.hair_curl)[0]<center[0]?'left':'right',eyeScale:g.eyeScale,headScale:g.headScale};
}

function shadeFace(g,m,skin){
 const face=m.coords.head,faceBox=bounds(face),[l,t,r,b]=faceBox,cx=(l+r)/2,w=(r-l)/2,cy=(t+b)/2,h=(b-t)/2,eyes=m.pupils,mp=mid(m.coords.mouth),np=mid(m.coords.nose);
 // Complete scalp behind the hairstyle; visible facial silhouette is measured.
 
 const base=skin,light=mix(skin,'#ffd1a8',.62),deep=mix(skin,'#501f24',.58),midcol=mix(skin,'#bf713f',.32);
 /* Scalp is extended above the measured forehead using the same relief field. */
 // Ears sit underneath the face and hair, not as duplicate source pixels.
 for(const s of [-1,1]){const x=s<0?l+3:r-1,y=cy+22;oval(g,x,y,24,43,linear(g,x-24,y,x+24,y,[[0,deep],[.45,midcol],[1,deep]]),s*-.12);oval(g,x+s*5,y+4,10,23,deep,s*-.13);glow(g,x-4,y-9,12,23,light,.55);}
 const full=face.slice();
 // Only extend the upper forehead into the concealed scalp; the visible
 // cheeks and jaw have precisely one boundary.
 for(let i=0;i<full.length;i++){const [x,y]=full[i],weight=clamp((t+77-y)/77);if(weight>0)full[i]=[x,y-58*weight];}
 const mask=smoothPolygon(full),x0=Math.max(0,Math.floor(l-3)),y0=Math.max(0,Math.floor(t-63)),ww=Math.ceil(r-x0+4),hh=Math.ceil(b-y0+4),cv=canvas(ww,hh),ctx=cv.getContext('2d'),img=ctx.createImageData(ww,hh),d=img.data,pig=rgb(base);
 const forms=[[eyes[0][0]-5,eyes[0][1]-40,56,26,9],[eyes[1][0]+5,eyes[1][1]-40,56,26,9],[eyes[0][0],eyes[0][1]+5,48,24,-10],[eyes[1][0],eyes[1][1]+5,48,24,-10],[eyes[0][0]-8,eyes[0][1]+56,47,38,17],[eyes[1][0]+4,eyes[1][1]+55,47,40,15],[np[0],np[1]-29,23,49,19],[np[0],np[1]+4,25,17,12],[mp[0],mp[1]-18,43,23,8],[m.chin[0],b-20,45,22,12]];
 for(let y=0;y<hh;y++)for(let x=0;x<ww;x++){
  const X=x+x0,Y=y+y0,u=(X-cx)/w,v=(Y-cy)/h,top=Math.sqrt(Math.max(.07,1-u*u*.88-v*v*.83));let dx=-70*u/(w*top),dy=-68*v/(h*top);
  for(const [a,c,sx,sy,k] of forms){const p=(X-a)/sx,q=(Y-c)/sy,e=k*Math.exp(-.5*(p*p+q*q));dx-=e*p/sx;dy-=e*q/sy;}
  const n=Math.hypot(dx,dy,1),nx=-dx/n,ny=-dy/n,nz=1/n,lit=Math.max(0,-.45*nx-.37*ny+.81*nz),fill=Math.max(0,.55*nx-.1*ny+.83*nz),spec=Math.pow(Math.max(0,-.24*nx-.19*ny+.95*nz),29);
  const makeup=Math.max(...eyes.map(([ex,ey])=>Math.exp(-((X-ex)**2/2400+(Y-ey+12)**2/500))))*.17;
  const blush=Math.max(...eyes.map(([ex,ey])=>Math.exp(-((X-ex)**2/2200+(Y-ey-55)**2/1300))))*.11;
  const f=m.complexionField,gx=clamp((X-l)/(r-l))*(f.cols-1),gy=clamp((Y-t)/(b-t))*(f.rows-1),ix=Math.floor(gx),iy=Math.floor(gy),jx=Math.min(f.cols-1,ix+1),jy=Math.min(f.rows-1,iy+1),v0=lerp(f.values[iy*f.cols+ix],f.values[iy*f.cols+jx],gx-ix),v1=lerp(f.values[jy*f.cols+ix],f.values[jy*f.cols+jx],gx-ix),photo=lerp(v0,v1,gy-iy);
  const k=(.42+.64*lit+.16*fill)*(.58+.42*photo),noise=((Math.imul(x+997,Math.imul(y+199,374761393))>>>9)&255)/255-.5;
  const i=(y*ww+x)*4;for(let c=0;c<3;c++)d[i+c]=clamp(pig[c]*k*mappingColor(c)-makeup*[50,43,28][c]+blush*[38,-5,-14][c]+spec*[30,22,15][c]+noise*2.5,0,255);d[i+3]=255;
 }
 function mappingColor(c){return [1.02,1,.96][c];}
 ctx.putImageData(img,0,0);g.save();g.clip(mask);g.drawImage(cv,x0,y0);cv.width=cv.height=1;
 glow(g,cx-30,t+76,72,55,light,.21);glow(g,eyes[0][0]-12,eyes[0][1]+51,48,29,'#ffc19b',.20);glow(g,eyes[1][0]+8,eyes[1][1]+48,45,28,'#f4a477',.13);
 glow(g,m.chin[0]-6,b-25,39,18,light,.18);glow(g,cx,b+1,100,30,deep,.45);glow(g,l+5,cy+40,25,100,deep,.24);glow(g,r-3,cy+45,24,100,deep,.27);
 for(const [x,y] of eyes){glow(g,x,y-20,48,22,'#49302a',.32);glow(g,x,y+10,53,14,'#8c4536',.13);}
 g.restore();
}
function eye(g,m,i,mode){
 const n=i?'eye_r':'eye_l',p=m.coords[n],bb=bounds(p),center=m.pupils[i],sign=i?1:-1,[x,y]=center,
 width=clamp((bb[2]-bb[0])*.44*m.eyeScale,40,55),height=clamp((bb[3]-bb[1])*.46*m.eyeScale,18,26),skin=m.palette.skin,
 lid=mix(skin,'#825047',.45),dark='#25151c',shadow=mix(skin,'#39222c',.75);
 g.save();g.translate(x,y);g.scale(sign*width/54,height/24);g.rotate(-.12);
 glow(g,1,-19,63,28,shadow,.67);glow(g,0,-23,42,12,'#ebc095',.35);
 if(mode==='closed'){
  path(g,'M-52 1 C-27 -30 20 -29 55 -5 C28 17 -16 13 -52 1 Z',linear(g,0,-27,0,12,[[0,lid],[.55,mix(skin,'#dfa775',.35)],[1,mix(skin,'#71413b',.57)]]));
  path(g,'M-54 2 Q-9 18 47 0 L61 -11 Q55 1 48 4 Q-8 22 -54 2 Z',dark);
  for(let j=0;j<15;j++){const x=-42+j*6.5,y=7+5*Math.sin(j*.21);path(g,`M${x} ${y} q${j*.23} 8 ${3+j*.3} 11`,null,dark,1.25);}
  g.restore();return;
 }
 const half=mode==='half',eyewidth=Math.max(1,bb[2]-bb[0]),eyeheight=Math.max(1,bb[3]-bb[1]),local=p.map(([px,py])=>[(px-center[0])*sign*106/eyewidth,(py-center[1])*43/eyeheight*(half?.50:1)]);
 const localBox=bounds(local),upper=[],lower=[];
 for(let j=0;j<=28;j++){const xx=lerp(localBox[0]+.1,localBox[2]-.1,j/28),ys=[];for(let k=0;k<local.length;k++){const a=local[k],b=local[(k+1)%local.length];if((a[0]<=xx&&b[0]>=xx||b[0]<=xx&&a[0]>=xx)&&a[0]!==b[0])ys.push(a[1]+(b[1]-a[1])*(xx-a[0])/(b[0]-a[0]));}if(ys.length>=2){upper.push([xx,Math.min(...ys)]);lower.push([xx,Math.max(...ys)]);}}
 const aperture=smoothPolygon(local),a=path(g,aperture,linear(g,0,-24,0,22,[[0,'#382a25'],[.24,'#b6a196'],[.65,'#eee1d0'],[1,'#b39583']]));
 g.save();g.clip(a);const ix=(mode==='left'?-12:mode==='right'?12:0)*sign,iy=mode==='down'?8:-1,iris=mix(m.palette.iris,'#6d3f22',.52);
 oval(g,ix,iy,30,29,'#2c1a16');oval(g,ix,iy,27,27,linear(g,ix,iy-23,ix,iy+23,[[0,'#2d1713'],[.38,iris],[.72,mix(iris,'#d3a366',.72)],[1,'#65401f']]));
 for(let j=0;j<110;j++){const theta=j/110*Math.PI*2,ro=13+(j%5)*.7,rr=26-(j%7)*.28;path(g,`M${ix+Math.cos(theta)*ro} ${iy+Math.sin(theta)*ro} Q${ix+Math.cos(theta+.05)*20} ${iy+Math.sin(theta+.03)*20} ${ix+Math.cos(theta+.01)*rr} ${iy+Math.sin(theta+.01)*rr}`,null,rgba(j%3?mix(iris,'#ffd39a',.63):'#2a1818',.25+j%5*.055),.55+j%4*.14);}
 oval(g,ix,iy,13,14,'#100c10');oval(g,ix-6,iy-8,6,4.2,'#fff9ef',-.36);oval(g,ix+8,iy+7,2.1,1.8,'#e3c9a6');g.restore();
 path(g,aperture,null,mix(shadow,'#23131c',.45),1.5);
 if(upper.length>3){
  const line=new Path2D();upper.forEach((p,i)=>i?line.lineTo(...p):line.moveTo(...p));path(g,line,null,dark,4.7);
  const wing=upper.at(-1),before=upper.at(-4);path(g,`M${before[0]-1} ${before[1]-3} Q${wing[0]+5} ${wing[1]-4} ${wing[0]+13} ${wing[1]-16} Q${wing[0]+9} ${wing[1]-3} ${wing[0]} ${wing[1]+2} Z`,dark);
  // Clusters of individual lashes follow the measured upper lid, not a uniform comb.
  for(let j=1;j<upper.length;j++){const [x,y]=upper[j],u=j/(upper.length-1),len=4+7*Math.sin(u*Math.PI)+12*u;for(let k=0;k<(j%3===0?2:1);k++)path(g,`M${x+k*.8} ${y+1} q${2+6*u} -${len*.7} ${5+11*u+k} -${len+k*1.7}`,null,dark,.7+u*1.25);}
 }
 if(lower.length>3){const line=new Path2D();lower.forEach(([x,y],i)=>i?line.lineTo(x,y+1):line.moveTo(x,y+1));path(g,line,null,rgba('#d89578',.70),1.8);}
 g.restore();
}
function brow(g,m,i){
 const p=m.coords[i?'brow_r':'brow_l'],[l,t,r,b]=bounds(p),brow=mix(m.palette.hairDark,'#422820',.72),mask=smoothPolygon(p.map(([x,y])=>[x,y-3]));
 path(g,mask,linear(g,l,t,r,b,[[0,mix(brow,'#96623e',.20)],[.4,brow],[1,'#2b1917']]));
 g.save();g.clip(mask);for(let j=0;j<70;j++){const x=l+(r-l)*j/69;path(g,`M${x} ${b} Q${x-3} ${(t+b)/2} ${x+5} ${t-5}`,null,rgba(j%3?'#b38b5f':'#221416',.17+j%5*.07),.6+j%3*.22);}g.restore();
}

function nose(g,m){
 const [x,y]=mid(m.coords.nose),[l,t,r,b]=bounds(m.coords.nose),w=clamp((r-l)*.52,25,35),skin=m.palette.skin,light=mix(skin,'#ffd4ad',.63),dark=mix(skin,'#7c392c',.57);
 glow(g,x-1,y-17,w*.6,41,light,.24);glow(g,x+w*.72,y+1,w*.49,24,dark,.19);glow(g,x-w*.70,y+9,w*.47,18,dark,.24);glow(g,x-7,y+4,w*.65,15,light,.64);
 path(g,`M${x-w*.76} ${y+13} Q${x-w*.39} ${y+5} ${x-w*.21} ${y+15} Q${x-w*.55} ${y+20} ${x-w*.76} ${y+13} Z M${x+w*.22} ${y+14} Q${x+w*.48} ${y+6} ${x+w*.76} ${y+12} Q${x+w*.66} ${y+19} ${x+w*.22} ${y+14} Z`,rgba('#4b2724',.77));
 const gold=m.palette.accent;g.beginPath();g.ellipse(x-w*.82,y+8,7,10,-.35,.53,5.42);g.strokeStyle=linear(g,x-w-7,y-5,x-w+8,y+17,[[0,'#81512a'],[.32,'#fff1b5'],[.56,gold],[1,'#97591d']]);g.lineWidth=3;g.stroke();
}
function mouth(g,m,mode){
 const [x,y]=mid(m.coords.mouth),[l,t,r,b]=bounds(m.coords.mouth),w=clamp((r-l)*.48,44,62),h=clamp((b-t)*.52,17,24),skin=m.palette.skin,lip=mix(m.palette.lip,'#b55c63',.20),dark=mix(lip,'#522429',.60),hi=mix(lip,'#ffc0a8',.48);
 if(mode==='rest'){
  const outline=smoothPolygon(m.coords.mouth),lipCenter=(l+r)/2,seamY=t+(b-t)*.47;
  path(g,outline,linear(g,0,t,0,b,[[0,mix(lip,hi,.48)],[.25,lip],[.45,dark],[.48,dark],[.65,hi],[.83,lip],[1,dark]]));
  g.save();g.clip(outline);
  path(g,`M${l} ${seamY-4} Q${lerp(l,lipCenter,.52)} ${seamY+2} ${lipCenter} ${seamY+1} Q${lerp(lipCenter,r,.62)} ${seamY+3} ${r} ${seamY-6}`,null,dark,2.3);
  glow(g,lipCenter-9,seamY+(b-t)*.25,(r-l)*.30,(b-t)*.16,'#ffbca3',.42);for(let j=0;j<34;j++){const xx=lerp(l,r,j/33);path(g,`M${xx} ${seamY+4} q1 5 0 11`,null,rgba(j%3?dark:hi,.10),.6);}g.restore();return;
 }
 g.save();g.translate(x,y);g.scale(w/53,h/22);const op=mode==='open'?24:mode==='rounded'?22:mode==='teeth'?10:mode==='smile'?4:0,ww=mode==='rounded'?34:mode==='pressed'?44:53,shift=mode==='frown'?7:mode==='smile'?-4:0;
 glow(g,0,25+op*.4,44,12,mix(skin,'#673126',.55),.35);
 if(op)path(g,`M-${ww} ${shift} C-25 -9 27 -9 ${ww} ${shift-2} Q28 ${op+15} 0 ${op+15} Q-29 ${op+14} -${ww} ${shift} Z`,'#371720');
 if(op>=10){path(g,`M-${ww*.72} 1 Q0 -2 ${ww*.72} 0 L${ww*.61} 10 Q0 15 -${ww*.61} 10 Z`,linear(g,0,0,0,12,[[0,'#c4aa99'],[.38,'#fff3df'],[1,'#ded1bd']]));}
 const upper=`M-${ww} ${shift} C-32 -8 -23 -19 -12 -18 Q-5 -18 0 -12 Q7 -20 16 -17 C34 -11 42 -3 ${ww} ${shift-2} C28 6 9 7 0 5 C-13 7 -30 4 -${ww} ${shift} Z`;
 const lower=`M-${ww} ${shift} Q-23 ${6+op} 0 ${5+op} Q24 ${6+op} ${ww} ${shift-2} C32 ${21+op} 14 ${27+op} 0 ${28+op} C-21 ${27+op} -38 ${19+op} -${ww} ${shift} Z`;
 path(g,upper,linear(g,0,-18,0,8,[[0,hi],[.3,lip],[.82,dark],[1,dark]]));path(g,lower,linear(g,0,5+op,0,29+op,[[0,dark],[.26,lip],[.54,hi],[.84,lip],[1,dark]]));
 glow(g,-12,17+op,28,8,'#ffbda3',.43);path(g,'M-20 -14 Q-9 -18 0 -12 Q8 -17 18 -15',null,rgba('#f4ae94',.55),1.3);
 if(!op)path(g,`M-${ww} ${shift} Q-30 6 0 5 Q28 8 ${ww} ${shift-2}`,null,dark,1.9);
 for(let j=0;j<25;j++){const xx=-34+j*2.8;path(g,`M${xx} ${10+op} q1 6 .5 10`,null,rgba(j%3?dark:hi,.12),.6);}
 g.restore();
}

// Tangent-oriented swept cross sections, anisotropic highlights and individual
// strands. Every lock is produced from geometry; no image texture is sampled.
function sections(points){
 const a=[];for(let i=0;i<points.length-1;i++)for(let k=0;k<24;k++){const t=k/24,t2=t*t,t3=t2*t,p=points[Math.max(0,i-1)],q=points[i],r=points[i+1],s=points[Math.min(points.length-1,i+2)];a.push([0,1,2].map(j=>.5*(2*q[j]+(-p[j]+r[j])*t+(2*p[j]-5*q[j]+4*r[j]-s[j])*t2+(-p[j]+3*q[j]-3*r[j]+s[j])*t3)));}a.push(points.at(-1));
 return a.map((v,i)=>{const p=a[Math.max(i-1,0)],q=a[Math.min(i+1,a.length-1)],dx=q[0]-p[0],dy=q[1]-p[1],n=Math.hypot(dx,dy)||1;return [v[0],v[1],Math.max(1,v[2]),-dy/n,dx/n];});
}
function lock(g,points,pal,seed){
 const s=sections(points),at=(p,u)=>[p[0]+u*p[2]*p[3],p[1]+u*p[2]*p[4]],rng=random(seed),root=mix(pal.hairDark,'#201211',.34),mid=mix(pal.hairLight,'#c3833c',.28),hi=mix(pal.hairLight,'#fff1bc',.86),dark=mix(root,mid,.08);
 const hull=new Path2D();hull.moveTo(...at(s[0],-1));for(const p of s)hull.lineTo(...at(p,-1));for(let i=s.length-1;i>=0;i--)hull.lineTo(...at(s[i],1));hull.closePath();
 g.save();g.shadowColor=rgba('#31180e',.44);g.shadowBlur=6;g.shadowOffsetX=3;g.shadowOffsetY=3;path(g,hull,root);g.restore();g.save();g.clip(hull);
 // Curvature-dependent narrow specular lobe; broad diffuse shading across each
 // lock, dark contacts between adjoining locks, brighter light-facing rim.
 for(let j=0;j<72;j++){
  const u=-1+2*j/72,v=u+.035,z=u+.014,band=new Path2D();band.moveTo(...at(s[0],u));for(const p of s)band.lineTo(...at(p,u));for(let i=s.length-1;i>=0;i--)band.lineTo(...at(s[i],v));band.closePath();
  const diffuse=Math.sqrt(Math.max(0,1-z*z))*.56+Math.exp(-(((z+.58)/.31)**2))*.30,shine=Math.exp(-(((z+.42)/.18)**2)),edge=Math.exp(-(((z+.93)/.10)**2));
  const c=mix(mix(dark,mid,diffuse),hi,clamp(shine*.98+edge*.74));
  const stops=Array.from({length:13},(_,i)=>{const t=i/12,highlight=.20+.25*Math.sin(t*7*Math.PI+.85)+.11*Math.cos(t*14*Math.PI+seed);return [t,t===0?root:t<.17?mix(root,c,.48+t*2.7):mix(c,hi,clamp(highlight)*(.45+shine*.55))];});
  path(g,band,linear(g,s[0][0],s[0][1],s.at(-1)[0],s.at(-1)[1],stops));
 }
 for(let i=0;i<285;i++){const u=rng()*1.94-.97,phase=rng()*8,delta=(rng()-.5)*.072,p=new Path2D();s.forEach((v,k)=>{const t=k/(s.length-1),q=at(v,clamp(u+delta*Math.sin(phase+t*13),-1,1));k?p.lineTo(...q):p.moveTo(...q);});path(g,p,null,rgba(i%4?root:hi,.045+rng()*.21),.20+rng()*.53);}
 g.restore();
 for(let i=0;i<7;i++){const u=(i%2?1:-1)*(1+i*.008),p=new Path2D();s.forEach((v,k)=>{const q=at(v,u+Math.sin(k*.11+i)*.019);k?p.lineTo(...q):p.moveTo(...q);});path(g,p,null,rgba(i%3?hi:root,.12),.5);}
}
function groom(g,m,kind,seed){
 const pal=m.palette,mirror=m.hairSide==='right',length=clamp(.76+m.hairFall*.12,.87,1.12),scale=m.headScale;
 g.save();if(mirror){g.translate(1040,0);g.scale(-1,1);}g.translate(520,252);g.scale(scale,1);g.translate(-520,-252);
 const rows=(list,offset)=>list.forEach((p,i)=>lock(g,p.map(([x,y,w])=>[x,y>330?330+(y-330)*length:y,w]),pal,seed+offset+i*71));
 if(kind==='back'){
  path(g,'M319 197 C315 65 410 15 531 18 C665 17 731 114 728 247 C731 365 716 469 678 530 C647 565 620 578 588 568 C496 543 401 578 320 535 C276 504 288 449 306 371 C321 299 301 265 319 197 Z',linear(g,285,12,725,560,[[0,mix(pal.hairDark,'#2b1915',.6)],[.38,pal.hairDark],[.68,mix(pal.hairLight,pal.hairDark,.56)],[1,pal.hairDark]]));
  rows([[[575,43,6],[664,92,41],[698,198,42],[677,316,38],[692,398,33],[669,488,31],[625,526,3]],[[590,68,6],[655,143,29],[660,243,32],[682,330,23],[663,397,22],[677,445,6]],[[420,86,9],[338,180,35],[339,284,40],[303,394,36],[332,474,26],[301,554,3]]],100);
 }
 if(kind==='front'){
  const cap=path(g,'M314 207 C310 115 352 43 426 27 C484 -1 565 11 617 35 C669 55 703 99 708 160 C713 207 695 247 682 258 C676 196 652 158 630 137 C596 99 573 92 550 92 C511 89 473 119 440 151 C413 180 391 225 377 277 C348 271 321 255 314 207 Z',linear(g,328,24,702,248,[[0,pal.hairLight],[.36,mix(pal.hairDark,pal.hairLight,.5)],[.6,pal.hairDark],[1,mix(pal.hairDark,pal.hairLight,.2)]]));
  g.save();g.clip(cap);
  for(let i=0;i<220;i++){const t=i/219,c=mix(pal.hairDark,pal.hairLight,.24+.37*Math.sin(t*Math.PI));path(g,`M${565+12*t} ${45+40*t} C${505-73*t} ${-4+77*t} ${370+28*t} ${25+46*t} ${318+64*t} ${254+24*t}`,null,rgba(c,.62),.6+i%5*.20);path(g,`M${579+25*t} ${44+53*t} C${642+25*t} ${36+40*t} ${708+8*t} ${97+55*t} ${686-3*t} ${248+10*t}`,null,rgba(c,.52),.65);}
  g.restore();
  rows([
   [[578,51,4],[515,34,22],[441,61,37],[379,135,49],[353,222,47],[359,279,35],[322,348,42],[315,411,37],[356,476,29],[349,533,17],[365,591,3]],
   [[565,68,4],[512,60,22],[454,96,36],[397,166,39],[386,235,30],[352,310,38],[359,373,39],[400,432,31],[394,495,25],[379,549,17],[410,616,3]],
   [[574,36,3],[504,28,19],[405,64,33],[345,155,32],[332,237,26],[313,311,22],[292,366,20],[296,410,6]],
   [[579,64,4],[632,86,23],[675,147,30],[683,224,25],[675,295,19],[691,342,21],[667,412,20],[642,450,4]]
  ],300);
  path(g,'M569 48 Q587 54 611 75',null,rgba(mix(pal.skin,pal.hairDark,.55),.8),1.7);
 }
 if(kind==='curl'){
  rows([
   [[356,313,5],[319,365,37],[304,433,42],[345,487,42],[350,548,32],[313,605,29],[341,660,24],[373,698,16],[354,752,3]],
   [[382,337,6],[359,408,31],[399,473,38],[421,534,35],[390,601,34],[402,661,25],[435,705,17],[407,775,3]],
   [[317,357,4],[290,413,27],[283,476,28],[299,538,21],[281,590,20],[305,655,13],[323,690,2]],
   [[402,447,3],[428,493,18],[432,550,25],[410,602,21],[433,650,18],[458,683,9],[447,710,2]]
  ],500);
 }
 g.restore();
}
export async function compilePhotoIllustration(frame,guide,recipe=newGlamRecipe(),options={}){
 const measured=measurePhotoIllustration(frame,guide,recipe,options),r=JSON.parse(JSON.stringify(recipe));r.palette=measured.palette;
 r.controls.headWidth=1;r.controls.chinLength=1;
 const base=await compileGlamCharacter(r,{sculptedMaterials:true}),rig=base.rig;
 const part=n=>rig.parts.find(p=>p.name===n),bone=n=>rig.bones.find(p=>p.name===n),replace=(n,draw,pivot,variants)=>{const p=part(n);Object.assign(p,render(draw));delete p.variants;delete p.performance;if(variants)p.variants=Object.fromEntries(Object.entries(variants).map(([k,fn])=>[k,render(fn)]));if(pivot)bone(n).pivot=pivot;};
 replace('head',g=>shadeFace(g,measured,r.palette.skin),[measured.chin[0],426]);
 for(let i=0;i<2;i++){const side=i?'r':'l',n='eye_'+side;replace(n,g=>eye(g,measured,i,'normal'),measured.pupils[i],Object.fromEntries(['closed','half','left','right','down'].map(k=>[k,g=>eye(g,measured,i,k)])));replace('brow_'+side,g=>brow(g,measured,i),mid(measured.coords['brow_'+side]));}
 replace('nose',g=>nose(g,measured),mid(measured.coords.nose));replace('mouth',g=>mouth(g,measured,'rest'),mid(measured.coords.mouth),Object.fromEntries(mouthShapes.slice(1).map(k=>[k,g=>mouth(g,measured,k)])));
 for(const [n,k,p] of [['hair_back','back',[520,210]],['hair_front','front',[520,74]],['hair_curl','curl',[345,355]]])replace(n,g=>groom(g,measured,k,r.seed),measured.hairSide==='right'?[1040-p[0],p[1]]:p);
 // Preserve normal rig motion with smaller root rotation and less extreme
 // shoulder excursion. The photo supplies no hidden-body measurements.
 const tracks=rig.animations.performance.tracks;for(const [n,t] of Object.entries(tracks))if(t.rotate)t.rotate=t.rotate.map(([at,v])=>[at,v*.55]);
 tracks.mouth.shape=[[0,0],[1,1],[1.45,3],[2,5],[2.45,0],[3,0]];
 rig.meta.photoIllustration={method:'photo-measured independent layered illustration',sourceSize:[frame.width,frame.height],measurements:measured,sourcePixelsCopied:0,concealedSurfaces:'painted inferred anatomy, wardrobe, scalp and hair; hidden appearance not measured'};
 if(r.components)rig.meta.photoIllustration.components=r.components;
 delete rig.meta.glamRecipe;rig.meta.tool='LS Native Photo Illustration';
 validateChibiRig(rig);const images=new Map();for(const art of chibiArtSources(rig))if(!images.has(art))images.set(art,await decodeLayer(art));const c=canvas();drawChibi(c.getContext('2d'),rig,images,W,H,0,{rest:true});
 return {rig,art:c.toDataURL('image/png'),receipt:{schema:'photo-illustration/1',parts:rig.parts.length,bones:rig.bones.length,expressionVariants:rig.parts.reduce((s,p)=>s+Object.keys(p.variants??{}).length,0),sourcePixelsCopied:0,sourceDerived:photoChibiRegions.length,concealedSurfaces:rig.meta.photoIllustration.concealedSurfaces}};
}

// Native Vision provides face measurements; the other regions are deliberately
// marked as a draft until reviewed by the artist. No detector is simulated
// when unavailable. Hair silhouettes are guesses, not detected segmentation.
export function draftIllustrationGuide(landmarks,{width,height}){
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1),validPoly=p=>Array.isArray(p)&&p.length>=3&&p.every(point);
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<64||height<64||!Array.isArray(landmarks?.eyes)||landmarks.eyes.length!==2||!landmarks.eyes.every(point)||!validPoly(landmarks.contour)||!validPoly(landmarks.nose)||!validPoly(landmarks.outerLips)||!Array.isArray(landmarks.lids)||landmarks.lids.length!==2||!landmarks.lids.every(validPoly))throw Error('No valid on-device landmark result. Use the reviewed outline tool.');
 const pair=landmarks.eyes.map((p,i)=>({p,lid:landmarks.lids[i]})).sort((a,b)=>a.p[0]-b.p[0]),L=pair[0].p,R=pair[1].p,D=R[0]-L[0],cy=(L[1]+R[1])/2,cx=(L[0]+R[0])/2;
 if(D<.035||Math.abs(L[1]-R[1])>.15)throw Error('Review an upright single face.');
 const chin=landmarks.contour.reduce((best,p)=>p[1]>best[1]?p:best),dy=chin[1]-cy;
 if(dy<.045)throw Error('Check the chin and eyes manually.');
 const [l,top,r,b]=bounds(landmarks.contour),crown=[cx,clamp(cy-dy*1.4,0,.9)],a=(x,y)=>[clamp(x,.001,.999),clamp(y,.001,.999)];
 const jaw=landmarks.contour.slice();if(jaw[0][0]>jaw.at(-1)[0])jaw.reverse();
 const head=[...jaw,a(r,cy-dy*.65),a(cx+ D*.60,cy-dy*1.02),a(cx,cy-dy*1.2),a(cx-D*.60,cy-dy*1.02),a(l,cy-dy*.65)];
 const eyebrow=p=>{const [x,y,X,Y]=bounds(p),gap=(Y-y)*.65;return [a(x,y-gap),a((x+X)/2,y-gap*1.7),a(X,y-gap),a(X,y-gap*.21),a((x+X)/2,y-gap*.70),a(x,y-gap*.20)];};
 const regions={head,hair_front:[a(l-D*.30,cy+dy*.72),a(l-D*.32,cy-dy*.36),a(cx-D*.72,crown[1]+dy*.12),a(cx,crown[1]),a(cx+D*.83,crown[1]+dy*.13),a(r+D*.25,cy-dy*.33),a(r+D*.22,cy+dy*.40),a(r,cy+dy*.30),a(cx+D*.56,cy-dy*.77),a(cx,cy-dy*1.06),a(cx-D*.58,cy-dy*.74),a(l,cy+dy*.68)],
 hair_curl:[a(l-D*.34,cy+dy*.48),a(l+D*.10,cy+dy*.52),a(l+D*.02,cy+dy*1.55),a(l+D*.19,cy+dy*2.5),a(l-D*.34,cy+dy*2.8),a(l-D*.53,cy+dy*1.6)],
 hair_back:[a(r-D*.08,cy+dy*.20),a(r+D*.26,cy+dy*.21),a(r+D*.32,cy+dy*1.30),a(r+D*.70,cy+dy*1.74),a(r+D*.10,cy+dy*1.55),a(r-D*.06,cy+dy*.86)],
 eye_l:pair[0].lid,eye_r:pair[1].lid,brow_l:eyebrow(pair[0].lid),brow_r:eyebrow(pair[1].lid),nose:landmarks.nose,mouth:landmarks.outerLips};
 return validatePhotoChibiGuide({format:'lightek.photo-chibi',version:1,leftPupil:L,rightPupil:R,chin,crown,eyeScale:1.27,headScale:1,brightness:1.18,regions});
}

