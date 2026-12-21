// Gatekeeper material finish: samples the supplied original illustration, then
// projects its cobalt robe material and dark chrome into editable procedural effects.
// This is local Canvas material authoring, not a second actor or generated image.
const SIZE=320,T=192,TAU=Math.PI*2;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const fract=x=>x-Math.floor(x);
const mirror=x=>1-Math.abs(fract(x*.5)*2-1);
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const materials=new Map();
export function guardianFinish(card){return card.finish??'classic'}
function quantilePixels(bytes,qs){
 const values=[];
 for(let i=0;i<bytes.length;i+=4){
   const r=bytes[i],g=bytes[i+1],b=bytes[i+2];
   if(bytes[i+3]>220&&b>r*1.20&&b>g*1.10&&b>12)values.push([r,g,b]);
 }
 if(values.length<8)return [[3,7,23],[10,31,104],[25,67,190],[54,115,239],[126,174,255]];
 values.sort((a,b)=>(a[0]*.21+a[1]*.71+a[2]*.08)-(b[0]*.21+b[1]*.71+b[2]*.08));
 return qs.map(q=>values[Math.floor((values.length-1)*q)]);
}
export function prepareGuardianMaterial(key,art){
 if(materials.has(key))return materials.get(key);
 const iw=art.naturalWidth??art.width,ih=art.naturalHeight??art.height;
 // The crop coordinates are normalized and sampled from the robe, not the
 // face or silhouette. Preserve the actual blue fold/groove distribution.
 const crop=(x,y,w,h)=>{
   const c=canvas(T,T),g=c.getContext('2d');
   g.fillStyle='#030718';g.fillRect(0,0,T,T);
   g.drawImage(art,x*iw,y*ih,w*iw,h*ih,0,0,T,T);
   return g.getImageData(0,0,T,T).data;
 };
 const a=crop(.392,.335,.195,.173),b=crop(.337,.52,.124,.239);
 const all=new Uint8ClampedArray(a.length+b.length);all.set(a);all.set(b,a.length);
 const palette=quantilePixels(all,[.06,.36,.70,.94,.995]);
 const image=canvas(SIZE,SIZE),ctx=image.getContext('2d');
 const mat={palette,a,b,image,ctx,pixels:ctx.createImageData(SIZE,SIZE)};
 materials.set(key,mat);
 // Keep old projects from growing an unbounded collection of raster buffers.
 if(materials.size>8)materials.delete(materials.keys().next().value);
 return mat;
}
function sample(bytes,u,v,ch){
 const x=mirror(u)*(T-1),y=mirror(v)*(T-1),ix=Math.floor(x),iy=Math.floor(y);
 const fx=x-ix,fy=y-iy,x1=Math.min(ix+1,T-1),y1=Math.min(iy+1,T-1);
 return mix(mix(bytes[(iy*T+ix)*4+ch],bytes[(iy*T+x1)*4+ch],fx),
     mix(bytes[(y1*T+ix)*4+ch],bytes[(y1*T+x1)*4+ch],fx),fy);
}
const normals=[];
for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
 const nx=(x+.5-SIZE/2)/(SIZE*.493),ny=(y+.5-SIZE/2)/(SIZE*.493),rr=nx*nx+ny*ny;
 if(rr>1)continue;
 const nz=Math.sqrt(1-rr),theta=Math.atan2(nx,nz),lat=Math.asin(ny),i=(y*SIZE+x)*4;
 normals.push([i,nx,ny,nz,theta,lat]);
}
export function regaliaOrb(mat,t,energy){
 const d=mat.pixels.data,P=mat.palette;
 for(const [i,x,y,z,theta,lat] of normals){
   // Sculpted spiralling folds follow a continuous spherical projection;
   // actual costume textures supply local grain and blue value variation.
   const lon=theta+t*.49, twist=lon+lat*.82+.22*Math.sin(lat*3.7-t*.7);
   const u=(twist/TAU+.5)*2.7,v=(lat/Math.PI+.5)*1.74;
   const flow=5.6*twist+4.7*lat+1.05*Math.sin(lat*5.2-.8*lon+t*.23);
   const fold=.5+.5*Math.sin(flow),crest=Math.pow(fold,5.0);
   const groove=Math.pow(1-fold,2.2);
   const filament=Math.exp(-Math.abs(Math.sin(flow*1.015+.16*Math.sin(lat*14+lon*2)))*52)*(.3+.7*crest);
   const spark=Math.exp(-Math.abs(Math.sin(flow*2.09+Math.sin(lat*11+lon*5)*.8))*47)*Math.pow(.5+.5*Math.sin(lat*7-lon*3+t*1.4),5);
   const angularLight=clamp(.50+.42*z-.34*y-.19*x);
   const rim=Math.pow(1-z,3.1),litRim=rim*(.47+.52*clamp(.55-.55*y-.21*x));
   const inner=clamp(.28+.70*angularLight+.31*crest-.43*groove,.07,1.35);
   const grain=.94+.06*Math.sin(u*TAU*29+v*TAU*13+Math.sin(v*45))*Math.sin(v*TAU*37);
   const f=smooth(.5+.48*Math.sin(flow*.47+lat*2));
   for(let ch=0;ch<3;ch++){
     const tex=mix(sample(mat.a,u+.045*Math.sin(flow),v,ch),sample(mat.b,v*1.1,u+.078*Math.sin(v*9),ch),f);
     const dark=P[0][ch],blue=P[2][ch],bright=P[3][ch],silver=[188,219,255][ch];
     const material=tex*.83+blue*.20;
     const shade=dark*.8+material*inner*grain+bright*crest*angularLight*.52;
     d[i+ch]=clamp(shade+bright*litRim*.99*energy+silver*(filament*.37+spark*.46)*energy+bright*.027,0,255);
   }
   d[i+3]=Math.round(smooth(z/.060)*255);
 }
 mat.ctx.putImageData(mat.pixels,0,0);return mat.image;
}
// Detailed metallic/velvet lettering sampled from the same material.
// Positive signed distance is inside the face and permits a real bevel.
export function regaliaLetter(mat,x,y,z,nx,ny,t,E,out){
 const P=mat.palette;
 const len=Math.max(1,Math.hypot(nx,ny)),normal=clamp(.5+.34*nx/len+.53*ny/len);
 const bevel=1-smooth((z-2.0)/8.1);
 const trim=Math.exp(-Math.pow((z-1.7)/1.1,2));
 const inset=Math.exp(-Math.pow((z-7.8)/1.45,2));
 const cut=clamp(.25+.75*normal),glint=Math.pow(normal,5);
 const band=.50+.50*Math.sin(x*.027+y*.051+1.2*Math.sin(y*.12-x*.018)-t*1.15);
 const flow=.65+.35*Math.sin(x*.014-y*.09+t*1.0);
 const yarn=.88+.12*Math.sin(x*.71+y*.88)*Math.sin(y*1.12-x*.57);
 const polished=Math.exp(-Math.pow((y-58-12*Math.sin(x*.013))/9,2))*.27;
 for(let ch=0;ch<3;ch++){
   const fabric=sample(mat.a,x*.0039+.028*Math.sin(y*.065+t*.6),y*.0091,ch);
   const fabric2=sample(mat.b,x*.0049+y*.0011,y*.013,ch);
   const base=(mix(fabric,fabric2,band)*.75+P[2][ch]*.35)*flow*yarn+P[0][ch]*.32;
   const silver=[170,189,226][ch],chrome=[48,58,82][ch],blue=P[3][ch];
   const chamfer=mix(chrome,silver,.15+.82*cut)+blue*.10+glint*[46,68,94][ch];
   const highlight=blue*inset*(.40+.35*normal)*E+silver*trim*cut*.21+blue*polished*E;
   out[ch]=clamp(mix(base,chamfer,bevel*.86)+highlight,0,255);
 }
}
