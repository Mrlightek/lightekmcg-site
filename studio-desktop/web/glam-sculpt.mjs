// Artist-reviewed normalized 3D contour guide. Coordinates, not reference
// pixels, are installed into the existing independently painted semantic actor.
export const sculptRoles=['head','eye_R','eye_L','iris_R','iris_L','lash_R','lash_L','brow_R','brow_L','nose','upper_lip','lower_lip'];
const allowed=new Set([...sculptRoles,'ear_R','ear_L','earring_R','earring_L','hair_front','hair_back','hair_curl']);
const point=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))/2;
export function validateGlamSculpt(g){
 if(!g||g.schema!=='glamour-sculpt/1'||!Array.isArray(g.regions)||g.regions.length>allowed.size||g.regions.length<sculptRoles.length)throw Error('Invalid 3D contour guide.');
 const seen=new Set();
 for(const r of g.regions){
  if(!r||!allowed.has(r.role)||seen.has(r.role)||!point(r.pivot)||!Array.isArray(r.polygon)||r.polygon.length<3||r.polygon.length>128||!r.polygon.every(point)||area(r.polygon)<1e-6)throw Error('Invalid 3D sculpt region: '+r?.role);
  seen.add(r.role);
 }
 if(g.noseHoop!==undefined){const n=g.noseHoop;if(!n||!point(n.center)||!Number.isFinite(n.radius)||n.radius<.003||n.radius>.025||!Number.isFinite(n.tube)||n.tube<.0003||n.tube>n.radius*.35)throw Error('Invalid sculpt nose hoop.');}
 if(sculptRoles.some(k=>!seen.has(k)))throw Error('The 3D contour guide needs every face region.');
 return g;
}
const bounds=p=>[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))];
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const tint=(h,t,to)=>'rgb('+rgb(h).map((v,k)=>Math.round(v+(rgb(to)[k]-v)*t)).join(',')+')';
const roundContour=p=>p.flatMap((a,i)=>{const b=p[(i+1)%p.length];return [[a[0]*.82+b[0]*.18,a[1]*.82+b[1]*.18],[a[0]*.18+b[0]*.82,a[1]*.18+b[1]*.82]];});
const path=(g,p,w,h)=>{g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x*w,y*h):g.moveTo(x*w,y*h));g.closePath();};
export async function installGlamSculpt(actor,recipe){
 if(!recipe.sculpt)return actor;
 const g=validateGlamSculpt(recipe.sculpt),[W,H]=actor.modelGuide.sourceSize;
 const regions=actor.modelGuide.guide.regions,palette=recipe.palette;
 // Keep original absolute photo measurements and independently authored
 // palette. Warp the local plate art from its prior extent into the target
 // silhouette. Head/eyebrow pigment is generated directly; no reference raster.
 for(const original of g.regions){
  const r=structuredClone(original);
  // Round the measured brow outline without replacing its rise/arch.
  if(r.role.startsWith('brow_'))r.polygon=roundContour(r.polygon);
  const index=regions.findIndex(v=>v.role===r.role),layer=actor.layers[r.role];
  if(index<0||!layer)throw Error('3D contour has no authored component: '+r.role);
  const from=bounds(regions[index].polygon),to=bounds(r.polygon);
  const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d');
  path(ctx,r.polygon,W,H);ctx.clip();
  const [l,t,b,v]=to, x=l*W,y=t*H,w=(b-l)*W,h=(v-t)*H;
  if(r.role==='head'){
   ctx.fillStyle=palette.skin;ctx.fillRect(0,0,W,H);
   // Color, not highlights: a subtle warm malar pigment and orbital makeup.
   const glow=(cx,cy,rx,ry,color,alpha)=>{ctx.save();ctx.translate(cx,cy);ctx.scale(rx,ry);const a=ctx.createRadialGradient(0,0,0,0,0,1);a.addColorStop(0,color);a.addColorStop(1,'transparent');ctx.globalAlpha=alpha;ctx.fillStyle=a;ctx.fillRect(-1,-1,2,2);ctx.restore();};
   for(const side of ['R','L']){
    const e=g.regions.find(q=>q.role==='eye_'+side),p=e.pivot;
    glow(p[0]*W,p[1]*H-8,w*.23,h*.11,tint(palette.skin,.66,'#46201d'),.52);
    glow(p[0]*W+(side==='R'?-8:8),p[1]*H+h*.14,w*.23,h*.14,tint(palette.skin,.36,'#e55a45'),.44);
   }
  }else if(r.role.startsWith('brow_')){
   const tone=tint(palette.hairDark,.16,palette.skin),a=ctx.createLinearGradient(x,y,x+w,y+h);a.addColorStop(0,tint(palette.hairDark,.42,palette.skin));a.addColorStop(.55,tone);a.addColorStop(1,tint(palette.hairDark,.15,palette.skin));ctx.globalAlpha=.65;ctx.fillStyle=a;ctx.fillRect(0,0,W,H);
   ctx.lineWidth=.65;ctx.strokeStyle=tint(palette.hairDark,.3,palette.skin);
   for(let i=0;i<55;i++){const u=i/54;ctx.globalAlpha=.27;ctx.beginPath();ctx.moveTo(x+u*w,y+h*.85);ctx.quadraticCurveTo(x+u*w+w*.04,y+h*.52,x+u*w+w*.09,y+h*.12);ctx.stroke();}
  }else if(r.role==='upper_lip'||r.role==='lower_lip'){
   // Cosmetic pigment only: volumetric geometry and specular response make
   // the highlight. No dark painted mouth slit or baked highlight is reused.
   const a=ctx.createLinearGradient(0,y,0,y+h),upper=r.role==='upper_lip';
   a.addColorStop(0,tint(palette.lip,upper?.18:.07,palette.hairDark));
   a.addColorStop(.55,tint(palette.lip,upper?.06:.12,upper?palette.hairDark:palette.skin));
   a.addColorStop(1,tint(palette.lip,.14,palette.skin));
   ctx.fillStyle=a;ctx.fillRect(0,0,W,H);
  }else{
   const im=new Image();im.src=layer.art;await im.decode();
   // Hair is a continuous volumetric guide: ensure the base pigment spans
   // its full independently specified shape, even where the old plate was transparent.
   if(r.role.startsWith('hair_')){ctx.fillStyle=r.role==='hair_back'?palette.hairDark:palette.hairLight;ctx.fillRect(x,y,w,h);}
   if(r.role.startsWith('iris_')){ctx.fillStyle=palette.iris;ctx.fillRect(x,y,w,h);}
   ctx.drawImage(im,from[0]*W,from[1]*H,(from[2]-from[0])*W,(from[3]-from[1])*H,x,y,w,h);
  }
  layer.art=c.toDataURL('image/png');layer.joint.pivot=[...r.pivot];regions[index]=structuredClone(r);c.width=c.height=1;
 }
 actor.modelGuide.sculpt=structuredClone(g);return actor;
}
