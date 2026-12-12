import {activateModelConfiguration,cameraDetailBands,resolveModelConfiguration} from './mesh-configurations.mjs';
import {rebuildConfiguredTracing} from './mesh-trace-automation-editor.mjs';
import {refreshTraceConstruction} from './mesh-trace-construction.mjs';
import {cameraStageProjection,dot,subtract} from './stage3d-cinema.mjs';
import {motionPosition} from './stage3d-motion.mjs';
import {objectElevation,defaultCamera3D} from './stage3d-project.mjs';

const thresholds=[110,250,520];
const variants=new WeakMap(),boundsCache=new WeakMap();
let pending=Promise.resolve();

function bounds(topology){
  if(boundsCache.has(topology))return boundsCache.get(topology);
  const limits=[[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]];
  for(const point of topology.points)for(let i=0;i<3;i++){
    limits[0][i]=Math.min(limits[0][i],point[i]);
    limits[1][i]=Math.max(limits[1][i],point[i]);
  }
  boundsCache.set(topology,limits);
  return limits;
}

export function projectedModelPixels(stage,object,view,projection){
  const [min,max]=bounds(object.topology);
  const {origin,forward,right,up,lens}=projection;
  const [x,y,z]=object.drop?[object.x,objectElevation(object,view.time),object.z]:motionPosition(stage,object,view.time);
  const angle=object.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  let left=Infinity,rightmost=-Infinity,bottom=Infinity,top=-Infinity;
  let near=Infinity,far=-Infinity;
  for(const a of [min[0],max[0]])for(const b of [min[1],max[1]])for(const d of [min[2],max[2]]){
    const u=a*object.width,v=d*object.depth;
    const point=subtract([x+c*u+s*v,y+(b-min[1])*object.height,z-s*u+c*v],origin);
    const depth=dot(point,forward);
    near=Math.min(near,depth);far=Math.max(far,depth);
    if(depth<=.1)continue;
    const screenX=dot(point,right)*lens*360/depth;
    const screenY=dot(point,up)*lens*360/depth;
    left=Math.min(left,screenX);rightmost=Math.max(rightmost,screenX);
    bottom=Math.min(bottom,screenY);top=Math.max(top,screenY);
  }
  if(far<=.1||left>640||rightmost< -640||bottom>360||top< -360)return 0;
  if(near<=.1)return Infinity;
  return Math.max(rightmost-left,top-bottom);
}

export function planModelCameraDetail(stage,object,view,projection){
  const settings=object.cameraDetail;
  if(!settings||!object.topology?.points.length||!(object.topology.head||object.topology.construction))return null;
  if(settings.mode==='manual')return settings.manual?{name:settings.manual,key:'manual:'+settings.manual}:null;
  const pixels=projectedModelPixels(stage,object,view,projection??cameraStageProjection(view.shot.camera3d??defaultCamera3D,view));
  const band=thresholds.filter(limit=>pixels>=limit).length;
  const level=cameraDetailBands[Math.max(settings.pin==='object'?2:0,band)];
  const name=settings[level];
  const region=settings.pin==='region'?settings.extreme:null;
  return {name,level,pixels,region,key:JSON.stringify([name,region])};
}

function detailParameters(mesh,plan,values){
  if(plan.key.startsWith('manual:'))return values;
  const link=mesh.construction,sheet=link?'sheet.'+link.plane+'.'+link.layer+'.':null;
  const selected=Object.fromEntries(Object.entries(values).filter(([key])=>
    /^(trace|head)\.(samples|subdivisions|smoothing)$/.test(key)||key==='surface.interpolation'||
    sheet&&key.startsWith(sheet)));
  if(plan.region&&sheet){
    const pinned=resolveModelConfiguration(mesh.configurations,plan.region);
    for(const key of ['focusX','focusY','focusSize']){
      if(pinned[sheet+key]!==undefined)selected[sheet+key]=pinned[sheet+key];
    }
  }
  return selected;
}

function getVariant(mesh,plan){
  let cache=variants.get(mesh);
  if(!cache){cache=new Map();variants.set(mesh,cache);}
  const exists=cache.get(plan.key);
  if(exists)return exists;
  const entry={topology:null};
  entry.ready=pending.then(async()=>{
    const draft=await activateModelConfiguration(mesh,plan.name,rebuildConfiguredTracing,
      values=>detailParameters(mesh,plan,values));
    const result=draft.points===mesh.points&&draft.construction===mesh.construction&&
      draft.workplanes===mesh.workplanes&&JSON.stringify(draft.traceSurface)===JSON.stringify(mesh.traceSurface)?
      mesh:refreshTraceConstruction(draft,mesh);
    entry.topology=result;
    // Keep at most four finished variants per source. Do not evict builds in flight.
    const finished=[...cache.entries()].filter(([,item])=>item.topology);
    for(const [key] of finished.slice(0,Math.max(0,finished.length-4)))cache.delete(key);
    return result;
  });
  pending=entry.ready.catch(()=>{});
  cache.set(plan.key,entry);
  return entry;
}

// Preview can paint authored geometry while a requested variant builds.
// Exports await the same request for the current frame before drawing.
export function cameraDetailRequests(stage,view){
  if(!stage||view?.gap||!view?.shot)return [];
  const objects=stage.objects.filter(object=>object.cameraDetail);
  if(!objects.length)return [];
  const projection=cameraStageProjection(view.shot.camera3d??defaultCamera3D,view);
  return objects.flatMap(object=>{
    const plan=planModelCameraDetail(stage,object,view,projection);
    if(!plan)return [];
    const entry=getVariant(object.topology,plan);
    return entry.topology?[]:[entry.ready];
  });
}

export function prepareCameraDetail(stage,view){
  return Promise.all(cameraDetailRequests(stage,view));
}

export function modelAtCameraDetail(stage,object,view,projection){
  const plan=planModelCameraDetail(stage,object,view,projection);
  const topology=plan?variants.get(object.topology)?.get(plan.key)?.topology:null;
  return topology?{...object,topology}:object;
}
