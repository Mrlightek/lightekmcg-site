// Small, independently editable anatomy that uses measured lid and lip
// attachments. No hidden-side measurements are claimed.
import {normalField} from './wish-surface.mjs';
const round=v=>Math.round(v*1e6)/1e6;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const normalize=v=>{const l=Math.hypot(...v);return v.map(n=>n/l);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const plus=(a,b)=>a.map((v,i)=>v+b[i]);
const minus=(a,b)=>a.map((v,i)=>v-b[i]);
const scale=(a,s)=>a.map(v=>v*s);
const volume=(points,faces)=>{let ans=0;for(let i=0;i<faces.length;i+=3){
 const [a,b,c]=faces.slice(i,i+3).map(k=>points[k]),n=cross(b,c);ans+=a.reduce((s,v,k)=>s+v*n[k],0)/6;
}return ans;};

export function eyelashFibers(side,anchors,span,j,controls,motion,refined=false){
 // Three tapered radial sections plus one tip: closed, low-budget curved
 // mesh strands. Every root is a canonical measured upper-lid vertex.
 const points=[],indices=[],morphs=new Map(controls.map(name=>[name,[]])),roots=[];
 const count=refined?Math.min(48,anchors.length*2):Math.min(16,anchors.length),sign=side==='R'?-1:1;
 for(let k=0;k<count;k++){
  const a=anchors[Math.round(k*(anchors.length-1)/Math.max(1,count-1))],t=k/Math.max(1,count-1);
  const lateral=sign*(side==='R'?1-t:t),length=span*((refined?.034:.019)+(refined?.049:.028)*Math.pow(Math.abs(lateral),.75))*(.94+.10*Math.sin(k*2.3));
  const radius=span*((refined?.00093:.0015)+.00042*Math.abs(lateral));
  const start=points.length,local=[],localIndices=[],deltas=new Map(controls.map(name=>[name,[]]));
  // Arc starts upward/forward, curves outward through its tip. In a blink,
  // each fiber travels with the lid and tilts forward instead of detaching.
  const curve=s=>[length*lateral*(.13*s+.60*s*s),length*(.24*s+.66*s*s),length*(.70*s-.20*s*s)];
  const add=(p,s)=>{
   local.push(plus(a.point,p).map(round));
   for(const [name,ds] of deltas)ds.push(plus(motion(name,a.id),name==='Blink '+side?[0,-length*.58*s,length*.34*s]:[0,0,0]).map(round));
  };
  for(const [s,taper] of [[0,1],[.40,.73],[.78,.36]]){
   const c=curve(s),direction=normalize(minus(curve(Math.min(1,s+.015)),curve(Math.max(0,s-.015))));
   const u=normalize(cross(direction,[0,0,1])),v=cross(direction,u);
   for(let n=0;n<3;n++){const angle=2*Math.PI*n/3;add(plus(c,plus(scale(u,radius*taper*Math.cos(angle)),scale(v,radius*taper*Math.sin(angle)))),s);}
  }
  add(curve(1),1);
  localIndices.push(0,2,1);
  for(let ring=0;ring<2;ring++)for(let n=0;n<3;n++){
   const q=(n+1)%3,x=ring*3+n,y=ring*3+q;
   localIndices.push(x,y,y+3,x,y+3,x+3);
  }
  for(let n=0;n<3;n++)localIndices.push(6+n,6+(n+1)%3,9);
  if(volume(local,localIndices)<0)for(let i=0;i<localIndices.length;i+=3)[localIndices[i+1],localIndices[i+2]]=[localIndices[i+2],localIndices[i+1]];
  points.push(...local);indices.push(...localIndices.map(i=>start+i));for(const [name,ds] of deltas)morphs.get(name).push(...ds);
  roots.push({lidLink:a.link,rootVertices:[start,start+1,start+2],tipVertex:start+9});
 }
 return {part:{name:'eyelash_fibers_'+side,node:0,skin:0,points,indices,normals:normalField(points,indices),uv:points.map(()=>[0,0]),joints:points.map(()=>[j,j,j,j]),weights:points.map(()=>[1,0,0,0]),morphs:[...morphs].filter(([,ds])=>ds.some(d=>d.some(Boolean))).map(([name,deltas])=>({name,deltas}))},evidence:{side,fibers:roots.length,roots,source:'measured upper lid; inferred extrusion and curvature'}};
}

// UV-anchored fine vertical vermilion grooves and nonuniform lip sheen.
// The base pigment is the measured connected atlas, not a new skin color.
export function lipSurface(face,lipBounds,baseMap){
 const w=384,h=768,canvas=()=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;},a=canvas(),b=canvas(),g=a.getContext('2d'),q=b.getContext('2d'),normal=g.createImageData(w,h),surface=q.createImageData(w,h);
 const [x0,y0,x1,y1]=lipBounds,rx=(x1-x0)/2,ry=(y1-y0)/2,cx=(x0+x1)/2,cy=(y0+y1)/2;
 for(let y=0;y<h;y++){
  const v=face.box[1]+(face.box[3]-face.box[1])*clamp((y/(h-1))/.45),section=face.section(v);
  for(let x=0;x<w;x++){
   const theta=(x/(w-1)*2-1)*Math.PI,u=section.center+section.rx*Math.sin(theta),lx=(u-cx)/rx,ly=(v-cy)/ry,i=(y*w+x)*4;
   const intensity=Math.exp(-.6*lx*lx-.9*ly*ly)*Math.max(0,Math.cos(theta)),phase=lx*53+1.4*Math.sin(ly*2.4+lx*3.1);
   const dx=.095*Math.cos(phase)*intensity,dy=.028*Math.sin(phase)*intensity,n=normalize([-dx,dy,1]);
   normal.data.set([127.5*(1+n[0]),127.5*(1+n[1]),127.5*(1+n[2]),255],i);
   const rough=clamp(.49-.16*intensity+.033*Math.sin(phase)*intensity,.30,.55);
   surface.data.set([255,rough*255,0,255],i);
  }
 }
 g.putImageData(normal,0,0);q.putImageData(surface,0,0);
 return {name:'Lip · vermilion microstructure',physicalSurface:'lip/1',base:[1,1,1,1],baseMap,normalMap:a.toDataURL('image/png'),surfaceMap:b.toDataURL('image/png'),roughness:1,metallic:0,subsurface:.055};
}

// Dense, curved eyebrow fibers rooted barycentrically on the actual facial
// shell. The same interpolation drives each fiber's expression deltas. The
// brow can still be selected as one part in LS, separate from the skin.
export function eyebrowFibers(side,polygon,sample,span,j,controls,motion){
 const points=[],indices=[],roots=[],morphs=new Map(controls.map(name=>[name,[]]));
 const l=Math.min(...polygon.map(p=>p[0])),r=Math.max(...polygon.map(p=>p[0])),count=48,sign=side==='R'?-1:1;
 function vertical(x){
  const ys=[];for(let i=0,k=polygon.length-1;i<polygon.length;k=i++){
   const a=polygon[k],b=polygon[i];if((a[0]>x)!==(b[0]>x))ys.push(a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0]));
  }return ys.length>=2?[Math.min(...ys),Math.max(...ys)]:null;
 }
 for(let k=0;k<count;k++){
  const t=(k+.5)/count,x=l+(r-l)*t,ys=vertical(x);if(!ys)continue;
  const row=.31+.35*((k*13)%17)/16,y=ys[0]+(ys[1]-ys[0])*row,root=sample(x,y);if(!root)continue;
  const {point,normal,triangle,weights}=root;
  const lateral=side==='R'?1-t:t,length=span*(.012+.016*Math.sin(Math.PI*clamp(lateral+.10)))*(.88+.16*((k*7)%9)/8),rad=span*.00068;
  const tangent=normalize([sign*(.42+.55*lateral),.82-.53*lateral,0]),dot=tangent.reduce((s,v,i)=>s+v*normal[i],0),dir=normalize(minus(tangent,scale(normal,dot))),binormal=normalize(cross(dir,normal));
  const start=points.length;
  function center(s){return plus(point,plus(scale(dir,length*s),scale(normal,length*(.26*Math.sin(Math.PI*s)+.035*s))));}
  function add(p){points.push(p.map(round));for(const [name,arr] of morphs)arr.push([0,1,2].map(axis=>round(triangle.reduce((sum,id,i)=>sum+weights[i]*motion(name,id)[axis],0))));}
  for(const [s,taper] of [[0,1],[.45,.73],[.78,.38]])for(let i=0;i<3;i++){
   const a=2*Math.PI*i/3;add(plus(center(s),plus(scale(binormal,rad*taper*Math.cos(a)),scale(normal,rad*taper*Math.sin(a)))));
  }
  add(center(1));
  const local=[0,2,1];
  for(let row=0;row<2;row++)for(let i=0;i<3;i++){const a=row*3+i,b=row*3+(i+1)%3;local.push(a,b,b+3,a,b+3,a+3);}
  for(let i=0;i<3;i++)local.push(6+i,6+(i+1)%3,9);
  if(volume(points.slice(start),local)<0)for(let i=0;i<local.length;i+=3)[local[i+1],local[i+2]]=[local[i+2],local[i+1]];
  indices.push(...local.map(i=>i+start));roots.push({triangle,weights,rootVertices:[start,start+1,start+2],tipVertex:start+9});
 }
 if(roots.length<24)throw Error('Insufficient brow surface attachments for the measured contour.');
 return {part:{name:'eyebrow_fibers_'+side,node:0,skin:0,points,indices,normals:normalField(points,indices),uv:points.map(()=>[0,0]),joints:points.map(()=>[j,j,j,j]),weights:points.map(()=>[1,0,0,0]),morphs:[...morphs].filter(([,ds])=>ds.some(d=>d.some(Boolean))).map(([name,deltas])=>({name,deltas}))},evidence:{side,fibers:roots.length,roots,source:'barycentric attachment to the canonical facial shell'}};
}
