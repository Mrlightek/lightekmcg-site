import {attentionEpoch,newThirdEyeSettings,setStageAttention,stageAttention} from './stage-attention.mjs';
import {eyeAngle,eyeCameraViews,hasEyeRig} from './stage-eye-state.mjs';
import {cameraStageProjection,defaultCameraAttachment,dot,radians,stageObjectBounds,subtract,unit,visibilityBlocker} from './stage3d-cinema.mjs';
import {blockingRotation,stageObjectPosition} from './stage3d-motion.mjs';
import {cameraDetailRequest,modelAtCameraDetail,planModelCameraDetail,projectStageObject} from './model-camera-detail.mjs';
import {preparedStageArtwork,preparedStageMesh} from './stage-mesh-preparation.mjs';
import {textureImage} from './stage3d-assets.mjs';

const lookAhead=.5;
const headSamples=Array.from({length:10},(_,index)=>.12+index/24);
const projectionFor=(view,stage)=>cameraStageProjection(view.shot.camera3d,view,stage);
const dataView=(attachment,time,authored=false)=>({time,authored,scale:1,progress:0,shot:{focal:35,camera3d:{attachment}}});
const limit=(n,min,max)=>Math.max(min,Math.min(max,n));
const settings=object=>object.thirdEye??defaultSettings;
const defaultSettings=newThirdEyeSettings();

export function thirdEyeAttachment(scene,view,selected){
  const objects=scene.stage3d?.objects??[];
  const active=view.shot?.camera3d?.attachment;
  const attached=active?.enabled&&objects.find(object=>object.id===active.object&&hasEyeRig(object));
  if(attached)return attached.thirdEye?observerMount(scene,attached):active;
  const parent=hasEyeRig(selected)&&objects.includes(selected)?selected:objects.find(hasEyeRig);
  return parent?observerMount(scene,parent):null;
}

function observerMount(scene,parent){
  return scene.shots.find(shot=>shot.camera3d?.attachment?.object===parent.id&&
    shot.camera3d.attachment.enabled)?.camera3d.attachment??defaultCameraAttachment(parent);
}

function centerAt(stage,object,time){
  const [min,max]=stageObjectBounds(object),[x,y,z]=stageObjectPosition(stage,object,time);
  const yaw=radians(blockingRotation(object,time)),c=Math.cos(yaw),s=Math.sin(yaw);
  const u=(min[0]+max[0])/2*object.width,v=(min[2]+max[2])/2*object.depth;
  return [x+c*u+s*v,y+(max[1]-min[1])/2*object.height,z-s*u+c*v];
}

const scanCache=new WeakMap();
function scanProbe(stage,mount,time,lens){
  const [pitch,yaw,roll]=mount.rotation;
  return projectionFor(dataView({...mount,enabled:true,
    rotation:[pitch+lens.pitch,yaw+lens.yaw,roll]},time,true),stage);
}

function lensRegion(probe,center,lens,type){
  const delta=subtract(center,probe.origin),distance=Math.hypot(...delta);
  if(distance>lens.distance||(type==='distant'&&distance<lens.distance*.35))return false;
  return !distance||lens.coverage===360||dot(unit(delta),probe.forward)>=Math.cos(radians(lens.coverage/2));
}

function scanAt(stage,parent,mount,time,duration,type,lens){
  const tick=Math.floor(time*lens.frequency+1e-8),at=tick/lens.frequency;
  const epoch=attentionEpoch();
  let entry=scanCache.get(stage);
  if(entry?.epoch!==epoch){entry={epoch,lenses:new Map()};scanCache.set(stage,entry);}
  const key=JSON.stringify([parent.id,mount.position,mount.rotation,type,lens,duration]);
  if(!entry.lenses.has(key)){
    if(entry.lenses.size>=96)entry.lenses.delete(entry.lenses.keys().next().value);
    entry.lenses.set(key,new Map());
  }
  const frames=entry.lenses.get(key);
  if(frames.has(tick))return frames.get(tick);
  const probe=scanProbe(stage,mount,at,lens),past=Math.max(0,at-1/24);
  const end=Math.min(duration,at+lookAhead);
  const future=type==='predictive'?scanProbe(stage,mount,end,lens):null;
  const threshold=.05+(1-lens.sensitivity)*1.5;
  const hits=[];
  for(const object of stage.objects){
    if(object===parent)continue;
    const position=centerAt(stage,object,at),later=future?centerAt(stage,object,end):null;
    const inside=lensRegion(probe,position,lens,type),ahead=future&&lensRegion(future,later,lens,type);
    if(!inside&&!ahead)continue;
    const speed=at>past?Math.hypot(...subtract(position,centerAt(stage,object,past)))/(at-past):0;
    const predicted=!!ahead&&!inside,changed=speed>=threshold||predicted;
    if(type==='motion'&&!changed)continue;
    const sample=predicted?later:position,origin=predicted?future.origin:probe.origin;
    const blocker=visibilityBlocker(stage,origin,sample,[parent,object],predicted?end:at);
    hits.push({id:object.id,name:object.name,position:sample,distance:Math.hypot(...subtract(sample,origin)),
      speed,predicted,changed,blocker:blocker?.id??null});
  }
  hits.sort((a,b)=>a.distance-b.distance);
  const result={type,at,priority:lens.priority,frequency:lens.frequency,hits};
  if(frames.size>=20)frames.delete(frames.keys().next().value);
  frames.set(tick,result);
  return result;
}

export function scanThirdEye(stage,parent,mount,time,duration,responding=false){
  return Object.entries(settings(parent).lenses).flatMap(([type,lens])=>
    lens.enabled&&(!responding||lens.priority>0)?[scanAt(stage,parent,mount,time,duration,type,lens)]:[]);
}

function responseTarget(scans){
  let choice=null;
  for(const scan of scans){
    if(!scan.priority)continue;
    for(const hit of scan.hits){
      if(hit.blocker||!hit.changed)continue;
      const score=scan.priority*100+Math.min(40,hit.speed*3)+10/(1+hit.distance)-(hit.predicted?1:0);
      if(!choice||score>choice.score)choice={...hit,source:scan.type,score};
    }
  }
  return choice;
}

function targetAngles(probe,point){
  const delta=subtract(point,probe.origin);
  const x=-dot(delta,probe.right),y=dot(delta,probe.up),z=dot(delta,probe.forward);
  return [eyeAngle(Math.atan2(y,Math.hypot(x,z))),eyeAngle(Math.atan2(x,z))];
}

// Evaluate the same sampled detections when playing, scrubbing or exporting.
export function prepareStageAttention(scene,time){
  const stage=scene.use3D===false?null:scene.stage3d;
  if(!stage)return;
  for(const parent of stage.objects){
    if(!parent.thirdEye?.respond||!hasEyeRig(parent)||stageAttention(parent,time))continue;
    const mount=observerMount(scene,parent),probe=scanProbe(stage,mount,time,{yaw:0,pitch:0});
    const decisions=new Map();
    const decision=lag=>{
      const at=Math.max(0,time-lag);
      if(!decisions.has(at)){
        const target=responseTarget(scanThirdEye(stage,parent,mount,at,scene.duration,true));
        const object=target&&stage.objects.find(object=>object.id===target.id);
        const position=object&&!target.predicted?centerAt(stage,object,time):target?.position;
        decisions.set(at,{target,position,angles:position?targetAngles(probe,position):null});
      }
      return decisions.get(at);
    };
    const selected=decision(0);
    const headYaw=headSamples.reduce((sum,lag)=>
      sum+limit((decision(lag).angles?.[1]??0)*.78,-70,70),0)/headSamples.length;
    const original=parent.eyeState?.gaze??[0,0];
    const gaze=[0,.06,.12].reduce((sum,lag)=>{
      const angles=decision(lag).angles;
      return [sum[0]+(angles?.[0]??original[0]),
        sum[1]+(angles?angles[1]-headYaw:original[1])];
    },[0,0]).map(value=>limit(value/3,-65,65));
    const distance=selected.position?limit(Math.hypot(...subtract(selected.position,probe.origin)),.2,80):
      (parent.eyeState?.convergence??5);
    setStageAttention(parent,time,{target:selected.target?.id??null,source:selected.target?.source??null,
      phase:selected.target?(Math.abs(headYaw)<2?'eyes redirecting':'tracking'):'scanning',gaze,headYaw,distance});
  }
}

function fieldsOfView(stage,mount,time){
  return eyeCameraViews(stage,dataView({...mount,enabled:true,eyeView:'binocular'},time)).map(view=>{
    const optical={...view,eye:{...view.eye,open:1}};
    return {view:optical,pose:projectionFor(optical,stage)};
  });
}

function inView(stage,object,channels){
  return channels.filter(({view,pose})=>projectStageObject(stage,object,view,pose).visible);
}

function visibleFromProbe(stage,object,parent,probe,center,channels,time){
  if(!channels.length)return {visibility:'outside',blocker:null};
  const obstacle=visibilityBlocker(stage,probe.origin,center,[object,parent],time);
  return obstacle?{visibility:'occluded',blocker:obstacle.id}:{visibility:'clear',blocker:null};
}

function assetCounts(object){
  const mesh=preparedStageMesh(object),atlas=preparedStageArtwork(mesh);
  const materials=[object,...(object.rig?.materials??[])];
  const mapKeys=['baseMap','surfaceMap','normalMap'];
  const textures=new Set(materials.flatMap(material=>mapKeys.map(key=>textureImage(material[key])).filter(Boolean))).size;
  return {vertices:mesh?mesh.data.length/8:0,textures:textures+Number(!!atlas)+Number(!!atlas?.normal)};
}

// One service per scene observer. Its JSON snapshot is independent of the viewport
// and can be consumed by the hierarchy or other local Studio features.
export function createThirdEye(){
  const history=new Map(),assets=new WeakMap();
  let recordedAt=-Infinity,latest=null;

  function sample(stage,mount,time,duration){
    const parent=stage.objects.find(object=>object.id===mount.object);
    if(!hasEyeRig(parent))return null;
    if(time<recordedAt||latest?.object!==parent.id)history.clear();
    recordedAt=time;
    const end=Math.min(duration,time+lookAhead),earlier=Math.max(0,time-1/24);
    const probe=projectionFor(dataView({...mount,enabled:true},time),stage);
    const now=fieldsOfView(stage,mount,time),next=fieldsOfView(stage,mount,end);
    const scans=scanThirdEye(stage,parent,mount,time,duration);
    const scanRanks=new Map();
    for(const scan of scans)for(const hit of scan.hits){
      if(!hit.blocker)scanRanks.set(hit.id,Math.max(scanRanks.get(hit.id)??0,scan.priority));
    }
    const jobs=[];
    const rows=stage.objects.filter(object=>object!==parent).map(object=>{
      const center=centerAt(stage,object,time),delta=subtract(center,probe.origin);
      const relative=[-dot(delta,probe.right),dot(delta,probe.up),dot(delta,probe.forward)];
      const velocity=subtract(center,centerAt(stage,object,earlier)).map(value=>time>earlier?value/(time-earlier):0);
      const current=inView(stage,object,now),future=inView(stage,object,next);
      const {visibility,blocker}=visibleFromProbe(stage,object,parent,probe,center,current,time);
      const predicted=!!future.length,distance=Math.hypot(...delta),speed=Math.hypot(...velocity);
      if(visibility==='clear')history.set(object.id,{time,position:center,distance});
      const planned=new Map();
      for(const {view,pose} of [...future,...current]){
        const plan=planModelCameraDetail(stage,object,view,pose);
        const key=plan?.key??'authored';
        if(!planned.has(key))planned.set(key,{plan,view,pose});
      }
      if(!planned.size&&parent.thirdEye&&scanRanks.has(object.id)){
        const {view,pose}=next[0];
        planned.set('authored',{plan:null,view,pose});
      }
      const preparation=Array.from(planned,([key,{plan,view,pose}])=>{
        let cached=assets.get(object);
        if(!cached){cached=new Map();assets.set(object,cached);}
        const ready=cached.get(key);
        if(ready&&ready.source===object.topology&&(ready.status==='preparing'||ready.status==='unavailable'||
          !plan||modelAtCameraDetail(stage,object,view,pose)!==object))return ready.info;
        const info={configuration:plan?.name??'Authored',status:'queued',vertices:0,textures:0};
        jobs.push({object,plan,view,pose,key,cached,info});
        return info;
      });
      return {id:object.id,name:object.name,relative,distance,velocity,
        direction:speed>1e-6?velocity.map(value=>value/speed):[0,0,0],
        visibility,blocker,prediction:current.length?(predicted?'stays in view':'leaving view'):(predicted?'entering view':'outside view'),
        lastObserved:history.get(object.id)??null,preparation};
    });
    jobs.sort((a,b)=>(scanRanks.get(b.object.id)??0)-(scanRanks.get(a.object.id)??0));
    const snapshot={object:parent.id,time,lookAhead:end-time,origin:probe.origin,objects:rows,scans,
      behavior:stageAttention(parent,time)};
    latest=snapshot;
    return {snapshot,jobs};
  }

  async function prepare(stage,job){
    const {object,plan,view,pose,key,cached,info}=job;
    if(cached.get(key)?.info===info)return;
    const source=object.topology;
    info.status='preparing';
    cached.set(key,{source,status:'preparing',info});
    try{
      if(plan)await cameraDetailRequest(object,plan);
      // Let the current Stage update paint before baking the CPU-side buffers and atlases.
      await new Promise(resolve=>setTimeout(resolve,0));
      if(object.topology!==source||cached.get(key)?.info!==info){info.status='superseded';return;}
      const model=modelAtCameraDetail(stage,object,view,pose);
      const counts=assetCounts(model);
      Object.assign(info,counts,{status:'ready'});
      cached.set(key,{source,status:'ready',info});
      if(cached.size>4){
        const old=[...cached.keys()].find(item=>item!==key&&cached.get(item).status==='ready');
        if(old!==undefined)cached.delete(old);
      }
    }catch{
      info.status='unavailable';
      cached.set(key,{source,status:'unavailable',info});
    }
  }

  return {sample,prepare,snapshot:()=>latest?JSON.parse(JSON.stringify(latest)):null};
}
