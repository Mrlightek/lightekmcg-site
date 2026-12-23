import {validateRig} from './stage3d-assets.mjs';

const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const copy=value=>JSON.parse(JSON.stringify(value));
const pointLength=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
const vec=(value,min=-12,max=12)=>Array.isArray(value)&&value.length===3&&value.every(v=>Number.isFinite(v)&&v>=min&&v<=max);
const name=value=>typeof value==='string'&&value.trim().length>0&&value.length<=100;
const natural=(n,max)=>Number.isInteger(n)&&n>=0&&n<max;

export function meshRig(geometry){
  const points=[],lookup=new Map(),indices=[];
  for(let i=0;i<geometry.length;i+=3){
    const p=geometry.slice(i,i+3), key=p.join(',');
    if(!lookup.has(key)){lookup.set(key,points.length);points.push(p);}
    indices.push(lookup.get(key));
  }
  const bottom=Math.min(...points.map(p=>p[1]));
  const rig={nodes:[{name:'Mesh',parent:-1},{name:'Root',parent:-1,translation:[0,0,0]}],
    skins:[{joints:[1],bind:[identity.slice()]}],
    parts:[{node:0,skin:0,points,indices,uv:null,joints:points.map(()=>[0,0,0,0]),weights:points.map(()=>[1,0,0,0])}],
    materials:[],clips:[],fit:{center:[0,0,0],size:1,bottom}};
  validateRig(rig);return rig;
}

export const boxVertices=[
  [-.32,-.5,-.22],[.32,-.5,-.22],[.32,-.5,.22],[-.32,-.5,.22],
  [-.32,.5,-.22],[.32,.5,-.22],[.32,.5,.22],[-.32,.5,.22]
];
const boxFaces=[0,1,2,0,2,3,4,7,6,4,6,5,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0];
export const createMeshRig=()=>meshRig(boxFaces.flatMap(i=>boxVertices[i]));

function restPoint(rig,index){
  const result=[0,0,0];
  while(index!==-1){
    const node=rig.nodes[index];
    if(node.matrix||node.rotation||node.scale)throw new Error('Adding bind joints requires a Studio-authored translation-only skeleton.');
    (node.translation??[0,0,0]).forEach((n,i)=>{result[i]+=n;});
    index=node.parent;
  }
  return result;
}

export function appendJoint(rig,skinIndex,parent,label,tip){
  const skin=rig.skins[skinIndex];
  if(!skin||!skin.joints.includes(parent)||!name(label)||!vec(tip)||rig.nodes.length>=256||
    rig.nodes.some(node=>node.name.toLowerCase()===label.toLowerCase()))
    throw new Error('A new joint needs a unique name, a parent in this skin, and a valid offset.');
  if(Math.hypot(...tip)<.00001)throw new Error('Give the new joint a nonzero offset.');
  const parentPosition=restPoint(rig,parent), bind=identity.slice();
  tip.forEach((v,i)=>{bind[12+i]=-parentPosition[i]-v;});
  skin.joints.push(rig.nodes.length);skin.bind.push(bind);
  rig.nodes.push({name:label,parent,translation:tip.slice()});
}

export function autoWeights(rig,part){
  const skin=rig.skins[part.skin];
  if(!skin||(!part.surfaceLinks&&(rig.nodes[part.node].parent!==-1||rig.nodes[part.node].translation||
    rig.nodes[part.node].matrix||rig.nodes[part.node].rotation||rig.nodes[part.node].scale)))
    throw new Error('Auto weights require a Studio-authored mesh and skeleton.');
  const centers=skin.joints.map(index=>restPoint(rig,index));
  const ranked=part.points.map(p=>centers.map((point,index)=>[index,1/(.0004+pointLength(p,point)**4)])
    .sort((a,b)=>b[1]-a[1]).slice(0,4));
  part.joints=ranked.map(row=>Array.from({length:4},(_,i)=>row[i]?.[0]??0));
  part.weights=ranked.map(row=>{
    const sum=row.reduce((total,item)=>total+item[1],0);
    return Array.from({length:4},(_,i)=>(row[i]?.[1]??0)/sum);
  });
}

export function setVertexWeight(part,point,slot,value){
  if(!part.weights?.[point]||!natural(slot,4)||!Number.isFinite(value)||value<0||value>1)
    throw new Error('Invalid vertex influence.');
  const weights=part.weights[point], other=weights.reduce((sum,w,i)=>i===slot?sum:sum+w,0);
  part.weights[point]=weights.map((w,i)=>i===slot?value:other?w*(1-value)/other:(i===(slot+1)%4?1-value:0));
}


// Explicit welded vertex identities persist independently of coordinates.
// Synchronize edits before validation so mesh, weights, normals and morph
// deltas cannot drift on either side of an editable anatomical section.
export function syncJoinedSurface(rig,previous,partIndex){
 const p=rig.parts[partIndex],old=previous.parts[partIndex];
 if(!p?.surfaceLinks)return;
 if(!old?.surfaceLinks||p.points.length!==old.points.length||JSON.stringify(p.indices)!==JSON.stringify(old.indices))
  throw Error('Joined surfaces require a group remesh before changing topology.');
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const peers=rig.parts.filter(q=>q.surfaceGroup===p.surfaceGroup),linked=new Map();
 for(const q of peers)for(let i=0;i<q.points.length;i++){
  const key=q.surfaceLinks[i];if(!linked.has(key))linked.set(key,[]);linked.get(key).push([q,i]);
 }
 const edits=new Map();let geometry=false;
 for(let i=0;i<p.points.length;i++){
  const delta={};
  if(!equal(p.points[i],old.points[i])){delta.point=p.points[i].slice();geometry=true;}
  if(!equal(p.joints[i],old.joints[i])||!equal(p.weights[i],old.weights[i])){
   delta.joints=p.joints[i].slice();delta.weights=p.weights[i].slice();
  }
  for(const morph of p.morphs??[]){
   const origin=old.morphs?.find(m=>m.name===morph.name)?.deltas[i]??[0,0,0];
   if(!equal(morph.deltas[i],origin))(delta.morphs??={})[morph.name]=morph.deltas[i].slice();
  }
  if(Object.keys(delta).length){
   const key=p.surfaceLinks[i],prior=edits.get(key);
   if(prior&&!equal(prior,delta))throw Error('Conflicting changes to a welded surface vertex.');
   edits.set(key,delta);
  }
 }
 for(const [key,delta] of edits)for(const [q,i] of linked.get(key)){
  if(delta.point)q.points[i]=delta.point.slice();
  if(delta.joints){q.joints[i]=delta.joints.slice();q.weights[i]=delta.weights.slice();}
  for(const [name,value] of Object.entries(delta.morphs??{})){
   let m=q.morphs?.find(m=>m.name===name);
   if(!m){m={name,deltas:q.points.map(()=>[0,0,0])};(q.morphs??=[]).push(m);}
   m.deltas[i]=value.slice();
  }
 }
 // Lash strands are a dependent editable part. Carry authored lid changes
 // to the entire associated closed fiber while preserving its own curvature.
 for(const q of rig.parts.filter(q=>q.lidAttachments?.surfaceGroup===p.surfaceGroup)){
  for(const a of q.lidAttachments.roots){
   const edit=edits.get(a.lidLink);if(!edit)continue;
   const oldIndex=old.surfaceLinks.indexOf(a.lidLink);if(oldIndex<0)throw Error('Attached lid vertex is missing from prior mesh.');
   for(let v=a.rootVertices[0];v<=a.tipVertex;v++){
    if(edit.point)q.points[v]=q.points[v].map((x,k)=>x+edit.point[k]-old.points[oldIndex][k]);
    if(edit.joints){q.joints[v]=edit.joints.slice();q.weights[v]=edit.weights.slice();}
    for(const [name,value] of Object.entries(edit.morphs??{})){
     const before=old.morphs?.find(m=>m.name===name)?.deltas[oldIndex]??[0,0,0];
     let m=q.morphs?.find(m=>m.name===name);
     if(!m){m={name,deltas:q.points.map(()=>[0,0,0])};(q.morphs??=[]).push(m);}
     m.deltas[v]=m.deltas[v].map((x,k)=>x+value[k]-before[k]);
    }
   }
  }
 }
 if(geometry){
  const normals=new Map([...linked.keys()].map(k=>[k,[0,0,0]]));
  for(const q of peers)for(let j=0;j<q.indices.length;j+=3){
   const tri=q.indices.slice(j,j+3),[a,b,c]=tri.map(i=>q.points[i]),u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]);
   const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   for(const i of tri){const sum=normals.get(q.surfaceLinks[i]);n.forEach((v,k)=>sum[k]+=v);}
  }
  for(const q of peers)q.normals=q.surfaceLinks.map(k=>{const n=normals.get(k),d=Math.hypot(...n);return d?n.map(v=>v/d):[0,0,1];});
 }
}

export function validateJoinedSurfaces(rig){
 const found=new Map(),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 for(const p of rig.parts)if(p.surfaceLinks!==undefined){
  if(typeof p.surfaceGroup!=='string'||!p.surfaceGroup||p.surfaceGroup.length>160||!Array.isArray(p.surfaceLinks)||
    p.surfaceLinks.length!==p.points.length||p.surfaceLinks.some(k=>!Number.isInteger(k)||k<0||k>90000)||!p.joints||!p.weights)
   throw Error('Invalid welded surface links.');
  for(let i=0;i<p.points.length;i++){
   const k=p.surfaceGroup+'|'+p.surfaceLinks[i],prior=found.get(k);
   if(prior){
    const {part:q,index:j}=prior;
    if(!same(p.points[i],q.points[j])||!same(p.joints[i],q.joints[j])||!same(p.weights[i],q.weights[j]))throw Error('Joined surface border must move and bind together.');
    if(p.normals&&q.normals&&!same(p.normals[i],q.normals[j]))throw Error('Joined surface normals must match.');
    const names=new Set([...(p.morphs??[]).map(m=>m.name),...(q.morphs??[]).map(m=>m.name)]);
    for(const name of names){
     const delta=(part,k)=>part.morphs?.find(m=>m.name===name)?.deltas[k]??[0,0,0];
     if(!same(delta(p,i),delta(q,j)))throw Error('Joined surface morph must move together.');
    }
   }else found.set(k,{part:p,index:i});
  }
 }
 // Validate the canonical dependent root graph before accepting edits.
 for(const p of rig.parts)if(p.lidAttachments!==undefined){
  const a=p.lidAttachments;
  if(!a||typeof a.surfaceGroup!=='string'||!Array.isArray(a.roots)||!a.roots.length||a.roots.length>64||!p.joints||!p.weights)
   throw Error('Invalid eyelash surface attachment.');
  const occupied=new Set();
  for(const r of a.roots){
   if(!r||!Array.isArray(r.rootVertices)||r.rootVertices.length!==3||!r.rootVertices.every((k,i)=>natural(k,p.points.length)&&k===r.rootVertices[0]+i)||
     !natural(r.tipVertex,p.points.length)||r.tipVertex!==r.rootVertices[0]+9)throw Error('Invalid eyelash strand attachment indices.');
   const anchor=found.get(a.surfaceGroup+'|'+r.lidLink);if(!anchor)throw Error('Eyelash attachment requires its measured lid vertex.');
   const {part:q,index:j}=anchor;
   const mean=values=>[0,1,2].map(k=>r.rootVertices.reduce((sum,v)=>sum+values[v][k],0)/3);
   if(pointLength(mean(p.points),q.points[j])>3e-6)throw Error('Eyelash root must remain on its measured lid.');
   for(let k=r.rootVertices[0];k<=r.tipVertex;k++){
    if(occupied.has(k)||!same(p.joints[k],q.joints[j])||!same(p.weights[k],q.weights[j]))throw Error('Eyelash attachment weights must follow the lid.');
    occupied.add(k);
   }
   const names=new Set([...(p.morphs??[]).map(m=>m.name),...(q.morphs??[]).map(m=>m.name)]);
   for(const name of names){
    const m=p.morphs?.find(m=>m.name===name),n=q.morphs?.find(m=>m.name===name),actual=m?mean(m.deltas):[0,0,0];
    if(pointLength(actual,n?.deltas[j]??[0,0,0])>3e-6)throw Error('Eyelash root morph must follow the lid.');
   }
  }
  if(occupied.size!==p.points.length)throw Error('Every eyelash fiber requires its lid attachment.');
 }

}

export function setGazeAxis(object,side,axis,value){
 if(!['R','L'].includes(side)||!['x','y'].includes(axis)||!Number.isFinite(value)||value<-1||value>1)throw Error('Invalid gaze axis.');
 const prefix='Gaze '+side+' ',dirs=axis==='x'?['left','right']:['down','up'];
 if(!dirs.every(d=>object.rig?.parts.some(p=>p.morphs?.some(m=>m.name===prefix+d))))throw Error('Character is missing measured gaze geometry.');
 (object.morphWeights??={})[prefix+dirs[0]]=Math.max(0,-value);
 object.morphWeights[prefix+dirs[1]]=Math.max(0,value);
}

export function validateRigEdits(object){
  const rig=object.rig;
  validateJoinedSurfaces(rig);
  for(const part of rig.parts)if(part.morphs!==undefined){
    if(!Array.isArray(part.morphs)||part.morphs.length>32||part.morphs.some(m=>!m||!name(m.name)||!Array.isArray(m.deltas)||
      m.deltas.length!==part.points.length||!m.deltas.every(delta=>vec(delta,-2,2))))throw new Error('Invalid mesh morph target.');
  }
  if(object.morphWeights!==undefined&&(!object.morphWeights||Array.isArray(object.morphWeights)||typeof object.morphWeights!=='object'||
    Object.entries(object.morphWeights).some(([key,value])=>!rig.parts.some(p=>p.morphs?.some(m=>m.name===key))||
      !Number.isFinite(value)||value<0||value>1)))throw new Error('Invalid morph weight.');
  const curve=keys=>Array.isArray(keys)&&keys.length>0&&keys.length<=256&&keys.every((k,i)=>k&&Number.isFinite(k.time)&&k.time>=0&&k.time<=60&&Number.isFinite(k.value)&&k.value>=0&&k.value<=1&&(!i||k.time>keys[i-1].time));
  if(object.filmBlend!==undefined&&(!object.filmBlend||!natural(object.filmBlend.clip,rig.clips.length)||!curve(object.filmBlend.keys)))throw Error('Invalid animation blend.');
  if(object.filmExpressions!==undefined&&(!object.filmExpressions||typeof object.filmExpressions!=='object'||Array.isArray(object.filmExpressions)||
    Object.entries(object.filmExpressions).some(([name,keys])=>!rig.parts.some(p=>p.morphs?.some(m=>m.name===name))||!curve(keys))))throw Error('Invalid timed facial expressions.');
  if(object.filmCloth!==undefined){
    const c=object.filmCloth,p=rig.parts[c?.part];
    if(!p||p.surfaceGroup?.includes('+')||!["bullet","pbd"].includes(c.solver??"bullet")||!Array.isArray(c.pins)||!c.pins.length||c.pins.length>=p.points.length||new Set(c.pins).size!==c.pins.length||c.pins.some(i=>!natural(i,p.points.length))||
      p.points.length>2000||!Number.isFinite(c.mass)||c.mass<.01||c.mass>5||!Number.isFinite(c.stiffness)||c.stiffness<1||c.stiffness>100||
      !Array.isArray(c.colliders??[])||(c.colliders??[]).length>24||(c.colliders??[]).some(k=>!natural(k.joint,rig.nodes.length)||(k.toJoint!==undefined&&!natural(k.toJoint,rig.nodes.length))||!Number.isFinite(k.radius)||k.radius<.01||k.radius>1))
      throw Error('Invalid cloth configuration.');
  }
  if(object.ik!==undefined&&(!Array.isArray(object.ik)||object.ik.length>8||object.ik.some(rule=>!rule||
    !natural(rule.tip,rig.nodes.length)||!natural(rule.root,rig.nodes.length)||rule.tip===rule.root||
    !vec(rule.target)||!Number.isFinite(rule.influence)||rule.influence<0||rule.influence>1||
    !ancestor(rig,rule.tip,rule.root))))throw new Error('Invalid inverse kinematics chain.');
}

export function ancestor(rig,tip,root){
  for(let i=rig.nodes[tip].parent;i>=0;i=rig.nodes[i].parent)if(i===root)return true;
  return false;
}

export const motionFormat='lightek.desktop.rig-motion';
export function exportMotion(rig,clip){
  validateRig(rig);
  if(!clip?.channels.length)throw new Error('Select an animation clip with keys.');
  return {format:motionFormat,version:1,name:clip.name,channels:clip.channels.map(channel=>({
    ...copy(channel),node:rig.nodes[channel.node].name,rest:copy(rig.nodes[channel.node].translation??[0,0,0])
  }))};
}

const normalizedName=value=>typeof value==='string'?value.toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^mixamorig/,''):'';
export function retargetMotion(rig,document,mapping={}){
  if(document?.format!==motionFormat||document.version!==1||!name(document.name)||
    !Array.isArray(document.channels)||!document.channels.length||document.channels.length>256)
    throw new Error('Choose a Studio rig motion.');
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping)||
    Object.values(mapping).some(value=>value!==null&&typeof value!=='string'))
    throw new Error('Use joint names or null to omit a channel.');
  validateRig(rig);
  if(rig.clips.length>=24)throw new Error('Choose a rig with room for another clip.');
  const byName=new Map();
  for(const [index,node] of rig.nodes.entries()){
    const key=normalizedName(node.name);
    byName.set(key,byName.has(key)?-1:index);
  }
  const motion={name:document.name,channels:[]},seen=new Set(),missing=new Set(),used=new Set();
  for(const channel of document.channels){
    if(!channel||!name(channel.node))throw new Error('Invalid motion channel.');
    const joint=channel.node;
    used.add(joint);
    const {path,mode,times,values}=channel;
    if(!['translation','rotation','scale'].includes(path)||!['STEP','LINEAR','CUBICSPLINE'].includes(mode)||
      !Array.isArray(times)||!times.length||times.length>40000||times.some((t,i)=>!Number.isFinite(t)||t<0||t>3600||(i&&t<=times[i-1]))||
      !Array.isArray(values)||values.length!==times.length*(mode==='CUBICSPLINE'?3:1)||
      values.some(v=>!Array.isArray(v)||v.length!==(path==='rotation'?4:3)||v.some(x=>!Number.isFinite(x)||Math.abs(x)>10000)))
      throw new Error('Invalid motion channel keys.');
    if(Object.prototype.hasOwnProperty.call(mapping,joint)&&mapping[joint]===null)continue;
    const target=byName.get(normalizedName(Object.prototype.hasOwnProperty.call(mapping,joint)?mapping[joint]:joint));
    if(target===undefined||target<0){missing.add(joint);continue;}
    const clean={path,mode,times:copy(times),values:copy(values),node:target};
    const pair=target+' '+path;
    if(seen.has(pair))throw new Error('Duplicate mapped motion channel.');
    seen.add(pair);
    if(clean.path==='translation'){
      const rest=rig.nodes[target].translation??[0,0,0], origin=channel.rest;
      if(!vec(rest,-100,100)||!vec(origin,-100,100))throw Error('Provide source and target translation rest points.');
      clean.values=clean.values.map((v,index)=>clean.mode==='CUBICSPLINE'&&index%3!==1?v:
        v.map((n,axis)=>n-origin[axis]+rest[axis]));
      if(clean.values.some(v=>!vec(v,-10000,10000)))throw Error('Retargeted key exceeds motion range.');
    }
    motion.channels.push(clean);
  }
  if(Object.keys(mapping).some(key=>!used.has(key)))throw Error('Mapping contains an unknown source joint.');
  if(missing.size)throw Error('Map or explicitly omit missing joints: '+[...missing].sort().join(', '));
  if(!motion.channels.length)throw new Error('No source motion joints matched this skeleton.');
  validateRig({...rig,clips:[...rig.clips,motion]});
  return motion;
}

export function keyJoint(clip,node,path,time,value){
  let channel=clip.channels.find(item=>item.node===node&&item.path===path);
  if(!channel){
    channel={node,path,times:[],values:[],mode:'LINEAR'};
    clip.channels.push(channel);
  }
  if(channel.mode==='CUBICSPLINE')throw new Error('Create a new authored clip to preserve the imported cubic tangents.');
  const index=channel.times.findIndex(stamp=>stamp>=time);
  if(index<0){channel.times.push(time);channel.values.push(value);}
  else if(channel.times[index]===time)channel.values[index]=value;
  else{channel.times.splice(index,0,time);channel.values.splice(index,0,value);}
}
