// Bridge the original photo-measured art compiler to the canonical LS 3D
// reconstruction provider. No reference illustration, source pixels or
// silhouette of a finished composite is required.
import {compileGlamCharacter,validateGlamRecipe} from './glam-character.mjs';
import {wishVolumeProject} from './cast-volume.mjs';
import {bodyArtworkRoles,cutoutParents,defaultDepth} from './artwork.mjs';
import {auditOrbitalCoverage} from './ocular-coverage.mjs';
import {installGlamSculpt} from './glam-sculpt.mjs';
import {validWishRig} from './semantic-artwork.mjs';

const W=1024,H=1536;
const canvas=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c;};
const norm=([x,y])=>[x/W,y/H];
const ellipse=(x,y,rx,ry,n=24)=>Array.from({length:n},(_,i)=>[x+rx*Math.cos(i*2*Math.PI/n),y+ry*Math.sin(i*2*Math.PI/n)]);
// Sample the original authored plate's independent alpha boundary in its
// own coordinate system, never the flattened character image.
function contour(c,top=0,bottom=H){
 const g=c.getContext('2d'),{data}=g.getImageData(0,top,W,bottom-top),rows=[];
 for(let y=0;y<bottom-top;y++){
  let l=W,r=-1;for(let x=0;x<W;x++)if(data[(y*W+x)*4+3]>=128){l=Math.min(l,x);r=x;}
  if(r>l)rows.push([l,r,y+top]);
 }
 if(rows.length<3)throw Error('Original component has no usable solid contour.');
 const sampled=Array.from({length:Math.min(60,rows.length)},(_,i)=>rows[Math.round(i*(rows.length-1)/(Math.min(60,rows.length)-1))]);
 return [...sampled.map(([l,r,y])=>[l,y]),...sampled.reverse().map(([l,r,y])=>[r,y])];
}
function mask(c,p,fill=null){
 const out=canvas(),g=out.getContext('2d');g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.clip();
 if(fill){g.fillStyle=fill;g.fillRect(0,0,W,H);}else g.drawImage(c,0,0);
 return out;
}
const bezier=(a,b,c,d,n=10)=>Array.from({length:n},(_,i)=>{const t=i/n,u=1-t;return a.map((x,k)=>u**3*x+3*u*u*t*b[k]+3*u*t*t*c[k]+t**3*d[k]);});
function curves(segments){return segments.flatMap(([a,b,c,d])=>bezier(a,b,c,d));}
export async function glamourSemanticActor(compiled,name='Glamour character'){
 const recipe=validateGlamRecipe(compiled.rig.meta.glamRecipe),C=recipe.controls,F=recipe.finish;
 if(compiled.rig.canvas.w!==W||compiled.rig.canvas.h!==H)throw Error('Open an original glamour character recipe.');
 const layers={},regions=[],source=new Map(compiled.rig.parts.map(p=>[p.name,p])),bones=new Map(compiled.rig.bones.map(b=>[b.name,b]));
 const read=async key=>{const p=source.get(key);if(!p)throw Error('Missing authored component: '+key);const c=canvas(),im=new Image();im.src=p.art;await im.decode();c.getContext('2d').drawImage(im,p.x,p.y,p.w,p.h);return c;};
 function add(role,c,polygon,pivot){const p=polygon.map(norm),j=norm(pivot);
  if(!p.every(v=>v.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))throw Error('Component outside canvas: '+role);
  layers[role]={art:c.toDataURL('image/png'),x:0,y:0,depth:defaultDepth(role),opacity:1,scaleX:1,scaleY:1,joint:{pivot:j,rotation:0}};
  regions.push({role,polygon:p,pivot:j});c.width=1;c.height=1;
 }
 const faceX=x=>520+(x-520)*C.headWidth,faceY=y=>263+(y-263)*C.chinLength;
 const face=p=>p.map(([x,y])=>[faceX(x),faceY(y)]);
 const body=await read('torso'),split=750;
 for(const [role,t,b] of [['torso',0,split+18],['hips',split-18,H]]){
  const p=contour(body,t,b);add(role,mask(body,p),p,[520,split]);
 }
 body.width=1;body.height=1;
 for(const [from,to] of Object.entries({hair_back:'hair_back',hair_curl:'hair_curl',dress_bodice:'garment_bodice',dress_skirt:'garment_skirt',sleeve_upper_l:'sleeve_upper_L',sleeve_lower_l:'sleeve_lower_L',arm_r:'upper_arm_R',arm_l:'upper_arm_L',forearm_r:'forearm_R',forearm_l:'forearm_L',hand_r:'hand_R',hand_l:'hand_L',leg_r:'thigh_R',leg_l:'thigh_L',shin_r:'shin_R',shin_l:'shin_L',foot_r:'foot_R',foot_l:'foot_L',shoe_r:'shoe_R',shoe_l:'shoe_L',brow_l:'brow_R',brow_r:'brow_L',necklace:'necklace'})){
  if(!source.has(from))continue;
  const c=await read(from),p=contour(c);add(to,c,p,bones.get(from).pivot);
 }
 // The front plate contains the two disjoint swept locks and a central
 // opening. A scanline union of its alpha would fill that opening with
 // hair. Keep the principal left sweep as its own continuous 3D guide.
 // The crown/back provider constructs the other side around the skull.
 const fullHair=await read('hair_front');
 const front=canvas(),fg=front.getContext('2d');
 const parting=[[0,570],[75,566],[112,503],[164,433],[220,406],[300,397],[390,428],[450,470],[H,490]];
 fg.beginPath();fg.moveTo(0,0);for(const [y,x] of parting)fg.lineTo(x,y);fg.lineTo(0,H);fg.closePath();fg.clip();fg.drawImage(fullHair,0,0);
 const frontContour=contour(front);add('hair_front',front,frontContour,bones.get('hair_front').pivot);fullHair.width=1;fullHair.height=1;
 // The head plate includes painted ears. Supply the authored cranial
 // contour separately so its skin shell has real pinna attachment windows.
 const head=await read('head');
 const cranial=face(curves([[[377,190],[380,127],[418,91],[472,81]],[[472,81],[541,63],[608,86],[643,127]],[[643,127],[670,159],[676,211],[670,261]],[[670,261],[665,311],[642,353],[601,388]],[[601,388],[572,414],[548,432],[520,432]],[[520,432],[492,432],[465,415],[439,389]],[[439,389],[399,352],[380,309],[375,260]],[[375,260],[372,235],[373,211],[377,190]]]));
 // Use source-sampled complexion as pigment, not a baked key light.
 add('head',mask(head,cranial,recipe.palette.skin),cranial,bones.get('head').pivot);
 for(const [side,x,key] of [['R',387,'earring_l'],['L',654,'earring_r']]){
  const p=face(ellipse(x,278,24,42));add('ear_'+side,mask(head,p,recipe.palette.skin),p,[faceX(x),faceY(278)]);
  const c=await read(key),ring=contour(c),l=Math.min(...ring.map(p=>p[0])),r=Math.max(...ring.map(p=>p[0])),t=Math.min(...ring.map(p=>p[1])),b=Math.max(...ring.map(p=>p[1]));
  // Explicit perimeter (not the filled bounding envelope) selects the
  // existing volumetric hollow-hoop constructor.
  const cx=(l+r)/2,cy=(t+b)/2,rx=(r-l)/2,ry=(b-t)/2;
  const outer=ellipse(cx,cy,rx,ry,30),inner=ellipse(cx,cy,rx*.79,ry*.88,30).reverse();
  add('earring_'+side,c,[...outer,...inner],bones.get(key).pivot);
 }
 head.width=1;head.height=1;
 // Match the painter's exact local eye transforms. The eye aperture is
 // separately clipped from lashes, rather than using the makeup halo.
 for(const [i,s,key] of [[0,'R','eye_l'],[1,'L','eye_r']]){
  const [ex,ey]=bones.get(key).pivot,sign=i?1:-1,sx=C.eyeSize*(F?(i?.92:.88):1)*(F?sign:1),sy=C.eyeSize*(F?.76:.84),a=F?-.15:sign*-.095;
  const transform=([x,y])=>[ex+sx*(x*Math.cos(a)-y*Math.sin(a)),ey+sy*(x*Math.sin(a)+y*Math.cos(a))];
  const aperture=curves([[[-49,2],[-25,-22],[-4,-29],[17,-25]],[[17,-25],[34,-23],[48,-17],[55,-7]],[[55,-7],[34,14],[13,20],[-7,20]],[[-7,20],[-27,18],[-40,11],[-49,2]]]).map(transform);
  const c=await read(key);add('eye_'+s,mask(c,aperture),aperture,[ex,ey]);
  const iris=ellipse(0,-1,F?18:16,F?19:20).map(transform);
  add('iris_'+s,mask(c,iris),iris,[ex,ey]);
  const lashes=[[-51,0],[-37,-21],[-10,-31],[17,-29],[39,-25],[62,-19],[53,-5],[36,-13],[13,-20],[-12,-19],[-35,-10]].map(transform);
  add('lash_'+s,mask(c,lashes),lashes,[ex,ey]);c.width=1;c.height=1;
 }
 const n=await read('nose'),[nx,ny]=bones.get('nose').pivot;
 const nose=[[-16,-40],[0,-45],[16,-40],[15,-12],[28,4],[24,16],[4,18],[0,21],[-4,18],[-24,16],[-28,4],[-15,-12]].map(([x,y])=>[nx+x*C.noseWidth,ny+y]);
 add('nose',mask(n,nose),nose,[nx,ny]);n.width=1;n.height=1;
 const mouth=await read('mouth'),[mx,my]=bones.get('mouth').pivot;
 const lip=p=>p.map(([x,y])=>[mx+x*C.mouthWidth,my+y]);
 const upper=lip([[-51,0],[-30,-7],[-13,-15],[0,-10],[18,-15],[39,-8],[51,-4],[32,3],[0,5],[-30,4]]);
 const lower=lip([[-51,0],[-30,4],[0,5],[32,3],[51,-4],[35,13],[19,22],[0,24],[-20,22],[-39,12]]);
 add('upper_lip',mask(mouth,upper),upper,[mx,my]);add('lower_lip',mask(mouth,lower),lower,[mx,my]);mouth.width=1;mouth.height=1;
 for(const role of Object.keys(bodyArtworkRoles))if(!layers[role])throw Error('Missing body component '+role);
 for(const role of Object.keys(layers))if(cutoutParents[role]&&!layers[cutoutParents[role]])throw Error('Missing attachment '+cutoutParents[role]);
 const actor={name,illustrated:true,layers,modelGuide:{schema:'character-wish-rig/1',sourceSize:[W,H],guide:{schema:'character-wish-guide/1',source:'artist-adjusted',review:'pending',regions},visible:Object.keys(layers),controlOnly:[],inferredUnderpaint:[],missingFace:[],missingBody:[],missingViews:['profile','back','occluded surfaces'],approval:'pending',underpaintMethod:'independent authored plates',glamRecipe:recipe}};
 await installGlamSculpt(actor,recipe);
 if(!validWishRig(actor))throw Error('Original glamour plates failed semantic rig validation.');
 return actor;
}
// Technical geometry gate for the actual face opening: at each authored
// pupil/nostril/lip landmark, a +Z camera ray must reach a face surface
// before reaching the groom. This catches a filled scanline across the face.
function frontAt(parts,x,y){
 let z=-Infinity;
 for(const p of parts)for(let i=0;i<p.indices.length;i+=3){
  const [a,b,c]=p.indices.slice(i,i+3).map(k=>p.points[k]);
  const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(d)<1e-12)continue;
  const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d,v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d;
  if(u>=0&&v>=0&&u+v<=1)z=Math.max(z,u*a[2]+v*b[2]+(1-u-v)*c[2]);
 }
 return z;
}
export function verifyGlamourFaceOpening(o){
const rig=o.rig;
const face=rig.parts.filter(p=>p.surfaceGroup==='head+facial-anatomy+neck+trunk'||/^(eye_|iris_)/.test(p.name)),hair=rig.parts.filter(p=>p.name.startsWith('hair_'));
const evidence=[];
for(const role of ['iris_R','iris_L','nose','lower_lip']){
 const q=o.modelGuide.guide.regions.find(r=>r.role===role).pivot;
 const x=(q[0]-.5)*1024/1536,y=.5-q[1],skinZ=frontAt(face,x,y),hairZ=frontAt(hair,x,y);
 if(!Number.isFinite(skinZ)||hairZ>=skinZ)throw Error('The front groom obscures '+role+'. Reduce hair volume or review the original component contours.');
 evidence.push({role,depth:skinZ,hairClearance:Number.isFinite(hairZ)?skinZ-hairZ:null});
}

return evidence;
}

export async function glamourCompiledVolumeProject(compiled,id,name='Glamour character',options={}){
 const recipe=validateGlamRecipe(compiled.rig.meta.glamRecipe);
 const actor=await glamourSemanticActor(compiled,name);
 const project=await wishVolumeProject(actor,id,name,options);
 project.reconstruction.front=recipe.sculpt?'original photo-measured palette with artist-reviewed target geometry; no benchmark or source pixels':'original photo-measured recipe and independent authored component contours; no benchmark or source pixels';
 project.reconstruction.glamour={source:recipe.source,recipe,sourcePixelsCopied:0,depth:'inferred stylized volumes',sculptGuide:recipe.sculpt?'artist-reviewed contour geometry':'original template',faceOpening:verifyGlamourFaceOpening(project.stage3d.objects[0]),approval:'pending'};
 if(recipe.sculpt){const coverage=auditOrbitalCoverage(project.stage3d.objects[0].rig);if(coverage.length!==14)throw Error('Sculpted ocular coverage requires two complete eyes.');project.reconstruction.glamour.orbitalCoverage=coverage;if(coverage.some(x=>x.leaks>0))throw Error('Sculpted eye surface extends outside the reviewed aperture at a sampled angle: '+coverage.filter(x=>x.leaks>0).map(x=>x.side+'/'+x.angle+'°='+x.leaks).join(', ')+'. Refine the wet-eye contours or use the original study.');project.reconstruction.glamour.orbitalReview='sampled containment passed';}
 return project;
}

export async function glamourVolumeProject(recipe,id,name='Glamour character',options={}){
 return glamourCompiledVolumeProject(await compileGlamCharacter(recipe),id,name,options);
}
