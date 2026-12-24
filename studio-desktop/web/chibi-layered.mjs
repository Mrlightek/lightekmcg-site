// Native, local-only authored-layer import, reviewed tracing and photo palette.
// A traced cutout never certifies artwork behind an occlusion.
import {validateChibiRig,drawChibi} from './chibi-rig.mjs';
const validName=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const finite=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
const pair=(p,w,h)=>Array.isArray(p)&&p.length===2&&finite(p[0],0,w)&&finite(p[1],0,h);
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
export async function decodeLayer(art){
 if(typeof art!=='string'||art.length>16_000_000||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(art))throw Error('Choose a local PNG layer.');
 // Inspect IHDR before decoding, to cap decompression memory on older CPUs.
 const head=atob(art.slice('data:image/png;base64,'.length,'data:image/png;base64,'.length+32));
 if(head.slice(0,8)!=='\x89PNG\r\n\x1a\n'||head.slice(12,16)!=='IHDR')throw Error('Invalid PNG layer header.');
 const uint=o=>head.charCodeAt(o)*16777216+head.charCodeAt(o+1)*65536+head.charCodeAt(o+2)*256+head.charCodeAt(o+3);
 if(!finite(uint(16),1,1700)||!finite(uint(20),1,1700))throw Error('Layer exceeds the canvas budget.');
 const im=new Image();im.src=art;await im.decode();
 if(!finite(im.naturalWidth,1,1700)||!finite(im.naturalHeight,1,1700))throw Error('Layer exceeds the canvas budget.');
 return im;
}
function bounds(d,w,h){
 let x0=w,y0=h,x1=-1,y1=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[(y*w+x)*4+3]){
  x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
 }
 if(x1<0)throw Error('A character part has no visible artwork.');
 return [x0,y0,x1-x0+1,y1-y0+1];
}
function dimensions(a){
 if(!Array.isArray(a)||a.length!==2||!a.every(n=>Number.isInteger(n)&&finite(n,64,1700)))throw Error('Choose a canvas from 64 to 1700 pixels.');
 return a;
}
function checkGraph(parts,w,h){
 if(!Array.isArray(parts)||!parts.length||parts.length>32)throw Error('Choose 1–32 independently authored parts.');
 const names=new Set(parts.map(p=>p.name));
 if(names.size!==parts.length||parts.filter(p=>p.parent===null).length!==1)throw Error('The manifest needs unique parts and one root.');
 for(const p of parts){
  if(!validName(p.name)||!pair(p.pivot,w,h)||!finite(p.z,-100,100)||(p.parent!==null&&!names.has(p.parent)))throw Error('Invalid part parent, pivot or draw order.');
  const seen=new Set();let n=p;while(n){if(seen.has(n.name))throw Error('Cyclic layer hierarchy.');seen.add(n.name);n=parts.find(v=>v.name===n.parent);}
 }
}
function motion(parts){
 const tracks={};
 for(const p of parts){
  const amount={head:3,hair_front:-2,hair_back:2,arm_l:8,arm_r:-8,leg_l:-3,leg_r:3}[p.name];
  if(amount&&p.parent!==null)tracks[p.name]={rotate:[[0,0],[1,amount],[2,0]]};
 }
 return Object.keys(tracks).length?{pose_check:{duration:2,loop:false,tracks}}:{};
}
async function assemble(w,h,parts,meta){
 const r=validateChibiRig({format:'chibirig',version:1,mode:'authored',canvas:{w,h},
   bones:parts.map(({name,parent,pivot})=>({name,parent,pivot})),
   parts:parts.map(({name,art,x,y,w,h,z,motionSupport})=>({name,bone:name,art,x,y,w,h,z,depth:(z+100)/200,...(motionSupport?{motionSupport}:{})})),
   animations:motion(parts),clips:[],meta});
 const images=new Map();for(const p of r.parts)images.set(p.art,await decodeLayer(p.art));
 const c=canvas(w,h);drawChibi(c.getContext('2d'),r,images,w,h,0,{rest:true});
 return {rig:r,art:c.toDataURL('image/png')};
}
// GIMP/PDF and supplied Ruby manifest: full canvas OR trimmed layers in the
// same absolute coordinates, viewer convention. Do not silently rescale.
export async function importAuthoredLayers(manifest,readPNG){
 const [w,h]=dimensions(manifest.canvas),parts=manifest.parts;
 checkGraph(parts,w,h);
 if(new Set(parts.map(p=>p.file)).size!==parts.length)throw Error('Use distinct layer files.');
 const out=[];
 for(const p of parts){
  if(typeof p.file!=='string'||!/^[A-Za-z0-9_-]+\.png$/.test(p.file)||!Number.isInteger(p.x)||!Number.isInteger(p.y)||p.x<0||p.y<0)throw Error('Invalid layer file or offset.');
  const art=await readPNG(p.file),im=await decodeLayer(art),iw=im.naturalWidth,ih=im.naturalHeight;
  if(p.x+iw>w||p.y+ih>h)throw Error('Layer extends beyond its authored canvas.');
  const c=canvas(iw,ih),g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,iw,ih).data;
  const [x,y,bw,bh]=bounds(d,iw,ih);
  if(bw===iw&&bh===ih)out.push({...p,art,w:iw,h:ih});
  else{const b=canvas(bw,bh);b.getContext('2d').drawImage(c,x,y,bw,bh,0,0,bw,bh);out.push({...p,x:p.x+x,y:p.y+y,w:bw,h:bh,art:b.toDataURL('image/png')});}
 }
 return assemble(w,h,out,{layerWorkflow:'portable-png-import',
  concealedSurfaces:manifest.sourceKind==='traced-cutout'?'not reconstructed; imported cutout':'unknown; completeness of supplied layers is not automatically verified',
  sourceKind:manifest.sourceKind==='traced-cutout'?'traced-cutout':'unverified-layer-source',sideConvention:'viewer',groupShading:'flattened on import'});
}
function inside(poly,x,y){
 let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)hit=!hit;
 }return hit;
}
// The settings shape matches the supplied user's polygon API (first match wins).
export async function traceIllustration(art,cfg,palette={}){
 const im=await decodeLayer(art),[w,h]=dimensions([im.naturalWidth,im.naturalHeight]);
 const r=cfg?.rig??cfg;
 if(!r||!Array.isArray(r.parts)||!Number.isInteger(r.alpha_floor)||!finite(r.alpha_floor,0,32)||!finite(r.joint_overlap,0,128))throw Error('Invalid trace profile.');
 const seam=r.seam_overlap??Math.min(24,Math.round(r.joint_overlap*.7));
 if(!Number.isInteger(seam)||!finite(seam,0,48)||(r.support_adjacent!==undefined&&typeof r.support_adjacent!=='boolean'))throw Error('Invalid seam overlap.');
 const root={name:r.root,parent:null,z:r.root_z,pivot:r.root_pivot},parts=[...r.parts,root],preserve=r.preserve_visible===true,floor=preserve?0:r.alpha_floor;
 checkGraph(parts,w,h);
 for(const p of r.parts)if(!Array.isArray(p.polygon)||p.polygon.length<3||p.polygon.length>128||!p.polygon.every(v=>pair(v,w,h))||p.parent===null)throw Error('Trace every part with a polygon and joint.');
 const c=canvas(w,h),g=c.getContext('2d');g.drawImage(im,0,0);
 const pixels=g.getImageData(0,0,w,h).data;
 if(!pixels.some((v,i)=>i%4===3&&v<=floor))throw Error('Remove the background before tracing.');
 const layers=new Map(parts.map(p=>[p.name,g.createImageData(w,h)])),supports=new Map();
 const facial=n=>['eye_l','eye_r','brow_l','brow_r','nose','mouth'].includes(n);
 const boxes=r.parts.map(p=>[Math.min(...p.polygon.map(v=>v[0])),Math.min(...p.polygon.map(v=>v[1])),Math.max(...p.polygon.map(v=>v[0])),Math.max(...p.polygon.map(v=>v[1]))]);
 const owner=new Uint8Array(w*h),index=new Map(parts.map((p,i)=>[p.name,i+1]));
 const overlap2=r.joint_overlap**2,counts=Object.fromEntries(parts.map(p=>[p.name,0]));let sourcePixels=0,underlapPixels=0;
 const copy=(name,i)=>{const d=layers.get(name).data;for(let k=0;k<4;k++)d[i+k]=pixels[i+k];};
 // For reference-preserving rigs, overlap is hidden at neutral, then
 // follows its supporting bone only when rigid body joints actually move.
 // Never duplicate eyes/lips/brows into these motion-only support plates.
 const support=(name,sourceName,i)=>{
  if(!preserve){copy(name,i);return true;}
  if(pixels[i+3]<240||facial(name)||facial(sourceName))return false;
  if(!supports.has(name))supports.set(name,g.createImageData(w,h));
  const d=supports.get(name).data;for(let k=0;k<4;k++)d[i+k]=pixels[i+k];return true;
 };
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=4*(y*w+x);if(pixels[i+3]<=floor)continue;
   sourcePixels++;const p=r.parts.find((p,j)=>{const [x0,y0,x1,y1]=boxes[j];return x>=x0&&x<=x1&&y>=y0&&y<=y1&&inside(p.polygon,x,y);})??root;
   copy(p.name,i);counts[p.name]++;owner[y*w+x]=index.get(p.name);
   if(p.parent!==null&&(x-p.pivot[0])**2+(y-p.pivot[1])**2<=overlap2&&(!preserve||parts.find(v=>v.name===p.parent).z<p.z)&&support(p.parent,p.name,i))underlapPixels++;
 }
 if(!sourcePixels||Object.values(counts).some(n=>!n))throw Error('Every traced part and root must own visible pixels.');
 // At an internal seam, extend the visible foreground artwork underneath
 // the adjacent behind layer. No new colors or unseen geometry are invented.
 // Use bounded Manhattan distance from actual shared edges, not arbitrary
 // dilation into the background. Joints still get the original radial overlap.
 let seamSupportPixels=0;
 if(seam){
  const edges=new Map();
  function edge(a,b){
   const ai=owner[a],bi=owner[b];if(!ai||!bi||ai===bi)return;
   const ap=parts[ai-1],bp=parts[bi-1];
   if(r.support_adjacent!==true&&ap.parent!==bp.name&&bp.parent!==ap.name)return;
   if(ap.z===bp.z)return;
   const front=ap.z>bp.z?ai:bi,back=front===ai?bi:ai,key=front*32+back;
   if(!edges.has(key))edges.set(key,{front,back,seeds:[]});
   edges.get(key).seeds.push(front===ai?a:b);
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x;if(x+1<w)edge(i,i+1);if(y+1<h)edge(i,i+w);
  }
  for(const {front,back,seeds} of edges.values()){
   const depth=new Uint8Array(w*h),queue=new Uint32Array(w*h),dest=parts[back-1].name;
   let n=0;function visit(i,d){if(owner[i]!==front||depth[i])return;depth[i]=d;queue[n++]=i;}
   for(const i of seeds)visit(i,1);
   for(let j=0;j<n;j++){
    const i=queue[j],x=i%w,y=(i-x)/w,d=depth[i];
    const newSupport=!(preserve?supports.get(dest)?.data[i*4+3]:layers.get(dest).data[i*4+3]);if(support(dest,parts[front-1].name,i*4)&&newSupport)seamSupportPixels++;
    if(d>=seam)continue;
    if(x)visit(i-1,d+1);if(x+1<w)visit(i+1,d+1);if(y)visit(i-w,d+1);if(y+1<h)visit(i+w,d+1);
   }
  }
 }
 const out=[];
 for(const p of parts){
  const layer=layers.get(p.name),[x,y,bw,bh]=bounds(layer.data,w,h);
  const b=canvas(bw,bh);b.getContext('2d').putImageData(layer,-x,-y,x,y,bw,bh);
  const under=supports.get(p.name);let motionSupport; if(under){const [sx,sy,sw,sh]=bounds(under.data,w,h),s=canvas(sw,sh);s.getContext('2d').putImageData(under,-sx,-sy,sx,sy,sw,sh);motionSupport={art:s.toDataURL('image/png'),x:sx,y:sy,w:sw,h:sh};}
  out.push({...p,x,y,w:bw,h:bh,art:b.toDataURL('image/png'),...(motionSupport?{motionSupport}:{})});
 }
 const swatches=Object.entries(palette);if(swatches.length>16||swatches.some(([k,v])=>!validName(k)||typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v)))throw Error('Invalid photo palette.');
 const result=await assemble(w,h,out,{layerWorkflow:'reviewed-polygon-cutout',concealedSurfaces:'not reconstructed; visible-pixel joint and seam overlap only',sideConvention:'viewer',traceProfile:JSON.parse(JSON.stringify({...r,seam_overlap:seam})),palette:Object.fromEntries(swatches)});
 return {...result,receipt:{schema:'chibi-trace/1',sourcePixels,assignedPixels:Object.values(counts).reduce((a,b)=>a+b,0),counts,underlapPixels,seamSupportPixels,seamOverlap:seam,concealedSurfaces:'not reconstructed'}};
}
// A reproducible median patch rather than a single potentially noisy pixel.
export function samplePhotoPalette(frame,points,radius=4){
 const {width:w,height:h,data:d}=frame;
 const entries=Object.entries(points??{});
 if(!Number.isInteger(radius)||!finite(radius,0,24)||!entries.length||entries.length>16)throw Error('Invalid palette sample settings.');
 return Object.fromEntries(entries.map(([name,p])=>{
  if(!validName(name)||!pair(p,w-1,h-1)||!p.every(Number.isInteger)||p[0]<radius||p[1]<radius||p[0]+radius>=w||p[1]+radius>=h)throw Error('Palette point '+name+' is outside the photograph.');
  const channels=[[],[],[]];
  for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
   const i=4*((p[1]+dy)*w+p[0]+dx);if(d[i+3]<240)continue;for(let k=0;k<3;k++)channels[k].push(d[i+k]);
  }
  if(!channels[0].length)throw Error('Palette point has no opaque photograph pixels.');
  return [name,'#'+channels.map(a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)].toString(16).padStart(2,'0')).join('')];
 }));
}
