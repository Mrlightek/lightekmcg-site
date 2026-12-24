// Source-visible pigment + inferred physical optical surfaces. The atlas
// shares the welded head UV chart; it never introduces a second floating eye.
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
const box=p=>[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))];
const inPoly=(p,x,y)=>{let inside=false;for(let i=0,j=p.length-1;i<p.length;j=i++){
 const a=p[i],b=p[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
}return inside;};
async function raster(actor,roles,b,w,h){
 const c=canvas(w,h),g=c.getContext('2d',{willReadFrequently:true});
 for(const r of roles){const a=actor.layers[r]?.art;if(!a)continue;const im=new Image();im.src=a;await im.decode();
  const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height;
  g.drawImage(im,b[0]*iw,b[1]*ih,(b[2]-b[0])*iw,(b[3]-b[1])*ih,0,0,w,h);
 }
 return g.getImageData(0,0,w,h).data;
}
const encode=(c,g,data)=>{g.putImageData(data,0,0);return c.toDataURL('image/png');};
function imageData(w,h){const c=canvas(w,h),g=c.getContext('2d');return {c,g,data:g.createImageData(w,h)};}
const rgba=(data,i,r,g,b)=>{data[i]=clamp(r,0,255);data[i+1]=clamp(g,0,255);data[i+2]=clamp(b,0,255);data[i+3]=255;};
export async function ocularSurface(actor,face,guide){
 // Missing iris measurements must remain visible as a dependency failure,
 // rather than inventing an eye color or claiming preserved likeness.
 if(!['R','L'].every(s=>guide.has('iris_'+s)&&actor.layers['iris_'+s]?.art))return null;
 const w=768,h=1536,fh=768,b=face.box;
 const pigment=imageData(w,h),surface=imageData(w,h);
 const sides=await Promise.all(['R','L'].map(async s=>{
  const eye=guide.get('eye_'+s),iris=guide.get('iris_'+s),eb=box(eye),ib=box(iris),
   image=await raster(actor,['eye_'+s,'iris_'+s],b,w,fh);
  const center=[(ib[0]+ib[2])/2,(ib[1]+ib[3])/2],rx=(ib[2]-ib[0])/2,ry=(ib[3]-ib[1])/2;
  const radial=(u,v)=>Math.hypot((u-center[0])/rx,(v-center[1])/ry);
  const source=(x,y)=>{const i=(clamp(y,0,fh-1)*w+clamp(x,0,w-1))*4;return Array.from(image.slice(i,i+4));};
  const uv=(x,y)=>[mix(b[0],b[2],x/(w-1)),mix(b[1],b[3],y/(fh-1))];
  const highlights=new Set(),valid=[];
  const xl=clamp(Math.floor((ib[0]-b[0])/(b[2]-b[0])*w),0,w-1),xr=clamp(Math.ceil((ib[2]-b[0])/(b[2]-b[0])*w),0,w-1);
  const yt=clamp(Math.floor((ib[1]-b[1])/(b[3]-b[1])*fh),0,fh-1),yb=clamp(Math.ceil((ib[3]-b[1])/(b[3]-b[1])*fh),0,fh-1);
  for(let y=yt;y<=yb;y++)for(let x=xl;x<=xr;x++){
   const [u,v]=uv(x,y),r=radial(u,v),c=source(x,y);
   // Only remove compact, bright, nearly neutral reflections *inside* the
   // measured iris. Never whiten, recolor or remove the sclera or liner.
   if(c[3]<120||r>.87||!inPoly(iris,u,v))continue;
   if(lum(c)>165&&Math.max(...c.slice(0,3))-Math.min(...c.slice(0,3))<64)highlights.add(y*w+x);
   else valid.push({x,y,r,c});
  }
  if(valid.length<20)throw Error('Insufficient measured iris pigment for optical reconstruction: '+s);
  // Include antialiased highlight fringes, but not the white sclera.
  // The finished close-up exposed gray reflection fringes on dark pupils.
  // Only in a measured *dark* central iris, expand to compact neutral
  // midtone highlights. Do not apply this darker-pupil rule to pale irises.
  const core=valid.filter(a=>a.r<.57).map(a=>lum(a.c)).sort((a,b)=>a-b);
  const median=core.length?core[Math.floor(core.length/2)]:255;
  if(median<85)for(const a of valid){
   if(a.r<.76&&lum(a.c)>Math.max(100,median*1.7)&&Math.max(...a.c.slice(0,3))-Math.min(...a.c.slice(0,3))<69)highlights.add(a.y*w+a.x);
  }
  const removed=new Set(highlights);
  for(const key of highlights){const x=key%w,y=Math.floor(key/w);for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
   const X=x+dx,Y=y+dy,[u,v]=uv(X,Y),c=source(X,Y);
   if(radial(u,v)<.88&&c[3]>120&&lum(c)>(median<85?Math.max(74,median*1.45):100)&&Math.max(...c.slice(0,3))-Math.min(...c.slice(0,3))<82)removed.add(Y*w+X);
  }}
  const corrected=new Map();
  for(const key of removed){const x=key%w,y=Math.floor(key/w),r=radial(...uv(x,y)),best=[];
   for(const a of valid){if(removed.has(a.y*w+a.x))continue;
    const dist=(a.x-x)**2+(a.y-y)**2+Math.pow((a.r-r)*rx*w/(b[2]-b[0])*1.8,2);
    if(best.length<8||dist<best.at(-1).dist){best.push({...a,dist});best.sort((a,b)=>a.dist-b.dist);if(best.length>8)best.pop();}
   }
   let sum=0;const rgb=[0,0,0];for(const a of best){const k=1/(4+a.dist);sum+=k;for(let i=0;i<3;i++)rgb[i]+=a.c[i]*k;}
   if(sum)corrected.set(key,rgb.map(v=>v/sum));
  }
  return {s,eb,ib,center,rx,ry,radial,source,corrected,valid:valid.length,samples:valid.filter(a=>!removed.has(a.y*w+a.x)),uv,pixels:0,correctedPixels:0};
 }));
 for(let y=0;y<h;y++){
  const ty=y/(h-1),v=mix(b[1],b[3],ty/.45),q=ty<=.45?face.section(v):null;
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4,angle=(x/(w-1)*2-1)*Math.PI;
   let c=[44,26,22],rough=.65;
   if(q&&Math.cos(angle)>0){
    const u=q.center+q.rx*Math.sin(angle);
    const eye=sides.find(e=>u>=e.eb[0]-.004&&u<=e.eb[2]+.004&&v>=e.eb[1]-.003&&v<=e.eb[3]+.003);
    if(eye){
     const X=clamp(Math.round((u-b[0])/(b[2]-b[0])*(w-1)),0,w-1),Y=clamp(Math.round((v-b[1])/(b[3]-b[1])*(fh-1)),0,fh-1);
     const sample=eye.source(X,Y),replacement=eye.corrected.get(Y*w+X),r=eye.radial(u,v);
     if(sample[3]>32){
      c=replacement??sample.slice(0,3);if(replacement)eye.correctedPixels++;
      // Pigmented iris/pupil and wet sclera are glossy; dark lash/liner
      // outside the iris is matte. No painted highlight is added.
      rough=mix(.16,.62,smooth((r-.90)/.20)*(1-smooth((lum(c)-32)/70)));
      eye.pixels++;
     }
    }
   }
   rgba(pigment.data.data,i,...c);rgba(surface.data.data,i,255,rough*255,0);
  }
 }
 // Globe-specific two-chart atlas. The iris samples stay on the rotating
 // mesh; the hidden circumference and posterior sclera are inferred.
 function globeMaterial(side,ratio){
  const e=sides.find(e=>e.s===side),w2=512,h2=256,base=imageData(w2,h2),gloss=imageData(w2,h2);
  const X=u=>clamp(Math.round((u-b[0])/(b[2]-b[0])*(w-1)),0,w-1),Y=v=>clamp(Math.round((v-b[1])/(b[3]-b[1])*(fh-1)),0,fh-1);
  const sclera=[];
  for(let y=Y(e.eb[1]);y<=Y(e.eb[3]);y++)for(let x=X(e.eb[0]);x<=X(e.eb[2]);x++){
   const c=e.source(x,y);if(c[3]>180&&e.radial(...e.uv(x,y))>1.10&&lum(c)>100&&Math.max(...c.slice(0,3))-Math.min(...c.slice(0,3))<65)sclera.push(c);
  }
  sclera.sort((a,b)=>lum(a)-lum(b));const white=sclera[Math.floor(sclera.length*.72)]??[213,196,180];
  const tone=white.slice(0,3).map((v,i)=>clamp(v*.93,115,209));
  // A compact iris disk, sampling the actual guide. Fill occluded pixels
  // from the nearest measured radial band rather than inventing eye color.
  const disk=128,colors=[];
  const bins=Array.from({length:16},()=>[]);
  for(const a of e.samples)bins[Math.min(15,Math.floor(a.r*16))].push(a);
  for(let y=0;y<disk;y++)for(let x=0;x<disk;x++){
   const dx=(x/(disk-1)*2-1),dy=(y/(disk-1)*2-1),r=Math.hypot(dx,dy),sx=X(e.center[0]+dx*e.rx),sy=Y(e.center[1]+dy*e.ry),c=e.source(sx,sy);
   let col=e.corrected.get(sy*w+sx);
   if(!col&&r<=1&&c[3]>130&&inPoly(guide.get('iris_'+side),...e.uv(sx,sy)))col=c.slice(0,3);
   if(!col){
    const k=Math.min(15,Math.floor(r*16));let best=null,dist=Infinity;
    for(const a of [...(bins[Math.max(0,k-1)]??[]),...bins[k],...(bins[Math.min(15,k+1)]??[])]){
     const d=(a.x-sx)**2+(a.y-sy)**2;if(d<dist){dist=d;best=a;}
    }
    col=(best??e.samples[0]).c.slice(0,3);
   }
   colors.push(col);
  }
  for(let y=0;y<h2;y++)for(let x=0;x<w2;x++){
   const front=x<w2/2,cx=front?.25:.75,dx=(x/(w2-1)-cx)/.24,dy=(y/(h2-1)-.5)/.48,r=Math.hypot(dx,dy),q=r/ratio,i=(y*w2+x)*4;
   let color=tone.map((v,k)=>v*(1-.10*clamp(r)**4)+(k===0?5:0)*clamp(r)**4),rough=.24;
   if(front&&q<1.045){
    const xx=clamp(Math.round((dx/ratio*.5+.5)*(disk-1)),0,disk-1),yy=clamp(Math.round((dy/ratio*.5+.5)*(disk-1)),0,disk-1);
    const a=colors[yy*disk+xx],t=1-smooth((q-.96)/.085);
    color=color.map((v,k)=>mix(v,a[k],t));rough=mix(.24,.14,t);
   }
   rgba(base.data.data,i,...color);rgba(gloss.data.data,i,255,rough*255,0);
  }
  return {name:'Eye '+side+' · globe pigment and wet cornea',physicalSurface:'ocular/1',base:[1,1,1,1],baseMap:encode(base.c,base.g,base.data),surfaceMap:encode(gloss.c,gloss.g,gloss.data),metallic:0,roughness:1};
 }
 return {globeMaterial,material:{name:'Eye · relightable measured pigment',physicalSurface:'ocular/1',base:[1,1,1,1],baseMap:encode(pigment.c,pigment.g,pigment.data),surfaceMap:encode(surface.c,surface.g,surface.data),metallic:0,roughness:1},
  evidence:{schema:'wish-ocular-surface/1',atlas:[w,h],source:'measured visible eye/iris pigment; localized neutral iris highlight replacement',geometry:'inferred exposed anterior optical cap; no full eyeball or refractive corneal layer',eyes:sides.map(e=>({side:e.s,measuredSamples:e.valid,sourceHighlightSamples:e.corrected.size,mappedHighlightPixels:e.correctedPixels,mappedPixels:e.pixels}))}};
}
// Repeatable, UV-anchored fine relief and regional oiliness. Not recovered
// pores; generated microstructure is deliberately subtle and stays on the rig.
export function skinMicrostructure(face,guide,refined=false){
 const w=384,h=768,normal=imageData(w,h),surface=imageData(w,h),b=face.box;
 const nose=box(guide.get('nose')),nc=[(nose[0]+nose[2])/2,(nose[1]+nose[3])/2];
 // Deterministic irregular fine relief, with a periodic U chart. The
 // authored contour version avoids the legacy repeating sinusoidal grain.
 const hash=(x,y)=>{let z=Math.imul(((x%w+w)%w)+17,374761393)^Math.imul(y+101,668265263);z=Math.imul(z^(z>>>13),1274126177);return ((z^(z>>>16))>>>0)/4294967295*2-1;};
 const field=(x,y)=>refined?.52*hash(x,y)+.24*hash(Math.floor(x/2)*2,Math.floor(y/2)*2)+.24*hash(Math.floor(x/4)*4,Math.floor(y/4)*4):.40*Math.sin(x*2*Math.PI*71/w+Math.sin(y*1.9))+.32*Math.sin(y*2.31+x*2*Math.PI*37/w)+.28*Math.cos(y*3.23-x*2*Math.PI*109/w);
 let min=1,max=0;
 for(let y=0;y<h;y++){
  const ty=y/(h-1),v=mix(b[1],b[3],clamp(ty/.45)),q=face.section(v);
  for(let x=0;x<w;x++){
  const theta=x/(w-1)*2*Math.PI-Math.PI,i=(y*w+x)*4;
  const front=Math.max(0,Math.cos(theta)),u=q.center+q.rx*Math.sin(theta);
  const tzone=Math.exp(-2*((u-nc[0])/Math.max(.001,(b[2]-b[0])*.12))**2)*front*(1-smooth((ty-.36)/.09));
  const strength=(refined?.040:.065)*(1-.32*tzone),dx=(field(x+1,y)-field(x-1,y))*strength,dy=(field(x,y+1)-field(x,y-1))*strength;
  const len=Math.hypot(dx,dy,1);
  rgba(normal.data.data,i,127.5*(1-dx/len),127.5*(1+dy/len),127.5*(1+1/len));
  const rough=clamp((refined?.585:.54)-(refined?.105:.16)*tzone+.025*field(x,y),.33,.65);min=Math.min(min,rough);max=Math.max(max,rough);
  rgba(surface.data.data,i,255,rough*255,0);
 }}
 return {normalMap:encode(normal.c,normal.g,normal.data),surfaceMap:encode(surface.c,surface.g,surface.data),evidence:{schema:'wish-skin-microstructure/1',atlas:[w,h],roughness:[min,max],source:refined?'inferred irregular UV anchored fine relief and regional oiliness':'inferred UV anchored microstructure and regional roughness'}};
}
