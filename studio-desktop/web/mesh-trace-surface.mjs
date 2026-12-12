import {sampleContour} from './mesh-contours.mjs';
import {constructionRegistration} from './mesh-trace-construction.mjs';
import {planeCoordinates} from './mesh-workplanes.mjs';
import {meshTriangles} from './mesh-topology.mjs';

const detailDefaults={interpolation:1,detailPaths:'off',detailWidth:1.2,detailColor:'#c7d68c',detailRelief:.22};
export const traceSurfaceDefaults={appearance:'clay',light:'studio',valueStrength:.25,...detailDefaults};
const pathModes=['off','all','drawn'];
const range=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const appearances=['clay','smooth','points','values'];
const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n));
const neutral=[157,164,165];
const baseSize=144;
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const caches=new WeakMap(), atlasCache=new WeakMap();

function registration(mesh){
  const spec=mesh.construction??mesh.traceSurface?.anchor;
  if(!spec)return null;
  return constructionRegistration(mesh,spec);
}

export function validateTraceSurface(mesh){
  const style=mesh.traceSurface;
  if(style===undefined)return;
  if(!style||!appearances.includes(style.appearance)||!['studio','reference'].includes(style.light)||
    !Number.isFinite(style.valueStrength)||style.valueStrength<0||style.valueStrength>1||
    (!mesh.construction&&!style.anchor))throw new Error('Invalid linked trace surface settings.');
  const detail={...detailDefaults,...style};
  if(!pathModes.includes(detail.detailPaths)||!range(detail.detailWidth,.4,3)||
    typeof detail.detailColor!=='string'||!/^#[0-9a-f]{6}$/i.test(detail.detailColor)||
    !range(detail.detailRelief,0,1)||!range(detail.interpolation,.25,2))throw new Error('Invalid trace detail settings.');
  // A linked mesh may be returned to the construction-contour step before lofting again.
  if(!mesh.construction||mesh.points.length)registration(mesh);
}

export function traceSurfaceMapping(mesh){
  const style=mesh?.traceSurface;
  if(!style||!mesh.points.length||style.appearance==='clay')return null;
  if(caches.has(mesh))return caches.get(mesh);
  const {sheet,frame,bounds,dimensions}=registration(mesh);
  const uv=mesh.points.map(point=>{
    const [u,v]=planeCoordinates(frame,point);
    return [clamp(.5+(u-bounds[0].mid)/dimensions[0]),clamp(.5-(v-bounds[1].mid)/dimensions[1])];
  });
  const size=Math.min(288,Math.max(baseSize,Math.round((sheet.tracingSettings?.resolution??256)*.45)));
  const result={sheet,bounds,uv,size,style:{...detailDefaults,...style}};
  caches.set(mesh,result);
  return result;
}

export function traceTriangleUVs(mesh,mapping){
  return meshTriangles(mesh).flatMap(({ids})=>ids.flatMap(i=>mapping.uv[i]));
}

// Both vector strokes and point samples use the same tracing-sheet projection.
function sheetPixel(size,[u,v],[x,y]){
  return [(.5+(x-u.mid)/u.size)*size-.5,(.5-(y-v.mid)/v.size)*size-.5];
}

function samplesFor(mapping,kind){
  const {bounds:[u,v],size}=mapping;
  const layer=mapping.sheet.layers.find(item=>item.kind===kind);
  return layer.dots.map(({p,radius,ink})=>{
    const [x,y]=sheetPixel(size,mapping.bounds,p);
    return {x,y,rx:radius/u.size*size,ry:radius/v.size*size,values:kind==='stipple'?[ink]:rgb(ink)};
  });
}

function continuous(size,samples,channels,fallback,interpolation=1){
  const stride=channels+1,out=new Float32Array(size*size*stride);
  const spread=clamp(size*1.25*interpolation/Math.sqrt(Math.max(1,samples.length)),4,size);
  for(const {x,y,rx,ry,values} of samples){
    const sx=clamp(Math.max(rx,spread),4,size),sy=clamp(Math.max(ry,spread),4,size);
    for(let row=Math.max(0,Math.ceil(y-sy));row<=Math.min(size-1,y+sy);row++){
      for(let col=Math.max(0,Math.ceil(x-sx));col<=Math.min(size-1,x+sx);col++){
        const d=((col-x)/sx)**2+((row-y)/sy)**2;
        if(d>=1)continue;
        const weight=(1-d)**3, i=(row*size+col)*stride;
        out[i]+=weight;
        for(let c=0;c<channels;c++)out[i+c+1]+=weight*values[c];
      }
    }
  }
  // Extend the painted field beyond sparse samples and the silhouette. The
  // triangles clip this field, so it cannot paint beyond the mesh itself.
  const queue=new Int32Array(size*size), filled=new Uint8Array(size*size);
  let end=0;
  for(let i=0;i<filled.length;i++){
    const index=i*stride,weight=out[index];
    if(weight<=1e-5)continue;
    for(let c=0;c<channels;c++)out[index+c+1]/=weight;
    filled[i]=1;queue[end++]=i;
  }
  for(let next=0;next<end;next++){
    const i=queue[next],col=i%size;
    for(const n of [col?i-1:-1,col<size-1?i+1:-1,i-size,i+size]){
      if(n<0||n>=filled.length||filled[n])continue;
      filled[n]=1;queue[end++]=n;
      for(let c=0;c<channels;c++)out[n*stride+c+1]=out[i*stride+c+1];
    }
  }
  return (i,c)=>filled[i]?out[i*stride+c+1]:fallback[c];
}

function detailCoverage(mapping){
  const {bounds,sheet,size,style:{appearance,detailPaths,detailWidth}}=mapping;
  if(!['smooth','points'].includes(appearance)||!detailPaths||detailPaths==='off')return null;
  const paths=sheet.layers.find(layer=>layer.kind==='outline').paths.filter(path=>
    !path.closed&&path.knots.length>=2&&(detailPaths==='all'||!path.generated));
  if(!paths.length)return null;
  const coverage=new Float32Array(size*size);
  const step=bounds.map(({size:span})=>span/size),feather=Math.min(...step);
  for(const path of paths){
    const radius=path.width*detailWidth*.5;
    const pad=step.map(n=>(radius+feather)/n);
    const count=(path.knots.length-1)*8;
    const points=path.kind==='line'?path.knots.map(knot=>knot.p):
      Array.from({length:count+1},(_,i)=>sampleContour(path,i/count));
    const projected=points.map(point=>sheetPixel(size,bounds,point));
    for(let j=1;j<points.length;j++){
      const [a,b]=projected.slice(j-1,j+1);
      const dx=(b[0]-a[0])*step[0],dy=(b[1]-a[1])*step[1],length=dx*dx+dy*dy;
      if(!length)continue;
      const left=Math.max(0,Math.ceil(Math.min(a[0],b[0])-pad[0]));
      const right=Math.min(size-1,Math.floor(Math.max(a[0],b[0])+pad[0]));
      const top=Math.max(0,Math.ceil(Math.min(a[1],b[1])-pad[1]));
      const bottom=Math.min(size-1,Math.floor(Math.max(a[1],b[1])+pad[1]));
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const px=(x-a[0])*step[0],py=(y-a[1])*step[1];
        const t=clamp((px*dx+py*dy)/length);
        const alpha=clamp((radius-Math.hypot(px-t*dx,py-t*dy))/feather+.5);
        const index=y*size+x;
        coverage[index]=Math.max(coverage[index],alpha);
      }
    }
  }
  return coverage;
}

function detailMaterial(size,bytes,coverage,style){
  const ink=rgb(style.detailColor);
  for(let i=0;i<coverage.length;i++)for(let c=0;c<3;c++)
    bytes[i*4+c]+=(ink[c]-bytes[i*4+c])*coverage[i];
  if(style.light!=='studio'||!style.detailRelief)return {};
  const normalBytes=new Uint8ClampedArray(bytes.length),previewBytes=bytes.slice();
  const relief=style.detailRelief*.8;
  for(let i=0;i<coverage.length;i++){
    const x=i%size,y=Math.floor(i/size),offset=i*4;
    const dx=(coverage[y*size+Math.max(0,x-1)]-coverage[y*size+Math.min(size-1,x+1)])*relief;
    const dy=(coverage[Math.max(0,y-1)*size+x]-coverage[Math.min(size-1,y+1)*size+x])*relief;
    const length=Math.hypot(dx,dy,1);
    normalBytes.set([127.5+127.5*dx/length,127.5+127.5*dy/length,127.5+127.5/length,255],offset);
    const shade=1+.34*(dx+dy)/length;
    for(let c=0;c<3;c++)previewBytes[offset+c]*=shade;
  }
  return {normalBytes,previewBytes};
}

export function bakeTraceSurface(mapping){
  const {appearance,light,valueStrength}=mapping.style;
  const {size}=mapping;
  const pigment=samplesFor(mapping,'pigment'),stipple=samplesFor(mapping,'stipple');
  const colors=continuous(size,appearance==='smooth'?pigment:[],3,neutral,mapping.style.interpolation??1);
  const tones=appearance==='values'||(light==='studio'&&valueStrength>0)?continuous(size,stipple,1,[128]):()=>128;
  const bytes=new Uint8ClampedArray(size*size*4);
  const value=light==='reference'?0:valueStrength;
  const put=(i,c,n)=>{bytes[i*4+c]=n;};
  for(let i=0;i<size*size;i++){
    const tone=tones(i,0);
    for(let c=0;c<3;c++){
      const color=colors(i,c);
      put(i,c,appearance==='values'?tone:color*(1+value*(tone/128-1)));
    }
    put(i,3,255);
  }
  if(appearance==='points'){
    for(const {x,y,rx,ry,values} of pigment){
      for(let row=Math.max(0,Math.ceil(y-ry-1));row<=Math.min(size-1,y+ry+1);row++){
        for(let col=Math.max(0,Math.ceil(x-rx-1));col<=Math.min(size-1,x+rx+1);col++){
          const d=Math.hypot((col-x)/rx,(row-y)/ry);
          const opacity=clamp((1-d)*Math.min(rx,ry)+.5);
          const i=row*size+col;
          const tint=1+value*(tones(i,0)/128-1);
          for(let c=0;c<3;c++)put(i,c,bytes[i*4+c]*(1-opacity)+values[c]*tint*opacity);
        }
      }
    }
  }
  const coverage=detailCoverage(mapping);
  return {width:size,height:size,bytes,...(coverage?detailMaterial(size,bytes,coverage,mapping.style):{})};
}

export function traceSurfaceArtwork(mapping){
  const {sheet,bounds,style}=mapping;
  const key=JSON.stringify([mapping.size,bounds,style.appearance,style.light,style.valueStrength,
    style.detailPaths,style.detailWidth,style.detailColor,style.detailRelief,style.interpolation]);
  if(!atlasCache.has(sheet))atlasCache.set(sheet,new Map());
  const atlas=atlasCache.get(sheet);
  if(atlas.has(key))return atlas.get(key);
  const {width,height,bytes,normalBytes,previewBytes}=bakeTraceSurface(mapping);
  function texture(pixels){
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    canvas.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
    return canvas;
  }
  const canvas=texture(bytes);
  const result={canvas,bytes,width,height,normal:normalBytes?texture(normalBytes):null,
    preview:previewBytes?{canvas:texture(previewBytes),bytes:previewBytes,width,height}:null};
  if(atlas.size===4)atlas.delete(atlas.keys().next().value);
  atlas.set(key,result);
  return result;
}
