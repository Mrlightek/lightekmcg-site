// Cinematic pressure lens and rigid geometric wordmark. The surrounding
// scene is refracted from the real chamber plate, not decorated with arcs.
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const lerp=(a,b,t)=>a+(b-a)*t;
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
export function pressurePulses(t,material){
 const starts=[.34,.67,.965].map(v=>v*material);
 return starts.map((start,i)=>{
   const age=t-start,life=Math.min(.94,Math.max(.48,material*.53));
   const u=clamp(age/life);
   return {start,age,active:age>=0&&age<life,life,u,
     radius:.037+.154*ease(start/.93)+.78*u,
     amplitude:[.62,.82,1][i]*ease(age/.065)*(1-u)**1.65,
     emission:[.50,.68,.90][i]*Math.exp(-Math.pow((age-.057)/.12,2))};
 }).filter(p=>p.active);
}
export function pressureEmission(t,material){
 return clamp(pressurePulses(t,material).reduce((v,p)=>v+p.emission,0));
}
const PW=480;let plateCache,pressureCanvas,pressureCtx;
function plate(hall,w,h){
 const height=Math.max(1,Math.round(PW*h/w));
 if(plateCache?.hall===hall&&plateCache.height===height)return plateCache;
 const c=canvas(PW,height),g=c.getContext('2d');g.drawImage(hall,0,0,PW,height);
 pressureCanvas=canvas(PW,height);pressureCtx=pressureCanvas.getContext('2d');
 return plateCache={hall,height,source:g.getImageData(0,0,PW,height).data,pixels:pressureCtx.createImageData(PW,height)};
}
export function paintPressure(c,hall,w,h,x,y,t,material,E){
 const waves=pressurePulses(t,material);if(!waves.length)return;
 const q=plate(hall,w,h),H=q.height,px=x/w*PW,py=y/h*H,d=q.pixels.data,src=q.source;
 const dark=1-.28*(1-ease(t/2.8));
 d.fill(0);
 for(let iy=0;iy<H;iy++)for(let ix=0;ix<PW;ix++){
   const dx=ix-px,dy=(iy-py)*1.025,dist=Math.hypot(dx,dy)/PW;
   if(dist<.035)continue;
   let disp=0,a=0,em=0;
   for(const p of waves){
     // The pressure shell has a refractive leading edge followed by a much
     // softer tail. A few degrees of asymmetry avoid an outlined neon circle.
     const k=(dist-p.radius+.011*(dx*dy)/(dx*dx+dy*dy+1))/(.033+.018*p.u);
     if(Math.abs(k)>3.2)continue;
     const gaussian=Math.exp(-k*k*.8),leading=Math.exp(-Math.pow((k-.42)/.66,2));
     const variation=.70+.30*Math.abs(dx)/Math.max(1,Math.hypot(dx,dy));
     disp+=(-k*gaussian)*p.amplitude*23*E;
     a+=gaussian*p.amplitude*1.12;
     em+=leading*p.amplitude*variation;
   }
   if(a<.006)continue;
   const len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
   const sx=clamp(Math.round(ix+ux*disp),0,PW-1),sy=clamp(Math.round(iy+uy*disp),0,H-1);
   const from=(sy*PW+sx)*4,to=(iy*PW+ix)*4;
   // Refraction carries the wall, columns and stair detail through the wave;
   // low-amplitude blue radiance is added only at the leading pressure edge.
   d[to]=clamp(src[from]*dark+em*19*E,0,255);
   d[to+1]=clamp(src[from+1]*dark+em*68*E,0,255);
   d[to+2]=clamp(src[from+2]*dark+em*154*E,0,255);
   d[to+3]=Math.round(clamp(a*E)*255);
 }
 pressureCtx.putImageData(q.pixels,0,0);c.drawImage(pressureCanvas,0,0,w,h);
}
// Original geometric LIGHTEK lettering, formed from constant straight-edged
// polygon geometry. Only light and opacity animate; never the glyph contours.
const GW=960,GH=194;
const paths={
 L:{w:68,p:[[0,0],[21,0],[21,80],[68,80],[68,100],[0,100]]},
 I:{w:22,p:[[0,0],[22,0],[22,100],[0,100]]},
 G:{w:86,p:[[11,0],[75,0],[86,11],[86,24],[65,24],[65,21],[24,21],[21,24],[21,76],[25,79],[64,79],[65,77],[65,62],[44,62],[44,42],[86,42],[86,89],[75,100],[11,100],[0,89],[0,11]]},
 H:{w:76,p:[[0,0],[21,0],[21,39],[55,39],[55,0],[76,0],[76,100],[55,100],[55,60],[21,60],[21,100],[0,100]]},
 T:{w:76,p:[[0,0],[76,0],[76,21],[49,21],[49,100],[27,100],[27,21],[0,21]]},
 E:{w:69,p:[[0,0],[69,0],[69,20],[21,20],[21,39],[62,39],[62,59],[21,59],[21,80],[69,80],[69,100],[0,100]]},
 K:{w:82,p:[[0,0],[21,0],[21,40],[55,0],[81,0],[40,47],[82,100],[55,100],[21,57],[21,100],[0,100]]},
};
export function rigidWordLayout(name){
 const letters=[...name.toUpperCase()];if(!letters.length||!letters.every(l=>paths[l]))return null;
 const spacing=16,span=letters.reduce((sum,l)=>sum+paths[l].w,0)+spacing*(letters.length-1);
 const scale=Math.min(1.40,872/span),left=(GW-span*scale)/2,top=(GH-100*scale)/2;
 let x=left;
 return letters.map(l=>{const item={letter:l,points:paths[l].p.map(([u,v])=>[x+u*scale,top+v*scale])};x+=(paths[l].w+spacing)*scale;return item});
}
function distance(mask,inside){
 const d=new Float32Array(mask.length);
 for(let i=0;i<d.length;i++)d[i]=(mask[i]>128)===inside?1e4:0;
 for(let y=1;y<GH-1;y++)for(let x=1;x<GW-1;x++){const k=y*GW+x;d[k]=Math.min(d[k],d[k-1]+1,d[k-GW]+1,d[k-GW-1]+1.414,d[k-GW+1]+1.414)}
 for(let y=GH-2;y>0;y--)for(let x=GW-2;x>0;x--){const k=y*GW+x;d[k]=Math.min(d[k],d[k+1]+1,d[k+GW]+1,d[k+GW-1]+1.414,d[k+GW+1]+1.414)}
 return d;
}
let wordCache;
function word(name){
 if(wordCache?.name===name)return wordCache;
 const maskCanvas=canvas(GW,GH),c=maskCanvas.getContext('2d'),layout=rigidWordLayout(name);
 c.fillStyle='white';
 if(layout){for(const l of layout){c.beginPath();c.moveTo(...l.points[0]);for(const point of l.points.slice(1))c.lineTo(...point);c.closePath();c.fill()}}
 else{
   c.font='700 128px Arial, sans-serif';c.textBaseline='middle';
   const chars=[...name.toUpperCase()],tracking=17,span=chars.reduce((s,l)=>s+c.measureText(l).width,0)+tracking*(chars.length-1),sc=Math.min(1,872/span);
   c.translate((GW-span*sc)/2,GH/2+5);c.scale(sc,1);let x=0;
   for(const l of chars){c.fillText(l,x,0);x+=c.measureText(l).width+tracking}
 }
 const raw=c.getImageData(0,0,GW,GH).data,mask=new Uint8Array(GW*GH);
 for(let i=0;i<mask.length;i++)mask[i]=raw[i*4+3];
 const a=distance(mask,true),b=distance(mask,false),sdf=a.map((v,i)=>v-b[i]);
 const face=canvas(GW,GH),fc=face.getContext('2d'),side=canvas(GW,GH),sc=side.getContext('2d');
 sc.drawImage(maskCanvas,0,0);sc.globalCompositeOperation='source-in';
 const edge=sc.createLinearGradient(0,0,0,GH);edge.addColorStop(0,'#132a55');edge.addColorStop(.55,'#07132a');edge.addColorStop(1,'#081b3c');sc.fillStyle=edge;sc.fillRect(0,0,GW,GH);sc.globalCompositeOperation='source-over';
 return wordCache={name,mask,sdf,face,fc,pixels:fc.createImageData(GW,GH),side};
}
export function rigidWordColor(palette,x,y,z,nx,ny,q,E,out){
 const norm=Math.max(1,Math.hypot(nx,ny)),lit=clamp(.53+.30*nx/norm+.53*ny/norm);
 const bevel=1-ease((z-.6)/4.3),g=clamp((y-22)/145);
 // Satin cobalt metal, not moving gel. A single traveling reflection reveals
 // the solid mark; its outline and face geometry stay fixed throughout.
 const sweep=Math.exp(-Math.pow((x-(q*1.48-.23)*GW+y*.35)/98,2))*Math.sin(Math.PI*q);
 const brushed=.96+.04*Math.sin(y*1.33+x*.017)*Math.sin(x*.31);
 const top=.45+.55*(1-g),thin=Math.exp(-Math.pow((z-1.9)/1.15,2));
 for(let ch=0;ch<3;ch++){
   const band=.82+.18*Math.cos((g-.12)*Math.PI*1.45);
   const base=lerp(palette[2][ch],[118,159,233][ch],.18+.30*top)*brushed*band;
   const edge=lerp([14,25,45][ch],[204,224,247][ch],Math.pow(lit,1.65));
   out[ch]=clamp(lerp(base,edge,bevel*.96)+[27,65,139][ch]*sweep*E+[15,31,60][ch]*thin*lit,0,255);
 }
}
export function paintRigidWord(c,card,mat,w,h,t,q){
 if(q<.002)return;const a=word(card.heading),d=a.pixels.data,zs=a.sdf,P=mat.palette,shade=[0,0,0],E=card.gel;
 d.fill(0);
 for(let y=1;y<GH-1;y++)for(let x=1;x<GW-1;x++){
   const i=y*GW+x,al=a.mask[i];if(!al)continue;
   const z=zs[i],nx=zs[i+1]-zs[i-1],ny=zs[i+GW]-zs[i-GW];
   rigidWordColor(P,x,y,z,nx,ny,q,E,shade);
   d.set([shade[0],shade[1],shade[2],al],i*4);
 }
 a.fc.putImageData(a.pixels,0,0);
 const ww=w*.925,hh=ww*GH/GW,xx=(w-ww)/2,yy=h*.867-hh/2,dx=w*.0068,dy=w*.0105;
 c.save();c.translate(xx,yy);c.globalAlpha=ease(q/.74);
 c.shadowColor='rgba(0,0,0,.88)';c.shadowBlur=w*.015;c.shadowOffsetX=w*.012;c.shadowOffsetY=w*.017;
 c.drawImage(a.side,dx,dy,ww,hh);c.shadowBlur=0;c.shadowOffsetX=0;c.shadowOffsetY=0;
 for(let i=8;i>=1;i--)c.drawImage(a.side,dx*i/8,dy*i/8,ww,hh);
 c.shadowColor='rgba(29,99,238,.22)';c.shadowBlur=w*.003;c.drawImage(a.face,0,0,ww,hh);c.restore();
}
