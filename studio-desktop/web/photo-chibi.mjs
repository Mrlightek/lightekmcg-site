// Native 2D photo chibi compiler. The source photo is local and never sent
// to a service. Reviewed contours are reusable, editable authoring inputs.
import {compileGlamCharacter,newGlamRecipe} from './glam-character.mjs';
import {drawChibi,chibiArtSources,validateChibiRig} from './chibi-rig.mjs';
import {decodeLayer} from './chibi-layered.mjs';
import {mouthShapes} from './performance-library.mjs';
export const photoChibiRegions=['head','hair_front','hair_curl','hair_back','eye_l','eye_r','brow_l','brow_r','nose','mouth'];
export const photoChibiRegionLabels={head:'Face and chin (include forehead; hair is separate)',hair_front:'Hair cap / side part',hair_curl:'Long viewer-left lock',hair_back:'Viewer-right lock',eye_l:'Viewer-left eye including lashes',eye_r:'Viewer-right eye including lashes',brow_l:'Viewer-left brow',brow_r:'Viewer-right brow',nose:'Nose and nostrils',mouth:'Upper and lower lips'};
const W=1024,H=1536,clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const cn=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const point=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
const area=p=>Math.abs(p.reduce((v,a,i)=>{const b=p[(i+1)%p.length];return v+a[0]*b[1]-b[0]*a[1];},0)/2);
const mean=p=>[p.reduce((s,v)=>s+v[0],0)/p.length,p.reduce((s,v)=>s+v[1],0)/p.length];
export function validatePhotoChibiGuide(g){
 if(g?.format!=='lightek.photo-chibi'||g.version!==1||!point(g.leftPupil)||!point(g.rightPupil)||!point(g.chin)||!point(g.crown)||!g.regions||!Number.isFinite(g.eyeScale)||g.eyeScale<1||g.eyeScale>1.65||!Number.isFinite(g.headScale)||g.headScale<.85||g.headScale>1.2||!Number.isFinite(g.brightness)||g.brightness<.85||g.brightness>1.5)throw Error('Complete the five photo settings and four alignment marks.');
 if(g.rightPupil[0]-g.leftPupil[0]<.035||g.chin[1]-Math.max(g.leftPupil[1],g.rightPupil[1])<.045||g.crown[1]>=Math.min(g.leftPupil[1],g.rightPupil[1])-.045)throw Error('Use an upright front-facing photo and review the alignment marks.');
 for(const n of photoChibiRegions){const p=g.regions[n];if(!Array.isArray(p)||p.length<3||p.length>160||!p.every(point)||area(p)<.000015)throw Error('Trace '+photoChibiRegionLabels[n]+'.');}
 return g;
}
export const blankPhotoChibiGuide=()=>({format:'lightek.photo-chibi',version:1,leftPupil:null,rightPupil:null,chin:null,crown:null,eyeScale:1.27,headScale:1,brightness:1.18,regions:{}});
function mask(w,h,poly,feather=0){
 const c=cn(w,h),g=c.getContext('2d');g.fillStyle='white';g.beginPath();poly.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();
 if(!feather)return c;const s=cn(w,h),a=s.getContext('2d');a.filter='blur('+feather+'px)';a.drawImage(c,0,0);return s;
}
function toPixels(p,w,h){return p.map(([x,y])=>[x*w,y*h]);}
function box(p){return [Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))];}
function crop(c){
 const g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data;let l=c.width,t=c.height,r=-1,b=-1;
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(d[(y*c.width+x)*4+3]>2){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}
 if(r<l)throw Error('Photo plate has no visible pixels.');
 const w=r-l+1,h=b-t+1,q=cn(w,h);q.getContext('2d').drawImage(c,l,t,w,h,0,0,w,h);return{art:q.toDataURL('image/png'),x:l,y:t,w,h};
}
function tone(frame,amount){
 const c=cn(frame.width,frame.height),g=c.getContext('2d');g.putImageData(frame,0,0);
 const soft=cn(c.width,c.height),s=soft.getContext('2d');s.filter='blur(1.2px)';s.drawImage(c,0,0);const a=g.getImageData(0,0,c.width,c.height),b=s.getImageData(0,0,c.width,c.height),d=a.data;
 for(let i=0;i<d.length;i+=4){const lum=.299*d[i]+.587*d[i+1]+.114*d[i+2];for(let k=0;k<3;k++){const v=d[i+k],polished=v*.83+b.data[i+k]*.17+(v-lum)*.10;d[i+k]=clamp(255*Math.pow(clamp(polished/255,0,1),1/amount),0,255);}}
 g.putImageData(a,0,0);return c;
}
// Inpaint facial feature holes with the actual nearby complexion. Work from
// the edge inward in a bounded mask, then relax the interior. Feature artwork
// is taken from the untouched photograph, so these plates are not duplicates.
function underpaint(src,polygons){
 const w=src.width,h=src.height,c=cn(w,h),g=c.getContext('2d');g.drawImage(src,0,0);
 const im=g.getImageData(0,0,w,h),d=im.data;
 for(const poly of polygons){
  const [ax,ay,bx,by]=box(poly),l=clamp(Math.floor(ax-9),1,w-2),t=clamp(Math.floor(ay-9),1,h-2),r=clamp(Math.ceil(bx+9),1,w-2),b=clamp(Math.ceil(by+9),1,h-2);
  const ww=r-l+1,hh=b-t+1,local=mask(ww,hh,poly.map(([x,y])=>[x-l,y-t]),3),m=local.getContext('2d').getImageData(0,0,ww,hh).data;
  const hole=new Uint8Array(ww*hh),work=new Float32Array(ww*hh*3);
  for(let y=0;y<hh;y++)for(let x=0;x<ww;x++){const i=y*ww+x,si=((t+y)*w+l+x)*4;hole[i]=m[i*4+3]>20?1:0;for(let k=0;k<3;k++)work[i*3+k]=d[si+k];}
  // nearest valid samples in four directions provide an initial skin field
  for(let y=1;y<hh-1;y++)for(let x=1;x<ww-1;x++){const i=y*ww+x;if(!hole[i])continue;const vals=[0,0,0];let den=0;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){let X=x,Y=y,dist=0;do{X+=dx;Y+=dy;dist++;}while(X>0&&Y>0&&X<ww-1&&Y<hh-1&&hole[Y*ww+X]);const weight=1/dist;den+=weight;for(let k=0;k<3;k++)vals[k]+=weight*work[(Y*ww+X)*3+k];}for(let k=0;k<3;k++)work[i*3+k]=vals[k]/den;}
  for(let it=0;it<24;it++)for(let y=1;y<hh-1;y++)for(let x=1;x<ww-1;x++){const i=y*ww+x;if(!hole[i])continue;for(let k=0;k<3;k++)work[i*3+k]=(work[(i-1)*3+k]+work[(i+1)*3+k]+work[(i-ww)*3+k]+work[(i+ww)*3+k])/4;}
  for(let y=0;y<hh;y++)for(let x=0;x<ww;x++){const i=y*ww+x;if(!hole[i])continue;const si=((t+y)*w+l+x)*4,alpha=clamp(m[i*4+3]/180,0,1);for(let k=0;k<3;k++)d[si+k]=d[si+k]*(1-alpha)+work[i*3+k]*alpha;}
 }
 g.putImageData(im,0,0);return c;
}
function rgbAt(frame,x,y){const i=(clamp(Math.round(y),0,frame.height-1)*frame.width+clamp(Math.round(x),0,frame.width-1))*4;return '#'+[0,1,2].map(k=>frame.data[i+k].toString(16).padStart(2,'0')).join('');}
export async function compilePhotoChibi(frame,guide,recipe=newGlamRecipe()){
 const g=validatePhotoChibiGuide(guide);if(!frame?.data||!Number.isInteger(frame.width)||!Number.isInteger(frame.height)||frame.width<64||frame.height<64||frame.width>1700||frame.height>1700||frame.data.length!==frame.width*frame.height*4)throw Error('Photo must be 64–1700 pixels per side.');
 const w=frame.width,h=frame.height,P=Object.fromEntries(photoChibiRegions.map(n=>[n,toPixels(g.regions[n],w,h)])),source=tone(frame,g.brightness),sourceFrame=source.getContext('2d').getImageData(0,0,w,h);
 const left=[g.leftPupil[0]*w,g.leftPupil[1]*h],right=[g.rightPupil[0]*w,g.rightPupil[1]*h],center=[(left[0]+right[0])/2,(left[1]+right[1])/2],chin=g.chin[1]*h,crown=g.crown[1]*h;
 const sx=150/(right[0]-left[0])*g.headScale,sy=400/(chin-crown)*g.headScale,tx=520-center[0]*sx,ty=430-chin*sy;
 const map=([x,y])=>[x*sx+tx,y*sy+ty];
 // Color-match the inferred editable body to the actual portrait complexion.
 const r=JSON.parse(JSON.stringify(recipe)),skinPoint=[center[0]+(right[0]-left[0])*.56,center[1]+(chin-center[1])*.34];r.palette.skin=rgbAt(sourceFrame,...skinPoint).replace(/#[0-9a-f]{6}/,hex=>"#"+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*.87).toString(16).padStart(2,"0")).join(""));r.controls.headWidth=1;r.controls.chinLength=1;
 const base=await compileGlamCharacter(r),rig=base.rig,part=n=>rig.parts.find(v=>v.name===n),bone=n=>rig.bones.find(v=>v.name===n);
 const features=['eye_l','eye_r','brow_l','brow_r','nose','mouth'],clean=underpaint(source,features.map(n=>P[n]));
 function plate(n,src=source,scaleX=1,scaleY=scaleX,offset=[0,0],warped=null){
  const poly=P[n],piv=mean(poly),[dx,dy]=map(piv),[l,t,R,B]=box(poly),x=Math.max(0,Math.floor(l-10)),y=Math.max(0,Math.floor(t-10)),rw=Math.min(w-x,Math.ceil(R-x+10)),rh=Math.min(h-y,Math.ceil(B-y+10));
  const q=cn(rw,rh),a=q.getContext('2d');a.drawImage(src,x,y,rw,rh,0,0,rw,rh);a.globalCompositeOperation='destination-in';a.drawImage(mask(rw,rh,poly.map(([px,py])=>[px-x,py-y]),n==='head'||n.startsWith('hair')?1.3:3),0,0);
  const dest=cn(W,H),d=dest.getContext('2d');d.imageSmoothingEnabled=true;d.imageSmoothingQuality='high';d.translate(dx+offset[0],dy+offset[1]);d.scale(sx*scaleX,sy*scaleY);d.translate(-piv[0],-piv[1]);d.drawImage(q,x,y);d.resetTransform();if(warped)warped(d,[dx,dy]);return crop(dest);
 }
 // Keep the painted complete scalp below the source face. The photographic
 // face has independently reconstructed eye, lip and nose underpainting.
 const old=part('head'),head=cn(W,H),hc=head.getContext('2d');const oldImage=await decodeLayer(old.art);
 hc.drawImage(oldImage,old.x,old.y,old.w,old.h);
 const ph=plate('head',clean);hc.drawImage(await decodeLayer(ph.art),ph.x,ph.y,ph.w,ph.h);Object.assign(old,crop(head));delete old.variants;delete old.performance;
 for(const n of ['hair_front','hair_curl','hair_back',...features]){
  const p=part(n),pivot=map(mean(P[n]));Object.assign(p,plate(n,source,n.startsWith('eye')?g.eyeScale:1,n.startsWith('eye')?g.eyeScale*1.12:1));
  bone(n).pivot=pivot.map((v,i)=>clamp(v,0,i?H:W));
  if(n.startsWith('hair')){p.z=n==='hair_front'?45:n==='hair_curl'?46:44;p.depth=(p.z+100)/200;}
  if(n.startsWith('eye')){
   const open={art:p.art,x:p.x,y:p.y,w:p.w,h:p.h},[px,py]=pivot,[x1,y1,x2,y2]=box(P[n]),width=(x2-x1)*sx*g.eyeScale*.84;
   const closed=cn(W,H),cg=closed.getContext('2d');cg.lineCap='round';cg.strokeStyle='#3b2424';cg.lineWidth=4;cg.beginPath();cg.moveTo(px-width/2,py);cg.quadraticCurveTo(px,py+12,px+width/2,py-3);cg.stroke();
   const half=plate(n,source,g.eyeScale,g.eyeScale*.55);
   p.variants={closed:crop(closed),half,left:plate(n,source,g.eyeScale,g.eyeScale*1.12,[-3,0]),right:plate(n,source,g.eyeScale,g.eyeScale*1.12,[3,0]),down:plate(n,source,g.eyeScale,g.eyeScale*1.12,[0,3])};
   Object.assign(p,open);
  }
  if(n==='mouth'){
   const [cx,cy]=pivot,bb=box(P[n]),width=(bb[2]-bb[0])*sx*.82,ht=(bb[3]-bb[1])*sy;
   p.variants={};for(const shape of mouthShapes.slice(1)){
    const open=shape==='open'?1:shape==='rounded'?.8:shape==='teeth'?.48:0;
    if(!open){p.variants[shape]=plate(n,source,shape==='smile'?1.08:shape==='pressed'?.87:1,shape==='pressed'?.60:shape==='frown'?.88:1,shape==='frown'?[0,4]:[0,0]);continue;}
    const q=cn(W,H),a=q.getContext('2d');const baseLip=plate(n,source,shape==='rounded'?.70:1,1+open*.35);a.drawImage(await decodeLayer(baseLip.art),baseLip.x,baseLip.y,baseLip.w,baseLip.h);a.fillStyle='#32161b';a.beginPath();a.ellipse(cx,cy,width*(shape==='rounded'?.27:.42),ht*.24*open+2,0,0,Math.PI*2);a.fill();if(shape==='teeth'||shape==='open'){a.fillStyle='#f8dfce';a.beginPath();a.ellipse(cx,cy-ht*.10,width*.35,ht*.08,0,0,Math.PI*2);a.fill();}p.variants[shape]=crop(q);
   }
  }
 }
 // Lift the earrings to the reconstructed face and keep their independent rig.
 // Existing painted earrings are kept as independently editable accessories;
 // a source earring can be removed by excluding it from the hair/face trace.
 rig.meta.photoChibi={guide:JSON.parse(JSON.stringify(g)),sourceSize:[w,h],sourceDerived:photoChibiRegions,concealedSurfaces:'inferred painted scalp, body and garment; source facial features locally underpainted',method:'guided 2D photo texture and painted plates'};
 delete rig.meta.glamRecipe;rig.meta.tool='LS native photo chibi creator';
 validateChibiRig(rig);const images=new Map();for(const art of chibiArtSources(rig))if(!images.has(art))images.set(art,await decodeLayer(art));const c=cn(W,H);drawChibi(c.getContext('2d'),rig,images,W,H,0,{rest:true});
 return{rig,art:c.toDataURL('image/png'),receipt:{schema:'photo-chibi/1',parts:rig.parts.length,bones:rig.bones.length,sourceDerived:photoChibiRegions.length,expressionVariants:rig.parts.reduce((s,p)=>s+Object.keys(p.variants??{}).length,0),reviewedContours:true,concealedSurfaces:rig.meta.photoChibi.concealedSurfaces}};
}

// For approved illustrations: retain original neutral pixels and reconstruct
// only the small concealed facial regions necessary for blinking and speech.
// The larger cutouts retain visible-pixel seams rather than inventing detail.
export async function addIllustratedExpressions(sourceArt,traced,profile,{preserveNeutral=false}={}){
 const im=await decodeLayer(sourceArt),w=im.naturalWidth,h=im.naturalHeight,rig=traced.rig;
 const featureNames=['eye_l','eye_r','mouth'],optional=['brow_l','brow_r','nose'];
 const find=n=>rig.parts.find(p=>p.name===n),spec=n=>profile.parts.find(p=>p.name===n);
 if(!find('head')||featureNames.some(n=>!find(n)||!spec(n)))return traced;
 // The actual visible-owner plates are immutable at neutral. Underpainting
 // may only be used while a local facial expression reveals hidden pixels.
 const visible=preserveNeutral?new Map(rig.parts.map(p=>[p.name,{art:p.art,x:p.x,y:p.y,w:p.w,h:p.h}])):null;
 const names=[...featureNames,...optional.filter(n=>find(n)&&spec(n))],src=cn(w,h),sg=src.getContext('2d');sg.drawImage(im,0,0);
 const clean=underpaint(src,names.map(n=>spec(n).polygon)),head=find('head'),headMask=cn(w,h),hm=headMask.getContext('2d');hm.drawImage(await decodeLayer(head.art),head.x,head.y,head.w,head.h);
 for(const n of names){const p=find(n);hm.drawImage(await decodeLayer(p.art),p.x,p.y,p.w,p.h);}
 const repaired=cn(w,h),rg=repaired.getContext('2d');rg.drawImage(clean,0,0);rg.globalCompositeOperation='destination-in';rg.drawImage(headMask,0,0);Object.assign(head,crop(repaired));
 // Seam-support raster can duplicate an eye or lip into an adjacent nose,
 // brow or hair plate. Remove those duplicates before building variations.
 // In the neutral frame the original feature remains on its own layer.
 for(const p of rig.parts){
  if(p.name==='head')continue;
  const q=cn(p.w,p.h),c=q.getContext('2d');c.drawImage(await decodeLayer(p.art),0,0);c.globalCompositeOperation='destination-out';
  for(const n of featureNames){if(p.name===n)continue;const poly=spec(n).polygon,[l,t,R,B]=box(poly);if(R<p.x||B<p.y||l>p.x+p.w||t>p.y+p.h)continue;
   c.drawImage(mask(p.w,p.h,poly.map(([x,y])=>[x-p.x,y-p.y])),0,0);
  }c.globalCompositeOperation='source-over';const v=crop(q);p.art=v.art;p.x+=v.x;p.y+=v.y;p.w=v.w;p.h=v.h;
 }
 for(const n of featureNames){
  const p=find(n),art=await decodeLayer(p.art),bone=rig.bones.find(b=>b.name===n),[x,y]=bone.pivot;
  const variant=(scaleX,scaleY,dx=0,dy=0,paint=null)=>{const q=cn(w,h),g=q.getContext('2d');g.translate(x+dx,y+dy);g.scale(scaleX,scaleY);g.translate(-x,-y);g.drawImage(art,p.x,p.y,p.w,p.h);g.resetTransform();if(paint)paint(g);return crop(q);};
  if(n.startsWith('eye')){
   const q=cn(w,h),g=q.getContext('2d');g.strokeStyle='#3b211c';g.lineWidth=Math.max(2,p.h*.07);g.lineCap='round';g.beginPath();g.moveTo(x-p.w*.38,y);g.quadraticCurveTo(x,y+p.h*.17,x+p.w*.38,y-p.h*.07);g.stroke();
   p.variants={closed:crop(q),half:variant(1,.55),left:variant(1,1,-2),right:variant(1,1,2),down:variant(1,1,0,2)};
  }else{
   p.variants={smile:variant(1.06,1),frown:variant(.97,.82,0,3),pressed:variant(.9,.55)};
   // Use the actual traced lip dimensions, not the seam-expanded
   // layer bounds. Keep the source lips; shade the inferred opening.
   const [L,T,R,B]=box(spec('mouth').polygon),mw=R-L,mh=B-T;
   for(const n of ['open','rounded','teeth'])p.variants[n]=variant(n==='rounded'?.82:1,n==='open'?1.18:1.04,0,0,g=>{
    const rx=mw*(n==='rounded'?.20:.29),ry=mh*(n==='open'?.24:n==='rounded'?.20:.13),cy=y+mh*.035;
    g.save();g.beginPath();g.moveTo(x-rx,cy);g.bezierCurveTo(x-rx*.65,cy-ry,x+rx*.64,cy-ry,x+rx,cy);g.bezierCurveTo(x+rx*.7,cy+ry,x-rx*.64,cy+ry,x-rx,cy);g.closePath();g.clip();
    const cavity=g.createLinearGradient(x,cy-ry,x,cy+ry);cavity.addColorStop(0,'#24151a');cavity.addColorStop(.62,'#401c25');cavity.addColorStop(1,'#753843');g.fillStyle=cavity;g.fillRect(x-rx,cy-ry,rx*2,ry*2);
    if(n!=='rounded'){
     const teeth=g.createLinearGradient(x,cy-ry,x,cy);teeth.addColorStop(0,'#bda99c');teeth.addColorStop(.65,'#e6d7c6');teeth.addColorStop(1,'#c0a99a');
     g.fillStyle=teeth;g.beginPath();g.moveTo(x-rx*.78,cy-ry);g.quadraticCurveTo(x,cy-ry*.92,x+rx*.78,cy-ry);g.quadraticCurveTo(x+rx*.72,cy-ry*.13,x,cy-ry*.08);g.quadraticCurveTo(x-rx*.69,cy-ry*.13,x-rx*.78,cy-ry);g.fill();
    }
    g.restore();
   });
  }
 }
 const duration=3,tracks={};for(const b of rig.bones){const rotations={head:1.15,hair_front:.7,hair_curl:-1.1,hair_back:.65,forearm_l:-3.5,forearm_r:3,hand_l:1.5,hand_r:-1.5};if(rotations[b.name])tracks[b.name]={rotate:[[0,0],[1,rotations[b.name]],[2,-rotations[b.name]*.45],[3,0]]};}
 for(const n of ['eye_l','eye_r'])tracks[n]={scale:[[0,1,1],[.7,1,1],[.83,1,.08],[.98,1,1],[3,1,1]]};tracks.mouth={shape:[[0,0],[1,1],[1.45,3],[2,5],[2.45,0],[3,0]]};
 rig.animations={...rig.animations,performance:{duration,loop:false,tracks}};rig.clips=[{name:'performance',start:0,duration}];rig.meta.expressionUnderpainting='local facial fill from neighboring illustration pixels; other occlusions remain limited';
 if(visible){for(const p of rig.parts){const original=visible.get(p.name);if(p.art!==original.art||p.x!==original.x||p.y!==original.y)p.expressionBase={art:p.art,x:p.x,y:p.y,w:p.w,h:p.h};Object.assign(p,original);}rig.meta.neutralVisiblePlates=true;}
 validateChibiRig(rig);const images=new Map();for(const url of chibiArtSources(rig))if(!images.has(url))images.set(url,await decodeLayer(url));const neutral=cn(w,h);drawChibi(neutral.getContext('2d'),rig,images,w,h,0,{rest:true});return{rig,art:neutral.toDataURL('image/png'),receipt:{...traced.receipt,expressionVariants:16,facialUnderpaint:true}};
}
