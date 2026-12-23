import {gazeRotation,lidCorrections,validateOcularRig} from './ocular-rig.mjs';
import {fiberMesh,groomPlan} from './hair-render.mjs';
import {liveHairAngles,hairRotation,validateHairDynamics,hairIntrusion} from './hair-dynamics.mjs';
const assetLimit=8_000_000;
const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
const kinds={5120:[1,'getInt8',127],5121:[1,'getUint8',255],5122:[2,'getInt16',32767],
  5123:[2,'getUint16',65535],5125:[4,'getUint32',4294967295],5126:[4,'getFloat32',1]};
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const multiply=(a,b)=>identity.map((_,i)=>{
  const row=i%4,col=i-row;
  return a[row]*b[col]+a[4+row]*b[col+1]+a[8+row]*b[col+2]+a[12+row]*b[col+3];
});
const transform=(m,p)=>[0,1,2].map(i=>m[i]*p[0]+m[i+4]*p[1]+m[i+8]*p[2]+m[i+12]);
function normalMatrix(m){
  const a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10];
  const values=[e*i-f*h,c*h-b*i,b*f-c*e, f*g-d*i,a*i-c*g,c*d-a*f, d*h-e*g,b*g-a*h,a*e-b*d];
  const det=a*values[0]+b*values[3]+c*values[6];
  return Math.abs(det)>1e-8?p=>[0,1,2].map(i=>(values[i]*p[0]+values[i+3]*p[1]+values[i+6]*p[2])/det):p=>p;
}
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);

function matrix(node,pose) {
  if(node.matrix)return node.matrix;
  const [x,y,z,w]=pose.rotation??node.rotation??[0,0,0,1];
  const [sx,sy,sz]=pose.scale??node.scale??[1,1,1];
  const [tx,ty,tz]=pose.translation??node.translation??[0,0,0];
  return [(1-2*y*y-2*z*z)*sx,(2*x*y+2*w*z)*sx,(2*x*z-2*w*y)*sx,0,
    (2*x*y-2*w*z)*sy,(1-2*x*x-2*z*z)*sy,(2*y*z+2*w*x)*sy,0,
    (2*x*z+2*w*y)*sz,(2*y*z-2*w*x)*sz,(1-2*x*x-2*y*y)*sz,0,tx,ty,tz,1];
}

function access(data,binary,index,type) {
  const a=data.accessors?.[index],view=data.bufferViews?.[a?.bufferView];
  const kind=kinds[a?.componentType],width=components[a?.type];
  if(!a||!view||view.buffer!==0||a.sparse||!kind||a.type!==type||
    !Number.isInteger(a.count)||a.count<0||a.count>(type==='SCALAR'?180_000:40_000))throw new Error('Unsupported GLB accessor.');
  const [size,read,max]=kind,stride=view.byteStride??width*size;
  const offset=(view.byteOffset??0)+(a.byteOffset??0);
  if(!Number.isInteger(offset)||offset<0||stride<width*size||offset+(a.count-1)*stride+width*size>binary.byteLength||
      offset+(a.count-1)*stride+width*size>(view.byteOffset??0)+view.byteLength)
    throw new Error('A GLB accessor runs beyond its binary buffer.');
  return Array.from({length:a.count},(_,i)=>Array.from({length:width},(_,j)=>{
    const number=binary[read](offset+i*stride+j*size,true);
    if(!Number.isFinite(number))throw new Error('The GLB contains non-finite values.');
    return a.normalized?Math.max(-1,number/max):number;
  }));
}

export function parseGLB(buffer) {
  if(buffer.byteLength<28||buffer.byteLength>assetLimit)throw new Error('Choose an embedded GLB up to 8 MB.');
  const view=new DataView(buffer);
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buffer.byteLength)
    throw new Error('Choose a glTF 2.0 binary GLB.');
  let data,bin;
  for(let offset=12;offset+8<=view.byteLength;){
    const length=view.getUint32(offset,true),kind=view.getUint32(offset+4,true);
    offset+=8;
    if(offset+length>view.byteLength)throw new Error('Truncated GLB chunk.');
    if(kind===0x4e4f534a)data=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,offset,length)));
    if(kind===0x004e4942)bin=new DataView(buffer,offset,length);
    offset+=length;
  }
  if(!data||!bin||!Array.isArray(data.nodes)||data.nodes.length>256)throw new Error('The GLB requires embedded mesh and node data.');
  const read=(index,type)=>access(data,bin,index,type);
  const nodes=data.nodes.map((node,i)=>({name:String(node.name??'Joint '+(i+1)).slice(0,100),
    matrix:node.matrix,translation:node.translation,rotation:node.rotation,scale:node.scale,parent:-1}));
  data.nodes.forEach((node,i)=>(node.children??[]).forEach(child=>{
    if(!nodes[child]||nodes[child].parent!==-1)throw new Error('Invalid GLB node hierarchy.');
    nodes[child].parent=i;
  }));
  let triangleCount=0,morphVertices=0;
  const parts=[];
  const skins=(data.skins??[]).map(s=>({joints:s.joints,bind:s.inverseBindMatrices===undefined?
    s.joints.map(()=>identity):read(s.inverseBindMatrices,'MAT4')}));
  for(const [nodeIndex,node] of data.nodes.entries()){
    if(node.mesh===undefined)continue;
    for(const p of data.meshes[node.mesh].primitives){
      if((p.mode??4)!==4)throw new Error('Use triangle primitives for GLB meshes.');
      const points=read(p.attributes.POSITION,'VEC3');
      const indices=p.indices===undefined?points.map((_,i)=>i):read(p.indices,'SCALAR').flat();
      if(indices.length%3||indices.some(i=>!Number.isInteger(i)||!points[i]))throw new Error('Invalid GLB triangle indices.');
      triangleCount+=indices.length/3;
      if(triangleCount>60_000)throw new Error('Reduce the GLB to 60,000 triangles before import.');
      const normals=p.attributes.NORMAL===undefined?null:read(p.attributes.NORMAL,'VEC3');
      const uv=p.attributes.TEXCOORD_0===undefined?null:read(p.attributes.TEXCOORD_0,'VEC2');
      const joints=node.skin===undefined?null:read(p.attributes.JOINTS_0,'VEC4');
      const weights=node.skin===undefined?null:read(p.attributes.WEIGHTS_0,'VEC4');
      // Preserve named position deltas in Studio's editable expression format.
      const targets=p.targets??[];
      if(!Array.isArray(targets)||targets.length>32)throw Error('Use up to 32 morphs per primitive.');
      const morphs=[];
      for(const [i,target] of targets.entries()){
        if(target.POSITION===undefined)continue;
        morphVertices+=points.length;
        if(morphVertices>400000||data.accessors?.[target.POSITION]?.count!==points.length)
          throw Error('Check the number of GLB morph vertices.');
        const name=String(data.meshes[node.mesh].extras?.targetNames?.[i]??('Shape '+(i+1))).trim().slice(0,100);
        const deltas=read(target.POSITION,'VEC3');
        if(!name||deltas.some(d=>d.some(v=>Math.abs(v)>2)))throw Error('Invalid GLB morph data.');
        morphs.push({name,deltas});
      }
      parts.push({...(morphs.length?{morphs}:{}),node:nodeIndex,skin:node.skin,points,normals,indices,uv,joints,weights,
        material:p.material});
    }
  }
  const clips=(data.animations??[]).slice(0,24).map((animation,i)=>({
    name:String(animation.name??'Animation '+(i+1)).slice(0,100),
    channels:animation.channels.filter(c=>['translation','rotation','scale'].includes(c.target.path)).map(c=>{
      const sampler=animation.samplers[c.sampler],rotation=c.target.path==='rotation';
      const cubic=sampler.interpolation==='CUBICSPLINE';
      const times=read(sampler.input,'SCALAR').flat(),values=read(sampler.output,rotation?'VEC4':'VEC3');
      if(!nodes[c.target.node]||!times.length||times.some((t,i)=>t<0||t>3600||(i>0&&t<=times[i-1]))||
        values.length!==times.length*(cubic?3:1))throw new Error('Invalid GLB animation keys.');
      return {node:c.target.node,path:c.target.path,times,values,mode:sampler.interpolation??'LINEAR'};
    })
  }));
  const image=reference=>{
    if(reference===undefined)return undefined;
    const source=data.images?.[data.textures?.[reference.index]?.source];
    if(!source||source.bufferView===undefined||!['image/png','image/jpeg','image/webp'].includes(source.mimeType))return undefined;
    const v=data.bufferViews[source.bufferView];
    if(v.buffer!==0||v.byteLength>2_000_000)throw new Error('Embedded GLB textures must be up to 2 MB each.');
    const bytes=new Uint8Array(bin.buffer,bin.byteOffset+(v.byteOffset??0),v.byteLength);
    let encoded='';
    for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return 'data:'+source.mimeType+';base64,'+btoa(encoded);
  };
  const materials=(data.materials??[]).slice(0,64).map((m,i)=>{
    const p=m.pbrMetallicRoughness??{};
    return {...(m.extras?.weaveRepeat?{weaveRepeat:m.extras.weaveRepeat}:{}),...(['silver','linen','cotton','pinna','complexion','hair'].includes(m.extras?.studioSurface)?{surfaceType:m.extras.studioSurface}:{}),...(m.extensions?.KHR_materials_unlit?{traceUnlit:true}:{}),name:String(m.name??'Material '+(i+1)).slice(0,100),base:p.baseColorFactor??[1,1,1,1],metallic:p.metallicFactor??1,roughness:p.roughnessFactor??1,
      baseMap:image(p.baseColorTexture),surfaceMap:image(p.metallicRoughnessTexture),normalMap:image(m.normalTexture)};
  });
  const rig={nodes,skins,parts,clips,materials};
  validateRig(rig);
  const bounds=[[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]];
  for(const {positions} of poseRig(rig,-1,0)){
    positions.forEach((n,i)=>{const axis=i%3;bounds[0][axis]=Math.min(n,bounds[0][axis]);bounds[1][axis]=Math.max(n,bounds[1][axis]);});
  }
  const extent=bounds[0].map((min,i)=>bounds[1][i]-min),size=Math.max(...extent);
  if(!Number.isFinite(size)||size<.000001)throw new Error('The GLB has no measurable mesh.');
  rig.fit={center:bounds[0].map((v,i)=>v+extent[i]/2),size,bottom:-extent[1]/2/size};
  return rig;
}

const numbers=(array,length)=>Array.isArray(array)&&array.length===length&&array.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9);
export const textureURL=value=>typeof value==='string'&&value.length<=3_000_000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
export function validateRig(r) {
  if(!r||!Array.isArray(r.nodes)||!r.nodes.length||r.nodes.length>256||!Array.isArray(r.skins)||
    !Array.isArray(r.parts)||!r.parts.length||r.parts.length>128||!Array.isArray(r.materials)||r.materials.length>64||
    !Array.isArray(r.clips)||r.clips.length>24)throw new Error('Invalid GLB character data.');
  const exists=n=>Number.isInteger(n)&&n>=0&&n<r.nodes.length;
  for(const node of r.nodes){
    if(!node||typeof node.name!=='string'||node.name.length>100||(!exists(node.parent)&&node.parent!==-1)||
      ['matrix','translation','rotation','scale'].some((key,i)=>node[key]!==undefined&&!numbers(node[key],[16,3,4,3][i])))
      throw new Error('Invalid character node.');
    let current=node,depth=0;
    while(current?.parent>=0){current=r.nodes[current.parent];if(++depth>r.nodes.length)throw new Error('Character rig hierarchy has a cycle.');}
  }
  if(r.hairDynamics!==undefined)validateHairDynamics(r.hairDynamics,r.nodes);
  for(const skin of r.skins){
    if(!skin||!Array.isArray(skin.joints)||!skin.joints.length||skin.joints.length>256||
      !skin.joints.every(exists)||!Array.isArray(skin.bind)||skin.bind.length!==skin.joints.length||
      !skin.bind.every(matrix=>numbers(matrix,16)))throw new Error('Invalid character skin.');
  }
  if(r.hairDynamics?.profileJoints){
    const bound=new Set(r.skins[0]?.joints??[]);
    if([...r.hairDynamics.profileJoints,...r.hairDynamics.locks.map(l=>r.nodes[l.mid].parent)].some(j=>!bound.has(j)))throw Error('Pose-aware hair collision joints need inverse bind matrices.');
  }
  let triangles=0;
  for(const p of r.parts){
    if(!p||!exists(p.node)||!Array.isArray(p.points)||p.points.length>40_000||!p.points.every(v=>numbers(v,3))||
      !Array.isArray(p.indices)||p.indices.length%3||p.indices.some(i=>!Number.isInteger(i)||i<0||i>=p.points.length)||
      (p.normals!=null&&(!Array.isArray(p.normals)||p.normals.length!==p.points.length||!p.normals.every(v=>numbers(v,3))))||
      (p.material!==undefined&&(!Number.isInteger(p.material)||!r.materials[p.material]))||
      (p.uv!=null&&(!Array.isArray(p.uv)||p.uv.length!==p.points.length||!p.uv.every(v=>numbers(v,2)))))
      throw new Error('Invalid character mesh.');
    triangles+=p.indices.length/3;
    if(p.skin!==undefined){
      const skin=r.skins[p.skin];
      if(!skin||!Array.isArray(p.joints)||!Array.isArray(p.weights)||p.joints.length!==p.points.length||
        p.weights.length!==p.points.length||!p.joints.every(v=>numbers(v,4)&&v.every(i=>Number.isInteger(i)&&i>=0&&i<skin.joints.length))||
        !p.weights.every(v=>numbers(v,4)&&v.every(w=>w>=0&&w<=1)))throw new Error('Invalid character mesh weights.');
    }
  }
  validateOcularRig(r);
  for(const clip of r.clips){
    if(!clip||typeof clip.name!=='string'||clip.name.length>100||!Array.isArray(clip.channels)||clip.channels.length>256)
      throw new Error('Invalid character animation.');
    for(const c of clip.channels){
      if(!c||!exists(c.node)||!['translation','rotation','scale'].includes(c.path)||
        !['STEP','LINEAR','CUBICSPLINE'].includes(c.mode)||!Array.isArray(c.times)||!c.times.length||c.times.length>40_000||
        c.times.some((t,i)=>!Number.isFinite(t)||t<0||t>3600||(i>0&&t<=c.times[i-1]))||!Array.isArray(c.values)||
        c.values.length!==c.times.length*(c.mode==='CUBICSPLINE'?3:1)||!c.values.every(v=>numbers(v,c.path==='rotation'?4:3)))
        throw new Error('Invalid character animation channel.');
    }
  }
  for(const m of r.materials){
    if(!m||(m.weaveRepeat!==undefined&&(!numbers(m.weaveRepeat,2)||m.weaveRepeat.some(n=>n<=0||n>500)))||
      (m.physicalSurface!==undefined&&!['skin/1','ocular/1','lip/1'].includes(m.physicalSurface))||(m.surfaceType!==undefined&&!['silver','linen','cotton','pinna','complexion','hair'].includes(m.surfaceType))||(m.traceUnlit!==undefined&&typeof m.traceUnlit!=="boolean")||!numbers(m.base,4)||!Number.isFinite(m.roughness)||!Number.isFinite(m.metallic)||
      ['baseMap','surfaceMap','normalMap'].some(key=>m[key]!==undefined&&!textureURL(m[key])))throw new Error('Invalid character material.');
    if(m.physicalSurface&&(!m.baseMap||!m.surfaceMap||(['skin/1','lip/1'].includes(m.physicalSurface)&&!m.normalMap)))throw new Error('Physical surface requires its embedded optical maps.');
  }
  if(!triangles||triangles>90_000||r.fit&&(!numbers(r.fit.center,3)||!Number.isFinite(r.fit.size)||r.fit.size<=0||
      !Number.isFinite(r.fit.bottom)))throw new Error('Invalid character bounds.');
  return triangles;
}

export function interpolate(channel,time) {
  const {times,values,mode,path}=channel,cubic=mode==='CUBICSPLINE';
  let left=0,right=times.length;
  while(left+1<right){const mid=(left+right)>>1;if(times[mid]<=time)left=mid;else right=mid;}
  const index=i=>cubic?3*i+1:i;
  const a=values[index(left)];
  if(right===times.length||time<=times[left]||mode==='STEP')return a;
  const gap=times[right]-times[left],t=(time-times[left])/gap;
  let b=values[index(right)],out;
  if(cubic){
    const t2=t*t,t3=t*t*t;
    out=a.map((v,i)=>(2*t3-3*t2+1)*v+(t3-2*t2+t)*gap*values[index(left)+1][i]
      +(-2*t3+3*t2)*b[i]+(t3-t2)*gap*values[index(right)-1][i]);
  }else if(path==='rotation'){
    let dot=a.reduce((sum,v,i)=>sum+v*b[i],0);
    if(dot<0){b=b.map(v=>-v);dot=-dot;}
    if(dot>.9995)out=lerp(a,b,t);
    else{
      const angle=Math.acos(Math.min(1,dot)),factor=Math.sin(angle);
      out=a.map((v,i)=>(v*Math.sin((1-t)*angle)+b[i]*Math.sin(t*angle))/factor);
    }
  }else out=lerp(a,b,t);
  if(path==='rotation'){
    const length=Math.hypot(...out)||1;
    return out.map(v=>v/length);
  }
  return out;
}

const vectorSubtract=(a,b)=>a.map((v,i)=>v-b[i]);
const vectorDot=(a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0);
const vectorCross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const positionOf=m=>m.slice(12,15);
function inverseDirection(m,v) {
  const a=m.slice(0,3),b=m.slice(4,7),c=m.slice(8,11), bc=vectorCross(b,c);
  const determinant=vectorDot(a,bc);
  return Math.abs(determinant)>1e-10?[bc,vectorCross(c,a),vectorCross(a,b)].map(axis=>vectorDot(v,axis)/determinant):null;
}

function rotationBetween(first,second) {
  const a=Math.hypot(...first),b=Math.hypot(...second);
  if(!a||!b)return null;
  const dot=Math.max(-1,Math.min(1,vectorDot(first,second)/(a*b)));
  if(dot>.999999)return null;
  let axis=vectorCross(first,second);
  if(Math.hypot(...axis)<1e-10)axis=vectorCross(first,Math.abs(first[0]/a)>.8?[0,1,0]:[1,0,0]);
  const scale=Math.sin(Math.min(.64,Math.acos(dot))*.5)/Math.hypot(...axis);
  return [...axis.map(n=>n*scale),Math.sqrt(Math.max(0,1-(Math.hypot(...axis)*scale)**2))];
}

export function jointRotation(yaw,roll){
  const y=yaw*Math.PI/360, z=roll*Math.PI/360;
  return [Math.sin(y)*Math.sin(z),Math.sin(y)*Math.cos(z),Math.cos(y)*Math.sin(z),Math.cos(y)*Math.cos(z)];
}

// Precompute relative bind-space transforms from each hair root to each
// actually posed collision joint. This includes primary clip/pose/IK changes.
export function posedHairProbe(rig,worlds){
 const cfg=rig.hairDynamics;if(!cfg?.profileJoints)return undefined;
 const skin=rig.skins[0],palettes=new Map(skin.joints.map((id,i)=>[id,multiply(worlds[id],skin.bind[i])]));
 const relative=new Map();
 for(const l of cfg.locks){
  const root=rig.nodes[l.mid].parent,from=palettes.get(root);
  if(relative.has(root))continue;
  relative.set(root,cfg.profileJoints.map(id=>{
   const to=palettes.get(id),at=p=>inverseDirection(to,vectorSubtract(transform(from,p),positionOf(to)));
   const o=at([0,0,0]);if(!o)throw Error('Singular posed hair collision transform.');
   const axes=[[1,0,0],[0,1,0],[0,0,1]].map(p=>vectorSubtract(at(p),o));
   return p=>o.map((n,i)=>n+axes[0][i]*p[0]+axes[1][i]*p[1]+axes[2][i]*p[2]);
  }));
 }
 return (l,p)=>Math.max(0,...relative.get(rig.nodes[l.mid].parent).map((at,i)=>hairIntrusion(at(p),[cfg.profiles[i]])));
}

export function solveRigPose(rig,clip,time,pose,poses,ik=[],yaws,blend,driverOnly,gazeWeights={}) {
  const offsets=rig.nodes.map(()=>({})),matrices=[];
  const channels=rig.clips[clip]?.channels??[];
  const seconds=channels.reduce((max,c)=>Math.max(max,c.times[c.times.length-1]),0);
  const playhead=seconds?time<=seconds?Math.max(time,0):time%seconds:0;
  for(const c of channels)offsets[c.node][c.path]=interpolate(c,playhead);
  if(blend){
    const second=rig.clips[blend.clip]?.channels??[], next=rig.nodes.map(()=>({}));
    const span=second.reduce((max,c)=>Math.max(max,c.times[c.times.length-1]),0);
    const t=span&&time>span?time%span:Math.max(0,time);
    for(const c of second)next[c.node][c.path]=interpolate(c,t);
    for(const [i,node] of rig.nodes.entries())for(const [path,fallback] of Object.entries({translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]})){
      let a=offsets[i][path]??node[path]??fallback,b=next[i][path]??node[path]??fallback;
      if(path==='rotation'&&a.reduce((sum,x,j)=>sum+x*b[j],0)<0)b=b.map(x=>-x);
      let v=lerp(a,b,blend.weight);
      if(path==='rotation'){const norm=Math.hypot(...v)||1;v=v.map(x=>x/norm);}
      offsets[i][path]=v;
    }
  }
  const locals=rig.nodes.map((node,i)=>{
    const local=matrix(node,offsets[i]),turn=poses?.[i]??(pose?.joint===i?pose.turn:0);
    const yaw=yaws?.[i]??0;
    const posed=yaw||turn?multiply(local,matrix({rotation:jointRotation(yaw,turn)},{})):local;
    return node.gaze?multiply(posed,matrix({rotation:gazeRotation(node.gaze,gazeWeights)},{})):posed;
  });
  function world(i){
    if(matrices[i])return matrices[i];
    const {parent}=rig.nodes[i];
    return matrices[i]=parent<0?locals[i]:multiply(world(parent),locals[i]);
  }
  if(driverOnly!==undefined)return world(driverOnly);
  for(const rule of ik){
    if(!rule.influence)continue;
    const chain=[];
    for(let i=rig.nodes[rule.tip].parent;i>=0;i=rig.nodes[i].parent){
      chain.push(i);
      if(i===rule.root)break;
    }
    if(!chain.includes(rule.root))continue;
    const goal=lerp(positionOf(world(rule.tip)),rule.target,rule.influence);
    for(let iteration=0;iteration<Math.min(512,rule.iterations??24);iteration++){
      if(Math.hypot(...vectorSubtract(goal,positionOf(world(rule.tip))))<(rule.tolerance??.0001))break;
      for(const joint of chain){
        const origin=world(joint), pivot=positionOf(origin), end=positionOf(world(rule.tip));
        const from=inverseDirection(origin,vectorSubtract(end,pivot)),to=inverseDirection(origin,vectorSubtract(goal,pivot));
        if(!from||!to)continue;
        const rotation=rotationBetween(from,to);
        if(!rotation)continue;
        locals[joint]=multiply(locals[joint],matrix({rotation},{}));
        matrices.length=0;
      }
    }
  }
  if(rig.hairDynamics&&time>0&&(channels.length||blend)){
    const cfg=rig.hairDynamics;
    const angles=liveHairAngles(cfg,time,t=>solveRigPose(rig,clip,t,pose,poses,[],yaws,blend?.at?{...blend,weight:blend.at(t)}:blend,cfg.driver),posedHairProbe(rig,rig.nodes.map((_,i)=>world(i))));
    for(const [i,a] of angles)locals[i]=multiply(locals[i],matrix({rotation:hairRotation(a)},{}));
    matrices.length=0;
  }
  return rig.nodes.map((_,i)=>world(i));
}

export function resolveFacialGaze(weights){
  const out={...weights};
  for(const side of ['R','L']){
    const key=d=>'Gaze '+side+' '+d,value=d=>Math.max(0,Math.min(1,out[key(d)]??0));
    if(!['left','right','up','down'].some(d=>key(d) in out))continue;
    const x=value('right')-value('left'),y=value('up')-value('down');
    const f=(1-Math.max(0,Math.min(1,out['Blink '+side]??0)))/Math.max(1,Math.hypot(x,y));
    out[key('left')]=Math.max(0,-x)*f;out[key('right')]=Math.max(0,x)*f;
    out[key('up')]=Math.max(0,y)*f;out[key('down')]=Math.max(0,-y)*f;
  }
  return out;
}
export function poseRig(rig,clip,time,pose,poses,morphWeights={},ik=[],yaws,blend,hairQuality='guide',hairScale=1) {
  morphWeights=resolveFacialGaze(morphWeights);
  const matrices=solveRigPose(rig,clip,time,pose,poses,ik,yaws,blend,undefined,morphWeights);
  const lidDepths=lidCorrections(rig,morphWeights);
  const world=i=>matrices[i];
  const palettes=rig.skins.map(s=>s.joints.map((joint,i)=>multiply(world(joint),s.bind[i])));
  const plans=new Map(groomPlan(rig,hairQuality,hairScale).map(p=>[p.index,p]));
  const result=rig.parts.map((part,partIndex)=>{
    const placement=world(part.node),palette=palettes[part.skin];
    const activeMorphs=(part.morphs??[]).filter(target=>morphWeights[target.name]>0);
    const lips=rig.nodes[part.node].name?.startsWith('Lip ')&&morphWeights.mouth;
    const points=part.points.map((vertex,i)=>{
      let point=activeMorphs.reduce((p,target)=>p.map((n,axis)=>n+target.deltas[i][axis]*morphWeights[target.name]),lips?vertex.slice():vertex);
      const dz=lidDepths.get(part)?.get(i);if(dz){if(point===vertex)point=point.slice();point[2]+=dz;}
      if(lips){
        const {round,spread,seal}=lips;
        const x=point[0]+.0028,u=Math.min(1,Math.abs(x)/.076),w=1-u*u;
        const dx=x*(.105*spread-.26*round);
        point[0]+=dx;
        point[1]-=.12*dx;
        point[2]+=w*(.013*round+.003*seal-.002*spread);
        // Seven cross sections in the portrait rig share the same seam.
        if(lips.travel&&part.points.length===217){
          const name=rig.nodes[part.node].name,row=Math.floor(i/31)/6;
          const depth=name==='Lip inside'?row:name==='Lip lower'?1:0;
          const open=lips.travel*lips.jaw*w;
          point[1]+=(.002-.009*depth)*open;
          point[2]+=(.002+.012*depth)*open;
          if(name==='Lip inside')point[2]+=.001*w;
        }
      }
      let p;
      if(palette){
        const weights=part.weights[i],total=weights.reduce((a,b)=>a+b,0);
        p=[0,0,0];
        if(total>1e-8)weights.forEach((w,j)=>{
          if(w)transform(palette[part.joints[i][j]],point).forEach((n,axis)=>{p[axis]+=n*w/total;});
        });
        else p=transform(placement,point);
      }else p=transform(placement,point);
      return rig.fit?p.map((v,axis)=>(v-rig.fit.center[axis])/rig.fit.size):p;
    });
    if(plans.has(partIndex))return {fiberMesh:fiberMesh(points,plans.get(partIndex)),material:{...rig.materials[part.material],normalMap:undefined,roughness:Math.max(.34,rig.materials[part.material].roughness)},slot:part.material};
    let directions=null;
    if(part.normals&&(activeMorphs.length||lidDepths.has(part))){
      // Positions already include skinning. Retain smooth shared vertices on
      // moving surfaces and the authored splits on hard edges.
      directions=points.map(()=>[0,0,0]);
      for(let k=0;k<part.indices.length;k+=3){
        const a=part.indices[k],b=part.indices[k+1],c=part.indices[k+2];
        const p=points[a],u=points[b].map((v,j)=>v-p[j]),v=points[c].map((w,j)=>w-p[j]);
        const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        for(const i of [a,b,c])for(let j=0;j<3;j++)directions[i][j]+=n[j];
      }
      directions=directions.map(n=>{
        const length=Math.hypot(...n);
        return length>1e-14?n.map(value=>value/length):[0,0,1];
      });
    }else if(part.normals){
      const worldNormal=normalMatrix(placement), jointNormals=palette?.map(normalMatrix);
      directions=part.normals.map((normal,i)=>{
        if(!jointNormals)return worldNormal(normal);
        const sum=[0,0,0];
        part.weights[i].forEach((weight,j)=>{
          if(weight)jointNormals[part.joints[i][j]](normal).forEach((n,axis)=>{sum[axis]+=n*weight;});
        });
        return Math.hypot(...sum)>1e-8?sum:worldNormal(normal);
      });
    }
    const cavity=lips?.travel&&rig.nodes[part.node].name==='Lip inside'&&part.points.length===217;
    return {positions:part.indices.flatMap(i=>points[i]),uv:cavity?
      part.indices.flatMap(i=>[i%31/30,Math.floor(i/31)/6]):part.uv?part.indices.flatMap(i=>part.uv[i]):null,
      normals:directions?part.indices.flatMap(i=>directions[i]):null,material:cavity?{...rig.materials[part.material],oralOpening:lips.jaw}:rig.materials[part.material],slot:part.material};
  });
  // Morph normals must be accumulated across every welded section, not on
  // individual material patches. This uses actually deformed triangles.
  const groups=new Set(rig.parts.filter(p=>p.surfaceLinks&&(p.morphs?.some(m=>morphWeights[m.name]>0)||lidDepths.has(p))).map(p=>p.surfaceGroup));
  for(const group of groups){
    const sums=new Map(),members=rig.parts.map((p,i)=>({p,i})).filter(({p})=>p.surfaceGroup===group&&p.surfaceLinks);
    for(const {p,i} of members){
      const positions=result[i].positions;
      for(let j=0;j<p.indices.length;j+=3){
        const a=positions.slice(j*3,j*3+3),b=positions.slice(j*3+3,j*3+6),c=positions.slice(j*3+6,j*3+9);
        const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        for(let k=0;k<3;k++){const link=p.surfaceLinks[p.indices[j+k]],sum=sums.get(link)??[0,0,0];n.forEach((v,i)=>sum[i]+=v);sums.set(link,sum);}
      }
    }
    for(const {p,i} of members)result[i].normals=p.indices.flatMap(j=>{const n=sums.get(p.surfaceLinks[j]),d=Math.hypot(...n);return d?n.map(v=>v/d):[0,0,1];});
  }
  return result;
}

export function curveAt(keys,time){
  if(time<=keys[0].time)return keys[0].value;
  for(let i=1;i<keys.length;i++)if(time<=keys[i].time){
    const a=keys[i-1],b=keys[i];return a.value+(b.value-a.value)*(time-a.time)/(b.time-a.time);
  }
  return keys[keys.length-1].value;
}
// Viewport and native renderer consume the same canonical performance curves.
export function poseRigForObject(object,time,hairScale=1,hairQuality='guide'){
  const elapsed=Math.max(0,time-(object.clipStart??0))*(object.clipRate??1);
  const morphs={...object.morphWeights,mouth:object.mouth};
  for(const [name,keys] of Object.entries(object.filmExpressions??{}))morphs[name]=curveAt(keys,time);
  const b=object.filmBlend,blend=b?{clip:b.clip,weight:curveAt(b.keys,time),at:t=>curveAt(b.keys,(object.clipStart??0)+t/(object.clipRate??1))}:undefined;
  return poseRig(object.rig,object.clip??-1,elapsed,object.pose,object.jointRolls,morphs,object.ik,object.jointYaws,blend,hairQuality,hairScale);
}

const images=new Map();
export function textureImage(url) {
  return url?images.get(url):null;
}

export async function loadStageTextures(stage) {
  const urls=new Set(stage?.goboImage?[stage.goboImage]:[]);
  for(const o of stage?.objects??[]){
    for(const m of [o,...(o.rig?.materials??[])])
      for(const key of ['baseMap','surfaceMap','normalMap'])if(m[key])urls.add(m[key]);
  }
  await Promise.all([...urls].map(async url=>{
    if(images.has(url))return;
    const image=new Image();
    image.src=url;
    await image.decode();
    if(image.width>4096||image.height>4096)throw new Error('Use material images up to 4096 pixels per side.');
    images.set(url,image);
  }));
}
