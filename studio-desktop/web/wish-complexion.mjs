// Connected complexion from measured semantic skin, not a projected side
// photograph. Preserve visible facial feature pigment separately; never
// extend hair, jewelry, fabric, or untrusted cutout underpaint into skin.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const median=a=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)];};
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
async function layers(actor,roles,box,w,h){
 const c=canvas(w,h),g=c.getContext('2d',{willReadFrequently:true});
 for(const r of roles){
  const art=actor.layers[r]?.art;if(!art)continue;
  const im=new Image();im.src=art;await im.decode();
  const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
  g.drawImage(im,box[0]*iw,box[1]*ih,(box[2]-box[0])*iw,(box[3]-box[1])*ih,0,0,w,h);
 }
 return g.getImageData(0,0,w,h).data;
}
function estimate(raw,exclusion,w,h){
 // Robust central skin sample. Chromaticity is learned from this source,
 // not a fixed skin-color or brightness threshold.
 const rgb=[[],[],[]];for(let y=Math.floor(h*.14);y<h*.86;y+=2)for(let x=Math.floor(w*.12);x<w*.88;x+=2){
  const i=(y*w+x)*4;if(raw[i+3]<220||exclusion[i+3]>90)continue;
  for(let k=0;k<3;k++)rgb[k].push(raw[i+k]);
 }
 // A visible skin sample must exist; never silently use a hardcoded race-
 // or tone-specific palette on a missing source.
 if(rgb[0].length<12)throw Error('Insufficient measured skin pigment for continuous complexion.');
 return rgb.map(median);
}
function skinMatch(rgb,seed){
 const sum=rgb.reduce((a,b)=>a+b,0),s=seed.reduce((a,b)=>a+b,0),L=lum(rgb),S=lum(seed);
 if(sum<1||s<1||L<Math.max(4,S*.31)||L>Math.min(255,S*1.72+16))return false;
 const delta=Math.hypot(...rgb.map((v,i)=>v/sum-seed[i]/s));
 return delta<.115;
}
function field(raw,exclusion,seed,w,h){
 const valid=new Uint8Array(w*h),sum=Array.from({length:h},()=>[0,0,0,0]);let accepted=0,rejected=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,j=i*4,c=[raw[j],raw[j+1],raw[j+2]];
  if(raw[j+3]<170)continue;
  if(exclusion[j+3]>100||!skinMatch(c,seed)){rejected++;continue;}
  valid[i]=1;accepted++;for(let k=0;k<3;k++)sum[y][k]+=c[k];sum[y][3]++;
 }
 if(!accepted)return {valid,coverage:new Float32Array(w*h),rows:Array.from({length:h},()=>seed.slice()),accepted,rejected};
 const rows=Array.from({length:h},(_,y)=>{
  const accum=[0,0,0];let weight=0;
  // Wide, smooth row statistic avoids repeated pixel streaks and dark
  // holes when a whole scanline was occluded.
  const d=Math.max(5,Math.floor(h*.065));
  for(let j=Math.max(0,y-d);j<=Math.min(h-1,y+d);j++){
   if(!sum[j][3])continue;
   const a=Math.exp(-3*((j-y)/d)**2)*Math.min(1,sum[j][3]/(w*.20));
   for(let k=0;k<3;k++)accum[k]+=a*sum[j][k]/sum[j][3];weight+=a;
  }
  return weight?accum.map((v,k)=>mix(seed[k],v/weight,.76*smooth(weight/8))):seed.slice();
 });
 // Feather across cutout/mask boundaries without transporting pigment from
 // excluded pixels. Integral coverage makes this O(width*height).
 const stride=w+1,prefix=new Uint32Array(stride*(h+1)),coverage=new Float32Array(w*h);
 for(let y=0;y<h;y++){let row=0;for(let x=0;x<w;x++){row+=valid[y*w+x];prefix[(y+1)*stride+x+1]=prefix[y*stride+x+1]+row;}}
 const d=Math.max(8,Math.round(w*.022));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const a=Math.max(0,x-d),b=Math.min(w,x+d+1),t=Math.max(0,y-d),q=Math.min(h,y+d+1);
  coverage[y*w+x]=(prefix[q*stride+b]-prefix[t*stride+b]-prefix[q*stride+a]+prefix[t*stride+a])/((b-a)*(q-t));
 }
 return {valid,coverage,rows,accepted,rejected};
}
function observed(raw,valid,coverage,w,h,x,y,inferred){
 const X=clamp(Math.round(x),0,w-1),Y=clamp(Math.round(y),0,h-1);
 const rgb=[0,0,0];let count=0,all=0;
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
  const xx=clamp(X+dx,0,w-1),yy=clamp(Y+dy,0,h-1),i=yy*w+xx,a=1/(1+dx*dx+dy*dy);
  all+=a;if(valid[i]){count+=a;for(let k=0;k<3;k++)rgb[k]+=raw[i*4+k]*a;}
 }
 if(!count)return inferred;
 return rgb.map((v,k)=>mix(inferred[k],v/count,smooth(count/all)*smooth(coverage[Y*w+X])));
}
export async function connectedComplexion(actor,face,trunk,roles,joinV){
 const w=768,fh=768,bh=512,bodyRoles=trunk.roles;
 // Independent original plates are already complete and unobscured.
 const independent=actor.modelGuide?.underpaintMethod==='independent authored plates';
 const excluded=independent?[]:Object.keys(actor.layers).filter(r=>/^(hair_|ear_|earring_|necklace|garment_|sleeve_|bracelet_|rings_)/.test(r));
 // Sculpted wet apertures, eyelid fiber/liner and the nose are actual
 // geometry. Reprojecting their 2D plates onto surrounding skin duplicates
 // silhouettes and baked shading at a second position. Lip and brow pigment
 // retain editable cosmetic color on the continuous skin atlas.
 const sculpted=actor.modelGuide?.sculpt?.schema==='glamour-sculpt/1';
 const ordered=roles.filter(r=>!sculpted||/^(brow_|upper_lip$|lower_lip$)/.test(r)).sort((a,b)=>rank(a)-rank(b));
 const [skin,block,pigment,body,bodyBlock]=await Promise.all([
  layers(actor,['head'],face.box,w,fh),layers(actor,excluded,face.box,w,fh),layers(actor,ordered,face.box,w,fh),
  layers(actor,bodyRoles,trunk.box,w,bh),layers(actor,independent?[]:[...excluded,'head'],trunk.box,w,bh)
 ]);
 const seed=estimate(skin,block,w,fh),head=field(skin,block,seed,w,fh),torso=field(body,bodyBlock,seed,w,bh);
 if(head.accepted<100)throw Error('No reliable head complexion remains after excluding non-skin layers.');
 const c=canvas(w,1536),g=c.getContext('2d'),h=c.height,out=g.createImageData(w,h);
 const join=.55+.45*clamp((joinV-trunk.box[1])/(trunk.box[3]-trunk.box[1])),bodyJoin=clamp(Math.round((join-.55)/.45*(bh-1)),0,bh-1);
 const faceEnd=head.rows.at(-1),bodyBegin=torso.rows[bodyJoin],neckMean=seed.map((v,k)=>mix(v,(faceEnd[k]+bodyBegin[k])*.5,.62));
 let featurePixels=0;
 for(let y=0;y<h;y++){
  const ty=y/(h-1),isHead=ty<=.45,isBody=ty>=join;
  let row,source,info,sh,q,box,sy;
  if(isHead){
   sy=clamp(Math.round(ty/.45*(fh-1)),0,fh-1);row=head.rows[sy];source=skin;info=head;sh=fh;box=face.box;q=face.section(mix(box[1],box[3],sy/(fh-1)));
   const blend=smooth((ty-.425)/.025);row=row.map((v,k)=>mix(v,neckMean[k],blend));
  }else if(isBody){
   sy=clamp(Math.round((ty-.55)/.45*(bh-1)),0,bh-1);row=torso.rows[sy];source=body;info=torso;sh=bh;box=trunk.box;q=trunk.section(mix(box[1],box[3],sy/(bh-1)));
   row=row.map((v,k)=>mix(neckMean[k],v,.52*smooth((ty-join)/.085)));
  }else row=neckMean;
  for(let x=0;x<w;x++){
   const angle=(x/(w-1)*2-1)*Math.PI,cos=Math.cos(angle),sine=Math.sin(angle);
   // Smooth, subtle anatomical pigment only. Do not paint repeating bands
   // or transport makeup from the visible front to an inferred side.
   const wave=1+.012*Math.cos(2*angle),inferred=row.map((v,k)=>mix(seed[k],v,.5+.5*smooth(Math.max(0,cos)))*wave);
   let color=inferred;
   if(q){
    const px=(q.center+q.rx*sine-box[0])/(box[2]-box[0])*(w-1);
    const front=smooth((cos-.16)/.49);
    let fade=isHead?1-smooth((ty-.425)/.025):smooth((ty-join)/.045);
    const measured=observed(source,info.valid,info.coverage,w,sh,px,sy,inferred);
    color=inferred.map((v,k)=>mix(v,measured[k],front*fade));
    // Features have authored semantic masks; use them only on the visible
    // face, not as samples for the skin field or on the rear/neck.
    if(isHead&&cos>.04){
     const i=(sy*w+clamp(Math.round(px),0,w-1))*4,
      a=pigment[i+3]/255*smooth((cos-.06)/.28);
     if(a>0){featurePixels++;color=color.map((v,k)=>mix(v,pigment[i+k],a));}
    }
   }
   const i=(y*w+x)*4;for(let k=0;k<3;k++)out.data[i+k]=clamp(color[k],0,255);out.data[i+3]=255;
  }
 }
 g.putImageData(out,0,0);
 return {material:{name:'Connected skin complexion',base:[1,1,1,1],baseMap:c.toDataURL('image/png'),metallic:0,roughness:.49,surfaceType:'complexion',subsurface:.08},
  evidence:{schema:'ls-skin-complexion/1',seed,headAccepted:head.accepted,headRejected:head.rejected,bodyAccepted:torso.accepted,bodyRejected:torso.rejected,featurePixels,featureRoles:ordered,atlas:[w,h],neckStart:.45,neckEnd:join,hidden:'skin-only inferred color field'}};
}
const rank=r=>r.startsWith('eye_')?0:r.startsWith('iris_')?1:r.startsWith('lash_')?3:2;
