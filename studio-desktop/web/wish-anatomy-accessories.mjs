// Local, editable inferred pinnae and jewelry. Construct solid geometry from
// semantic measurements, not extruded raster silhouettes or painted metal.
import {chainProfile,normalField} from './wish-surface.mjs';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const round=x=>Math.round(x*1e6)/1e6;
const unit=v=>{const d=Math.hypot(...v);return v.map(x=>x/d);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const gold={name:'Inferred gold metal',base:[.85,.47,.125,1],metallic:.88,roughness:.23};
const polygonArea=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))*.5;
async function metal(actor,role,box){
 const im=new Image();im.src=actor.layers[role].art;await im.decode();
 const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d'),w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;
 ctx.drawImage(im,box[0]*w,box[1]*h,(box[2]-box[0])*w,(box[3]-box[1])*h,0,0,64,64);
 const p=ctx.getImageData(0,0,64,64).data,sw=[];
 for(let i=0;i<p.length;i+=4)if(p[i+3]>180&&p[i]>85)sw.push([p[i],p[i+1],p[i+2]]);
 if(sw.length<12)return gold;
 sw.sort((a,b)=>a.reduce((s,x)=>s+x,0)-b.reduce((s,x)=>s+x,0));
 const a=sw.slice(Math.floor(sw.length*.58),Math.ceil(sw.length*.88)),rgb=[0,1,2].map(k=>a.reduce((s,p)=>s+p[k],0)/a.length);
 const warm=rgb[0]>rgb[2]*1.25;
 return {name:warm?'Sampled warm metal':'Sampled neutral metal',base:warm?[clamp(rgb[0]/255),clamp(rgb[1]/255*.88),clamp(rgb[2]/255*.68),1]:[...rgb.map(v=>clamp(v/255)),1],metallic:.88,roughness:.23};
}
const g=(x,c,w)=>Math.exp(-(((x-c)/w)**2));
function finish(name,points,indices,material,j,anchor){
 // Enforce outward winding for the two possible ear orientations.
 let volume=0;for(let k=0;k<indices.length;k+=3){
  const [a,b,c]=indices.slice(k,k+3).map(i=>points[i]),n=cross(b,c);volume+=a.reduce((s,v,i)=>s+v*n[i],0);
 }if(volume<0)for(let k=0;k<indices.length;k+=3)[indices[k+1],indices[k+2]]=[indices[k+2],indices[k+1]];
 points=points.map(p=>p.map(round));
 return {part:{name,node:0,skin:0,points,indices,normals:normalField(points,indices),uv:points.map(()=>[0,0]),joints:points.map(()=>[j,j,j,j]),weights:points.map(()=>[1,0,0,0])},material,anchor};
}
function tube(path,radius,normal,sections=10){
 const points=[],indices=[],n=path.length;
 for(let k=0;k<n;k++){
  const c=path[k],t=unit(sub(path[(k+1)%n],path[(k+n-1)%n])),b=unit(cross(t,normal)),a=unit(cross(b,t));
  for(let j=0;j<sections;j++){const p=2*Math.PI*j/sections;points.push(c.map((v,i)=>v+radius*(a[i]*Math.cos(p)+b[i]*Math.sin(p))));}
 }
 for(let k=0;k<n;k++)for(let j=0;j<sections;j++){
  const a=k*sections+j,b=((k+1)%n)*sections+j,c=((k+1)%n)*sections+(j+1)%sections,d=k*sections+(j+1)%sections;indices.push(a,b,c,a,c,d);
 }return {points,indices};
}
async function complexion(actor,box){
 const im=new Image();im.src=actor.layers.head.art;await im.decode();
 const c=document.createElement('canvas');c.width=c.height=100;const ctx=c.getContext('2d'),w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;
 ctx.drawImage(im,box[0]*w,box[1]*h,(box[2]-box[0])*w,(box[3]-box[1])*h,0,0,100,100);
 const p=ctx.getImageData(0,0,100,100).data,colors=[];
 for(let i=0;i<p.length;i+=4)if(p[i+3]>150&&p[i]>70&&p[i]>p[i+1]*1.07&&p[i]>p[i+2]*1.15)colors.push([p[i],p[i+1],p[i+2]]);
 colors.sort((a,b)=>a[0]-b[0]);const a=colors.slice(Math.floor(colors.length*.25),Math.ceil(colors.length*.75));
 const rgb=a.length?[0,1,2].map(k=>a.reduce((s,p)=>s+p[k],0)/a.length/255):[.61,.34,.22];
 return {name:'Inferred pinna complexion',base:[...rgb,1],roughness:.56,metallic:0};
}
function ear(role,s,head,aspect,material,j){
 const [l,t,r,b]=s.box,side=role.endsWith('L')?1:-1,cx=((l+r)*.5-.5)*aspect,cy=.5-(t+b)*.5;
 const rx=(r-l)*aspect*.5,ry=(b-t)*.5,cz=clamp(head.front((l+r)*.5,(t+b)*.5)+.006,.008,.073);
 const points=[],indices=[],rings=[],n=40;
 function point(rad,theta,rear=false){
  const x=rad*Math.cos(theta),y=rad*Math.sin(theta);
  // Helix ridge, concha depression, forked antihelix, tragus and fleshy lobe.
  const helix=.34*g(rad,.83,.12),concha=-.27*g(x,-.22*side,.40)*g(y,.02,.43);
  const anti=.21*g(rad,.49,.13)*g(y,.33,.69),tragus=.22*g(x,-.63*side,.23)*g(y,-.08,.25);
  const lobe=.25*g(y,-.80,.28)*g(x,0,.65);
  const relief=rear?-.32*Math.sqrt(Math.max(0,1-rad*rad)):(helix+concha+anti+tragus+lobe)*Math.sqrt(Math.max(0,1-rad));
  const px=cx+rx*x*(1-.15*Math.max(0,-y))+side*rx*relief*.38;
  const py=cy+ry*y, pz=cz-side*.68*rx*x+rx*relief*1.9;
  points.push([px,py,pz]);return points.length-1;
 }
 const front=point(0,0);
 for(const rad of [.18,.32,.46,.59,.70,.81,.91,1])rings.push(Array.from({length:n},(_,k)=>point(rad,k*2*Math.PI/n)));
 for(const rad of [.76,.44,.20])rings.push(Array.from({length:n},(_,k)=>point(rad,k*2*Math.PI/n,true)));
 const back=point(0,0,true);
 for(let k=0;k<n;k++){const q=(k+1)%n;indices.push(front,rings[0][k],rings[0][q]);
  for(let i=1;i<rings.length;i++)indices.push(rings[i-1][k],rings[i][k],rings[i][q],rings[i-1][k],rings[i][q],rings[i-1][q]);
  indices.push(back,rings.at(-1)[q],rings.at(-1)[k]);
 }
 return finish(role,points,indices,material,j,[cx,cy-ry*.79,cz]);
}
function pendant(cx,cy,z,size,j,material){
 // Closed extruded cross: one contour, constant thickness, two concave caps
 // triangulated using an exact, non-overlapping grid of the five cross cells.
 const w=size*.17,h=size*.5,t=size*.10,xy=[[-w,h],[w,h],[w,w],[size*.38,w],[size*.38,-w],[w,-w],[w,-h],[-w,-h],[-w,-w],[-size*.38,-w],[-size*.38,w],[-w,w]];
 const points=xy.map(p=>[cx+p[0],cy+p[1],z+t]);points.push(...xy.map(p=>[cx+p[0],cy+p[1],z-t]));
 const indices=[],quads=[[0,1,2,11],[11,2,5,8],[8,5,6,7],[10,11,8,9],[2,3,4,5]];
 for(const [a,b,c,d] of quads)indices.push(a,b,c,a,c,d,a+12,c+12,b+12,a+12,d+12,c+12);
 for(let k=0;k<12;k++){const q=(k+1)%12;indices.push(k,k+12,q+12,k,q+12,q);}
 return finish('necklace_pendant',points,indices,material,j);
}
export async function buildAnatomicalAccessories(actor,shapes,aspect,ids,joinedEars=new Map()){
 const guide=new Map(actor.modelGuide.guide.regions.map(r=>[r.role,r.polygon]));
 const parts=[],consumed=[],metadata={},anchors=new Map(),head=shapes.get('head'),skin=await complexion(actor,head.box);
 const add=(role,component,description)=>{parts.push(component);consumed.push(role);metadata[role]=description;if(component.anchor)anchors.set(role,component.anchor);};
 for(const side of ['R','L']){
  const role='ear_'+side,s=shapes.get(role),id=ids.get(role);
  if(joinedEars.has(role))anchors.set(role,joinedEars.get(role));
  else if(s&&id!==undefined)add(role,ear(role,s,head,aspect,skin,id),'inferred cupped pinna with helix, concha, antihelix, tragus and lobe');
  const hoop='earring_'+side,q=shapes.get(hoop),j=ids.get(hoop);
  if(q&&j!==undefined){
   const [l,t,r,b]=q.box;
   // Only thin perimeter-shaped contours imply a hoop; retain the existing
   // provider for filled studs or unidentified silhouettes.
   if(polygonArea(guide.get(hoop))/((r-l)*(b-t))>.60)continue;
   const rx=(r-l)*aspect*.45,ry=(b-t)*.46,cx=((l+r)*.5-.5)*aspect,cy=.5-(t+b)*.5,sign=side==='L'?1:-1;
   const radius=Math.min(rx*.20,ry*.105,.0035),attachment=anchors.get(role),cz=joinedEars.has(role)?Math.max(attachment[2]+.005,head.front((l+r)*.5,t)*.75+.026):(attachment?.[2]??clamp(head.front((l+r)*.5,t)*.6,0,.05))+.005;
   const path=Array.from({length:48},(_,k)=>{const a=k*2*Math.PI/48;return [cx+rx*Math.sin(a),cy+ry*Math.cos(a),cz+sign*rx*.65*Math.sin(a)+ry*.09*(1-Math.cos(a))];});
   if(joinedEars.has(role)){
    // Top of the hoop is physically anchored to the connected lobe.
    // Ease the bounded adjustment away from the attachment rather than
    // shifting the entire measured earring silhouette.
    const target=joinedEars.get(role),offset=target.map((v,i)=>v-path[0][i]);
    for(let k=0;k<path.length;k++){
     const f=(1+Math.cos(k*2*Math.PI/path.length))*.5;
     path[k]=path[k].map((v,i)=>v+offset[i]*f*f);
     // The lobe is a rigid attachment; away from it allow the ring to
     // swing forward to clear the inferred side of the face. Preserve X/Y.
     const [x,y,z]=path[k],u=x/aspect+.5,v=.5-y,[lo,hi]=head.slice(v);
     if(v>=head.box[1]&&v<=head.box[3]&&u>=lo&&u<=hi)
      path[k][2]=z+Math.max(0,head.front(u,v)+radius*2-z)*(1-f*f);
    }
   }
   const {points,indices}=tube(path,radius,unit([-sign*.65,0,1]));
   add(hoop,finish(hoop,points,indices,await metal(actor,hoop,q.box),j,path[0]),'closed three-dimensional metal hoop; pivot at measured top attachment');
  }
 }
 if(shapes.has('necklace')&&ids.has('necklace')){
  const necklace=shapes.get('necklace'),[l,t,r,b]=necklace.box,cx=((l+r)*.5-.5)*aspect,rx=(r-l)*aspect*.52,span=b-t,j=ids.get('necklace'),torso=chainProfile(['torso'],shapes,aspect);
  const width=v=>{const [x,y]=necklace.slice(v);return y-x;};
  const crossPendant=width(t+span*.78)>1.35*Math.max(width(t+span*.66),width(t+span*.94));
  const vFront=t+span*(crossPendant?.55:.94),vBack=Math.max(head.box[3]+.004,t-.012);
  const path=Array.from({length:64},(_,k)=>{const a=k*2*Math.PI/64,v=(vFront+vBack)/2+(vFront-vBack)/2*Math.cos(a),q=torso.section(v);
   return [cx+rx*Math.sin(a),.5-v,q.z+Math.max(q.rz*.66,rx*.62)*Math.cos(a)+.004*Math.max(0,Math.cos(a))];});
  const {points,indices}=tube(path,.00095,[0,1,0]);
  const material=await metal(actor,'necklace',necklace.box);
  add('necklace',finish('necklace',points,indices,material,j),'closed draped metal chain, inferred rear path');
  const front=path[0],size=Math.min(.015,span*.39);
  if(crossPendant)parts.push(pendant(front[0],front[1]-size*.51,front[2]+.0015,size,j,material));
 }
 for(const side of ['R','L']){
  const role='bracelet_'+side,s=shapes.get(role),wrist=shapes.get('forearm_'+side),hand=shapes.get('hand_'+side),j=ids.get(role);
  if(!s||!wrist||!hand||j===undefined)continue;
  const profile=chainProfile(['forearm_'+side,'hand_'+side],shapes,aspect),[l,t,r,b]=s.box,v=(t+b)/2,q=profile.section(v),rx=Math.max((r-l)*aspect*.47,q.rx*aspect*1.08);
  const path=Array.from({length:40},(_,k)=>{const a=k*2*Math.PI/40;return [(q.center-.5)*aspect+rx*Math.sin(a),.5-v+.002*Math.sin(a),q.z+Math.max(q.rz*1.15,rx*.68)*Math.cos(a)];});
  const {points,indices}=tube(path,Math.min(.0032,(b-t)*.14),[0,1,0]);
  add(role,finish(role,points,indices,await metal(actor,role,s.box),j),'closed wrist band with inferred rear path');
 }
 return {parts,consumed,metadata,anchors};
}
