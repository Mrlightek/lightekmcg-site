import {constructionRegistration} from './mesh-trace-construction.mjs';
import {planeCoordinates} from './mesh-workplanes.mjs';
import {meshTriangles} from './mesh-topology.mjs';

export const traceSurfaceDefaults={appearance:'clay',light:'studio',valueStrength:.25};
const appearances=['clay','smooth','points','values'];
const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n));
const neutral=[157,164,165];
const size=144;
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
  const result={sheet,bounds,uv,style};
  caches.set(mesh,result);
  return result;
}

export function traceTriangleUVs(mesh,mapping){
  return meshTriangles(mesh).flatMap(({ids})=>ids.flatMap(i=>mapping.uv[i]));
}

function samplesFor(mapping,kind){
  const [u,v]=mapping.bounds;
  const layer=mapping.sheet.layers.find(item=>item.kind===kind);
  return layer.dots.map(({p,radius,ink})=>({
    x:(.5+(p[0]-u.mid)/u.size)*size-.5,y:(.5-(p[1]-v.mid)/v.size)*size-.5,
    rx:radius/u.size*size,ry:radius/v.size*size,
    values:kind==='stipple'?[ink]:rgb(ink)
  }));
}

function continuous(samples,channels,fallback){
  const stride=channels+1,out=new Float32Array(size*size*stride);
  const spread=clamp(size*1.25/Math.sqrt(Math.max(1,samples.length)),4,size);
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

export function bakeTraceSurface(mapping){
  const {appearance,light,valueStrength}=mapping.style;
  const pigment=samplesFor(mapping,'pigment'),stipple=samplesFor(mapping,'stipple');
  const colors=continuous(appearance==='smooth'?pigment:[],3,neutral);
  const tones=appearance==='values'||(light==='studio'&&valueStrength>0)?continuous(stipple,1,[128]):()=>128;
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
  return {width:size,height:size,bytes};
}

export function traceSurfaceArtwork(mapping){
  const {sheet,bounds,style}=mapping;
  const key=JSON.stringify([bounds,style.appearance,style.light,style.valueStrength]);
  if(!atlasCache.has(sheet))atlasCache.set(sheet,new Map());
  const atlas=atlasCache.get(sheet);
  if(atlas.has(key))return atlas.get(key);
  const {width,height,bytes}=bakeTraceSurface(mapping);
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.putImageData(new ImageData(bytes,width,height),0,0);
  const result={canvas,bytes,width,height};
  if(atlas.size===4)atlas.delete(atlas.keys().next().value);
  atlas.set(key,result);
  return result;
}
