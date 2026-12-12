import {planePoint,resolveWorkplane} from './mesh-workplanes.mjs';
import {contourRing,loftContours,sampleContour} from './mesh-contours.mjs';
import {resolveStructure} from './mesh-structure.mjs';
import {validateStructuralSurface} from './mesh-integrity.mjs';
import {emptyMesh,meshEdit,mirrorSurfaceChanges} from './mesh-topology.mjs';

export const noseFields=[
  ['width','Alar width',.32,.84,.01],['height','Nose height',.40,1.05,.01],
  ['bridge','Bridge depth',.09,.30,.01],['tip','Tip projection',.18,.58,.01],
  ['nostrilWidth','Nostril width / nose width',.12,.31,.01],['nostrilHeight','Nostril height / tip projection',.13,.37,.01],
  ['nostrilDepth','Nostril recess',.015,.09,.005],['offset','Asymmetric tip offset',-.15,.15,.005],
  ['rightScale','Asymmetric right nostril scale',.75,1.30,.05],
  ['samples','Samples per contour',16,48,8],['subdivisions','Subdivisions',1,2,1],
  ['smoothing','Smoothing',0,.55,.05]
];

const sections=[
  // Y, half-width, bridge share, tip share, back clearance.
  [-.515,.13,.1,.22,.15],[-.501,.28,.08,.39,.17],[-.47,.44,.08,.59,.18],
  [-.415,.50,.09,.82,.20],[-.345,.47,.07,.99,.21],[-.265,.37,.16,.94,.21],
  [-.17,.31,.45,.73,.20],[-.025,.25,.76,.49,.19],[.13,.22,1,.28,.18],
  [.29,.22,1,.13,.16],[.43,.25,.83,.045,.15],[.49,.20,.56,.02,.14]
];

export function newNose(){
  return {width:.53,height:.73,bridge:.18,tip:.34,nostrilWidth:.22,nostrilHeight:.25,
    nostrilDepth:.055,asymmetry:false,offset:0,rightScale:1,samples:24,subdivisions:1,smoothing:.20,local:false};
}

export function validateNose(spec){
  if(!spec||noseFields.some(([key,,lo,hi])=>!Number.isFinite(spec[key])||spec[key]<lo||spec[key]>hi)||
    spec.samples%8!==0||!Number.isInteger(spec.subdivisions)||typeof spec.asymmetry!=='boolean'||typeof spec.local!=='boolean')
    throw new Error('Enter nose dimensions and detail within the displayed limits.');
  if(spec.edits!==undefined&&(!spec.edits||typeof spec.edits!=='object'||Array.isArray(spec.edits)||Object.keys(spec.edits).length>sections.length||
    Object.entries(spec.edits).some(([index,knots])=>!/^\d+$/.test(index)||Number(index)>=sections.length||
      !Array.isArray(knots)||knots.length!==4||knots.some(k=>!k||['p','in','out'].some(part=>
        !Array.isArray(k[part])||k[part].length!==3||k[part].some(n=>!Number.isFinite(n)||Math.abs(n)>3))))))
    throw new Error('Invalid nose contour edits.');
  if(spec.detail!==undefined&&(!spec.detail||typeof spec.detail!=='object'||Array.isArray(spec.detail)||Object.keys(spec.detail).length>10||
    Object.entries(spec.detail).some(([key,delta])=>!/^(16|24|32|40|48):[12]:[01]$/.test(key)||
      !Array.isArray(delta)||delta.length>13000||delta.some(point=>point!==null&&
        (!Array.isArray(point)||point.length!==3||point.some(n=>!Number.isFinite(n)||Math.abs(n)>3))))))
    throw new Error('Invalid nose surface edits.');
  return spec;
}

const relative=value=>({mode:'relative',value});
export function noseFrames(nose){
  const components=sections.map(([y,x,bridge,tip,back],i)=>{
    const front=bridge*nose.bridge+tip*nose.tip;
    const rear=-back*nose.tip;
    return {id:'contour'+i,dimensions:{x:relative(2*x),y:0,z:front-rear},position:{
      x:nose.asymmetry?nose.offset*tip:0,y:{offset:relative(y)},z:(front+rear)*.5}};
  });
  const frames=resolveStructure({dimensions:[nose.width,nose.height,nose.tip]},components);
  return components.map(({id})=>frames.get(id));
}

const parts=['p','in','out'];
const template=contourRing([0,0,0],1,1).knots;
const mirror=[2,1,0,3];
const reverse={p:'p',in:'out',out:'in'};
function mirroredKnots(knots,previous){
  return knots.map((k,i)=>Object.fromEntries(parts.map(part=>{
    const a=k[part],j=mirror[i],other=reverse[part],b=knots[j][other];
    const distance=(p,q)=>Math.hypot(...p.map((value,axis)=>value-q[axis]));
    const changed=previous&&distance(a,previous[i][part])>distance(b,previous[j][other])+1e-8;
    const reflected=[-b[0],b[1],b[2]];
    if(changed)return [part,a];
    if(previous&&distance(b,previous[j][other])>distance(a,previous[i][part])+1e-8)return [part,reflected];
    return [part,a.map((value,axis)=>(value+reflected[axis])*.5)];
  })));
}
const scaleOf=({dimensions},nose)=>[dimensions[0]*.5,nose.height,dimensions[2]*.5];
function mapKnots(knots,map){
  return knots.map(k=>Object.fromEntries(parts.map(part=>[part,map(k[part])])));
}

export function noseWithContour(mesh,index,curve){
  const nose=mesh.nose,frame=noseFrames(nose)[index],size=scaleOf(frame,nose);
  const knots=mapKnots(curve.knots,p=>p.map((n,i)=>(n-frame.center[i])/size[i]));
  const previous=nose.edits?.[index]??template;
  const edited=nose.asymmetry?knots:mirroredKnots(knots,mirroredKnots(previous));
  return buildNose({...nose,edits:{...nose.edits,[index]:edited}},mesh);
}

const detailKey=nose=>[nose.samples,nose.subdivisions,Number(nose.local)].join(':');
const dimensions=nose=>[nose.width,nose.height,nose.tip];
const baseCache=new WeakMap();
function baseNose(nose){
  if(baseCache.has(nose))return baseCache.get(nose);
  validateNose(nose);
  const curves=noseFrames(nose).map((frame,index)=>{
    const edited=nose.edits?.[index]??template;
    const knots=nose.asymmetry?edited:mirroredKnots(edited);
    const size=scaleOf(frame,nose);
    return {closed:true,knots:mapKnots(knots,p=>p.map((n,i)=>frame.center[i]+size[i]*n))};
  });
  let mesh=loftContours({...emptyMesh(),curves},curves,nose.samples,true,{axis:'y'});
  for(let i=0;i<nose.subdivisions;i++)mesh=meshEdit(mesh,'subdivide-all');
  if(nose.smoothing)mesh=meshEdit(mesh,'smooth',mesh.points.map((_,i)=>i),[],'vertex',{strength:nose.smoothing});
  // Shape two closed recesses into the underside. The wells move and resize
  // with the alae and lobule while the bridge and back stay out of the brush.
  const recess=([x,y,z])=>{
    const side=x<0?-1:1;
    const scale=nose.asymmetry&&side>0?nose.rightScale:1;
    const center=side*nose.width*.24+(nose.asymmetry?nose.offset*.45:0);
    const u=(x-center)/(nose.width*nose.nostrilWidth*.5*scale);
    const v=(z-nose.tip*.53)/(nose.tip*nose.nostrilHeight*.78*scale);
    const underside=Math.min(1,Math.max(0,(-y/nose.height-.28)/.16));
    return Math.max(0,1-u*u-v*v)**1.5*underside;
  };
  if(nose.local){
    // Use the contour bands and angular sections directly so a change to a
    // dimensional parameter does not reorder the localized surface edits.
    const stride=4**nose.subdivisions,bands=4;
    const faces=mesh.faces.flatMap((_,i)=>{
      const quad=Math.floor(i/stride),segment=(quad%nose.samples+.5)/nose.samples;
      return quad<bands*nose.samples&&segment>.035&&segment<.465?[i]:[];
    });
    if(faces.length)mesh=meshEdit(mesh,'subdivide',faces,[0,0,0],'face');
  }
  const points=mesh.points.map(p=>{
    const [x,y,z]=p,u=Math.abs(x)/nose.width,v=y/nose.height,w=z/nose.tip;
    const bell=(n,center,radius)=>Math.exp(-(((n-center)/radius)**2));
    const front=Math.min(1,Math.max(0,(w-.10)/.48));
    const lobule=.14*bell(u,0,.19)*bell(v,-.325,.12);
    const ala=.17*bell(u,.37,.12)*bell(v,-.40,.08);
    const groove=.13*bell(u,.232,.055)*bell(v,-.32,.12);
    const hollow=recess(p)*nose.nostrilDepth;
    return [x,y+hollow,z+front*nose.tip*(lobule+ala-groove)-hollow*.23];
  });
  const surface=validateStructuralSurface({...mesh,points},mesh);
  baseCache.set(nose,surface);
  return surface;
}

export function buildNose(nose=newNose(),source={}){
  const base=baseNose(nose),delta=nose.detail?.[detailKey(nose)];
  let surface=base;
  if(delta){
    if(delta.length!==base.points.length)throw new Error('Nose surface edits do not match the current configuration.');
    const size=dimensions(nose);
    surface={...base,points:base.points.map((p,i)=>p.map((n,j)=>n+(delta[i]?.[j]??0)*size[j]))};
    validateStructuralSurface(surface,base);
  }
  return {...source,...surface,nose};
}

export function withNoseDetail(previous,edited){
  const nose=previous.nose,base=baseNose(nose),size=dimensions(nose);
  const surface=nose.asymmetry?edited:mirrorSurfaceChanges(base,edited,[0]);
  validateStructuralSurface(surface,base);
  const delta=surface.points.map((p,i)=>{
    const offset=p.map((n,j)=>(n-base.points[i][j])/size[j]);
    return offset.some(n=>Math.abs(n)>1e-10)?offset:null;
  });
  const next={...nose,detail:{...nose.detail,[detailKey(nose)]:delta}};
  validateNose(next);
  baseCache.set(next,base);
  return {...surface,nose:next};
}

export function fitNoseToTracing(mesh){
  function outline(axes,axis){
    const plane=mesh.workplanes?.planes.find(candidate=>candidate.axes===axes&&
      candidate.sheets?.[0]?.layers.some(layer=>layer.kind==='outline'&&layer.paths.some(path=>path.closed)));
    const path=plane?.sheets[0].layers.find(layer=>layer.kind==='outline').paths.find(curve=>curve.closed&&
      !['hole','detail'].includes(curve.feature));
    const frame=plane&&resolveWorkplane(plane,{});
    if(!frame||!path||Math.abs(frame.normal[axis])<.99)
      throw new Error('Add closed exterior contours to aligned local XY and YZ tracing sheets.');
    const points=Array.from({length:256},(_,i)=>{
      const [u,v]=sampleContour(path,i/256);
      return planePoint(frame,u,v);
    });
    return points;
  }
  const front=outline('XY',2),side=outline('YZ',0);
  const limits=(points,axis)=>[Math.min(...points.map(p=>p[axis])),Math.max(...points.map(p=>p[axis]))];
  const [left,right]=limits(front,0),[bottom,top]=limits(front,1);
  const [rear,forward]=limits(side,2),[sideBottom,sideTop]=limits(side,1);
  const bridgeBand=side.filter(p=>p[1]>sideBottom+.62*(sideTop-sideBottom)&&p[1]<sideBottom+.77*(sideTop-sideBottom));
  if(!bridgeBand.length)throw new Error('Trace the exterior bridge in the side sheet.');
  const bridgeFront=limits(bridgeBand,2)[1],depth=forward-rear;
  const draft={...mesh.nose,width:right-left,height:top-bottom,tip:depth*.84,bridge:bridgeFront-rear-depth*.16};
  return buildNose(draft,mesh);
}
