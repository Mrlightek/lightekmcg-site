import {subtract,cross,unit} from './stage3d-cinema.mjs';

export const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);

export function interleaved(positions,smooth=false,uv=null,normals=null) {
  const values=[];
  for(let i=0;i<positions.length;i+=9){
    const trio=[positions.slice(i,i+3),positions.slice(i+3,i+6),positions.slice(i+6,i+9)];
    const normal=unit(cross(subtract(trio[1],trio[0]),subtract(trio[2],trio[0])));
    trio.forEach((p,j)=>values.push(...p,...(normals?normals.slice(i+j*3,i+j*3+3):smooth?unit(p):normal),
      ...(uv?uv.slice(i/3*2+j*2,i/3*2+j*2+2):[p[0]+.5,.5-p[1]])));
  }
  return new Float32Array(values);
}

export function primitives(){
  const box=[],sphere=[],cylinder=[],cylinderNormals=[];
  const quad=(list,a,b,c,d)=>list.push(...a,...b,...c,...a,...c,...d);
  const size=.5;
  for(const axis of [0,1,2]){
    for(const sign of [-1,1]){
      const p=(a,b)=>{const v=[];v[axis]=size*sign;v[(axis+1)%3]=a;v[(axis+2)%3]=b;return v;};
      const corners=[p(-size,-size),p(size,-size),p(size,size),p(-size,size)];
      quad(box,...(sign===1?corners:corners.reverse()));
    }
  }
  const segments=64;
  for(let i=0;i<segments;i++){
    const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;
    const ring=(angle,y)=>[size*Math.cos(angle),y,size*Math.sin(angle)];
    const normal=angle=>[Math.cos(angle),0,Math.sin(angle)];
    quad(cylinder,ring(b,-size),ring(a,-size),ring(a,size),ring(b,size));
    quad(cylinderNormals,normal(b),normal(a),normal(a),normal(b));
    cylinder.push(0,size,0,...ring(b,size),...ring(a,size),0,-size,0,...ring(a,-size),...ring(b,-size));
    cylinderNormals.push(0,1,0,0,1,0,0,1,0,0,-1,0,0,-1,0,0,-1,0);
  }
  const count=24;
  for(let i=0;i<count;i++){
    const a=i*2*Math.PI/count,b=(i+1)*2*Math.PI/count;
    const globe=(angle,lat)=>[size*Math.cos(angle)*Math.sin(lat),size*Math.cos(lat),size*Math.sin(angle)*Math.sin(lat)];
    for(let j=0;j<12;j++){
      const north=j*Math.PI/12,south=(j+1)*Math.PI/12;
      quad(sphere,globe(a,north),globe(b,north),globe(b,south),globe(a,south));
    }
  }
  const floor=[],sign=[];
  quad(sign,[-.5,-.5,.502],[.5,-.5,.502],[.5,.5,.502],[-.5,.5,.502]);
  quad(floor,[-40,0,-40],[-40,0,40],[40,0,40],[40,0,-40]);
  return {floor:interleaved(floor),sign:interleaved(sign),box:interleaved(box),sphere:interleaved(sphere,true),cylinder:interleaved(cylinder,false,null,cylinderNormals)};
}

export function makeSignArtwork(object){
  const text=object.lettering??'',type=object.typography??{};
    const sheet=document.createElement('canvas');
    sheet.width=512;sheet.height=256;
    const c=sheet.getContext('2d');
    c.fillStyle=type.ink??'#faf3d8';
    const size=type.size??106;
    c.font=(type.italic?'italic ':'')+(type.weight??700)+' '+size+'px '+(type.font??'sans-serif');
    c.textAlign=type.align??'center';c.textBaseline='middle';
    const x=c.textAlign==='left'?26:c.textAlign==='right'?486:256;
    const lines=text.split('|').slice(0,4);
    lines.forEach((line,i)=>{
      const y=128+(i-(lines.length-1)/2)*size*(type.leading??1.05);
      if(type.tracking){
        const count=[...line],width=count.reduce((n,cx)=>n+c.measureText(cx).width,0)+Math.max(0,count.length-1)*type.tracking;
        c.save();c.translate(x,y);c.scale(Math.min(1,458/Math.max(1,width)),1);
        let cursor=c.textAlign==='center'?-width/2:c.textAlign==='right'?-width:0;
        c.textAlign='left';
        for(const glyph of count){c.fillText(glyph,cursor,0);cursor+=c.measureText(glyph).width+type.tracking;}
        c.restore();
      }else c.fillText(line,x,y,458);
    });
  return sheet;
}
