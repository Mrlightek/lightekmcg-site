const unit=value=>Math.max(0,Math.min(1,value));
const smooth=value=>{const t=unit(value);return t*t*(3-2*t);};
const point=value=>Array.isArray(value)&&value.length===2&&
  value.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
const path=(value,min,max)=>Array.isArray(value)&&value.length>=min&&value.length<=max&&value.every(point);

export function validPortraitTrace(trace){
  return trace?.version===1&&point(trace.center)&&path(trace.outline,16,64)&&
    path(trace.eyes,2,2)&&Array.isArray(trace.lids)&&trace.lids.length===2&&
    trace.lids.every(lid=>path(lid,6,24))&&path(trace.mouth,3,32)&&
    trace.mouth.every(([x],i)=>!i||x>=trace.mouth[i-1][0])&&
    Math.hypot(trace.eyes[1][0]-trace.eyes[0][0],trace.eyes[1][1]-trace.eyes[0][1])>.04;
}

export function tracedMouth(trace){
  const left=trace.mouth[0],right=trace.mouth[trace.mouth.length-1];
  return {mouth:trace.mouth[Math.floor(trace.mouth.length/2)].slice(),
    mouthWidth:Math.min(.35,Math.max(.03,right[0]-left[0]))};
}

const meshes=new WeakMap();

// A shallow relief with its rim and every interior vertex sampled in source UV space.
export function portraitRelief(trace){
  if(meshes.has(trace))return meshes.get(trace);
  const rim=trace.outline, count=rim.length, [cx,cy]=trace.center;
  const eyeGap=Math.max(.04,trace.eyes[1][0]-trace.eyes[0][0]);
  const mouth=tracedMouth(trace).mouth, vertices=[],triangles=[];
  function vertex(u,v,depth){
    const jaw=smooth((v-mouth[1])/(eyeGap*.8))*Math.max(0,1-Math.abs(u-mouth[0])/(eyeGap*1.5));
    const lid=trace.eyes.map(([x,y],i)=>{
      const outline=trace.lids[i];
      const rx=Math.max(.02,...outline.map(([u])=>Math.abs(u-x)));
      const ry=Math.max(.015,...outline.map(([,v])=>Math.abs(v-y)));
      return (1-smooth(Math.abs(u-x)/(rx*2.2)))*(1-smooth(Math.abs(v-y)/(ry*2.4)));
    });
    vertices.push({uv:[u,v],position:[u-cx,v-cy,depth],jaw,lid});
  }
  vertex(cx,cy,.12);
  for(const radius of [.30,.61,.83,1]){
    for(const [x,y] of rim)vertex(cx+(x-cx)*radius,cy+(y-cy)*radius,.12*(1-radius*radius));
  }
  for(let i=0;i<count;i++){
    const next=(i+1)%count;
    triangles.push([0,1+i,1+next]);
    for(let ring=0;ring<3;ring++){
      const from=1+ring*count,to=from+count;
      triangles.push([from+i,to+i,to+next],[from+i,to+next,from+next]);
    }
  }
  const rimStart=1+3*count, rimEnd=1+4*count;
  // Put the facial guides into the topology wherever they have room to split
  // a triangle. Interpolating the relief depth keeps the surface continuous.
  for(const [u,v] of [...trace.eyes,...trace.lids.flat(),...trace.mouth]){
    let weights;
    const inside=triangles.findIndex(([a,b,c])=>{
      const [ax,ay]=vertices[a].uv,[bx,by]=vertices[b].uv,[cx,cy]=vertices[c].uv;
      const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
      if(Math.abs(area)<.00001)return false;
      const wb=((u-ax)*(cy-ay)-(v-ay)*(cx-ax))/area;
      const wc=((bx-ax)*(v-ay)-(by-ay)*(u-ax))/area;
      if(Math.min(wb,wc,1-wb-wc)<=.065)return false;
      weights=[wb,wc];
      return true;
    });
    if(inside<0)continue;
    const [a,b,c]=triangles[inside];
    const [wb,wc]=weights;
    const depth=(1-wb-wc)*vertices[a].position[2]+wb*vertices[b].position[2]+wc*vertices[c].position[2];
    const index=vertices.length;
    vertex(u,v,depth);
    triangles.splice(inside,1,[a,b,index],[b,c,index],[c,a,index]);
  }
  const mesh={vertices,triangles,rimStart,rimEnd};
  meshes.set(trace,mesh);
  return mesh;
}

export function projectPortrait(trace,headAngle,speech,face){
  const mesh=portraitRelief(trace),[cx,cy]=trace.center;
  const yaw=face.gaze*.20,sin=Math.sin(yaw),cos=Math.cos(yaw);
  const turn=Math.sin(headAngle),level=Math.cos(headAngle);
  const points=mesh.vertices.map(({uv:[u,v],position:[x,y,z],jaw,lid})=>{
    const closure=Math.max(...lid)*face.blink;
    const eyelidY=trace.eyes[lid[0]>=lid[1]?0:1][1];
    const dy=y+jaw*speech[0]*.027+(eyelidY-v)*closure*.88-Math.max(...lid)*face.brow*.008;
    const dx=x*cos+z*sin;
    return [cx+dx*level-dy*turn,cy+dx*turn+dy*level];
  });
  return {mesh,points};
}

function tracePath(context,points){
  context.beginPath();
  context.moveTo(...points[0]);
  for(const point of points.slice(1))context.lineTo(...point);
  context.closePath();
}

export function drawPortraitRelief(context,image,width,height,trace,angle,speech,face){
  if(!angle&&!speech[0]&&!face.gaze&&!face.blink&&!face.brow){
    context.drawImage(image,0,0,width,height);
    return;
  }
  const {mesh,points}=projectPortrait(trace,angle,speech,face);
  const target=points.map(([x,y])=>[x*width,y*height]);
  const uv=mesh.vertices.map(({uv:[x,y]})=>[x*width,y*height]);
  context.save();
  tracePath(context,target.slice(mesh.rimStart,mesh.rimEnd));
  context.clip();
  for(const [a,b,c] of mesh.triangles){
    const [sx,sy]=uv[a], [tx,ty]=target[a];
    const ux=uv[b][0]-sx,uy=uv[b][1]-sy,vx=uv[c][0]-sx,vy=uv[c][1]-sy;
    const det=ux*vy-uy*vx;
    if(Math.abs(det)<.001)continue;
    const px=target[b][0]-tx,py=target[b][1]-ty,qx=target[c][0]-tx,qy=target[c][1]-ty;
    const m11=(px*vy-qx*uy)/det,m12=(py*vy-qy*uy)/det;
    const m21=(qx*ux-px*vx)/det,m22=(qy*ux-py*vx)/det;
    const triangle=[target[a],target[b],target[c]];
    const orientation=Math.sign(px*qy-py*qx)||1;
    const edges=triangle.map(([x,y],i)=>{
      const [nx,ny]=triangle[(i+1)%3], dx=nx-x,dy=ny-y;
      const length=Math.hypot(dx,dy)||1;
      const a=orientation*dy/length,b=-orientation*dx/length;
      return [a,b,a*x+b*y+1];
    });
    // Offset each edge in its normal direction to close independently antialiased seams.
    const clip=edges.map(([ax,ay,a],i)=>{
      const [bx,by,b]=edges[(i+2)%3],det=ax*by-ay*bx;
      if(Math.abs(det)<.025)return triangle[i];
      const x=(a*by-ay*b)/det,y=(ax*b-a*bx)/det;
      const [originalX,originalY]=triangle[i];
      const scale=Math.min(1,8/(Math.hypot(x-originalX,y-originalY)||1));
      return [originalX+(x-originalX)*scale,originalY+(y-originalY)*scale];
    });
    context.save();tracePath(context,clip);context.clip();
    context.transform(m11,m12,m21,m22,tx-m11*sx-m21*sy,ty-m12*sx-m22*sy);
    context.drawImage(image,0,0,width,height);
    context.restore();
  }
  context.restore();
}

export function prepareTracedTexture(source,trace,sampleWidth,sampleHeight){
  const sw=source.naturalWidth,sh=source.naturalHeight;
  const xs=trace.outline.map(([x])=>x*sw),ys=trace.outline.map(([,y])=>y*sh);
  const left=Math.max(0,Math.floor(Math.min(...xs))-2),top=Math.max(0,Math.floor(Math.min(...ys))-2);
  const right=Math.min(sw,Math.ceil(Math.max(...xs))+2),bottom=Math.min(sh,Math.ceil(Math.max(...ys))+2);
  if(right-left<12||bottom-top<12)return null;
  const canvas=document.createElement('canvas');
  canvas.width=right-left;canvas.height=bottom-top;
  const context=canvas.getContext('2d');
  const remap=([x,y])=>[unit((x*sw-left)/canvas.width),unit((y*sh-top)/canvas.height)];
  const mapped={version:1,outline:trace.outline.map(remap),center:remap(trace.center),
    eyes:trace.eyes.map(remap),lids:trace.lids.map(lid=>lid.map(remap)),mouth:trace.mouth.map(remap)};
  if(!validPortraitTrace(mapped))return null;
  tracePath(context,mapped.outline.map(([x,y])=>[x*canvas.width,y*canvas.height]));
  context.clip();
  context.drawImage(source,-left,-top);
  if(trace.mask){
    const alpha=atob(trace.mask);
    if(alpha.length!==sampleWidth*sampleHeight)return null;
    const mask=document.createElement('canvas');mask.width=sampleWidth;mask.height=sampleHeight;
    const pixels=mask.getContext('2d').createImageData(sampleWidth,sampleHeight);
    for(let i=0;i<alpha.length;i++)pixels.data[i*4+3]=alpha.charCodeAt(i);
    mask.getContext('2d').putImageData(pixels,0,0);
    context.globalCompositeOperation='destination-in';
    context.drawImage(mask,-left,-top,sw,sh);
  }
  return {art:canvas.toDataURL('image/png'),portraitTrace:mapped,...tracedMouth(mapped)};
}
