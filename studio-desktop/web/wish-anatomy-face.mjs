// Semantic, continuous facial anatomy. All visible skin, lids, lip tissue and
// recessed oral wall share one indexed shell; the visible features retain
// separately editable semantic face sets and canonical weld identities.
// Hidden depth, dentition and the side/rear contour are inferred.
import {chainProfile,normalField} from './wish-surface.mjs';
import {connectedComplexion} from './wish-complexion.mjs';
import {ocularSurface,skinMicrostructure} from './wish-face-optics.mjs';
import {eyebrowFibers,eyelashFibers,lipSurface} from './wish-face-detail.mjs';
import {ocularGlobe} from './wish-ocular-globe.mjs';
import {contactDepth,gazeNames} from './ocular-rig.mjs';
import {sculptProfile,smoother,softEnvelope,depthContinuity} from './wish-sculpt-profile.mjs';

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const mix=(a,b,t)=>a+(b-a)*t;
const round=x=>Math.round(x*1e6)/1e6;
const bounds=p=>[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))];
const boxCenter=b=>[(b[0]+b[2])/2,(b[1]+b[3])/2];
const inPoly=(poly,x,y)=>{let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
 const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }return inside;};
const gauss=(x,y,c,rx,ry)=>Math.exp(-2*((x-c[0])/Math.max(.0001,rx))**2-2*((y-c[1])/Math.max(.0001,ry))**2);
const feature=/^(head$|nose$|brow_|eye_|iris_|lash_|upper_lip$|lower_lip$)/;
export const anatomicalFaceRole=role=>feature.test(role);

function rayToContour(poly,c,angle){
 const dx=Math.cos(angle),dy=Math.sin(angle);let dist=Infinity;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[j],b=poly[i],sx=b[0]-a[0],sy=b[1]-a[1],det=dx*sy-dy*sx;
  if(Math.abs(det)<1e-10)continue;
  const ax=a[0]-c[0],ay=a[1]-c[1],t=(ax*sy-ay*sx)/det,s=(ax*dy-ay*dx)/det;
  if(t>1e-8&&s>=-1e-8&&s<=1+1e-8)dist=Math.min(dist,t);
 }
 if(!Number.isFinite(dist))throw Error('Facial opening contour must enclose its measured center.');
 return [c[0]+dx*dist,c[1]+dy*dist];
}
function polygonCenter(poly){
 // use area centroid; fallback to a point known to lie inside a concavity
 let a=0,x=0,y=0;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){const p=poly[j],q=poly[i],k=p[0]*q[1]-q[0]*p[1];a+=k;x+=(p[0]+q[0])*k;y+=(p[1]+q[1])*k;}
 const c=[x/(3*a),y/(3*a)];if(inPoly(poly,...c))return c;
 const b=bounds(poly);for(let j=1;j<10;j++)for(let i=1;i<10;i++){const p=[mix(b[0],b[2],i/10),mix(b[1],b[3],j/10)];if(inPoly(poly,...p))return p;}
 throw Error('Facial opening has no usable interior.');
}

export async function buildAnatomicalFace(actor,shapes,regions,aspect,ids){
 const head=shapes.get('head'),referenceSculpt=actor.modelGuide?.sculpt?.schema==='glamour-sculpt/1',originalProfile=chainProfile(['head'],shapes,aspect),profile=referenceSculpt?sculptProfile(originalProfile,aspect):originalProfile,[x0,y0,x1,y1]=head.box,h=y1-y0,span=(x1-x0)*aspect;
 const all=[...regions].filter(([r])=>anatomicalFaceRole(r)&&actor.layers[r]&&!actor.layers[r].controlOnly);
 const guide=new Map(all.map(([r,d])=>[r,d.polygon]));
 const rect=r=>guide.has(r)?bounds(guide.get(r)):null;
 const eyeRects=['R','L'].map(s=>rect('eye_'+s));
 const nose=rect('nose'),topLip=rect('upper_lip'),bottomLip=rect('lower_lip');
 if(!nose||!topLip||!bottomLip||eyeRects.some(x=>!x))return null; // incomplete guides retain legacy volume and its explicit missing-feature status
 const mouth=[Math.min(topLip[0],bottomLip[0]),Math.min(topLip[1],bottomLip[1]),Math.max(topLip[2],bottomLip[2]),Math.max(topLip[3],bottomLip[3])];
 const mc=boxCenter(mouth),mw=(mouth[2]-mouth[0])/2,mh=(mouth[3]-mouth[1])/2,nc=boxCenter(nose);
 const vertical=(role,x)=>{
  const poly=guide.get(role),ys=[];
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
   const a=poly[j],b=poly[i];if((a[0]>x)!==(b[0]>x))ys.push(a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0]));
  }
  return ys.length?[Math.min(...ys),Math.max(...ys)]:[boxCenter(bounds(poly))[1],boxCenter(bounds(poly))[1]];
 };
 const lipSeam=x=> (vertical('upper_lip',x)[1]+vertical('lower_lip',x)[0])/2;
 const blinkSeam=(side,x)=>{const range=vertical('eye_'+side,x);return mix(range[0],range[1],.68);};
 const eyeCenters=eyeRects.map(boxCenter),eyeWidth=eyeRects.map(b=>(b[2]-b[0])/2),eyeHeight=eyeRects.map(b=>(b[3]-b[1])/2);
 const baseDepth=(u,v)=>{
  const q=profile.section(v),t=clamp((u-q.center)/q.rx,-1,1),front=Math.pow(Math.max(0,1-t*t),referenceSculpt?.44:.5);
  // Landmark-dependent bridge, alar lobes, malar pads, philtrum and chin.
  // The geometry, not the painted nose, creates the profile.
  const b=(nose[2]-nose[0])/2,ny=nose[3]-nose[1],ey=(eyeCenters[0][1]+eyeCenters[1][1])/2;
  let d=span*((referenceSculpt?.047:.081)*gauss(u,v,[nc[0],mix(ey,nc[1],.54)],b*(referenceSculpt?1.2:.68),Math.max(ny,Math.abs(nc[1]-ey))*.96)+
   (referenceSculpt?.128:.104)*gauss(u,v,[nc[0],nose[3]-ny*.28],b*(referenceSculpt?.96:.83),ny*.68)+
   (referenceSculpt?.041:.034)*gauss(u,v,[nc[0]-b*.72,nose[3]-ny*.22],b*.52,ny*.48)+
   (referenceSculpt?.041:.034)*gauss(u,v,[nc[0]+b*.72,nose[3]-ny*.22],b*.52,ny*.48)-
   (referenceSculpt?.020:.023)*gauss(u,v,[nc[0]-b*.52,nose[3]-ny*.12],b*.27,ny*.24)-
   (referenceSculpt?.020:.023)*gauss(u,v,[nc[0]+b*.52,nose[3]-ny*.12],b*.27,ny*.24)+
   .035*gauss(u,v,[mc[0],mouth[1]-mh*.28],mw*.92,mh*1.28)+
   .064*gauss(u,v,[mc[0],mix(mouth[3],y1,.57)],mw*1.12,Math.max(mh*1.4,(y1-mouth[3])*.81)));
  eyeCenters.forEach((c,i)=>{
   d+=span*(referenceSculpt?.073:.061)*gauss(u,v,[c[0],c[1]+eyeHeight[i]*2.5],eyeWidth[i]*(referenceSculpt?1.48:1.22),eyeHeight[i]*(referenceSculpt?2.9:2.05));
   d-=span*.032*gauss(u,v,c,eyeWidth[i]*1.12,eyeHeight[i]*1.5);
   if(referenceSculpt){
    const brow=rect('brow_'+(i?'L':'R'));if(brow)d+=span*.027*gauss(u,v,boxCenter(brow),eyeWidth[i]*1.75,eyeHeight[i]*2.1);
   }
  });
  return q.z+q.rz*front + d*smooth(front/.35);
 };
 const skinUV=(u,v)=>{const q=profile.section(v);return [.5+Math.asin(clamp((u-q.center)/q.rx,-1,1))/(2*Math.PI),clamp((v-y0)/h)];};
 // Connect the lower head to the torso before semantic partitioning.
 const trunk=chainProfile(shapes.has('hips')?['torso','hips']:['torso'],shapes,aspect);
 const joinV=Math.min(trunk.box[3]-.02,Math.max(y1+.032,trunk.box[1]+.047));
 const collar=trunk.section(joinV),neckCenter=mix((x0+x1)/2,collar.center,.27);
 const neckRX=Math.min((x1-x0)*.235,collar.rx*.68),neckRZ=neckRX*aspect*.81,neckZ=-span*.14;
 const neckStart=Math.min(y1-h*.08,mouth[3]+Math.max(.002,h*.025));
 const chinStart=Math.min(y1-h*.045,Math.max(neckStart,mouth[3]+h*.065));
 const torsoV=v=>.55+.45*clamp((v-trunk.box[1])/(trunk.box[3]-trunk.box[1]));
 const faceV=v=>clamp(v)*.45;
 const pts=[],uv=[],src=[],morphData=[],faces=new Map(),seamCopies=new Map();
 const add=(u,v,z=baseDepth(u,v),tex=skinUV(u,v),custom={})=>{
  const i=pts.length;pts.push([round((u-.5)*aspect),round(.5-v),round(z)]);uv.push(custom.body?tex:[tex[0],faceV(tex[1])]);src.push([u,v]);morphData.push(custom);return i;
 };
 const face=(role,a,b,c)=>{if(!faces.has(role))faces.set(role,[]);faces.get(role).push(a,b,c);};
 // Use fewer rear columns than front where anatomical features need resolution.
 const frontN=referenceSculpt?48:40,backN=referenceSculpt?20:16,rows=referenceSculpt?58:48;
 const first=y0+h*.0002,last=y1-h*.0002;
 const vv=j=>mix(first,last,j/rows);
 const grid=[];
 for(let j=0;j<=rows;j++){
  const v=vv(j),q=profile.section(v),ring=[];
  function lower(theta,u,z){
   const start=mix(neckStart,chinStart,smooth(Math.max(0,Math.cos(theta))));
   const t=(referenceSculpt?smoother:smooth)((v-start)/Math.max(.0001,last-start));
   return [mix(u,neckCenter+neckRX*Math.sin(theta),t),mix(z,neckZ+neckRZ*Math.cos(theta),t)];
  }
  for(let k=0;k<=frontN;k++){
   const theta=mix(-Math.PI/2,Math.PI/2,k/frontN),u=q.center+q.rx*Math.sin(theta);
   const [x,z]=lower(theta,u,baseDepth(u,v));
   ring.push(add(x,v,z,[.25+k/frontN*.5,(v-y0)/h]));
  }
  for(let k=1;k<backN;k++){
   const theta=Math.PI/2+k*Math.PI/backN,u=q.center+q.rx*Math.sin(theta),z=q.z+q.rz*Math.cos(theta);
   const t=(theta/Math.PI+1)/2;
   const [x,d]=lower(theta,u,z);
   const index=add(x,v,d,[t<=1?t:t-1,(v-y0)/h],{rear:true});
   ring.push(index);
   if(k===backN/2)seamCopies.set(index,add(x,v,d,[0,(v-y0)/h],{rear:true}));
  }
  grid.push(ring);
 }
 const n=frontN+backN;
 // Identify windows in the structured shell, snapped to existing edges.
 // No independent caps or overlapping eyelid/lip cards are placed on the face.
 const window=(b,role)=>{
  const padX=(b[2]-b[0])*.075,padY=(b[3]-b[1])*.17;
  const row0=Math.max(1,Math.floor((b[1]-padY-first)/(last-first)*rows));
  const row1=Math.min(rows-1,Math.ceil((b[3]+padY-first)/(last-first)*rows));
  let lo=frontN,hi=0;
  for(let j=row0;j<=row1;j++){
   const q=profile.section(vv(j));
   const col=u=>(Math.asin(clamp((u-q.center)/q.rx,-1,1))/Math.PI+.5)*frontN;
   lo=Math.min(lo,col(b[0]-padX));hi=Math.max(hi,col(b[2]+padX));
  }
  return {role,j0:row0,j1:row1,k0:Math.max(0,Math.floor(lo)),k1:Math.min(frontN,Math.ceil(hi)),b};
 };
 const windows=[window(eyeRects[0],'eye_R'),window(eyeRects[1],'eye_L'),window(mouth,'mouth')];
 // Narrow the two eye windows at their actual measured midline if necessary.
 const [a,b]=windows;
 if(a.k1>b.k0&&a.j0<b.j1&&b.j0<a.j1){const mid=Math.round((a.k1+b.k0)/2);a.k1=mid;b.k0=mid;}
 for(const w of windows)if(w.j1-w.j0<2||w.k1-w.k0<3)throw Error('Face landmarks too close for a stable anatomical opening.');
 for(let i=0;i<windows.length;i++)for(let j=i+1;j<windows.length;j++){
  const a=windows[i],b=windows[j];if(a.j0<b.j1&&b.j0<a.j1&&a.k0<b.k1&&b.k0<a.k1)throw Error('Facial landmark openings overlap.');
 }
 // The auricle grows from a real side/rear head opening. No detached
 // ear plug can overlap the jaw. Only visible measured pinnae are joined;
 // the occluded ear remains unverified and is not fabricated.
 const earWindows=[],earAnchors=new Map(),earEvidence={};
 for(const side of ['L','R']){
  const role='ear_'+side,region=regions.get(role),shape=shapes.get(role);
  if(!region||!shape||!actor.layers[role]||actor.layers[role].controlOnly||!ids.has(role))continue;
  const [l,t,r,b]=shape.box,j0=Math.max(2,Math.floor((t-first)/(last-first)*rows)),j1=Math.min(rows-2,Math.ceil((b-first)/(last-first)*rows));
  if(j1-j0<3||b>=neckStart)continue;
  // Use the lateral-to-rear grid, avoiding measured eye/lid openings.
  const count=3,k0=side==='L'?frontN:n-count,k1=k0+count;
  earWindows.push({role,side,j0,j1,k0,k1,poly:region.polygon,box:shape.box});
 }
 const roleFor=(a,b,c)=>{
  const u=(src[a][0]+src[b][0]+src[c][0])/3,v=(src[a][1]+src[b][1]+src[c][1])/3;
  for(const r of referenceSculpt?['nose','brow_R','brow_L']:['nose','brow_R','brow_L','lash_R','lash_L'])if(guide.has(r)&&inPoly(guide.get(r),u,v))return r;
  return 'head';
 };
 for(let j=0;j<rows;j++)for(let k=0;k<n;k++){
  if((k<frontN&&windows.some(w=>j>=w.j0&&j<w.j1&&k>=w.k0&&k<w.k1))||earWindows.some(w=>j>=w.j0&&j<w.j1&&k>=w.k0&&k<w.k1))continue;
  const origA=grid[j][k],origB=grid[j+1][k],a=seamCopies.get(origA)??origA,b=seamCopies.get(origB)??origB,c=grid[j+1][(k+1)%n],d=grid[j][(k+1)%n];
  face(k<frontN?roleFor(a,b,c):'head',a,b,c);face(k<frontN?roleFor(a,c,d):'head',a,c,d);
 }
 for(const j of [0]){
  const q=profile.section(vv(j)),center=add(q.center,j===0?y0:y1,q.z,[.5,j===0?0:1],{rear:true});
  for(let k=0;k<n;k++){const a=grid[j][k],b=grid[j][(k+1)%n];if(j===0)face('head',center,a,b);else face('head',center,b,a);}
 }
 // Continue the exact lower ring into the neck and trunk; never cap
 // either end of the connection. Shared points retain canonical weld IDs.
 const angle=k=>k<=frontN?mix(-Math.PI/2,Math.PI/2,k/frontN):Math.PI/2+(k-frontN)*Math.PI/backN;
 function trunkRing(v,neckT=null){
  const ring=[],q=trunk.section(v);
  for(let k=0;k<n;k++){
   const theta=angle(k),a=(theta+Math.PI)/(2*Math.PI),u=a>1?a-1:a;
   const p=trunk.vertex(v,theta,q);
   const expansion=neckT===null?1:smooth((neckT-.10)/.90);
   const x=neckT===null?p[0]:mix((neckCenter-.5+neckRX*Math.sin(theta))*aspect,p[0],expansion);
   const z=neckT===null?p[2]:mix(neckZ+neckRZ*Math.cos(theta),p[2],expansion);
   const texY=neckT===null?torsoV(v):mix(.45,torsoV(joinV),neckT);
   const flags={body:true,neckT:neckT===null?1:neckT};
   const i=add(x/aspect+.5,v,z,[u,texY],flags);ring.push(i);
   if(k===frontN+backN/2)seamCopies.set(i,add(x/aspect+.5,v,z,[0,texY],flags));
  }return ring;
 }
 function attach(prev,ring,role){
  for(let k=0;k<n;k++){
   const a=seamCopies.get(prev[k])??prev[k],b=seamCopies.get(ring[k])??ring[k],c=ring[(k+1)%n],d=prev[(k+1)%n];
   face(role,a,b,c);face(role,a,c,d);
  }
 }
 let previous=grid.at(-1);
 for(let i=1;i<=8;i++){const t=i/8,v=mix(last,joinV,t),r=trunkRing(v,t);attach(previous,r,'neck');previous=r;}
 for(let j=0;j<trunk.roles.length;j++){
  const from=j===0?joinV:trunk.boundaries[j],to=trunk.boundaries[j+1];
  if(to<=from)continue;
  const count=Math.max(5,Math.ceil(29*(to-from)/(trunk.box[3]-joinV)));
  for(let i=1;i<=count;i++){
   const v=Math.min(mix(from,to,i/count),trunk.box[3]-.00015),r=trunkRing(v);
   attach(previous,r,trunk.roles[j]);previous=r;
  }
 }
 const end=trunk.section(trunk.box[3]-.00015),cap=add(end.center,trunk.box[3],end.z,[.5,1],{body:true,neckT:1});
 for(let k=0;k<n;k++)face(trunk.roles.at(-1),cap,previous[(k+1)%n],previous[k]);
 // Side-attached pinna: the boundary is shared with the skull; successive
 // folds form the helix, antihelix, concha and tragus. The outer measured
 // frontal contour is retained, depth and folding are explicitly inferred.
 for(const w of earWindows){
  const sign=w.side==='L'?1:-1,ring=[],coords=[],{j0,j1,k0,k1}=w;
  const append=(j,k)=>{ring.push(grid[j][k%n]);coords.push([(k-(k0+k1)/2)/((k1-k0)/2),(j-(j0+j1)/2)/((j1-j0)/2)]);};
  for(let k=k0;k<k1;k++)append(j0,k);
  for(let j=j0;j<j1;j++)append(j,k1);
  for(let k=k1;k>k0;k--)append(j1,k);
  for(let j=j1;j>j0;j--)append(j,k0);
  const m=ring.length,c=polygonCenter(w.poly),rx=(w.box[2]-w.box[0])/2,ry=(w.box[3]-w.box[1])/2,worldRX=rx*aspect;
  const z0=ring.reduce((a,i)=>a+pts[i][2],0)/m+span*.19;
  const lateral=Math.max(...ring.map(i=>sign*pts[i][0])),depthRadius=Math.min(span*.115,Math.max(worldRX*.80,.008));
  const rim=coords.map(([dx,dy])=>rayToContour(w.poly,c,Math.atan2(dy*ry,dx*rx)));
  const uvU=w.side==='L'?.79:.21;
  const make=(i,rad,bulge,weight,blend=1)=>{
   const [dx,dy]=coords[i],p=rim[i],u=mix(c[0],p[0],rad),v=mix(c[1],p[1],rad);
   // A low concha, curled helix, antihelix and small tragus: all are
   // physical relief along the anterolateral normal of the side shell.
   const direction=Math.atan2(dy,dx),y=Math.sin(direction)*rad,x=Math.cos(direction)*rad;
   const helix=Math.exp(-(((rad-.84)/.14)**2)),anti=Math.exp(-(((rad-.48)/.16)**2))*Math.exp(-(((y+.30)/.60)**2));
   const tragus=Math.exp(-(((x+sign*.47)/.25)**2)-(((y-.02)/.32)**2));
   const relief=worldRX*(bulge+.28*helix+.17*anti+.20*tragus);
   const to=[sign*(lateral+worldRX*(.22+.62*rad+.22*x)+relief*.65),.5-v,z0-sign*depthRadius*x+relief*.20];
   const base=pts[ring[i]],pos=base.map((x,k)=>mix(x,to[k],blend));
   const tex=uv[ring[i]],tv=clamp((v-y0)/h);
   return add(pos[0]/aspect+.5,.5-pos[1],pos[2],[mix(tex[0],uvU,blend),mix(tex[1]/.45,tv,blend)],{ear:w.role,earInfluence:weight});
  };
  let prev=ring,outer=null;
  const connect=(a,b)=>{for(let i=0;i<m;i++){const j=(i+1)%m;face(w.role,a[i],b[i],b[j]);face(w.role,a[i],b[j],a[j]);}};
  for(const [rad,bulge,weight,blend] of [[1,.09,.35,.55],[1,.23,.76,1],[.80,.19,1,1],[.51,.02,1,1],[.22,-.13,1,1]]){
   const next=ring.map((_,i)=>make(i,rad,bulge,weight,blend));
   if(rad===1&&blend===1)outer=next;
   connect(prev,next);prev=next;
  }
  const center=add(sign*(lateral+worldRX*.14)/aspect+.5,c[1],z0,[uvU,clamp((c[1]-y0)/h)],{ear:w.role,earInfluence:1});
  for(let i=0;i<m;i++)face(w.role,prev[i],center,prev[(i+1)%m]);
  const hoop=shapes.get('earring_'+w.side),target=hoop?[(hoop.box[0]+hoop.box[2])*.5,hoop.box[1]]:[c[0],w.box[3]];
  const candidates=outer.filter(i=>src[i][1]>c[1]);
  const lobe=(candidates.length?candidates:outer).reduce((a,b)=>Math.hypot(src[a][0]-target[0],src[a][1]-target[1])<=Math.hypot(src[b][0]-target[0],src[b][1]-target[1])?a:b);
  earAnchors.set(w.role,pts[lobe]);earEvidence[w.role]={rootLinks:ring.length,lobe:pts[lobe],lobeLink:lobe,rimLinks:outer.length,depth:'inferred side shell'};
 }
 const teethSpecs=[],lashSpecs=[],globes={};
 const fullGlobes=['R','L'].every(s=>guide.has('iris_'+s)&&actor.layers['iris_'+s]?.art);
 for(const w of windows){
  // Boundary traversal: clockwise in image coordinates -> oriented front
  // surface after Y inversion. Inset bands share the exact boundary IDs.
  const ring=[];
  for(let k=w.k0;k<w.k1;k++)ring.push(grid[w.j0][k]);
  for(let j=w.j0;j<w.j1;j++)ring.push(grid[j][w.k1]);
  for(let k=w.k1;k>w.k0;k--)ring.push(grid[w.j1][k]);
  for(let j=w.j1;j>w.j0;j--)ring.push(grid[j][w.k0]);
  const m=ring.length,isMouth=w.role==='mouth',side=w.role.slice(-1),poly=isMouth?null:guide.get(w.role),c=isMouth?mc:polygonCenter(poly);
  const innerContour=[],crease=[];
  // The ray directions follow the exact exterior rectangle. Correct for
  // unequal X/Y measurements so narrow lips/eyes get well distributed points.
  const rx=(w.b[2]-w.b[0])/2,ry=(w.b[3]-w.b[1])/2;
  const cut=(u,v)=>{const q=profile.section(v);return [clamp(u,q.center-q.rx*.997,q.center+q.rx*.997),v];};
  for(const i of ring){
   const p=src[i],angle=Math.atan2((p[1]-c[1])/Math.max(.0001,ry),(p[0]-c[0])/Math.max(.0001,rx));
   const dx=Math.cos(angle),dy=Math.sin(angle),upper=dy<0;
   let point;
   if(isMouth){
    // Intersect the measured upper/lower lip polygons by vertical scanline.
    // This keeps the cupid's bow and inclined lip corners, not a generic oval.
    const x=clamp(c[0]+rx*dx,mouth[0]+rx*.002,mouth[2]-rx*.002);
    const hi=vertical('upper_lip',x),lo=vertical('lower_lip',x),seam=lipSeam(x),edge=upper?hi[0]:lo[1];
    point=cut(x,edge);
    const aperture=Math.max(.00028,span*.003/aspect)*Math.max(.13,Math.abs(dy));
    crease.push({u:x,v:seam+(upper?-aperture:aperture)*.5,upper,dx,dy,seam});
   }else{
    point=cut(...rayToContour(poly,c,Math.atan2(ry*dy,rx*dx)));
    crease.push({u:point[0],v:point[1],upper,dx,dy,seam:blinkSeam(side,point[0])});
   }
   innerContour.push({u:point[0],v:point[1],upper,dx,dy});
  }
  const connect=(outer,inner,choose)=>{
   for(let i=0;i<m;i++){const j=(i+1)%m,r=choose(i,j);face(r,outer[i],inner[i],inner[j]);face(r,outer[i],inner[j],outer[j]);}
  };
  let globe=null;
  if(!isMouth&&fullGlobes){
   const ib=rect('iris_'+side),ic=boxCenter(ib),x=(ic[0]-.5)*aspect,y=.5-ic[1];
   const sculpted=actor.modelGuide?.sculpt?.schema==='glamour-sculpt/1';
   const radius=round(Math.max(...innerContour.map(p=>Math.hypot((p.u-.5)*aspect-x,.5-p.v-y)))*(sculpted?1.075:1.14));
   const irisRadius=Math.min(radius*.78,(ib[2]-ib[0])*aspect*.55);
   const depths=innerContour.map(p=>baseDepth(p.u,p.v)+span*.013-Math.sqrt(Math.max(0,(radius*1.04)**2-((p.u-.5)*aspect-x)**2-(.5-p.v-y)**2))).sort((a,b)=>a-b);
   let centerDepth=depths[Math.floor(depths.length*(sculpted?.14:.45))];
   if(sculpted)centerDepth-=radius*.24;
   globe={side,center:[round(x),round(y),round(centerDepth)],radius,clearance:round(radius*(sculpted?.035:.016)),yaw:18,pitch:14,irisRadius:round(irisRadius),joint:ids.get(w.role)};
   globes[side]=globe;
   if(sculpted){
    // The opening alone does not constrain the rest of the cranial shell.
    // Protect the actual skin triangles surrounding the globe, including
    // lateral temple and malar vertices. Recess first, then locally shape
    // the outside envelope with a chord-safe margin; do not alter the
    // canonical aperture or the internal socket surface.
    const outer=radius*1.29,[gx,gy,gz]=globe.center;
    for(const row of grid)for(const k of row){
     const [px,py,pz]=pts[k],dx=px-gx,dy=py-gy,dz=pz-gz,m=Math.hypot(dx,dy,dz);
     if(m<1e-8)continue;
     const projected=dx*dx+dy*dy,front=!morphData[k].rear;
     // A lateral cranial edge can be behind the sphere and still
     // form a chord across its visible front. Protect every projected
     // anterior vertex inside the support envelope, including temple seams.
     if(m>=outer&&!(front&&projected<outer*outer))continue;
     const z=front&&projected<outer*outer?Math.sqrt(Math.max(0,outer*outer-projected)):null;
     if(z!==null){pts[k][2]=round(softEnvelope(pz,gz+z,radius*.20));}
     else{const a=outer/m;pts[k]=[round(gx+dx*a),round(gy+dy*a),round(gz+dz*a)];}
     const copy=seamCopies.get(k);if(copy!==undefined)pts[copy]=pts[k].slice();
    }
   }
   for(const i of ring){
    const [x,y,z]=pts[i],depth=contactDepth(globe,x,y);
    if(Number.isFinite(depth)&&depth>z){pts[i][2]=round(depth+radius*(sculpted?.075:.035));morphData[i].lidContact=side;}
   }
  }
  let skinContour=innerContour.map((p,i)=>{
   const z=globe?contactDepth(globe,(p.u-.5)*aspect,.5-p.v)+(referenceSculpt?globe.radius*.085:0):baseDepth(p.u,p.v)+(isMouth?span*.004:span*.013);
   return add(p.u,p.v,z,skinUV(p.u,p.v),isMouth?{lipEdge:true,upper:p.upper,dx:p.dx}:{lidEdge:side,upper:p.upper,seam:crease[i].seam,...(globe?{lidContact:side}:{})});
  });
  const lidRole=(i,j)=>!isMouth&&innerContour[i].upper&&guide.has('lash_'+side)?'lash_'+side:'head';
  if(globe){
   const band=ring.map((k,i)=>{
    const p=innerContour[i],q=src[k],u=mix(q[0],p.u,.55),v=mix(q[1],p.v,.55),x=(u-.5)*aspect,y=.5-v;
    const linear=mix(pts[k][2],pts[skinContour[i]][2],.55),contact=contactDepth(globe,x,y)+globe.radius*(referenceSculpt?.075:.025);
    const z=referenceSculpt?softEnvelope(linear,contact,globe.radius*.12):Math.max(linear,contact);
    return add(u,v,z,skinUV(u,v),{lidBand:side,lidContact:side,seam:crease[i].seam});
   });
   connect(ring,band,()=> 'head');connect(band,skinContour,()=> 'head');
   // The eye guide includes eyeliner, not just the scleral opening.
   // Preserve its outer contour and inset only the wet aperture, with
   // independently editable upper and lower pigmented lid margins.
   const rim=innerContour.map((p,i)=>{
    const u=mix(p.u,c[0],referenceSculpt?.015:.035),seam=blinkSeam(side,u),v=mix(p.v,seam,referenceSculpt?(p.upper?.12:.05):(p.upper?.20:.12));
    const z=contactDepth(globe,(u-.5)*aspect,.5-v)+(referenceSculpt?globe.radius*.025:0);
    return add(u,v,z,skinUV(u,v),{lidEdge:side,upper:p.upper,seam,lidContact:side});
   });
   connect(skinContour,rim,(i,j)=>innerContour[i].upper&&guide.has('lash_'+side)?'lash_'+side:'lid_margin_'+side);
   skinContour=rim;
  }else connect(ring,skinContour,lidRole);
  if(isMouth){
   const plump=innerContour.map((p,i)=>{
    const q=crease[i],u=mix(p.u,q.u,.5),v=mix(p.v,q.v,.48),z=baseDepth(u,v)+span*(referenceSculpt?.025+.016*Math.abs(p.dy):.023+.025*Math.abs(p.dy));
    return add(u,v,z,skinUV(u,v),{lipEdge:true,upper:p.upper,dx:p.dx});
   });
   const rim=crease.map(p=>add(p.u,p.v,baseDepth(p.u,p.seam)+span*.028,skinUV(p.u,p.v),{lipRim:true,upper:p.upper,dx:p.dx,seam:p.seam}));
   const lip=i=>innerContour[i].upper?'upper_lip':'lower_lip';
   connect(skinContour,plump,lip);connect(plump,rim,lip);
   // Recessed mouth wall joins the lips and wraps behind the incisors.
   const rear=crease.map(p=>add(mix(p.u,c[0],.25),mix(p.v,c[1],.24),baseDepth(p.u,p.seam)-span*.075,skinUV(p.u,p.v),{cavity:true,upper:p.upper,dx:p.dx}));
   connect(rim,rear,()=> 'mouth_interior');
   const center=add(c[0],c[1],baseDepth(c[0],c[1])-span*.12,skinUV(...c),{cavity:true,upper:false,dx:0});
   for(let i=0;i<m;i++)face('mouth_interior',rear[i],center,rear[(i+1)%m]);
   teethSpecs.push({c,rx,ry,z:baseDepth(c[0],c[1]),span});
  }else{
   const iris='iris_'+side,eye=w.role;
   const upper=skinContour.filter((_,i)=>innerContour[i].upper).sort((a,b)=>src[a][0]-src[b][0]);
   if(guide.has('lash_'+side)&&upper.length>=4)lashSpecs.push({side,anchors:upper.slice(1,-1)});
   if(globe){
    // The face is still one closed manifold: the aperture extends inward
    // into a socket around and behind the independent globe, never a cap
    // across the visible pupil. The darker inner tissue is separately editable.
    const socket='orbital_socket_'+side,[gx,gy,gz]=globe.center,r=globe.radius;
    const back=innerContour.map(p=>{
     const dx=(p.u-.5)*aspect-gx,dy=.5-p.v-gy,l=Math.hypot(dx,dy)||1,scale=Math.max(1.08*r/l,1);
     return add((gx+dx*scale)/aspect+.5,.5-(gy+dy*scale),gz-r*.76,skinUV(p.u,p.v),{socket:true});
    });
    connect(skinContour,back,()=>socket);
    const center=add(gx/aspect+.5,.5-gy,gz-r*1.18,skinUV(...c),{socket:true});
    for(let i=0;i<m;i++)face(socket,back[i],center,back[(i+1)%m]);
    continue;
   }
   // The exposed corneal/scleral lens curves forward under the lid rim.
   // Closing the lid reduces the exposed lens to a narrow slit.
   let previous=skinContour;
   for(const t of [.78,.50,.25]){
    const r=innerContour.map(p=>{
     const u=mix(c[0],p.u,t),v=mix(c[1],p.v,t);
     return add(u,v,baseDepth(u,v)+span*(.013+.025*(Math.sqrt(1-.64*t*t)-.6)/.4),skinUV(u,v),{eyeLens:side,radial:t,seam:blinkSeam(side,u)});
    });
    connect(previous,r,(i,j)=>guide.has(iris)&&inPoly(guide.get(iris),...src[r[i]])?iris:eye);previous=r;
   }
   const center=add(c[0],c[1],baseDepth(c[0],c[1])+span*.038,skinUV(...c),{eyeLens:side,radial:0,seam:blinkSeam(side,c[0])});
   for(let i=0;i<m;i++)face(guide.has(iris)?iris:eye,previous[i],center,previous[(i+1)%m]);
  }
 }
 const morphNames=['Jaw open','Lip round','Lip spread','Lip seal','Blink R','Blink L','Brow R','Brow L',...(!fullGlobes?['R','L'].filter(s=>guide.has('iris_'+s)).flatMap(gazeNames):[])];
 function delta(name,i){
  const [u,v]=src[i],p=morphData[i],fall=Math.max(0,1-((u-mc[0])/Math.max(mw,.0001))**2),jaw=span*.095;
  if(p.body||p.ear||p.socket)return [0,0,0];
  if(name==='Jaw open'){
   if(p.lipRim)return [0,(p.upper?jaw*.12:-jaw)*Math.max(.07,fall),0];
   if(p.lipEdge)return [0,(p.upper?jaw*.07:-jaw*.73)*Math.max(.05,fall),0];
   if(p.cavity)return [0,(p.upper?0:-jaw*.65)*Math.max(.2,fall),0];
   const chin=smooth((v-(mouth[1]+mouth[3])/2)/Math.max(mh*1.2,.001))*gauss(u,v,[mc[0],mix(mouth[3],y1,.60)],mw*1.9,h*.31);
   return [0,-jaw*.68*chin*(p.rear?.65:1),-span*.007*chin];
  }
  if(name==='Lip round'||name==='Lip spread'||name==='Lip seal'){
   const local=p.lipEdge||p.lipRim?1:p.cavity?.35:gauss(u,v,mc,mw*1.65,mh*2.5)*.55;
   if(name==='Lip round')return [-(u-mc[0])*aspect*.20*local,0,span*.024*local*fall];
   if(name==='Lip spread')return [(u-mc[0])*aspect*.20*local,0,-span*.004*local];
   return [0,p.lipRim?(p.upper?-1:1)*span*.0004*fall:0,0];
  }
  if(name.startsWith('Gaze ')){
   const [,side,direction]=name.split(' ');if(p.eyeLens!==side)return [0,0,0];
   const idx=side==='R'?0:1,t=p.radial??1,fall=1-t*t;
   // A bounded shift of the measured iris-bearing cap; the rim remains
   // motionless, preserving the shared aperture and closing seam.
   const dx=(direction==='left'?-1:direction==='right'?1:0)*eyeWidth[idx]*aspect*.23*fall;
   const dy=(direction==='up'?1:direction==='down'?-1:0)*eyeHeight[idx]*.18*fall;
   return [dx,dy,baseDepth(u+dx/aspect,v-dy)-baseDepth(u,v)];
  }
  if(name.startsWith('Blink')){
   const s=name.at(-1),idx=s==='R'?0:1,c=eyeCenters[idx],q=eyeRects[idx];
   const eyelid=p.lidEdge===s||p.eyeLens===s;
   if(eyelid){
    if(globes[s]&&p.lidEdge===s){
     const g=globes[s],dy=(v-p.seam)*1.04+(p.upper?-1:1)*g.radius*.036;
     const z=contactDepth(g,pts[i][0],pts[i][1]+dy);
     return [0,dy,Math.max(0,z-pts[i][2])+(p.upper?g.radius*.007:0)];
    }
    return [0,(v-p.seam)*.96,p.eyeLens===s?-span*.012:0];
   }
   if(p.lidBand===s)return [0,(v-p.seam)*.38,0];
   if(p.rear)return [0,0,0];
   const local=gauss(u,v,c,eyeWidth[idx]*1.4,eyeHeight[idx]*2.1);
   return [0,(v-c[1])*.40*local,0];
  }
  if(name.startsWith('Brow')){
   const b=rect('brow_'+name.at(-1));return b&&!p.rear?[0,span*.029*gauss(u,v,boxCenter(b),(b[2]-b[0])*.80,(b[3]-b[1])*1.6),0]:[0,0,0];
  }
  return [0,0,0];
 }
 // Compute normals over the entire manifold; partition only after assembly.
 const triangles=[...faces.values()].flat(),normals=normalField(pts,triangles),j=ids.get('head'),group='head+facial-anatomy+neck+trunk';
 const canonical=new Map([...seamCopies].map(([a,b])=>[b,a]));
 const {material,evidence:complexion}=await connectedComplexion(actor,profile,trunk,all.map(([r])=>r).filter(r=>r!=='head'),joinV);
 const optics=await ocularSurface(actor,profile,guide),micro=skinMicrostructure(profile,guide,referenceSculpt);
 Object.assign(material,{physicalSurface:'skin/1',roughness:1,normalMap:micro.normalMap,surfaceMap:micro.surfaceMap});
 const vermilion=lipSurface(profile,mouth,material.baseMap),lashMaterial={name:'Lash · tapered dark fibers',base:[.027,.015,.012,1],roughness:.42,metallic:0};
 function influence(i){
  const p=morphData[i],v=src[i][1];if(p.ear)return {joints:[j,ids.get(p.ear),j,j],weights:[1-p.earInfluence,p.earInfluence,0,0]};
  if(!p.body)return {joints:[j,j,j,j],weights:[1,0,0,0]};
  const t=smooth(p.neckT),torso=ids.get('torso'),hips=ids.get('hips')??torso;
  if(t<1)return {joints:[j,torso,j,j],weights:[1-t,t,0,0]};
  const h=trunk.roles.length>1?smooth((v-trunk.boundaries[1]+.025)/.05):0;
  return {joints:[torso,hips,torso,torso],weights:[1-h,h,0,0]};
 }
 const dark={name:'Oral mucosa',base:[.135,.032,.039,1],roughness:.75,metallic:0};
 const result=[];
 const socketMaterial={name:'Orbital socket · recessed tissue',base:[.15,.067,.045,1],roughness:.70,metallic:0};
 const upperMargin={name:'Lid margin · dark upper liner',base:[.030,.015,.012,1],roughness:.58,metallic:0},lowerMargin={name:'Lid margin · warm waterline',base:[.26,.092,.062,1],roughness:.44,metallic:0};
 for(const [role,ind] of faces){
  const used=[...new Set(ind)],map=new Map(used.map((n,i)=>[n,i]));
  const morphs=morphNames.map(name=>({name,deltas:used.map(i=>delta(name,i).map(d=>round(d*(1-smooth((src[i][1]-neckStart)/Math.max(.0001,last-neckStart))))))})).filter(m=>m.deltas.some(d=>d.some(Boolean)));
  result.push({part:{name:role,node:0,skin:0,surfaceGroup:group,surfaceLinks:used.map(i=>canonical.get(i)??i),points:used.map(i=>pts[i]),normals:used.map(i=>normals[i]),uv:used.map(i=>uv[i]),indices:ind.map(i=>map.get(i)),joints:used.map(i=>influence(i).joints),weights:used.map(i=>influence(i).weights),morphs,...(used.some(i=>morphData[i].lidContact)?{lidContact:used.flatMap((i,index)=>morphData[i].lidContact?[{index,side:morphData[i].lidContact}]:[])}:{})},material:role.startsWith('orbital_socket_')?socketMaterial:fullGlobes&&role.startsWith('lash_')?upperMargin:role.startsWith('lid_margin_')?lowerMargin:role==='mouth_interior'?dark:optics&&/^(eye_|iris_)/.test(role)?optics.material:/^(upper_lip|lower_lip)$/.test(role)?vermilion:material});
 }
 for(const [side,g] of Object.entries(globes)){
  if(!optics)throw Error('Ocular globe requires measured iris material.');
  result.push(...ocularGlobe(side,g,g.irisRadius,g.joint,optics.globeMaterial(side,g.irisRadius/g.radius)));
 }
 const lashEvidence={};
 const fade=i=>1-smooth((src[i][1]-neckStart)/Math.max(.0001,last-neckStart));
 for(const {side,anchors} of lashSpecs){
   const lashes=eyelashFibers(side,anchors.map(i=>({id:i,link:canonical.get(i)??i,point:pts[i]})),span,j,morphNames,(name,i)=>delta(name,i).map(d=>round(d*fade(i))),referenceSculpt);
   lashes.part.lidAttachments={surfaceGroup:group,roots:lashes.evidence.roots};
   result.push({part:lashes.part,material:lashMaterial});lashEvidence[side]=lashes.evidence;
 }
 // Actual fine brow fibers: sample the foremost skin triangle at each
 // measured guide root and transfer the same barycentric facial motion.
 const browEvidence={};
 if(referenceSculpt){
  const candidates=[...faces].filter(([r])=>r==='head'||r.startsWith('brow_')).flatMap(([,idx])=>Array.from({length:idx.length/3},(_,i)=>idx.slice(i*3,i*3+3)));
  function sample(u,v){
   const x=(u-.5)*aspect,y=.5-v;let best=null;
   for(const tri of candidates){
    const [a,b,c]=tri.map(i=>pts[i]),det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
    if(Math.abs(det)<1e-12)continue;
    const wa=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/det,wb=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/det,wc=1-wa-wb;
    if(Math.min(wa,wb,wc)<-1e-7)continue;
    const weights=[wa,wb,wc],point=[x,y,wa*a[2]+wb*b[2]+wc*c[2]];
    if(best&&best.point[2]>=point[2])continue;
    const n=[0,1,2].map(k=>tri.reduce((s,id,i)=>s+normals[id][k]*weights[i],0)),d=Math.hypot(...n);
    if(d<1e-7)continue;
    best={point,normal:n.map(v=>v/d),triangle:tri,weights};
   }return best;
  }
  const shade=actor.modelGuide.glamRecipe.palette.hairDark,base=[1,3,5].map(i=>Math.pow(parseInt(shade.slice(i,i+2),16)/255,2.2)*.78);
  for(const side of ['R','L']){
   const brow=eyebrowFibers(side,guide.get('brow_'+side),sample,span,j,morphNames,(name,i)=>delta(name,i).map(d=>d*fade(i)));
   for(const root of brow.evidence.roots)root.triangle=root.triangle.map(i=>canonical.get(i)??i);
   result.push({part:brow.part,material:{name:'Brow · individually rooted tapered hair',base:[...base,1],roughness:.61,metallic:0}});browEvidence[side]=brow.evidence;
  }
 }
 // A true closed oral assembly is independent of the facial shell.
 // Approximate enamel shapes remain behind the neutral slit, move with jaw.
 for(const {c,rx,ry,z,span} of teethSpecs){
  const center=[(c[0]-.5)*aspect,.5-c[1],z];
  const toothRow=(lower)=>{
   const points=[],indices=[],count=6,N=8,R=4;
   for(let k=0;k<count;k++){
    const x=(k-(count-1)/2)*rx*aspect*(lower?.19:.23),px=rx*aspect*(lower?.092:.107),py=span*(lower?.010:.014),pz=span*.007;
    const u=c[0]+x/aspect,seam=lipSeam(u);
    // Per-incisor local depth and crease slope, with a conservative setback
    // so the closed lip conceals enamel even on an oblique reference.
    ellipsoid(points,indices,[center[0]+x,.5-seam+(lower?-span*.019:span*.008),baseDepth(u,seam)-span*(lower?.052:.039)],[px,py,pz],N,R,.63);
   }
   return component(lower?'teeth_lower':'teeth_upper',points,indices,{name:lower?'Lower enamel':'Upper enamel',base:[.88,.81,.70,1],roughness:.32,metallic:0},j,lower?[0,-span*.052,0]:null);
  };
  result.push(toothRow(false),toothRow(true));
  const points=[],indices=[];
  ellipsoid(points,indices,[center[0],center[1]-span*.025,center[2]-span*.057],[rx*aspect*.57,span*.018,span*.035],14,7);
  result.push(component('tongue',points,indices,{name:'Tongue',base:[.43,.10,.14,1],roughness:.47,metallic:0},j,[0,-span*.062,0]));
 }
 // Optional authored nose hoop is a real closed metal tube with its own
 // editable semantic mesh and head attachment, never painted gold pixels.
 const hoop=actor.modelGuide?.sculpt?.noseHoop;
 if(hoop){
  const [u,v]=hoop.center,cx=(u-.5)*aspect,cy=.5-v,cz=baseDepth(u,v)+span*.017,rad=hoop.radius,tube=hoop.tube,points=[],indices=[],steps=32,n=8;
  const a=k=>mix(Math.PI*.31,Math.PI*1.82,k/steps);
  for(let k=0;k<=steps;k++){const t=a(k),co=Math.cos(t),si=Math.sin(t);
   for(let i=0;i<n;i++){const q=2*Math.PI*i/n,r=rad+tube*Math.cos(q);points.push([cx+r*.83*co,cy+r*si,cz+tube*Math.sin(q)+rad*.28*co].map(round));}
  }
  for(let k=0;k<steps;k++)for(let i=0;i<n;i++){const a=k*n+i,b=k*n+(i+1)%n,c=(k+1)*n+i,d=(k+1)*n+(i+1)%n;indices.push(a,b,c,b,d,c);}
  for(const k of [0,steps]){const t=a(k),center=points.length;points.push([cx+rad*.83*Math.cos(t),cy+rad*Math.sin(t),cz+rad*.28*Math.cos(t)].map(round));for(let i=0;i<n;i++){const x=k*n+i,y=k*n+(i+1)%n;indices.push(...(k===0?[center,y,x]:[center,x,y]));}}
  // The arc traverses counterclockwise; reverse the generated inner winding
  // to give the closed metal mesh outward-facing geometric normals.
  for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
  result.push(component('nose_hoop',points,indices,{name:'Nose hoop · warm polished gold',base:[.84,.49,.14,1],roughness:.21,metallic:1},j));
 }
 if(all.some(([role])=>!result.some(({part})=>part.name===role)))throw Error('Review the feature contours: every measured facial region requires editable geometry.');
 return {parts:result,earAnchors,globes,consumed:[...all.map(([r])=>r),...earWindows.map(w=>w.role),...trunk.roles],metadata:{schema:'wish-face-anatomy/1',source:'measured facial contours',hidden:'inferred depth, oral anatomy and eye lens curvature',eyeConstruction:fullGlobes?'closed ocular globes with independently rigged axes, recessed socket and nonlinear lid contact':'welded lid and bounded exposed cap; missing complete iris measurements',gazeConstruction:fullGlobes?{schema:'wish-ocular-globe/1',source:'measured iris pigment and aperture; inferred globe and socket depth',controls:Object.keys(globes).flatMap(gazeNames),eyes:globes,cornea:'convex optically shaded anterior geometry; not a separate refractive layer'}:{schema:'wish-exposed-gaze/1',source:'inferred cap deformation anchored to measured aperture; no full globe',controls:morphNames.filter(n=>n.startsWith('Gaze '))},lashConstruction:lashEvidence,...(referenceSculpt?{browConstruction:browEvidence}:{}),lipMaterial:{schema:'wish-vermilion/1',source:'measured lip pigment with inferred grooves and sheen'},mouthConstruction:'welded lip rim and recessed cavity with independent dentition and tongue',neckConstruction:'continuous face-neck-trunk topology with anterolateral jaw transition and interpolated head-to-torso weights; inferred profile',earConstruction:earEvidence,complexion,opticalSurface:optics?(fullGlobes?{...optics.evidence,geometry:'closed globes; measured iris pigment, inferred hidden scleral pigment',globeAtlas:[512,256]}:optics.evidence):{status:'missing measured iris'},skinMicrostructure:micro.evidence,...(referenceSculpt?{surfaceRefinement:{...depthContinuity(profile,aspect),frontColumns:frontN,backColumns:backN,rows,orbitalEnvelope:'conservative smooth union',legacyMaximum:depthContinuity(originalProfile,aspect).maximum}}:{}),controlNames:[...morphNames,...Object.keys(globes).flatMap(gazeNames)],artistic:'pending'}};
}
function ellipsoid(points,indices,c,r,n,rows,power=1){
 const shape=v=>Math.sign(v)*Math.abs(v)**power;
 const add=(x,y,z)=>{points.push([round(c[0]+shape(x)*r[0]),round(c[1]+shape(y)*r[1]),round(c[2]+shape(z)*r[2])]);return points.length-1;};
 const top=add(0,1,0),rings=[];
 for(let j=1;j<rows;j++){
  const p=Math.PI*j/rows,ring=[];
  for(let k=0;k<n;k++){const t=2*Math.PI*k/n;ring.push(add(Math.sin(p)*Math.sin(t),Math.cos(p),Math.sin(p)*Math.cos(t)));}rings.push(ring);
 }
 const bottom=add(0,-1,0);
 for(let k=0;k<n;k++){
  const q=(k+1)%n;indices.push(top,rings[0][k],rings[0][q]);
  for(let j=1;j<rings.length;j++)indices.push(rings[j-1][k],rings[j][k],rings[j][q],rings[j-1][k],rings[j][q],rings[j-1][q]);
  indices.push(bottom,rings.at(-1)[q],rings.at(-1)[k]);
 }
}
function component(name,points,indices,material,j,open){
 return {part:{name,node:0,skin:0,points,indices,normals:normalField(points,indices),uv:points.map(()=>[0,0]),joints:points.map(()=>[j,j,j,j]),weights:points.map(()=>[1,0,0,0]),...(open?{morphs:[{name:'Jaw open',deltas:points.map(()=>open.map(round))}]}:{})},material};
}

