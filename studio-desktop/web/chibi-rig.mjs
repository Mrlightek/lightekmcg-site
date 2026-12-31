import {validIK,sampleIK,solveIK,angleDelta} from './chibi-ik.mjs';
import {mouthShapes} from './performance-library.mjs';
import {validateHumanGraph} from './human-character-graph.mjs';
import {validateComponents} from './character-components.mjs';
import {validateGlamRecipe} from './glam-schema.mjs';
// Studio implementation of the supplied ChibiRig 1.0 canvas transform contract.
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const name=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const png=v=>typeof v==='string'&&v.length<16_000_000&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v);
const identity=[1,0,0,1,0,0];
const neutral=()=>({rotate:0,translate:[0,0],scale:[1,1],shape:0,gaze:0,morph:0});
export function validateChibiRig(r){
  // Fully modular wardrobe needs more independently articulated panels.
  // Keep the existing aggregate raster budget and limit legacy imports to 32.
  const layerLimit=r?.mode==='authored'&&(r.meta?.glamRecipe?.components||r.meta?.photoIllustration?.components||r.meta?.illustratedBaseline?.family)?48:32;
  if(!r||r.format!=='chibirig'||r.version!==1||!['image','authored'].includes(r.mode)||
    !Number.isInteger(r.canvas?.w)||!finite(r.canvas.w,64,1700)||!Number.isInteger(r.canvas?.h)||!finite(r.canvas.h,64,1700)||
    !Array.isArray(r.bones)||!r.bones.length||r.bones.length>layerLimit||!Array.isArray(r.parts)||!r.parts.length||r.parts.length>layerLimit)
    throw Error('Invalid ChibiRig canvas or components.');
  const by=new Map(r.bones.map(b=>[b.name,b]));
  if(by.size!==r.bones.length||r.bones.filter(b=>b.parent===null).length!==1)throw Error('The character rig needs exactly one root.');
  for(const b of r.bones){
    if(!name(b.name)||!Array.isArray(b.pivot)||b.pivot.length!==2||!finite(b.pivot[0],0,r.canvas.w)||!finite(b.pivot[1],0,r.canvas.h)||
       (b.parent!==null&&!by.has(b.parent)))throw Error('Invalid bone or pivot.');
    const seen=new Set();let p=b;while(p){if(seen.has(p.name))throw Error('Cyclic rig hierarchy.');seen.add(p.name);p=by.get(p.parent);}
  }
  if(new Set(r.parts.map(p=>p.name)).size!==r.parts.length)throw Error('Duplicate character part.');
  let bytes=0;
  for(const p of r.parts){
    if(!name(p.name)||!by.has(p.bone)||!png(p.art)||!finite(p.x,-r.canvas.w,r.canvas.w)||!finite(p.y,-r.canvas.h,r.canvas.h)||
      !finite(p.w,1,r.canvas.w)||!finite(p.h,1,r.canvas.h)||!finite(p.z,-100,100)||!finite(p.depth,0,1))throw Error('Invalid character layer.');
    bytes+=p.art.length;
    for(const v of [p.expressionBase,p.motionSupport])if(v!==undefined){if(!png(v?.art)||!finite(v.x,-r.canvas.w,r.canvas.w)||!finite(v.y,-r.canvas.h,r.canvas.h)||!finite(v.w,1,r.canvas.w)||!finite(v.h,1,r.canvas.h))throw Error('Invalid support plate.');bytes+=v.art.length;}
    if(p.performance!==undefined){
      const frames=p.performance;
      if(p.name!=="head"||!Array.isArray(frames)||frames.length>61||!frames.length)throw Error("Invalid facial performance.");
      for(const [i,f] of frames.entries()){
        if(!png(f?.art)||!finite(f.time,0,5)||(i&&frames[i-1].time>=f.time)||!finite(f.x,-3400,3400)||!finite(f.y,-3400,3400)||!finite(f.w,1,2000)||!finite(f.h,1,2000))throw Error("Invalid facial frame.");
        bytes+=f.art.length;
      }
    }
    if(p.variants!==undefined){
      const shapes=p.name==='mouth'?mouthShapes.slice(1):['eye_l','eye_r'].includes(p.name)?['half','closed','left','right','down']:p.name==='head'?['lift','tension']:[];
      if(!shapes.length||!p.variants||typeof p.variants!=='object'||Array.isArray(p.variants)||Object.keys(p.variants).length>6)throw Error('Invalid mouth shape set.');
      for(const [key,v] of Object.entries(p.variants)){
        if(!shapes.includes(key)||!png(v?.art)||!finite(v.x,-r.canvas.w,r.canvas.w)||!finite(v.y,-r.canvas.h,r.canvas.h)||!finite(v.w,1,r.canvas.w)||!finite(v.h,1,r.canvas.h))throw Error('Invalid mouth shape artwork.');
        bytes+=v.art.length;
      }
    }
  }
  for(const p of [r.sourceArt,r.depthArt])if(p!==undefined){if(!png(p))throw Error('Invalid rig source image.');bytes+=p.length;}
  if(bytes>32_000_000)throw Error('Rig artwork exceeds the embedded asset budget.');
  const entries=Object.entries(r.animations??{});
  if(entries.length>64)throw Error('Too many animations.');
  function tracks(t,duration){
    if(!t||typeof t!=='object'||Array.isArray(t))throw Error('Invalid animation tracks.');
    for(const [bone,v] of Object.entries(t)){
      if(!by.has(bone)||!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid animation bone.');
      for(const [k,keys] of Object.entries(v)){
        const dims=k==='morph'&&bone==='head'?1:k==='gaze'&&/^eye_[lr]$/.test(bone)?1:k==='shape'&&bone==='mouth'?1:k==='rotate'?1:k==='translate'||k==='scale'?2:0;
        if(!dims||!Array.isArray(keys)||keys.length>240||!keys.length||
          keys.some((row,i)=>!Array.isArray(row)||row.length!==dims+1||!finite(row[0],0,duration)||(i&&row[0]<=keys[i-1][0])||
            row.slice(1).some(n=>k==='morph'?!finite(n,-1,1):k==='gaze'?(!Number.isInteger(n)||n<0||n>3):k==='shape'?(!Number.isInteger(n)||n<0||n>=mouthShapes.length):!finite(n,k==='scale'?.02:-2000,k==='scale'?4:2000))))throw Error('Invalid animation keyframes.');
        // A keyed expression must have the exact editable artwork its painter uses.
        if(['shape','gaze','morph'].includes(k)){
          const part=r.parts.find(p=>p.name===bone&&p.bone===bone);
          if(!part)throw Error('Add the '+bone+' expression artwork layer.');
          for(const [,value] of keys){
            const variant=k==='shape'?mouthShapes[value]:k==='gaze'?['normal','left','right','down'][value]:value>0?'lift':'tension';
            if(value!==0&&!Object.prototype.hasOwnProperty.call(part.variants??{},variant))
              throw Error('Add '+variant+' artwork to '+bone+' before keying the expression.');
          }
        }
      }
    }
  }
  for(const [id,a] of entries){if(!name(id)||!finite(a.duration,.01,120)||typeof a.loop!=='boolean')throw Error('Invalid animation.');tracks(a.tracks,a.duration);validIK(r,a.ik,a.duration);}
  if(r.manual!==undefined)tracks(r.manual,600);
  validIK(r,r.ik,600);
  if(!Array.isArray(r.clips)||r.clips.length>128||r.clips.some(c=>!Object.prototype.hasOwnProperty.call(r.animations??{},c.name)||!finite(c.start,0,600)||!finite(c.duration,.01,600)||(c.blend!==undefined&&(!c.blend||!['replace','add'].includes(c.blend.mode)||!finite(c.blend.weight,0,1)||!finite(c.blend.in,0,600)||!finite(c.blend.out,0,600)))))throw Error('Invalid animation clips.');
  if(r.meta?.characterComposition!==undefined)validateHumanGraph(r.meta.characterComposition,true);
  if(r.meta?.glamRecipe!==undefined)validateGlamRecipe(r.meta.glamRecipe);
  if(r.meta?.photoIllustration?.components!==undefined)validateComponents(r.meta.photoIllustration.components);
  return r;
}

export function sampleTrack(keys,t,fallback){
  if(!keys?.length)return fallback.slice();
  if(t<=keys[0][0])return keys[0].slice(1);
  if(t>=keys[keys.length-1][0])return keys[keys.length-1].slice(1);
  for(let i=1;i<keys.length;i++)if(t<=keys[i][0]){
    const a=keys[i-1],b=keys[i],s=(t-a[0])/(b[0]-a[0]);
    return a.slice(1).map((v,j)=>v+(b[j+1]-v)*s);
  }
  return fallback.slice();
}
export function sampleShape(keys,t){
 if(!keys?.length)return 0;
 let prev=keys[0];for(const row of keys.slice(1)){if(t<(prev[0]+row[0])/2)return prev[1];prev=row;}return prev[1];
}
export const chibiArtSources=r=>(r?.parts??[]).flatMap(p=>[p.art,...(p.expressionBase?[p.expressionBase.art]:[]),...(p.motionSupport?[p.motionSupport.art]:[]),...(p.performance??[]).map(f=>f.art),...Object.values(p.variants??{}).map(v=>v.art)]);
export function multiply(m,n){return [m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];}
export function localMatrix(b,p){
  const [x,y]=b.pivot,[tx,ty]=p.translate,[sx,sy]=p.scale,angle=p.rotate*Math.PI/180;
  const a=Math.cos(angle)*sx,bb=Math.sin(angle)*sx,c=-Math.sin(angle)*sy,d=Math.cos(angle)*sy;
  return [a,bb,c,d,x+tx-a*x-c*y,y+ty-bb*x-d*y];
}
export function chibiPoses(r,t,{speech=0,speechShape=null,reaction=null,headAngle=0,rest=false}={}){
  const poses=new Map(r.bones.map(b=>[b.name,neutral()]));
  const ik=new Map();
  function add(tracks,at,w=1,mode='add'){
    if(w<=0)return;
    for(const [bone,tr] of Object.entries(tracks??{})){
      const p=poses.get(bone);if(!p)continue;
      if(tr.shape&&w>=.5)p.shape=sampleShape(tr.shape,at);
      if(tr.gaze&&w>=.5)p.gaze=sampleShape(tr.gaze,at);
      if(tr.morph){const v=sampleTrack(tr.morph,at,[0])[0];p.morph=Math.max(-1,Math.min(1,mode==='replace'?p.morph+(v-p.morph)*w:p.morph+v*w));}
      if(tr.rotate){const v=sampleTrack(tr.rotate,at,[0])[0];p.rotate+=mode==='replace'?angleDelta(p.rotate,v)*w:v*w;}
      if(tr.translate){const v=sampleTrack(tr.translate,at,[0,0]);p.translate=p.translate.map((n,i)=>mode==='replace'?n+(v[i]-n)*w:n+v[i]*w);}
      if(tr.scale){const v=sampleTrack(tr.scale,at,[1,1]);p.scale=p.scale.map((n,i)=>mode==='replace'?n+(v[i]-n)*w:n*(1+(v[i]-1)*w));}
    }
  }
  if(!rest){
    for(const clip of r.clips){
      const elapsed=t-clip.start;if(elapsed<0||elapsed>=clip.duration)continue;
      const a=r.animations[clip.name],at=a.loop?elapsed%a.duration:Math.min(elapsed,a.duration);
      const blend=clip.blend,sm=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
      const w=blend?blend.weight*sm(blend.in?elapsed/blend.in:1)*sm(blend.out?(clip.duration-elapsed)/blend.out:1):1;
      add(a.tracks,at,w,blend?.mode??'add');
      for(const [k,keys] of Object.entries(a.ik??{})){
        const v=sampleIK(keys,at);if(!v||v[2]*w<=0)continue;
        const old=ik.get(k),nw=v[2]*w;
        if(old){const f=nw/(old[2]+nw);ik.set(k,[old[0]+(v[0]-old[0])*f,old[1]+(v[1]-old[1])*f,Math.min(1,old[2]+nw),f>.5?v[3]:old[3]]);}else ik.set(k,[v[0],v[1],nw,v[3]]);
      }
    }
    add(r.manual,t);
    for(const [k,keys] of Object.entries(r.ik??{})){const v=sampleIK(keys,t);if(v)ik.set(k,v);}
    if(poses.has('head'))poses.get('head').rotate+=headAngle;
    const mouth=poses.get('mouth'),hasShapes=r.parts.some(p=>p.name==='mouth'&&p.variants);
    if(reaction&&hasShapes){
      for(const [side,sign] of [['l',-1],['r',1]]){
        const brow=poses.get('brow_'+side),eye=poses.get('eye_'+side);
        if(brow){brow.translate[1]-=reaction.brow*9;brow.rotate+=sign*reaction.inner*9;}
        if(eye){eye.scale[1]*=1-Math.min(.22,reaction.lookDown*.19);if(reaction.lookDown>.65&&!eye.gaze)eye.gaze=3;}
      }
      if(mouth&&!mouth.shape&&Math.abs(reaction.smile)>.27)mouth.shape=reaction.smile>0?1:2;
      const head=poses.get('head');if(head)head.morph=Math.max(-1,Math.min(1,head.morph+reaction.smile*.45));
    }
    if(mouth&&speech>0){
      if(hasShapes&&speechShape){mouth.shape=speechShape[3]>.42?4:speechShape[4]>.5?5:speech>.5?3:speechShape[2]>.38?5:6;
        mouth.scale[1]*=.85+speech*.32;mouth.scale[0]*=Math.max(.85,Math.min(1.13,speechShape[1]));}
      else mouth.scale[1]*=1+speech*1.8;
    }
  }
  if(!rest&&ik.size)solveIK(r,poses,ik,()=>matricesFor(r,poses));
  return poses;
}
function matricesFor(r,poses){
  const by=new Map(r.bones.map(b=>[b.name,b])),world=new Map();
  function resolve(n){if(world.has(n))return world.get(n);const b=by.get(n),m=localMatrix(b,poses.get(n));const w=b.parent?multiply(resolve(b.parent),m):m;world.set(n,w);return w;}
  for(const b of r.bones)resolve(b.name);
  return world;
}
export function chibiMatrices(r,t,options){return matricesFor(r,chibiPoses(r,t,options));}
export function drawChibi(c,r,images,w,h,t,options={}){
  const poses=chibiPoses(r,t,options),matrices=matricesFor(r,poses);
  // Face plates use their exact visible source pixels until a local facial
  // control actually moves. Rigid head/body movement alone never swaps in
  // inferred underpaint. This still composites the independent rig parts.
  const expressionActive=!options.rest&&['eye_l','eye_r','brow_l','brow_r','nose','mouth'].some(n=>{const p=poses.get(n);return p&&(p.shape!==0||p.gaze!==0||p.rotate!==0||p.translate.some(v=>v!==0)||p.scale.some(v=>v!==1));});
  const faceJoints=new Set(['eye_l','eye_r','brow_l','brow_r','nose','mouth']);
  const bodyActive=!options.rest&&[...poses].some(([n,p])=>!faceJoints.has(n)&&(p.rotate!==0||p.translate.some(v=>v!==0)||p.scale.some(v=>v!==1)));
  c.save();c.scale(w/r.canvas.w,h/r.canvas.h);
  for(const part of [...r.parts].sort((a,b)=>a.z-b.z)){
    const pose=poses.get(part.bone),isEye=part.name==='eye_l'||part.name==='eye_r';
    const lid=isEye&&part.variants?(pose.scale[1]<.23?'closed':pose.scale[1]<.69?'half':null):null;
    let shape=part.variants?.[isEye?(lid??['normal','left','right','down'][pose?.gaze??0]):mouthShapes[pose?.shape??0]]??(expressionActive?part.expressionBase??part:part);
    if(part.performance&&!options.rest){
      const clip=r.clips.find(c=>c.name==="facePerformance"&&t>=c.start&&t<=c.start+c.duration);
      if(clip){const at=(t-clip.start)*part.performance[part.performance.length-1].time/clip.duration;
        shape=part.performance.reduce((best,f)=>Math.abs(f.time-at)<Math.abs(best.time-at)?f:best);}
    }
    const art=images.get(shape.art);if(!art)continue;
    c.save();c.translate((options.parallax??0)*(part.depth-.5),0);c.transform(...(matrices.get(part.bone)??identity));
    if(lid&&shape!==part){const pivot=r.bones.find(b=>b.name===part.bone).pivot;c.translate(...pivot);c.scale(1,1/Math.max(.02,pose.scale[1]));c.translate(-pivot[0],-pivot[1]);}
    const support=bodyActive&&part.motionSupport, supportArt=support&&images.get(support.art);if(supportArt)c.drawImage(supportArt,support.x,support.y,support.w,support.h);
    c.drawImage(art,shape.x,shape.y,shape.w,shape.h);
    if(part.name==='head'&&Math.abs(pose.morph)>.005){const variant=part.variants?.[pose.morph>0?'lift':'tension'],next=variant&&images.get(variant.art);if(next){c.globalAlpha*=Math.abs(pose.morph);c.drawImage(next,variant.x,variant.y,variant.w,variant.h);}}
    c.restore();
  }
  if(options.guides){
    c.strokeStyle='#ffcc73';c.fillStyle='#8ff1ff';c.lineWidth=2;
    const points=new Map();
    for(const b of r.bones){const m=matrices.get(b.name),[x,y]=b.pivot;points.set(b.name,[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]]);}
    for(const b of r.bones){const [x,y]=points.get(b.name);if(b.parent){c.beginPath();c.moveTo(...points.get(b.parent));c.lineTo(x,y);c.stroke();}c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.fill();}
  }
  c.restore();
}
export function setChibiKey(r,bone,kind,t,values){
  validateChibiRig(r);
  if(!r.bones.some(b=>b.name===bone))throw Error('Select a bone before keying the pose.');
  if(!['rotate','translate','scale','morph','gaze','shape'].includes(kind))throw Error('Choose an editable pose channel.');
  const manual=JSON.parse(JSON.stringify(r.manual??{}));const tracks=manual[bone]??={};const keys=tracks[kind]??=[];
  const zero=kind==='rotate'||kind==='shape'||kind==='gaze'||kind==='morph'?[0]:kind==='translate'?[0,0]:[1,1];
  if(!keys.length&&t>0)keys.push([0,...zero]);
  const index=keys.findIndex(k=>Math.abs(k[0]-t)<.0001);
  if(index>=0)keys[index]=[t,...values];else keys.push([t,...values]);
  keys.sort((a,b)=>a[0]-b[0]);validateChibiRig({...r,manual});r.manual=manual;
}

// Import the supplied engine's portable rig directory, without executing it.
export async function importChibiDirectory(files,readData){
  const entries=[...files],manifests=entries.filter(f=>f.name==='rig.json'),manifest=manifests[0];
  if(manifests.length!==1||manifest.size>500_000)throw Error('Choose the exported rig folder containing rig.json and layers.');
  const dir=(manifest.webkitRelativePath||manifest.name).replace(/rig\.json$/,'');
  function find(path){return entries.find(f=>(f.webkitRelativePath||f.name)===dir+path);}
  const r=JSON.parse(await manifest.text());
  if(!Array.isArray(r.parts)||r.parts.length>32)throw Error('Invalid rig manifest.');
  let size=0;
  async function img(path,required=true){
    const file=find(path);if(!file){if(required)throw Error('Rig is missing '+path);return undefined;}
    size+=file.size;if(size>24_000_000)throw Error('Rig images exceed the import budget.');
    return readData(file);
  }
  if(Array.isArray(r.canvas)&&!r.format){
    const {importAuthoredLayers}=await import('./chibi-layered.mjs');
    return importAuthoredLayers(r,img);
  }
  for(const part of r.parts){
    if(typeof part.file!=='string'||!/^layers\/[A-Za-z0-9_-]+\.png$/.test(part.file))throw Error('Invalid layer path.');
    part.art=await img(part.file);delete part.file;
  }
  r.mode='image';r.clips=r.animations?.idle?[{name:'idle',start:0,duration:60}]:[];
  r.depthArt=await img('depth.png',false);r.sourceArt=await img('source_matted.png',false);
  return {rig:validateChibiRig(r),art:await img('composite.png')};
}

// Versioned, editable motion components. They retain actual bone keyframes.
export function motionFile(r,id){
 validateChibiRig(r);if(!Object.prototype.hasOwnProperty.call(r.animations??{},id))throw Error('Select an animation.');
 return {format:'lightek.motion',version:1,name:id,referenceHeight:r.canvas.h,animation:JSON.parse(JSON.stringify(r.animations[id]))};
}
export function captureMotion(r,id,start,duration,loop=false){
 validateChibiRig(r);
 if(typeof loop!=='boolean'||!name(id)||!finite(start,0,600)||!finite(duration,.01,120)||start+duration>600||!Object.keys(r.manual??{}).length)throw Error('Choose a valid motion name and a range of manual pose keys.');
 const tracks={};
 for(const [bone,source] of Object.entries(r.manual))for(const [kind,keys] of Object.entries(source)){
  const fallback=kind==='rotate'||kind==='shape'||kind==='gaze'||kind==='morph'?[0]:kind==='scale'?[1,1]:[0,0];
  const sample=t=>(kind==='shape'||kind==='gaze')?[sampleShape(keys,t)]:sampleTrack(keys,t,fallback);
  const values=[[0,...sample(start)],...keys.filter(k=>k[0]>start&&k[0]<start+duration).map(k=>[k[0]-start,...k.slice(1)]),[duration,...sample(start+duration)]];
  (tracks[bone]??={})[kind]=values;
 }
 const animation={duration,loop,tracks};
 if(!Object.keys(tracks).length)throw Error('Key an editable pose before capturing motion.');
 validateChibiRig({...r,animations:{...r.animations,[id]:animation}});
 return {format:'lightek.motion',version:1,name:id,referenceHeight:r.canvas.h,animation};
}
export function installMotion(r,doc){
 validateChibiRig(r);
 if(doc?.format!=='lightek.motion'||doc.version!==1||!name(doc.name)||['__proto__','constructor','prototype'].includes(doc.name)||!doc.animation)throw Error('Invalid motion component.');
 if(Object.prototype.hasOwnProperty.call(r.animations??{},doc.name))throw Error('This motion name already exists on the rig.');
 const next=JSON.parse(JSON.stringify(r)),anim=JSON.parse(JSON.stringify(doc.animation));
 if(doc.referenceHeight!==undefined){if(!finite(doc.referenceHeight,64,1700))throw Error('Invalid motion reference height.');
   const factor=r.canvas.h/doc.referenceHeight;
   for(const tr of Object.values(anim.tracks??{}))if(tr.translate)tr.translate=tr.translate.map(([t,x,y])=>[t,x*factor,y*factor]);
 }
 (next.animations??={})[doc.name]=anim;return validateChibiRig(next);
}

