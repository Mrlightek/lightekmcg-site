import {blankProject} from './project.mjs';
import {blankStage3D,newObject3D,validateStage3D,parseOBJ} from './stage3d-project.mjs';
import {loadStageTextures,parseGLB} from './stage3d-assets.mjs';

// Distance to the nearest transparent pixel controls loft radius. Retain holes
// and disjoint islands. Front and back share a perimeter through a side wall.
export function loft(pixels,n,thickness){
  const d=new Float32Array(n*n),out=[];
  if(pixels.length!==4*d.length||!Number.isFinite(thickness)||thickness<=0||thickness>1)throw Error('Invalid volume input.');
  for(let i=0;i<d.length;i++)d[i]=pixels[4*i+3]>=128&&i%n&&i%n<n-1&&i>=n&&i<n*(n-1)?n:0;
  for(const sign of [1,-1]){
    for(let j=0;j<d.length;j++){
      const i=sign>0?j:d.length-j-1;
      if(d[i])d[i]=Math.min(d[i],1+d[i-sign],1+d[i-n*sign],Math.SQRT2+d[i-(n+1)*sign],Math.SQRT2+d[i-(n-1)*sign]);
    }
  }
  const point=(x,y,s)=>{
    const i=y*n+x,r=(d[i]+d[i-1]+d[i-n]+d[i-n-1])/4;
    return [x/n-.5,.5-y/n,s*thickness*Math.sqrt(r*n*.22)/n].map(v=>Math.round(v*1e5)/1e5);
  };
  const quad=(a,b,c,e)=>out.push(...a,...b,...c,...a,...c,...e);
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
    const i=y*n+x;if(!d[i])continue;
    const ring=s=>[[x,y],[x,y+1],[x+1,y+1],[x+1,y]].map(([a,b])=>point(a,b,s));
    const f=ring(1),b=ring(-1);
    quad(...f);quad(...b.slice().reverse());
    for(const [j,off] of [-1,n,1,-n].entries())if(!d[i+off]){
      const k=(j+1)%4;quad(f[j],b[j],b[k],f[k]);
    }
  }
  if(!out.length)throw Error('Draw a larger silhouette or choose artwork with an opaque subject.');
  return out;
}

export async function volumeStudy({studio,name,file,image,color,depth}){
  const doc=blankProject({title:name+' · 3D study'}),stage=doc.stage3d=blankStage3D();
  const glb=file?.name.toLowerCase().endsWith('.glb');
  const model={...newObject3D(glb?'character':'mesh',studio.id(),name),color,width:1.8,height:1.8,depth:1.8};
  if(file){
    if(file.size>24000000)throw Error('Choose a model under 24 MB.');
    if(glb)Object.assign(model,{rig:parseGLB(await file.arrayBuffer()),assetFormat:'GLB',clip:-1,performer:true,color:'#ffffff'});
    else Object.assign(model,{geometry:parseOBJ(await file.text()),assetFormat:'OBJ'});
  }else{
    const n=96,c=document.createElement('canvas');c.width=c.height=n;
    const ctx=c.getContext('2d'),s=(n-4)/Math.max(image.width,image.height);
    ctx.drawImage(image,(n-image.width*s)/2,(n-image.height*s)/2,image.width*s,image.height*s);
    const pixels=ctx.getImageData(0,0,n,n).data;
    if(!pixels.some((v,i)=>i%4===3&&v<128&&i/4%n>3&&i/4%n<n-3&&i/4>3*n&&i/4<n*(n-3)))throw Error('Choose transparent artwork or a freehand drawing.');
    model.geometry=loft(pixels,n,depth);
  }
  stage.objects.push(model);validateStage3D(stage);await loadStageTextures(stage);
  doc.use3D=true;doc.shots[0].camera3d={azimuth:24,elevation:6,distance:3.8,targetX:0,targetY:.9,targetZ:0};
  const bytes=new TextEncoder().encode(JSON.stringify(model));
  doc.conceptSource=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
  studio.thumbnail(canvas,0,doc);
  return {document:doc,preview:canvas.toDataURL(),image:canvas};
}
