// WDD review of *rendered* guide geometry. No portrait pixel is projected
// onto the model here. A contour score is not identity or artistic approval.
const roles=['head','hair_back','hair_front','hair_curl'];
const bounds=(mask,w,h)=>{
 let x0=w,y0=h,x1=-1,y1=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
 if(x1<x0||y1<y0)throw Error('No visible review anchor.');
 return [x0,y0,x1,y1];
};
export function hairReviewScene(doc){
 const next=structuredClone(doc),o=next.stage3d?.objects.find(o=>o.rig?.hairDynamics);
 if(!o)throw Error('Choose a measured 3D groom.');
 const rig=o.rig,points=rig.parts.filter(p=>p.name.startsWith('hair_')).flatMap(p=>p.points);
 if(!points.length)throw Error('No measured groom geometry.');
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const p of points)p.forEach((v,i)=>{lo[i]=Math.min(lo[i],v);hi[i]=Math.max(hi[i],v);});
 const hairSlots=new Set(rig.parts.filter(p=>p.name.startsWith('hair_')).map(p=>p.material)),head=rig.parts.find(p=>p.name==='head');
 if(!head)throw Error('No semantic head review anchor.');
 const headSlot=head.material,red=rig.materials.length;
 rig.materials=rig.materials.map((_,i)=>({base:hairSlots.has(i)?[0,1,0,1]:[0,0,0,1],roughness:.6,metallic:0,traceUnlit:true}));
 rig.materials.push({base:[1,0,0,1],roughness:.6,metallic:0,traceUnlit:true});
 for(const p of rig.parts)if(p.material===headSlot&&!['neck','torso','hips'].includes(p.name)&&!p.name.startsWith('ear_'))p.material=red;
 // Rest guide review only; isolate the candidate and remove artistic
 // grade/animation state. The candidate document itself is never modified.
 o.hairPreview='guide';o.clip=-1;
 for(const k of ['pose','jointRolls','jointYaws','ik','filmBlend','filmExpressions','morphWeights','mouth'])delete o[k];
 next.stage3d.objects=[o];next.stage3d.sky='#000000';next.use3D=true;
 next.shots=[{...next.shots[0],start:0,focal:45,camera3d:{azimuth:0,elevation:0,distance:Math.max(2.65,(hi[1]-lo[1])*o.height*3.4),targetX:(lo[0]+hi[0])/2*o.width,targetY:((lo[1]+hi[1])/2-rig.fit.bottom)*o.height,targetZ:0}}];
 for(const k of ['visualProfile','productionBrief','filmScene','lmmi','motionGraphics'])delete next[k];
 return next;
}
export async function hairReviewSource(actor){
 const [w,h]=actor.modelGuide?.sourceSize??[];
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096)throw Error('Invalid measured artwork size.');
 const masks={};
 for(const role of roles){
  const art=actor.layers?.[role]?.art;if(!art)continue;
  const im=new Image();im.src=art;await im.decode();
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,w,h);
  const p=ctx.getImageData(0,0,w,h).data,a=new Uint8Array(w*h);
  for(let i=0;i<a.length;i++)a[i]=p[i*4+3]>140?1:0;masks[role]=a;
 }
 if(!masks.head||!roles.slice(1).some(r=>masks[r]))throw Error('Measured head and hair artwork are required.');
 const hair=new Uint8Array(w*h),face=new Uint8Array(w*h);
 for(let i=0;i<hair.length;i++){
  hair[i]=((masks.hair_back?.[i]&&!masks.head[i])||masks.hair_front?.[i]||masks.hair_curl?.[i])?1:0;
  face[i]=masks.head[i]&&!hair[i]?1:0;
 }
 const bytes=new TextEncoder().encode(JSON.stringify([w,h,...roles.map(r=>actor.layers?.[r]?.art??null)]));
 const sourceHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 return {w,h,hair,face,sourceHash};
}
export function measureHairReview(source,pixels,w,h){
 if(pixels.length!==w*h*4)throw Error('Invalid diagnostic pixels.');
 const hair=new Uint8Array(w*h),face=new Uint8Array(w*h);
 for(let i=0;i<hair.length;i++){
  const j=i*4,r=pixels[j],g=pixels[j+1],b=pixels[j+2];
  hair[i]=g>180&&r<40&&b<40?1:0;face[i]=r>180&&g<40&&b<40?1:0;
 }
 const [x,y,x2,y2]=bounds(source.face,source.w,source.h),[a,b,a2,b2]=bounds(face,w,h);
 const sx=(a2-a+1)/(x2-x+1),sy=(b2-b+1)/(y2-y+1),tx=a-sx*x,ty=b-sy*y;
 let intersection=0,union=0,expected=0,observed=0,foreheadIntersection=0,foreheadUnion=0;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const u=Math.floor((i+.5-tx)/sx),v=Math.floor((j+.5-ty)/sy);
  const target=u>=0&&u<source.w&&v>=0&&v<source.h?source.hair[v*source.w+u]:0,actual=hair[j*w+i];
  expected+=target;observed+=actual;intersection+=target&&actual?1:0;union+=target||actual?1:0;
  // Localized frontal band near the source head/forehead. This is
  // deliberately a separate diagnostic, not a fabricated likeness score.
  const band=u>=x-(x2-x)*.12&&u<=x2+(x2-x)*.12&&v>=y-(y2-y)*.24&&v<=y+(y2-y)*.39;
  if(band){foreheadIntersection+=target&&actual?1:0;foreheadUnion+=target||actual?1:0;}
 }
 const hb=bounds(hair,w,h);
 if(expected<100||observed<100||hb[0]<=1||hb[1]<=1||hb[2]>=w-2||hb[3]>=h-2)throw Error('Review groom missing or cropped.');
 return {schema:'ls-hair-review/1',sourceHash:source.sourceHash,approximateFrontSilhouetteIoU:intersection/union,intersectionPixels:intersection,expectedPixels:expected,observedPixels:observed,foreheadBandHairIoU:foreheadUnion?foreheadIntersection/foreheadUnion:null,foreheadBandIntersectionPixels:foreheadIntersection,foreheadBandUnionPixels:foreheadUnion,alignment:'visible head bounds, independent XY scale',artistic:'pending',hiddenSurfaceLikeness:'unverified'};
}
export async function reviewHairGroom(actor,doc,render){
 const source=await hairReviewSource(actor),scene=hairReviewScene(doc);
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
 await render(canvas,scene);const p=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,960,540);
 return measureHairReview(source,p.data,960,540);
}
export function compareHairReviews(previous,candidate){
 const valid=r=>r?.schema==='ls-hair-review/1'&&typeof r.sourceHash==='string'&&Number.isFinite(r.approximateFrontSilhouetteIoU)&&r.approximateFrontSilhouetteIoU>=0&&r.approximateFrontSilhouetteIoU<=1;
 if(!valid(candidate))return {automaticReplacement:false,reason:'No valid candidate contour evidence.'};
 if(!previous)return {automaticReplacement:true,reason:'First measured study; artistic approval pending.'};
 if(!valid(previous))return {automaticReplacement:false,reason:'Previous study has no valid contour evidence.'};
 if(previous.sourceHash!==candidate.sourceHash)return {automaticReplacement:true,reason:'Changed source; new benchmark, not a comparable revision.'};
 const delta=candidate.approximateFrontSilhouetteIoU-previous.approximateFrontSilhouetteIoU;
 return {automaticReplacement:delta>=-1e-9,delta,reason:delta>=-1e-9?'Contour did not regress.':'Rendered contour regressed; prior study retained.'};
}

// Build the editable geometry profiles and compare actual rendered source
// evidence. Keep failures visible, never assign a fabricated score, and
// prefer the source-ridge profile on a true tie. The selected canonical
// document is the only one persisted; artwork and rig are not duplicated.
export async function selectHairStudy(build,review){
 const candidates=[];let selected=null;
 for(const profile of ['curl-ridge','layered','sculpted','contour']){
  let doc;
  try{doc=await build(profile);}
  catch(error){candidates.push({profile,error:String(error.message??error)});continue;}
  if(!doc.reconstruction?.hairGroom)return doc;
  try{
   const score=await review(doc);
   if(!compareHairReviews(null,score).automaticReplacement)throw Error('Invalid rendered contour evidence.');
   // Different content hashes are not comparable: never choose a candidate
   // measured against a different image.
   if(selected?.reconstruction.hairReview&&selected.reconstruction.hairReview.sourceHash!==score.sourceHash)
    throw Error('Candidate source changed during review.');
   doc.reconstruction.hairReview=score;
   candidates.push({profile,review:score});
   if(!selected?.reconstruction.hairReview||score.approximateFrontSilhouetteIoU>selected.reconstruction.hairReview.approximateFrontSilhouetteIoU)
    selected=doc;
  }catch(error){
   doc.reconstruction.hairReviewUnavailable=String(error.message??error);
   candidates.push({profile,error:doc.reconstruction.hairReviewUnavailable});
   selected??=doc;
  }
 }
 if(!selected)throw Error('All groom geometry profiles failed: '+candidates.map(c=>c.profile+': '+c.error).join('; '));
 selected.reconstruction.hairProfileSelection={selected:selected.reconstruction.hairGroom.geometryProfile,candidates};
 return selected;
}
