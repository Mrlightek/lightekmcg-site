import {modelAtCameraDetail} from './model-camera-detail.mjs';
import {traceSurfaceArtwork,traceSurfaceMapping,traceTriangleUVs} from './mesh-trace-surface.mjs';
import {meshSurface} from './mesh-topology.mjs';
import {stageSparks} from './stage3d-effects.mjs';
import {cameraStageProjection, dot, subtract} from './stage3d-cinema.mjs';
import {defaultCamera3D} from './stage3d-project.mjs';
import {blockingRotation,stageObjectPosition, stormFlash} from './stage3d-motion.mjs';
import {poseRig, textureImage} from './stage3d-assets.mjs';
import {interleaved, makeSignArtwork, primitives, rgb} from './stage3d-geometry.mjs';

const meshLimit=160_000;
const built=primitives();
const imported=new WeakMap(), images=new WeakMap(), signs=new Map();
let nextImage=0;

function prepareImage(image){
  if(!image)return null;
  if(!images.has(image)){
    const ratio=Math.min(1,1024/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*ratio));
    canvas.height=Math.max(1,Math.round(image.height*ratio));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    images.set(image,{key:'m'+(++nextImage),png:canvas.toDataURL('image/png').split(',')[1]});
  }
  return images.get(image);
}

function signImage(style){
  const key=JSON.stringify([style.lettering,style.typography]);
  if(signs.has(key))return signs.get(key);
  if(signs.size===24)signs.delete(signs.keys().next().value);
  const image=prepareImage(makeSignArtwork(style));
  signs.set(key,image);
  return image;
}

function parts(object,time){
  if(object.rig){
    const elapsed=Math.max(0,time-(object.clipStart??0))*(object.clipRate??1);
    return poseRig(object.rig,object.clip??-1,elapsed,object.pose,object.jointRolls,object.morphWeights,object.ik,object.jointYaws).map(part=>{
      const mat=part.material;
      return {data:interleaved(part.positions,false,part.uv,part.normals),bottom:object.rig.fit.bottom,style:mat?{
        ...object,...mat,shading:object.materialStyles?.[part.slot]??object.shading,
        baseMap:object.baseMap??mat.baseMap,surfaceMap:object.surfaceMap??mat.surfaceMap,normalMap:object.normalMap??mat.normalMap
      }:object};
    });
  }
  if(object.kind==='mesh'){
    const surface=meshSurface(object);
    if(!surface.length)return [];
    const mapping=traceSurfaceMapping(object.topology),key=mapping??surface;
    if(!imported.has(key)){
      let bottom=Infinity;
      for(let i=1;i<surface.length;i+=3)bottom=Math.min(bottom,surface[i]);
      imported.set(key,{data:interleaved(surface,false,mapping?traceTriangleUVs(object.topology,mapping):null),bottom});
    }
    const artwork=mapping?traceSurfaceArtwork(mapping):null;
    const style=artwork?{...object,base:[1,1,1],traceMap:artwork.canvas,traceNormal:artwork.normal,
      traceUnlit:mapping.style.light==='reference'}:object;
    return [{...imported.get(key),style}];
  }
  return [{data:built[object.kind==='sign'?'box':object.kind],bottom:-.5,style:object}];
}

function base64(bytes){
  const blocks=[];
  for(let i=0;i<bytes.length;i+=16384)blocks.push(String.fromCharCode.apply(null,bytes.subarray(i,i+16384)));
  return btoa(blocks.join(''));
}

export function nativeMeshFrame(stage,view,known=new Set()){
  const {shot,progress,time,effectiveWidth=36}=view;
  const camera=shot.camera3d??defaultCamera3D;
  const projection=cameraStageProjection(camera,view,stage);
  const {origin,forward,right,up,lens,zoom}=projection;
  let focus=(camera.focusNear??7)+((camera.focusFar??7)-(camera.focusNear??7))*progress;
  const target=stage.objects.find(object=>object.id===camera.focusObject);
  if(target){
    const position=stageObjectPosition(stage,target,time);
    position[1]+=target.height*.5;
    focus=Math.max(.2,dot(subtract(position,origin),forward));
  }
  const gobo=stage.gobo==='image'?prepareImage(textureImage(stage.goboImage)):null;
  const textures=new Map(), geometries=new Map(), draws=[];
  let count=0;
  const texture=entry=>{
    if(!entry)return '';
    if(!known.has(entry.key))textures.set(entry.key,entry.png);
    return entry.key;
  };
  function add(data,style,position,scale,rotation,options={}){
    if(!data?.length)return;
    if(!geometries.has(data)){
      geometries.set(data,count);
      count+=data.length/8;
    }
    const maps=[...['baseMap','surfaceMap','normalMap'].map(key=>{
        const artwork=key==='baseMap'?style.traceMap:key==='normalMap'?style.traceNormal:null;
        return texture(prepareImage(artwork??textureImage(style[key])));
      }),
      texture(options.lettering?signImage(style):null)];
    const tint=(style.base??rgb(style.color)).slice(0,3);
    draws.push({start:geometries.get(data),count:data.length/8,maps,
      values:[...position,rotation*Math.PI/180,...scale,options.ground??0,...tint,style.roughness,
        style.metallic,style.shading==='skin'?1:style.shading==='hair'?2:0,options.lettering?1:0,options.glow??0,style.traceUnlit?2:options.unlit??0,style.traceNormal?1:0,0,0]});
  }
  add(built.floor,{color:stage.floor,roughness:1,metallic:0},[0,-.013,0],[1,1,1],0,{ground:1});
  for(const object of stage.objects){
    if(object.id===projection.attachmentObject)continue;
    const position=stageObjectPosition(stage,object,time);
    const dimensions=[object.width,object.height,object.depth];
    for(const {data,bottom,style} of parts(modelAtCameraDetail(stage,object,view,projection),time)){
      const offset=[position[0],position[1]-bottom*object.height,position[2]];
      add(data,style,offset,dimensions,blockingRotation(object,time));
      if(object.kind==='sign'&&object.lettering)add(built.sign,style,offset,dimensions,blockingRotation(object,time),{lettering:true});
    }
    if(count>meshLimit||draws.length>512)return null;
  }
  stageSparks(stage,time,(style,point,size,glow)=>add(built.box,style,point,size,0,{glow}));
  const weather=stage.precipitation;
  if(weather?.amount>0&&['rain','snow'].includes(weather.kind)){
    const rain=weather.kind==='rain', drift=weather.wind*.045, particles=[];
    const wrap=(value,width)=>((value%width)+width)%width;
    for(let i=0;i<Math.round(weather.amount*10);i++){
      const x=((i*439+67)%1003)/1003*24-12,y=((i*593+91)%1009)/1009*9;
      const z=((i*577+539)%1013)/1013*24-12, seed=(i*127%233)/233;
      const v=wrap(y-time*(rain?7:.4)*(.65+seed*.7),9);
      const u=wrap(x+time*drift+(rain?0:Math.sin(time*.9+z)*.4)+12,24)-12;
      const point=(x,y)=>[u+right[0]*x+up[0]*y,v+right[1]*x+up[1]*y,z+right[2]*x+up[2]*y];
      const radius=rain?.009:.025+seed*.014;
      const a=point(-radius,-radius),b=point(radius,-radius);
      const c=rain?[u-drift*.025,v+.18+seed*.18,z]:point(0,radius*1.4);
      particles.push(...a,...b,...c);
    }
    add(interleaved(particles),{color:rain?'#738fad':'#cfdbee',roughness:1,metallic:0},
      [0,0,0],[1,1,1],0,{unlit:1});
  }
  if(count>meshLimit||draws.length>512)return null;
  const data=new Float32Array(count*8);
  for(const [vertices,start] of geometries)data.set(vertices,start*8);
  const fog=rgb(stage.atmosphere?.color??stage.sky);
  const goboKey=texture(gobo);
  const values=[...origin,lens,...forward,stage.light/100,...right,
    stormFlash(stage.storm,time),...up,(stage.atmosphere?.density??0)/190,...fog,
    {window:1,blinds:2,foliage:3,image:gobo?4:0}[stage.gobo]??0,stage.goboScale??4,
    (stage.goboRotation??0)*Math.PI/180,stage.shadows?1:0,0,
    camera.aperture??0,focus,shot.focal*zoom,effectiveWidth,
    camera.blades??0,shot.squeeze??1,(stage.bloom??0)/100,(stage.streak??0)/100,
    weather?.kind&&weather.kind!=='none'?(weather.accumulation??0)/100*Math.min(1,time*weather.amount/850):0,
    weather?.kind==='snow'?1:0,0,0];
  if(!values.every(Number.isFinite)||draws.some(draw=>!draw.values.every(Number.isFinite)))return null;
  if([...textures.values()].reduce((sum,png)=>sum+png.length,0)>16_000_000)return null;
  return {vertices:base64(new Uint8Array(data.buffer)),draws,values,gobo:goboKey,clear:rgb(stage.sky),
    textures:Object.fromEntries(textures)};
}
