// A single continuous signed-distance plasma surface. The source circle is
// deformed into the actual alpha contour of the original kneeling artwork.
// Its material changes only AFTER the shape has become the guardian.
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
const W=360,H=394;
const SIZE=W*H;
const cache=new Map();
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
function distance(mask,inside){
 const d=new Float32Array(SIZE);
 for(let k=0;k<SIZE;k++)d[k]=(mask[k]>=127)===inside?1e4:0;
 for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const k=y*W+x;d[k]=Math.min(d[k],d[k-1]+1,d[k-W]+1,d[k-W-1]+1.414,d[k-W+1]+1.414)}
 for(let y=H-2;y>0;y--)for(let x=W-2;x>0;x--){const k=y*W+x;d[k]=Math.min(d[k],d[k+1]+1,d[k+W]+1,d[k+W-1]+1.414,d[k+W+1]+1.414)}
 // Padding in the source alpha is transparent; mask edge samples have the
 // correct signed distance instead of an artificial oversized boundary.
 return d;
}
export function prepareGuardianMorph(key,image){
 if(cache.has(key))return cache.get(key);
 const small=canvas(W,H),ctx=small.getContext('2d');ctx.drawImage(image,0,0,W,H);
 const pix=ctx.getImageData(0,0,W,H).data,alpha=new Uint8ClampedArray(SIZE);
 for(let i=0;i<SIZE;i++)alpha[i]=pix[i*4+3];
 const a=distance(alpha,true),b=distance(alpha,false),field=a.map((x,i)=>x-b[i]);
 const res={field,alpha,image,energy:canvas(W,H),composite:canvas(1199,1312)};
 cache.set(key,res);return res;
}
// The phases intentionally overlap as a material change on ONE surface,
// not separate independently visible orb and actor layers.
export function guardianMorphState(progress){
 const p=clamp(progress);
 const contour=smooth((p-.015)/.70);
 const material=smooth((p-.60)/.37);
 return {contour,material,plasma:1-material,complete:p>=.998};
}
function texel(data,N,x,y,out){
 const rr=x*x+y*y;
 // Reflect the turbulent texture into the deforming edge, not a second circle.
 if(rr>.96){const scale=Math.sqrt(.96/rr);x*=scale;y*=scale;}
 const u=clamp(Math.round((x*.493+.5)*N-.5),0,N-1),v=clamp(Math.round((y*.493+.5)*N-.5),0,N-1);
 const i=(v*N+u)*4;out[0]=data[i];out[1]=data[i+1];out[2]=data[i+2];
}
export function paintGuardianMorph(ctx,key,image,plasmaTexture,box,progress,time,energy){
 const s=guardianMorphState(progress);
 if(s.complete){ctx.drawImage(image,box.x,box.y,box.w,box.h);return;}
 const g=prepareGuardianMorph(key,image),ec=g.energy.getContext('2d'),im=ec.createImageData(W,H),d=im.data;
 const pc=plasmaTexture.getContext('2d'),N=plasmaTexture.width,tex=pc.getImageData(0,0,N,N).data;
 // The orb world center is .44 frame widths above the planted ground.
 const cx=W*.5,cy=H*(1-.44*1199/(.84*1312));
 const r=.191/.84*W;
 const deform=smooth(progress/.72),rx=mix(r,W*.48,deform),ry=mix(r,H*.56,deform);
 const newCy=mix(cy,H*.49,deform);
 const turb=Math.sin(Math.PI*progress)*3.4;
 const sample=[0,0,0];
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const k=y*W+x,dx=(x-cx)/rx,dy=(y-newCy)/ry;
  const e=(1-Math.sqrt(dx*dx+dy*dy))*Math.min(rx,ry);
  const ripple=turb*(.65*Math.sin(x*.19+y*.045-time*7)+.35*Math.sin(y*.29-x*.11+time*5));
  const dist=mix(e,g.field[k],s.contour)+ripple;
  let a=smooth((dist+1.1)/2.2);
  // Use the EXACT illustrated alpha once the silhouette has formed.
  if(s.contour>.985)a=mix(a,g.alpha[k]/255,smooth((s.contour-.985)/.015));
  if(a<.002)continue;
  texel(tex,N,dx+.015*deform*Math.sin(y*.04-time*3),dy,sample);
  const edge=Math.exp(-Math.abs(dist)/2.3)*Math.sin(Math.PI*progress);
  const vein=Math.exp(-Math.abs(Math.sin((x*.072+y*.096+1.6*Math.sin(y*.04-time*3))*2.8))*22)*deform;
  const bright=(edge*90+vein*18)*energy;
  const i=k*4;d[i]=clamp(sample[0]+bright*.83,0,255);d[i+1]=clamp(sample[1]+bright,0,255);d[i+2]=clamp(sample[2]+bright*.75,0,255);d[i+3]=Math.round(a*255);
 }
 ec.putImageData(im,0,0);
 const c=g.composite.getContext('2d');
 c.clearRect(0,0,1199,1312);c.drawImage(g.energy,0,0,1199,1312);
 if(s.material>0){
   // Source-atop means the artwork can NEVER have its own visible outline.
   c.globalCompositeOperation='source-atop';c.globalAlpha=s.material;
   c.drawImage(image,0,0,1199,1312);c.globalAlpha=1;c.globalCompositeOperation='source-over';
 }
 ctx.save();ctx.shadowColor='#1764eb';ctx.shadowBlur=box.w*.035*s.plasma;
 ctx.drawImage(g.composite,box.x,box.y,box.w,box.h);
 ctx.shadowBlur=0;ctx.drawImage(g.composite,box.x,box.y,box.w,box.h);ctx.restore();
}
