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
  if(!skin||rig.nodes[part.node].parent!==-1||rig.nodes[part.node].translation||
    rig.nodes[part.node].matrix||rig.nodes[part.node].rotation||rig.nodes[part.node].scale)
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

export function validateRigEdits(object){
  const rig=object.rig;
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
    if(!p||!["bullet","pbd"].includes(c.solver??"bullet")||!Array.isArray(c.pins)||!c.pins.length||c.pins.length>=p.points.length||new Set(c.pins).size!==c.pins.length||c.pins.some(i=>!natural(i,p.points.length))||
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
