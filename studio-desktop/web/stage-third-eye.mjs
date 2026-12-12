import {eyeCameraViews,hasEyeRig} from './stage-eye-state.mjs';
import {cameraStageProjection,defaultCameraAttachment,dot,radians,stageObjectBounds,subtract,visibilityBlocker} from './stage3d-cinema.mjs';
import {blockingRotation,stageObjectPosition} from './stage3d-motion.mjs';
import {cameraDetailRequest,modelAtCameraDetail,planModelCameraDetail,projectStageObject} from './model-camera-detail.mjs';
import {preparedStageArtwork,preparedStageMesh} from './stage-mesh-preparation.mjs';
import {textureImage} from './stage3d-assets.mjs';

const lookAhead=.5;
const projectionFor=(view,stage)=>cameraStageProjection(view.shot.camera3d,view,stage);
const dataView=(attachment,time)=>({time,scale:1,progress:0,shot:{focal:35,camera3d:{attachment}}});

export function thirdEyeAttachment(scene,view,selected){
  const objects=scene.stage3d?.objects??[];
  const active=view.shot?.camera3d?.attachment;
  const cameraFor=object=>scene.shots.find(shot=>shot.camera3d?.attachment?.object===object.id&&
    shot.camera3d.attachment.enabled)?.camera3d.attachment;
  if(active?.enabled&&hasEyeRig(objects.find(object=>object.id===active.object)))return active;
  const parent=hasEyeRig(selected)&&objects.includes(selected)?selected:objects.find(hasEyeRig);
  return parent?(cameraFor(parent)??defaultCameraAttachment(parent)):null;
}

function centerAt(stage,object,time){
  const [min,max]=stageObjectBounds(object),[x,y,z]=stageObjectPosition(stage,object,time);
  const yaw=radians(blockingRotation(object,time)),c=Math.cos(yaw),s=Math.sin(yaw);
  const u=(min[0]+max[0])/2*object.width,v=(min[2]+max[2])/2*object.depth;
  return [x+c*u+s*v,y+(max[1]-min[1])/2*object.height,z-s*u+c*v];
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
    const snapshot={object:parent.id,time,lookAhead:end-time,origin:probe.origin,objects:rows};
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
