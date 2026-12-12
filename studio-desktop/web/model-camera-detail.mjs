import {eyeCameraViews,eyeWindow} from './stage-eye-state.mjs';
import {activateModelConfiguration,cameraDetailBands,resolveModelConfiguration} from './mesh-configurations.mjs';
import {rebuildConfiguredTracing} from './mesh-trace-automation-editor.mjs';
import {refreshTraceConstruction} from './mesh-trace-construction.mjs';
import {cameraStageProjection,dot,stageObjectBounds,subtract} from './stage3d-cinema.mjs';
import {stageObjectRotation,stageObjectPosition} from './stage3d-motion.mjs';
import {defaultCamera3D} from './stage3d-project.mjs';

const thresholds=[110,250,520];
const variants=new WeakMap();
let pending=Promise.resolve();

// Project the authored bounds with the same lens, stage placement and yaw as
// both renderers. The larger projected dimension uses the logical 720p gate.
export function projectStageObject(stage,object,view,projection){
  const [min,max]=stageObjectBounds(object);
  const {origin,forward,right,up,lens}=projection;
  const [x,y,z]=stageObjectPosition(stage,object,view.time);
  const angle=stageObjectRotation(object,view.time)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const cameraPoint=(a,b,d)=>{
    const u=a*object.width,v=d*object.depth;
    const ray=subtract([x+c*u+s*v,y+(b-min[1])*object.height,z-s*u+c*v],origin);
    return [dot(ray,right)*lens,dot(ray,up)*lens,dot(ray,forward)];
  };
  const corners=[];
  for(const a of [min[0],max[0]])for(const b of [min[1],max[1]])for(const d of [min[2],max[2]])corners.push(cameraPoint(a,b,d));
  const open=view.eye?.open??1;
  const aperture=Math.min(1,open*(1+.24*(1-open)));
  const planes=[
    ([,,d])=>d<.1,([,,d])=>d>80,
    ([h,,d])=>h< -d*16/9,([h,,d])=>h>d*16/9,
    ([,v,d])=>v< -d*aperture,([,v,d])=>v>d*aperture
  ];
  const center=min.map((n,i)=>(n+max[i])/2);
  const [u,v,d]=cameraPoint(...center);
  const distance=Math.hypot(u/lens,v/lens,d);
  if(object.id===projection.attachmentObject)return {visible:false,pixels:0,distance,depth:d,parent:true};
  if(planes.some(plane=>corners.every(plane)))return {visible:false,pixels:0,distance,depth:d};
  if(corners.some(([,,depth])=>depth<=.1))return {visible:true,pixels:Infinity,distance,depth:d};
  const horizontal=corners.map(([x,,depth])=>x*360/depth);
  const vertical=corners.map(([,y,depth])=>y*360/depth);
  const span=values=>Math.max(...values)-Math.min(...values);
  return {visible:true,pixels:Math.max(span(horizontal),span(vertical)),distance,depth:d,
    eccentricity:Math.hypot(u/(d*16/9),v/d)};
}

export function projectedModelPixels(stage,object,view,projection){
  return projectStageObject(stage,object,view,projection).pixels;
}

export function planModelCameraDetail(stage,object,view,projection){
  const settings=object.cameraDetail;
  if(!settings||!object.topology?.points.length||!(object.topology.head||object.topology.construction||object.topology.nose))return null;
  const pose=projection??cameraStageProjection(view.shot.camera3d??defaultCamera3D,view,stage);
  if(object.id===pose.attachmentObject)return null;
  if(settings.mode==='manual')return settings.manual?{name:settings.manual,key:'manual:'+settings.manual}:null;
  const framing=projectStageObject(stage,object,view,pose),{pixels}=framing;
  if(!pixels&&settings.pin==='none')return null;
  const base=thresholds.filter(limit=>pixels>=limit).length;
  const eye=view.eye,defocused=eye&&framing.depth>0&&Math.abs(Math.log2(framing.depth/eye.focus))>1;
  const peripheral=eye&&framing.eccentricity>.56;
  const band=Math.max(0,base-Number(!!defocused)-Number(!!peripheral));
  const level=cameraDetailBands[Math.max(settings.pin==='object'?2:0,band)];
  const name=settings[level];
  const region=settings.pin==='region'?settings.extreme:null;
  return {name,level,pixels,region,key:JSON.stringify([name,region])};
}

function detailParameters(mesh,plan,values){
  if(plan.key.startsWith('manual:'))return values;
  const link=mesh.construction,sheet=link?'sheet.'+link.plane+'.'+link.layer+'.':null;
  const selected=Object.fromEntries(Object.entries(values).filter(([key])=>
    /^(trace|head|nose)\.(samples|subdivisions|smoothing|local)$/.test(key)||key==='surface.interpolation'||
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
  const eyes=eyeCameraViews(stage,view);
  if(eyes)return [...new Set(eyes.filter(channel=>channel.eye.open>0).flatMap(channel=>cameraDetailRequests(stage,channel)))];
  const objects=stage.objects.filter(object=>object.cameraDetail);
  if(!objects.length)return [];
  const projection=cameraStageProjection(view.shot.camera3d??defaultCamera3D,view,stage);
  return objects.flatMap(object=>{
    const plan=planModelCameraDetail(stage,object,view,projection);
    if(!plan)return [];
    return cameraDetailRequest(object,plan)??[];
  });
}

export function cameraDetailRequest(object,plan){
  const entry=getVariant(object.topology,plan);
  return entry.topology?null:entry.ready;
}

export function prepareCameraDetail(stage,view){
  return Promise.all(cameraDetailRequests(stage,view));
}

export function modelAtCameraDetail(stage,object,view,projection){
  const plan=planModelCameraDetail(stage,object,view,projection);
  const topology=plan?variants.get(object.topology)?.get(plan.key)?.topology:null;
  return topology?{...object,topology}:object;
}


export function observeCameraStage(stage,view){
  const eyes=eyeCameraViews(stage,view);
  if(eyes){
    const window=eyeWindow(eyes);
    const observed=eyes.map(channel=>observeCameraStage(stage,channel));
    const observations=observed[0].observations.map((row,i)=>{
      const channels=observed.flatMap((report,j)=>eyes[j].eye.open>0&&report.observations[i].visible?
        [{...report.observations[i],side:eyes[j].eye.side}]:[]);
      if(!channels.length)return {...row,visible:false,eyes:[]};
      const labels=channels.map(channel=>channel.active);
      const active=labels.every(label=>label===labels[0])?labels[0]:channels.map(channel=>
        (channel.side==='left'?'L ':'R ')+channel.active).join(' / ');
      return {...channels[0],active,distance:Math.min(...channels.map(item=>item.distance)),
        pixels:Math.max(...channels.map(item=>item.pixels)),eyes:channels.map(item=>item.side)};
    });
    return {attachmentObject:observed[0].attachmentObject,horizontalFov:window.width,
      verticalFov:window.height,observations,eyeView:eyes.length===2?'binocular':eyes[0].eye.side};
  }
  const projection=cameraStageProjection(view.shot.camera3d??defaultCamera3D,view,stage);
  const observations=stage.objects.map(object=>{
    const framing=projectStageObject(stage,object,view,projection);
    const plan=framing.visible?planModelCameraDetail(stage,object,view,projection):null;
    const loaded=plan&&variants.get(object.topology)?.get(plan.key)?.topology;
    const active=loaded?plan.name:object.topology?.configurations?.active??'Authored';
    return {...framing,id:object.id,name:object.name,active,
      preparing:plan&&!loaded?plan.name:null,pinned:loaded&&plan.region!==plan.name?plan.region:null};
  });
  const toDegrees=ratio=>Math.atan(ratio/projection.lens)*360/Math.PI;
  return {attachmentObject:projection.attachmentObject,horizontalFov:toDegrees(16/9),verticalFov:toDegrees(1),observations};
}
