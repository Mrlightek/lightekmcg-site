import {validateNose} from './mesh-nose.mjs';
import {validateThirdEyeSettings} from './stage-attention.mjs';
import {eyeModes,validateEyeState} from './stage-eye-state.mjs';
import {validateModelCameraDetail,validateModelConfigurations} from './mesh-configurations.mjs';
import {validateTraceSurface} from './mesh-trace-surface.mjs';
import {validateTraceConstruction} from './mesh-trace-construction.mjs';
import {validateWorkplanes} from './mesh-workplanes.mjs';
import {validateStructuralSurface} from './mesh-integrity.mjs';
import {validateHead} from './mesh-head.mjs';
import {meshSurface} from './mesh-topology.mjs';
import {validateRigEdits} from './rig-authoring.mjs';
import {textureURL,validateRig} from './stage3d-assets.mjs';
import {gripNames,lensKits} from './stage3d-cinema.mjs';
import {motionNames,powerNames} from './stage3d-motion.mjs';

export const shapes3D={box:'Box',sphere:'Sphere',cylinder:'Cylinder',sign:'Sign',mesh:'OBJ mesh',character:'GLB character'};
export const blankStage3D=()=>({objects:[],floor:'#444b55',sky:'#252936',light:75});
export const defaultCamera3D={azimuth:25,elevation:15,distance:7,targetX:0,targetY:1,targetZ:0};
export const objectLimit3D=24;
const triangleLimit=120_000;
const finite=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const color=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=100;
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);

function validCameraAttachment(value){
  const vector=(point,min,max)=>Array.isArray(point)&&point.length===3&&point.every(n=>finite(n,min,max));
  return value&&text(value.object)&&typeof value.enabled==='boolean'&&(value.eyeView===undefined||eyeModes.includes(value.eyeView))&&
    vector(value.position,-12,12)&&vector(value.rotation,-180,180);
}

export function validateCamera3D(camera) {
  return camera&&finite(camera.azimuth,-180,180)&&finite(camera.elevation,-15,85)
    &&finite(camera.distance,1,30)&&finite(camera.targetX,-12,12)
    &&finite(camera.targetY,0,12)&&finite(camera.targetZ,-12,12)
    &&(camera.zoomTo===undefined||finite(camera.zoomTo,8,800))
    &&(camera.grip===undefined||own(gripNames,camera.grip))
    &&['travelX','travelY','travelZ'].every(key=>camera[key]===undefined||finite(camera[key],-12,12))
    &&(camera.aperture===undefined||finite(camera.aperture,.7,32))
    &&['focusNear','focusFar'].every(key=>camera[key]===undefined||finite(camera[key],.2,55))
    &&(camera.boom===undefined||finite(camera.boom,-40,60))&&(camera.swing===undefined||finite(camera.swing,-100,100))
    &&(camera.sway===undefined||finite(camera.sway,0,.5))&&(camera.inertia===undefined||finite(camera.inertia,.3,3))
    &&(camera.roll===undefined||finite(camera.roll,-45,45))
    &&(camera.lensKit===undefined||own(lensKits,camera.lensKit))
    &&(camera.blades===undefined||Number.isInteger(camera.blades)&&(camera.blades===0||finite(camera.blades,3,16)))
    &&(camera.attachment===undefined||validCameraAttachment(camera.attachment))
    &&(camera.focusObject===undefined||camera.focusObject===''||text(camera.focusObject));
}

export function validateStage3D(stage,duration=60) {
  if(!stage||!Array.isArray(stage.objects)||stage.objects.length>objectLimit3D||
     !color(stage.floor)||!color(stage.sky)||!finite(stage.light,0,100)){
    throw new Error('The 3D stage has invalid settings.');
  }
  if((stage.backdrop!==undefined&&!['coast','plain'].includes(stage.backdrop))||
    (stage.floorGrid!==undefined&&typeof stage.floorGrid!=='boolean')||
    (stage.shadows!==undefined&&typeof stage.shadows!=='boolean')||
    (stage.gobo!==undefined&&!['none','window','blinds','foliage','image'].includes(stage.gobo))||
    (stage.goboImage!==undefined&&!textureURL(stage.goboImage))||
    (stage.goboScale!==undefined&&!finite(stage.goboScale,.2,12))||
    (stage.goboRotation!==undefined&&!finite(stage.goboRotation,-180,180))||
    ['bloom','streak'].some(key=>stage[key]!==undefined&&!finite(stage[key],0,100))||
    (stage.atmosphere!==undefined&&(!stage.atmosphere||!color(stage.atmosphere.color)||!finite(stage.atmosphere.density,0,100)))||
    (stage.precipitation!==undefined&&(!stage.precipitation||!['none','rain','snow'].includes(stage.precipitation.kind)||
      !finite(stage.precipitation.amount,0,100)||!finite(stage.precipitation.wind,-100,100)||
      (stage.precipitation.accumulation!==undefined&&!finite(stage.precipitation.accumulation,0,100))))||
    (stage.storm!==undefined&&(!stage.storm||!finite(stage.storm.start,0,duration)||
      !finite(stage.storm.interval,2,30)||!finite(stage.storm.strength,0,100)))||
    (stage.spacing!==undefined&&!finite(stage.spacing,.3,5))||
    (stage.axisSide!==undefined&&![1,-1].includes(stage.axisSide)))throw new Error('Invalid 3D lighting or continuity settings.');
  const ids=new Set();
  let triangles=0;
  for(const object of stage.objects){
    if(!object||!text(object.id)||ids.has(object.id)||!text(object.name)||!own(shapes3D,object.kind)
      ||!finite(object.x,-12,12)||!finite(object.y,-6,12)||!finite(object.z,-12,12)
      ||!finite(object.rotation,-180,180)||!finite(object.width,.05,12)||!finite(object.height,.05,12)
      ||!finite(object.depth,.05,12)||!color(object.color)||!finite(object.roughness,0,1)
      ||!finite(object.metallic,0,1)||(object.emission!==undefined&&!finite(object.emission,0,4)))throw new Error('A 3D object has invalid placement or material settings.');
    ids.add(object.id);
    if(object.drop!==undefined&&(!object.drop||!finite(object.drop.start,0,duration)||
      !finite(object.drop.gravity,.1,30)||object.y<0))throw new Error('A drop needs a valid cue, gravity and starting elevation.');
    if(['hairPreview','hairFinal'].some(k=>object[k]!==undefined&&!
      ['guide','detail','cinematic'].includes(object[k])))throw Error('Invalid hair render quality.');
    validateEyeState(object.eyeState,duration);
    validateThirdEyeSettings(object.thirdEye);
    validateModelCameraDetail(object);
    if(object.kind==='sign'&&!text(object.lettering))throw new Error('A sign needs lettering up to 100 characters.');
    if(['baseMap','surfaceMap','normalMap'].some(key=>object[key]!==undefined&&!textureURL(object[key]))||
      (object.shading!==undefined&&!['standard','skin','hair'].includes(object.shading))||
      (object.colliderShape!==undefined&&(!['bounds','mesh'].includes(object.colliderShape)||(object.colliderShape==='mesh'&&object.kind!=='mesh')))||
      ['performer','collider'].some(key=>object[key]!==undefined&&typeof object[key]!=='boolean'))
      throw new Error('Invalid object shading or stage role.');
    if(object.assetFormat!==undefined&&!(object.kind==='mesh'&&object.assetFormat==='OBJ')&&
       !(object.kind==='character'&&['OBJ','GLB','USDZ'].includes(object.assetFormat)))
      throw new Error('Invalid imported asset format.');
    if(object.typography!==undefined){
      const t=object.typography;
      if(!t||!color(t.ink)||!['serif','sans-serif','monospace'].includes(t.font)||
        !['left','center','right'].includes(t.align)||!finite(t.size,16,170)||!finite(t.weight,100,900)||
        !finite(t.leading,.65,2)||!finite(t.tracking,-5,28)||typeof t.italic!=='boolean')
        throw new Error('Invalid sign typography.');
    }
    if(object.motion!==undefined){
      const m=object.motion;
      if(!m||!own(motionNames,m.kind)||object.y<0||!finite(m.start,0,duration)||
        !finite(m.vx,-10,10)||!finite(m.vz,-10,10)||!finite(m.launch,0,12)||
        !finite(m.bounce,0,.9)||!finite(m.friction,0,1)||(m.mass!==undefined&&!finite(m.mass,.1,500))||typeof m.trail!=='boolean')
        throw new Error('Invalid 3D motion cue.');
    }
    if(object.blocking!==undefined&&(!Array.isArray(object.blocking)||object.blocking.length>128||
      object.blocking.some((k,i)=>!k||!finite(k.time,0,duration)||(i>0&&k.time<=object.blocking[i-1].time)||
        (k.rotation!==undefined&&!finite(k.rotation,-180,180))||
        !Array.isArray(k.location)||k.location.length!==3||!k.location.every((v,j)=>finite(v,j===1?0:-12,12)))))
      throw new Error('Invalid 3D blocking keys.');
    if(object.power!==undefined){
      const p=object.power;
      if(!p||!own(powerNames,p.kind)||!color(p.color)||!finite(p.start,0,duration)||!finite(p.duration,.1,15)||
        (p.radius!==undefined&&!finite(p.radius,.1,8))||(p.speed!==undefined&&!finite(p.speed,.1,12)))
        throw new Error('Invalid power effect.');
    }
    if(object.kind==='character'){
      triangles+=validateRig(object.rig);
      validateRigEdits(object);
      const r=object.rig;
      if(!r.fit||!Number.isInteger(object.clip??-1)||!finite(object.clip??-1,-1,r.clips.length-1)||
        (object.clipRate!==undefined&&!finite(object.clipRate,.1,3))||
        (object.clipStart!==undefined&&!finite(object.clipStart,0,duration))||
        (object.pose!==undefined&&(!object.pose||!Number.isInteger(object.pose.joint)||
          !finite(object.pose.joint,0,r.nodes.length-1)||!finite(object.pose.turn,-180,180)))||
        [object.jointRolls,object.jointYaws].some(values=>values!==undefined&&(!values||typeof values!=='object'||Array.isArray(values)||
          Object.entries(values).some(([key,v])=>!/^\d+$/.test(key)||!finite(Number(key),0,r.nodes.length-1)||!finite(v,-180,180))))||
        (object.materialStyles!==undefined&&(!object.materialStyles||typeof object.materialStyles!=='object'||Array.isArray(object.materialStyles)||
          Object.entries(object.materialStyles).some(([key,v])=>!/^\d+$/.test(key)||!r.materials[key]||!['skin','hair','standard','cotton'].includes(v)))))
        throw new Error('Invalid character performance cue.');
    }
    if(object.kind==='mesh'){
      if(object.topology!==undefined){
        validateWorkplanes(object.topology?.workplanes);
        validateModelConfigurations(object.topology.configurations);
        validateTraceConstruction(object.topology);
        validateTraceSurface(object.topology);
        if(object.topology?.head!==undefined){
          validateHead(object.topology.head);
          if(object.topology.head.structure)validateStructuralSurface(object.topology);
        }
        if(object.topology.nose!==undefined){
          validateNose(object.topology.nose);
          validateStructuralSurface(object.topology);
        }
        triangles+=meshSurface(object).length/9;
        continue;
      }
      const mesh=object.geometry;
      if(!Array.isArray(mesh)||mesh.length<9||mesh.length%9!==0||
        mesh.length>triangleLimit*9||mesh.some(value=>!finite(value,-1,1))){
        throw new Error('An imported object has invalid mesh geometry.');
      }
      triangles+=mesh.length/9;
    }
  }
  if(triangles>160_000)throw new Error('A 3D scene supports up to 160,000 mesh triangles.');
  for(const object of stage.objects){
    const constraint=object.motion?.constraint;
    if(constraint!==undefined&&(!constraint||!['tether','rod'].includes(constraint.kind)||
      !ids.has(constraint.anchor)||constraint.anchor===object.id||!finite(constraint.length,.05,30)))
      throw new Error('A motion constraint needs an anchor and a valid distance.');
  }
  for(const key of ['axisFirst','axisSecond'])if(stage[key]!==undefined&&stage[key]!==''&&!ids.has(stage[key]))
    throw new Error('A continuity target is missing.');
  return stage;
}

export function newObject3D(kind,id,name=shapes3D[kind]) {
  return {id,name,kind,x:0,y:0,z:0,rotation:0,width:1,height:1,depth:1,
    ...(kind==='sign'?{lettering:'LIGHTEK',width:2,height:.7,depth:.10,y:1.5}:{}),
    color:kind==='sphere'?'#bc7960':kind==='cylinder'?'#c1ad78':'#5c92a5',roughness:.48,metallic:0};
}

export {objectElevation} from './stage3d-motion.mjs';

export function parseOBJ(source) {
  const vertices=[], triangles=[];
  for(const raw of source.split(/\r?\n/)){
    const [kind,...values]=raw.split('#',1)[0].trim().split(/\s+/);
    if(kind==='v'){
      const point=values.slice(0,3).map(Number);
      if(point.length!==3||!point.every(n=>finite(n,-1_000_000,1_000_000)))throw new Error('The OBJ has an invalid vertex.');
      if(vertices.length>=40_000)throw new Error('The OBJ contains too many vertices for this stage.');
      vertices.push(point);
    }
    if(kind==='f'){
      if(values.length<3||values.length>64)throw new Error('The OBJ contains an unsupported face.');
      const face=values.map(value=>{
        const key=value.split('/')[0], n=Number(key);
        const index=n<0?vertices.length+n:n-1;
        if(!/^-?\d+$/.test(key)||!Number.isSafeInteger(n)||!vertices[index])throw new Error('The OBJ contains an invalid face index.');
        return vertices[index];
      });
      for(let i=1;i<face.length-1;i++){
        if(triangles.length>=triangleLimit)throw new Error('Import an OBJ under 120,000 triangles.');
        triangles.push([face[0],face[i],face[i+1]]);
      }
    }
  }
  if(!triangles.length)throw new Error('The OBJ has no faces.');
  const minimum=[Infinity,Infinity,Infinity], maximum=[-Infinity,-Infinity,-Infinity];
  for(const triangle of triangles){
    for(const vertex of triangle)vertex.forEach((n,i)=>{
      minimum[i]=Math.min(n,minimum[i]);maximum[i]=Math.max(n,maximum[i]);
    });
  }
  const extent=maximum.map((n,i)=>n-minimum[i]), size=Math.max(...extent);
  if(size<1e-8)throw new Error('The OBJ has no measurable dimensions.');
  const center=extent.map((n,i)=>minimum[i]+n*.5);
  return triangles.flatMap(triangle=>triangle.flatMap(vertex=>vertex.map((n,i)=>
    Math.round((n-center[i])/size*1e6)/1e6)));
}
