import {loadPortrait} from './portrait-prep.mjs';

export const reliefMorph='Photo relief';

export function reliefMesh(aspect,depth=null,columns=28,rows=28){
  const ratio=Math.max(.125,Math.min(8,aspect)),width=Math.min(1,ratio),height=Math.min(1,1/ratio);
  const points=[],normals=[],indices=[],uv=[],deltas=[];
  for(let y=0;y<=rows;y++)for(let x=0;x<=columns;x++){
    const u=x/columns,v=y/rows;
    points.push([(u-.5)*width,(.5-v)*height,0]);uv.push([u,v]);normals.push([0,0,1]);
    const sample=depth?depth[y*(columns+1)+x]:Math.max(0,1-(u-.5)**2*4-(v-.5)**2*4);
    deltas.push([0,0,sample*.45]);
    if(x<columns&&y<rows){
      const a=y*(columns+1)+x,b=a+1,c=a+columns+1,d=c+1;
      indices.push(a,c,b,c,d,b);
    }
  }
  return {nodes:[{name:'Photo surface',parent:-1}],skins:[],parts:[{node:0,points,normals,indices,uv,
    morphs:[{name:reliefMorph,deltas}],material:0}],clips:[],fit:{center:[0,0,0],size:1,bottom:-height/2},
    materials:[{name:'Photo',base:[1,1,1,1],roughness:.82,metallic:0}]};
}

export async function depthSamples(url,columns=28,rows=28){
  const image=await loadPortrait(url);
  const canvas=document.createElement('canvas');
  canvas.width=columns+1;canvas.height=rows+1;
  const context=canvas.getContext('2d');
  context.drawImage(image,0,0,canvas.width,canvas.height);
  const {data}=context.getImageData(0,0,canvas.width,canvas.height);
  return Array.from({length:canvas.width*canvas.height},(_,i)=>{
    const p=i*4;
    return (.2126*data[p]+.7152*data[p+1]+.0722*data[p+2])/255*(data[p+3]/255);
  });
}
