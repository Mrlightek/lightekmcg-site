// Local analytic relief shader. It paints a surface-normal lighting field into
// the independently editable face plate, not a photo texture or a 3D scan.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const srgb=v=>255*(v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055);
const norm=(x,y,z)=>{const m=Math.hypot(x,y,z)||1;return [x/m,y/m,z/m];};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const key=norm(-.44,-.39,1.06),fill=norm(.65,-.03,.83),rim=norm(-.86,.02,.35),half=norm(key[0],key[1],key[2]+1);
// Smooth analytic elevations: cheekbones, brow ridge, nasal bridge, chin,
// temples and eye sockets. Coordinates are local to the unscaled face.
const forms=[
 [520,158,89,77,20],[457,300,46,47,12],[588,299,46,44,11],
 [451,235,43,23,-10],[589,235,43,23,-10],
 [448,201,46,20,7],[591,201,46,20,7],
 [520,271,25,61,10],[520,328,28,21,11],
 [520,392,51,23,15],[520,354,55,24,8],
 [401,287,22,66,-7],[641,287,22,66,-7]
];
function relief(x,y){
 const u=(x-520)/147,v=(y-252)/184,base=Math.sqrt(Math.max(.026,1-u*u-v*v));
 let dx=-58*u/(147*base),dy=-62*v/(184*base);
 for(const [cx,cy,sx,sy,h] of forms){const a=(x-cx)/sx,b=(y-cy)/sy,e=h*Math.exp(-.5*(a*a+b*b));dx-=e*a/sx;dy-=e*b/sy;}
 return norm(-dx,-dy,1);
}
export function paintFaceRelief(g,mask,palette,finish,seed){
 const x0=374,y0=73,w=298,h=373,cv=document.createElement('canvas');cv.width=w;cv.height=h;
 const ctx=cv.getContext('2d'),image=ctx.createImageData(w,h),data=image.data,base=rgb(palette.skin).map(linear);
 const lip=rgb(palette.lip).map(linear);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const X=x+x0,Y=y+y0,n=relief(X,Y),diff=Math.max(0,dot(n,key)),f=Math.max(0,dot(n,fill)),edge=Math.max(0,dot(n,rim));
  const spec=Math.pow(Math.max(0,dot(n,half)),22)*.115*finish.skinPolish;
  const blush=Math.exp(-(((Math.abs(X-520)-70)/40)**2+((Y-308)/28)**2))*.20*finish.makeup;
  const eye=Math.exp(-(((Math.abs(X-520)-69)/47)**2+((Y-232)/28)**2))*.23*finish.makeup;
  const jaw=Math.exp(-(((Y-420)/34)**2))*.04;
  const noise=(((Math.imul((x+seed)^Math.imul(y+1,374761393),668265263)>>>8)&255)/255-.5)*.004;
  const light=.54+.82*diff+.27*f+.17*edge;
  const pos=(y*w+x)*4;
  for(let c=0;c<3;c++){
   const pig=base[c]*(1-blush)+lip[c]*blush,scatter=[.032,.013,.005][c]*(.35+.65*diff);
   const warm=[1.15,.99,.85][c],bounce=[.96,1.02,1.11][c];
   const v=pig*(light*warm*(1-eye-jaw)+.05*bounce)+scatter+spec*[1,.82,.65][c]+noise;
   data[pos+c]=clamp(srgb(clamp(v)),0,255);
  }data[pos+3]=255;
 }
 ctx.putImageData(image,0,0);g.save();g.clip(mask);g.drawImage(cv,x0,y0);g.restore();cv.width=1;cv.height=1;
}
// Rounded sequin/cosmetic rim lighting uses a stable local incident angle.
// The caller uses this per authored flake so the same pattern builds on reload.
export function sequinResponse(u,v,angle,gloss){
 const key=Math.max(0,Math.cos(angle+.58+u*.8-v*.6));
 return clamp(.20+.70*key+gloss*.40*Math.pow(key,12),0,1);
}
