import {planePoint,resolveWorkplane} from './mesh-workplanes.mjs';
import {contourRing,loftContours,sampleContour} from './mesh-contours.mjs';
import {resolveStructure} from './mesh-structure.mjs';
import {validateStructuralSurface} from './mesh-integrity.mjs';
import {add,dot,sub,edgeKey,emptyMesh,meshEdit,mirrorSurfaceChanges,scale} from './mesh-topology.mjs';

export const noseFormGroups=[
  {id:'Tip',label:'Central tip',yaw:0},
  {id:'Left',label:'Left wing',yaw:-36},
  {id:'Right',label:'Right wing',yaw:36}
].map(form=>({...form,fields:[
  ['form'+form.id+'Width','Width scale',.7,1.4,.01,1],
  ['form'+form.id+'Height','Height scale',.7,1.4,.01,1],
  ['form'+form.id+'Yaw','Outward rotation (°)',form.yaw===0?-20:form.yaw<0?-65:10,form.yaw===0?20:form.yaw<0?-10:65,1,form.yaw],
  ['form'+form.id+'Projection','Projection / nose depth',0,.15,.005,0]
]}));
const noseFormFields=noseFormGroups.flatMap(form=>form.fields);
export const noseFields=[
  ['width','Alar width',.32,.84,.01],['height','Nose height',.40,1.05,.01],
  ['bridge','Bridge depth',.09,.30,.01],['tip','Tip projection',.18,.58,.01],
  ['nostrilWidth','Nostril width / nose width',.12,.31,.01],['nostrilHeight','Nostril height / tip projection',.13,.37,.01],
  ['nostrilDepth','Nostril internal depth',.015,.09,.005],['nostrilAngle','Nostril opening angle (°)',28,58,1],['nostrilSweep','Nostril rim sweep',-.4,.4,.02],['offset','Asymmetric tip offset',-.15,.15,.005],
  ['tipBreadth','Tip breadth',.75,1.55,.01],['tipFullness','Tip fullness',.5,1.8,.05],
  ['alarFullness','Shared wing fullness',.65,1.65,.05],['alarLift','Wing lift / nose height',0,.10,.005],
  ['columellaDrop','Columella drop',.5,1.6,.05],
  ['rightScale','Right nostril scale',.75,1.30,.05],
  ['leftWidth','Left opening width / nose width',.12,.31,.01],['rightWidth','Right opening width / nose width',.12,.31,.01],
  ['leftHeight','Left opening height / tip projection',.13,.37,.01],['rightHeight','Right opening height / tip projection',.13,.37,.01],
  ['leftAngle','Left opening angle (°)',28,58,1],['rightAngle','Right opening angle (°)',28,58,1],
  ['leftDepth','Left internal depth',.015,.09,.005],['rightDepth','Right internal depth',.015,.09,.005],
  ['leftAla','Left alar fullness',.75,1.28,.01],['rightAla','Right alar fullness',.75,1.28,.01],
  ['samples','Samples per contour',16,48,8],['subdivisions','Subdivisions',1,2,1],
  ['smoothing','Smoothing',0,.55,.05],...noseFormFields
];

const sections=[
  // Y, half-width, bridge share, tip share, back clearance.
  [-.515,.13,.1,.23,.15],[-.501,.28,.08,.42,.17],[-.47,.44,.08,.64,.18],
  [-.415,.50,.09,.86,.20],[-.345,.47,.07,1.06,.21],[-.265,.37,.16,.97,.21],
  [-.17,.31,.52,.57,.20],[-.025,.25,.81,.31,.19],[.13,.22,1,.14,.18],
  [.29,.22,1,.065,.16],[.43,.25,.83,.045,.15],[.49,.20,.56,.02,.14]
];

export function newNose(){
  return {width:.53,height:.73,bridge:.18,tip:.34,nostrilWidth:.22,nostrilHeight:.25,
    nostrilDepth:.055,nostrilAngle:44,nostrilSweep:0,tipBreadth:1,tipFullness:1,alarFullness:1,alarLift:0,columellaDrop:1,asymmetry:false,offset:0,rightScale:1,
    leftWidth:.22,rightWidth:.22,leftHeight:.25,rightHeight:.25,leftAngle:44,rightAngle:44,
    leftDepth:.055,rightDepth:.055,leftAla:1,rightAla:1,samples:24,subdivisions:1,smoothing:.20,local:false,
    ...Object.fromEntries(noseFormFields.map(([key,,,,,value])=>[key,value]))};
}

const rimSamples=48;
const sides=['left','right'];
const inletFields=['Width','Height','Angle','Depth'];
export function upgradedNose(spec){
  if(noseFields.every(([key])=>spec?.[key]!==undefined))return spec;
  const next={...newNose(),...spec};
  for(const side of sides)for(const field of inletFields){
    next[side+field]=spec?.[side+field]??next['nostril'+field];
  }
  return next;
}

export function changeNoseParameter(spec,key,value){
  const next={...spec,[key]:value};
  if(!spec.asymmetry&&inletFields.some(field=>key==='nostril'+field)){
    const field=key.slice('nostril'.length);
    for(const side of sides)next[side+field]=value;
  }
  return next;
}

export function validateNose(input){
  const spec=upgradedNose(input);
  if(!input||!['width','height','bridge','tip','nostrilWidth','nostrilHeight','nostrilDepth','samples','subdivisions','smoothing'].every(key=>Number.isFinite(input[key]))||noseFields.some(([key,,lo,hi])=>!Number.isFinite(spec[key])||spec[key]<lo||spec[key]>hi)||
    spec.samples%8!==0||!Number.isInteger(spec.subdivisions)||typeof spec.asymmetry!=='boolean'||typeof spec.local!=='boolean')
    throw new Error('Enter nose dimensions and detail within the displayed limits.');
  if(spec.profile!==undefined&&(!spec.profile||!Number.isFinite(spec.profile.tipLevel)||
    spec.profile.tipLevel<-.382||spec.profile.tipLevel>-.315||!Number.isFinite(spec.profile.columellaShare)||
    spec.profile.columellaShare<.30||spec.profile.columellaShare>.65||
    !validProfileBands(spec.profile.dorsum,-.28,.28)||!validProfileBands(spec.profile.front,.70,1.22)||
    (spec.profile.basalCenter!==undefined&&(!Number.isFinite(spec.profile.basalCenter)||
      spec.profile.basalCenter<.16||spec.profile.basalCenter>.34))))
    throw new Error('Invalid anatomical landmarks from the side sheet.');
  const {landmarks,rims,wings,tipRegion,columellaWidth}=spec.profile??{};
  if(columellaWidth!==undefined&&(!Number.isFinite(columellaWidth)||columellaWidth<.06||columellaWidth>.14))
    throw new Error('Invalid frontal columella contour.');
  if(tipRegion!==undefined&&(!Array.isArray(tipRegion)||tipRegion.length!==3||
    tipRegion.some(n=>!Number.isFinite(n))||tipRegion[0]<-.4||tipRegion[0]>-.12||
    tipRegion[1]<.08||tipRegion[1]>.28||tipRegion[2]<.08||tipRegion[2]>.28))
    throw new Error('Invalid frontal tip contour.');
  if(wings!==undefined&&(!Array.isArray(wings)||wings.length!==2||wings.some(wing=>
    !Array.isArray(wing)||wing.length!==2||!Number.isFinite(wing[0])||wing[0]<.13||wing[0]>.40||
    !Number.isFinite(wing[1])||wing[1]<-.48||wing[1]>-.23)))
    throw new Error('Invalid frontal nostril wing traces.');
  if(landmarks!==undefined&&(!Array.isArray(landmarks)||landmarks.length!==sections.length||
    landmarks.some(row=>!Array.isArray(row)||row.length!==2||row.some(n=>!Number.isFinite(n)||Math.abs(n)>1))))
    throw new Error('Invalid registered construction sections.');
  if(spec.profile?.rimView!==undefined&&spec.profile.rimView!=='front')
    throw new Error('Invalid nostril trace projection.');
  if(rims!==undefined&&(!Array.isArray(rims)||rims.length!==2||rims.some(rim=>!rim||
    ![rim.x,rim.z,rim.width,rim.height,rim.sweep].every(n=>Number.isFinite(n)&&Math.abs(n)<=2)||
    rim.width<=0||rim.height<=0||!Array.isArray(rim.outline)||rim.outline.length!==rimSamples||
    rim.outline.some(n=>!Number.isFinite(n)||n<.1||n>2))))
    throw new Error('Invalid basal nostril traces.');
  if(spec.edits!==undefined&&(!spec.edits||typeof spec.edits!=='object'||Array.isArray(spec.edits)||Object.keys(spec.edits).length>sections.length||
    Object.entries(spec.edits).some(([index,knots])=>!/^\d+$/.test(index)||Number(index)>=sections.length||
      !Array.isArray(knots)||knots.length!==4||knots.some(k=>!k||['p','in','out'].some(part=>
        !Array.isArray(k[part])||k[part].length!==3||k[part].some(n=>!Number.isFinite(n)||Math.abs(n)>3))))))
    throw new Error('Invalid nose contour edits.');
  if(spec.detail!==undefined&&(!spec.detail||typeof spec.detail!=='object'||Array.isArray(spec.detail)||Object.keys(spec.detail).length>10||
    Object.entries(spec.detail).some(([key,delta])=>!/^(open:|photo:)?(16|24|32|40|48):[12]:[01]$/.test(key)||
      !Array.isArray(delta)||delta.length>13000||delta.some(point=>point!==null&&
        (!Array.isArray(point)||point.length!==3||point.some(n=>!Number.isFinite(n)||Math.abs(n)>3))))))
    throw new Error('Invalid nose surface edits.');
  return spec;
}

function validProfileBands(values,min,max){
  return values===undefined||Array.isArray(values)&&values.length===6&&values.every(n=>Number.isFinite(n)&&n>=min&&n<=max);
}

const relative=value=>({mode:'relative',value});
export function noseFrames(nose){
  const components=sections.map(([y,x,bridge,tip,back],i)=>{
    const columella=nose.profile?.columellaShare??.42;
    const level=i===4?(nose.profile?.tipLevel??y):y;
    const projection=i===0?columella*.55:i===1?columella:tip;
    const [widthCorrection,projectionCorrection]=nose.profile?.landmarks?.[i]??[0,0];
    const front=bridge*nose.bridge+(projection+(nose.profile?.dorsum?.[i-5]??0)+projectionCorrection)*nose.tip;
    const frontal=nose.profile?.front?.[i-5]??1;
    const rear=-back*nose.tip;
    return {id:'contour'+i,dimensions:{x:relative(2*Math.max(.06,x*frontal+widthCorrection)),y:0,z:front-rear},position:{
      x:nose.asymmetry?nose.offset*tip:0,y:{offset:relative(level)},z:(front+rear)*.5}};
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

function sectionKnots(nose,index){
  if(nose.edits?.[index])return nose.edits[index];
  if(index<3||index>7)return template;
  // Widen the front tangents locally to round the tip and keep the rear contour.
  const weight=[.26,.74,.93,.67,.26][index-3];
  const rounding=weight*((nose.profile?.landmarks ? .30 : 0)+(nose.tipBreadth-1)*.78);
  if(!rounding)return template;
  return template.map((k,i)=>i===1?{
    p:k.p,in:[k.in[0]*(1+rounding),k.in[1],k.in[2]],
    out:[k.out[0]*(1+rounding),k.out[1],k.out[2]]
  }:k);
}

export function noseWithContour(mesh,index,curve){
  const nose=mesh.nose,frame=noseFrames(nose)[index],size=scaleOf(frame,nose);
  const knots=mapKnots(curve.knots,p=>p.map((n,i)=>(n-frame.center[i])/size[i]));
  const previous=sectionKnots(nose,index);
  const edited=nose.asymmetry?knots:mirroredKnots(knots,mirroredKnots(previous));
  return buildNose({...nose,edits:{...nose.edits,[index]:edited}},mesh);
}

const detailKey=nose=>{
  const prefix=nose.profile?.dorsum||nose.profile?.basalCenter!==undefined?'photo:':'open:';
  return prefix+[nose.samples,nose.subdivisions,Number(nose.local)].join(':');
};
const dimensions=nose=>[nose.width,nose.height,nose.tip];
const baseCache=new WeakMap();

function patchBoundary(mesh,faces){
  const remaining=new Map();
  for(const id of faces){
    const face=mesh.faces[id];
    face.forEach((a,i)=>{
      const b=face[(i+1)%face.length],key=edgeKey([a,b]);
      if(remaining.has(key))remaining.delete(key);
      else remaining.set(key,[a,b]);
    });
  }
  const next=new Map(remaining.values()),initial=next.keys().next().value,ring=[initial];
  for(let id=next.get(initial);id!==initial;id=next.get(id)){
    if(id===undefined||ring.length>=next.size)throw new Error('Invalid nostril boundary.');
    ring.push(id);
  }
  return ring;
}

function nostrilPatch(mesh,nose,side){
  const n=nose.samples,registered=nose.profile?.basalCenter!==undefined;
  const first=Math.round(n*(registered ? .060 : .045)),last=Math.round(n*(registered ? .226 : .205));
  const lo=side===1?first:n/2-last,hi=side===1?last:n/2-first;
  const from=1,to=4,faces=new Set();
  for(let band=from;band<to;band++)for(let sector=lo;sector<hi;sector++)faces.add(band*n+sector);
  const rim=patchBoundary(mesh,faces);
  const middle=(lo+hi)/2,k=Math.floor(middle);
  const position=band=>mesh.points[band*n+k].map((value,i)=>
    value+(mesh.points[band*n+k+1][i]-value)*(middle-k));
  const center=add(scale(position(2),.54),scale(position(3),.46));
  if(registered){
    const desired=side*nose.width*nose.profile.basalCenter;
    center[0]+=Math.max(-.023*nose.width,Math.min(.023*nose.width,desired-center[0]));
  }
  const traces=nose.profile?.rims;
  const trace=traces?.[side>0?1:0];
  const opposite=traces?.[side>0?0:1];
  const registeredValue=key=>nose.asymmetry?trace[key]:(trace[key]+opposite[key])*.5;
  if(trace){
    const clampShift=(delta,limit)=>Math.max(-limit,Math.min(limit,delta));
    center[0]+=clampShift(side*nose.width*registeredValue('x')-center[0],.028*nose.width);
    if(nose.profile.rimView==='front')
      center[1]+=clampShift(nose.height*registeredValue('z')-center[1],.047*nose.height);
    else center[2]+=clampShift(nose.tip*registeredValue('z')-center[2],.045*nose.tip);
  }
  const prefix=nose.asymmetry?(side>0?'right':'left'):'nostril';
  const rightScale=nose.asymmetry&&side>0?nose.rightScale:1;
  const angle=nose[prefix+'Angle']*Math.PI/180;
  const up=Math.sin(angle),forward=Math.cos(angle);
  const inward=[-side*.32,forward,-up];
  const width=nose.width*nose[prefix+'Width']*.46*rightScale*(trace?registeredValue('width'):1);
  const height=nose.tip*nose[prefix+'Height']*.72*rightScale*(trace?registeredValue('height')/(nose.profile.rimView==='front'?up:forward):1);
  const depth=nose[prefix+'Depth'];
  // Keep the original loft patch and wall extrusion. The basal Bézier trace
  // supplies the perimeter sampled along the same spokes as the patch boundary.
  const registeredValueForSample=i=>nose.asymmetry?trace.outline[i]:(trace.outline[i]+opposite.outline[i])*.5;
  const vertices=rim.map(id=>{
    const u=(id%n-middle)/((hi-lo)/2),v=(Math.floor(id/n)-(from+to)/2)/((to-from)/2);
    const theta=Math.atan2(v,u);
    const horizontal=-Math.cos(theta),vertical=Math.sin(theta);
    if(trace){
      const t=(Math.atan2(vertical,side*horizontal)/(2*Math.PI)+1)%1*rimSamples;
      const i=Math.floor(t),j=(i+1)%rimSamples;
      const radius=registeredValueForSample(i)*(1-(t-i))+registeredValueForSample(j)*(t-i);
      const z=height*vertical*radius;
      const sweep=nose.nostrilSweep-registeredValue('sweep');
      return add(center,[width*horizontal*radius+side*sweep*z*forward,z*up,z*forward]);
    }
    const y=height*vertical,sweep=nose.nostrilSweep;
    const x=width*horizontal*(1-.13*Math.abs(sweep)*vertical)+side*sweep*y;
    return add(center,[x,y*up,y*forward]);
  });
  return {faces,rim,vertices,center,inward,width,height,depth};
}

function openNostrils(mesh,nose){
  const patches=[nostrilPatch(mesh,nose,1),nostrilPatch(mesh,nose,-1)];
  const localFaces=[];
  const faces=[];
  for(const [i,face] of mesh.faces.entries()){
    if(patches.some(p=>p.faces.has(i)))continue;
    const sector=(i%nose.samples+.5)/nose.samples;
    const tipDetail=(nose.profile?.dorsum||nose.profile?.landmarks)&&i>=4*nose.samples&&i<7*nose.samples&&sector>.155&&sector<.345;
    if((i>=nose.samples&&i<4*nose.samples)||tipDetail)localFaces.push(faces.length);
    faces.push(face);
  }
  let next={...mesh,points:[...mesh.points],faces};
  for(const patch of patches){
    const mouth=patch.vertices.map(p=>next.points.push(p)-1);
    patch.mouth=mouth;
    patch.rim.forEach((a,i)=>{
      const j=(i+1)%mouth.length;
      localFaces.push(next.faces.length);
      next.faces.push([a,patch.rim[j],mouth[j],mouth[i]]);
    });
    next.faces.push(mouth);
    let extension=0;
    for(const [fraction,radius] of [[.43,.82],[.57,.57]]){
      extension+=fraction;
      next=meshEdit(next,'extrude',[next.faces.length-1],scale(patch.inward,patch.depth*fraction),'face');
      const cap=next.faces[next.faces.length-1],center=add(patch.center,scale(patch.inward,patch.depth*extension));
      for(const [i,id] of cap.entries())next.points[id]=add(center,patch.vertices[i].map((value,j)=>(value-patch.center[j])*radius));
    }
  }
  // Remove original loft vertices that were entirely inside the cut patches.
  const used=new Set(next.faces.flat()),remap=new Map();
  const points=next.points.filter((_,i)=>{if(!used.has(i))return false;remap.set(i,remap.size);return true;});
  const inlets=patches.map(({center,inward,width,height,depth,mouth})=>({center,inward,width,height,depth,rim:mouth.map(id=>remap.get(id))}));
  return {mesh:{...next,points,faces:next.faces.map(face=>face.map(id=>remap.get(id)))},localFaces,inlets};
}

function baseNose(nose){
  if(baseCache.has(nose))return baseCache.get(nose);
  validateNose(nose);
  const curves=noseFrames(nose).map((frame,index)=>{
    const edited=sectionKnots(nose,index);
    const knots=nose.asymmetry?edited:mirroredKnots(edited);
    const size=scaleOf(frame,nose);
    return {closed:true,knots:mapKnots(knots,p=>p.map((n,i)=>frame.center[i]+size[i]*n))};
  });
  let mesh=loftContours({...emptyMesh(),curves},curves,nose.samples,true,{axis:'y'});
  const bell=(n,center,radius)=>Math.exp(-(((n-center)/radius)**2));
  const points=mesh.points.map(([x,y,z])=>{
    const u=Math.abs(x)/nose.width,v=y/nose.height,w=z/nose.tip;
    const front=Math.min(1,Math.max(0,(w-.07)/.47));
    const fullness=nose.asymmetry?(x>0?nose.rightAla:nose.leftAla):1;
    const alarRegion=bell(u,.375,.14)*bell(v,-.392,.104);
    const ala=.23*fullness*nose.alarFullness*bell(u,.375,.14)*bell(v,-.392,.09);
    const [tipCenter,tipRadius,tipFalloff]=nose.profile?.tipRegion??[-.328,.16,.079];
    const tipStrength=nose.profile?.tipRegion ? .19 : nose.profile?.landmarks ? .045 : .12;
    const dome=bell(u,0,tipRadius*nose.tipBreadth);
    const lobule=tipStrength*nose.tipFullness*dome*bell(v,tipCenter,tipFalloff);
    const infratip=nose.profile?.tipRegion ? .13*dome*bell(v,tipCenter-.135,tipFalloff*.52) : 0;
    const wings=nose.profile?.wings;
    const [grooveX,grooveY]=wings?(nose.asymmetry?wings[Number(x>0)]:wings[0].map((n,i)=>(n+wings[1][i])*.5)):[.242,-.287];
    const groove=(nose.profile?.landmarks ? .095 : .16)*bell(u,grooveX,.066)*bell(v,grooveY,.115);
    const columella=(nose.profile?.landmarks ? .025 : .063)*nose.columellaDrop*bell(u,0,nose.profile?.columellaWidth??.105)*bell(v,-.47,.065);
    return [x,y+front*nose.height*(nose.alarLift*alarRegion-columella),z+front*nose.tip*(lobule+ala-groove-infratip)];
  });
  const basal=openNostrils({...mesh,points},nose);
  mesh=basal.mesh;
  if(nose.local)mesh=meshEdit(mesh,'subdivide',basal.localFaces,[0,0,0],'face');
  for(let i=0;i<nose.subdivisions;i++)mesh=meshEdit(mesh,'subdivide-all');
  if(nose.smoothing)mesh=meshEdit(mesh,'smooth',mesh.points.map((_,i)=>i),[],'vertex',{strength:nose.smoothing});
  if(nose.profile?.dorsum||nose.profile?.landmarks){
    // Relax the supratip and dorsum without pulling on the rims or adding faces.
    const exterior=mesh.points.flatMap(([x,y,z],i)=>{
      const bridge=y>-.26*nose.height&&y<.32*nose.height&&z>.34*nose.tip&&Math.abs(x)<.32*nose.width;
      const relativeY=y/nose.height,relativeX=Math.abs(x)/nose.width;
      const tip=nose.profile?.tipRegion?
        relativeY>-.388&&relativeY<-.085&&z>.47*nose.tip&&relativeX<.32:
        relativeY>-.408&&relativeY<=-.26&&z>.72*nose.tip&&relativeX<.16;
      return bridge||tip?[i]:[];
    });
    if(exterior.length){
      mesh=meshEdit(mesh,'smooth',exterior,[0,0,0],'vertex',{strength:.48});
      mesh=meshEdit(mesh,'smooth',exterior,[0,0,0],'vertex',{strength:.34});
    }
  }
  validateStructuralSurface(mesh);
  mesh.noseInlets=basal.inlets;
  baseCache.set(nose,mesh);
  return mesh;
}

const smoothUnit=n=>{
  const t=Math.min(1,Math.max(0,n));
  return t*t*(3-2*t);
};

// These lobes are displacements on the native loft. They share one oriented
// ellipsoid falloff and follow the tip frame and individual nostril anchors.
function noseFormOffsets(base,nose){
  const active=noseFormGroups.filter(({id})=>nose['form'+id+'Projection']>0);
  if(!active.length)return null;
  const [right,left]=base.noseInlets,tipFrame=noseFrames(nose)[4].center;
  const segments=base.noseInlets.flatMap(inlet=>inlet.rim.map((id,i)=>{
    const origin=base.points[id],edge=sub(base.points[inlet.rim[(i+1)%inlet.rim.length]],origin);
    return {origin,edge,length2:dot(edge,edge)};
  }));
  const forms=active.map(({id})=>{
    const tip=id==='Tip',side=id==='Left'?-1:1;
    const inlet=side<0?left:right;
    const center=tip?[tipFrame[0],tipFrame[1]+nose.height*.10,(right.center[2]+left.center[2])*.5+nose.tip*.31]:
      add(inlet.center,[side*nose.width*.105,nose.height*.108,nose.tip*.20]);
    const yaw=nose['form'+id+'Yaw']*Math.PI/180;
    return {center,constraint:tip?0:side,normal:[Math.sin(yaw),0,Math.cos(yaw)],tangent:[Math.cos(yaw),0,-Math.sin(yaw)],
      push:[Math.sin(yaw)*(tip?1:.52),0,Math.cos(yaw)],
      width:nose.width*(tip?.214:.163)*nose['form'+id+'Width'],
      height:nose.height*(tip?.258:.184)*nose['form'+id+'Height'],
      depth:nose.tip*(tip?.66:.58),projection:nose.tip*nose['form'+id+'Projection']};
  });
  return base.points.map(point=>{
    const offsets=forms.map(form=>{
      if(form.constraint&&point[0]*form.constraint<=0)return [0,0,0];
      const local=sub(point,form.center);
      const facing=dot(local,form.normal);
      const radius2=(dot(local,form.tangent)/form.width)**2+(local[1]/form.height)**2+(facing/form.depth)**2;
      const influence=1-smoothUnit(radius2);
      const envelope=smoothUnit((point[2]/nose.tip-.18)/.52);
      const sideGate=form.constraint?smoothUnit(Math.abs(point[0])/(nose.width*.14)):1;
      const strength=form.projection*influence*envelope*sideGate;
      return scale(form.push,strength);
    }).reduce(add,[0,0,0]);
    if(!offsets.some(Boolean))return offsets;
    const distance2=Math.min(...segments.map(({origin,edge,length2})=>{
      const delta=sub(point,origin);
      const t=length2?Math.min(1,Math.max(0,dot(delta,edge)/length2)):0;
      const offset=sub(delta,scale(edge,t));
      return dot(offset,offset);
    }));
    const rimClearance=smoothUnit((Math.sqrt(distance2)/nose.width-.033)/.135);
    return scale(offsets,rimClearance);
  });
}

export function buildNose(input=newNose(),source={}){
  const nose=upgradedNose(input),base=baseNose(nose),delta=nose.detail?.[detailKey(nose)];
  let surface=base;
  if(delta){
    if(delta.length!==base.points.length)throw new Error('Nose surface edits do not match the current configuration.');
    const size=dimensions(nose);
    surface={...base,points:base.points.map((p,i)=>p.map((n,j)=>n+(delta[i]?.[j]??0)*size[j]))};
    validateStructuralSurface(surface,base);
  }
  const forms=noseFormOffsets(base,nose);
  if(forms){
    const shaped={...surface,points:surface.points.map((point,i)=>add(point,forms[i]))};
    validateStructuralSurface(shaped,surface);
    surface=shaped;
  }
  return {...source,...surface,nose};
}

export function withNoseDetail(previous,edited){
  const nose=previous.nose,base=baseNose(nose),size=dimensions(nose);
  const forms=noseFormOffsets(base,nose);
  const unshaped=forms?{...edited,points:edited.points.map((point,i)=>sub(point,forms[i]))}:edited;
  const surface=nose.asymmetry?unshaped:mirrorSurfaceChanges(base,unshaped,[0]);
  validateStructuralSurface(surface,base);
  const delta=surface.points.map((p,i)=>{
    const offset=p.map((n,j)=>(n-base.points[i][j])/size[j]);
    return offset.some(n=>Math.abs(n)>1e-10)?offset:null;
  });
  const next={...nose,detail:{...nose.detail,[detailKey(nose)]:delta}};
  validateNose(next);
  baseCache.set(next,base);
  return forms?buildNose(next,surface):{...surface,nose:next};
}

export function fitNoseToTracing(mesh){
  function tracing(axes,axis){
    const plane=mesh.workplanes?.planes.find(candidate=>candidate.axes===axes&&candidate.sheets?.[0]);
    const outline=plane?.sheets[0].layers.find(layer=>layer.kind==='outline');
    const frame=plane&&resolveWorkplane(plane,{});
    if(!frame||Math.abs(frame.normal[axis])<.99||!outline)return [];
    return outline.paths.filter(path=>path.knots.length>2).map(path=>({
      path,points:Array.from({length:256},(_,i)=>{
        const [u,v]=sampleContour(path,i/(path.closed?256:255));
        return planePoint(frame,u,v);
      })
    }));
  }
  const frontal=tracing('XY',2),profilePaths=tracing('YZ',0),basal=tracing('XZ',1);
  const border=curves=>curves.find(({path})=>path.closed&&!['hole','detail','tip'].includes(path.feature))?.points;
  const front=border(frontal),side=border(profilePaths);
  if(!front)throw new Error('Add a closed exterior contour to the aligned local XY tracing sheet.');
  const limits=(points,axis)=>[Math.min(...points.map(p=>p[axis])),Math.max(...points.map(p=>p[axis]))];
  const [left,right]=limits(front,0),[bottom,top]=limits(front,1);
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const source=upgradedNose(mesh.nose);
  const width=right-left,height=top-bottom;
  const profile={tipLevel:source.profile?.tipLevel??-.345,columellaShare:source.profile?.columellaShare??.42};
  let {tip,bridge}=source;
  const [sideBottom,sideTop]=side?limits(side,1):[0,0];
  const sideHeight=sideTop-sideBottom;
  let datum;
  if(side){
    const [rear,forward]=limits(side,2);
    const bridgeBand=side.filter(p=>p[1]>sideBottom+.62*(sideTop-sideBottom)&&p[1]<sideBottom+.77*(sideTop-sideBottom));
    if(!bridgeBand.length)throw new Error('Trace the exterior bridge in the side sheet.');
    datum=rear+(forward-rear)*.16;
    const tipPoint=side.reduce((peak,p)=>p[2]>peak[2]?p:peak);
    const baseBand=side.filter(p=>p[1]<sideBottom+.09*sideHeight);
    const columella=limits(baseBand,2)[1];
    const bridgeFront=limits(bridgeBand,2)[1]-datum;
    tip=(forward-datum-.07*bridgeFront)/(1.18-.07*.14);
    bridge=bridgeFront-.14*tip;
    profile.tipLevel=clamp((tipPoint[1]-sideBottom)/sideHeight-.515,-.382,-.315);
    profile.columellaShare=clamp((columella-datum)/tip,.30,.65);
  }
  const dorsum=profilePaths.find(({path})=>!path.closed&&path.feature==='dorsum')?.points;
  if(dorsum&&side){
    const band=(points,y,tolerance)=>points.filter(p=>Math.abs(p[1]-y)<tolerance);
    const measured=(points,y,axis,tolerance)=>{
      const nearby=band(points,y,tolerance);
      return nearby.length?limits(nearby,axis):null;
    };
    profile.dorsum=sections.slice(5,11).map(([y,,a,b])=>{
      const sample=measured(dorsum,sideBottom+(y+.515)*sideHeight,2,sideHeight*.025);
      return sample?clamp((sample[1]-datum-a*bridge-b*tip)/tip,-.28,.28):0;
    });
    profile.front=sections.slice(5,11).map(([y,x])=>{
      const sample=measured(front,bottom+(y+.515)*(top-bottom),0,(top-bottom)*.025);
      return sample?clamp((sample[1]-sample[0])/(width*2*x),.70,1.22):1;
    });
  }
  const tipOutline=frontal.find(({path})=>path.closed&&path.feature==='tip')?.points;
  if(tipOutline){
    const [minX,maxX]=limits(tipOutline,0),[minY,maxY]=limits(tipOutline,1);
    profile.tipRegion=[clamp((minY+.28*(maxY-minY))/height,-.4,-.12),
      clamp((maxX-minX)*.45/width,.08,.28),clamp((maxY-minY)*.52/height,.08,.28)];
  }
  const columellaOutline=frontal.find(({path})=>!path.closed&&path.feature==='columella')?.points;
  if(columellaOutline){
    const [minX,maxX]=limits(columellaOutline,0);
    profile.columellaWidth=clamp((maxX-minX)*.5/width,.06,.14);
  }
  if(basal.length||!side){
    const basalBorder=border(basal);
    const wingTraces=frontal.filter(({path})=>!path.closed&&path.feature==='alar');
    if(wingTraces.length===2){
      profile.wings=wingTraces.map(({points})=>points.at(-1)).sort((a,b)=>a[0]-b[0]).map(p=>
        [clamp(Math.abs(p[0])/width,.13,.40),clamp(p[1]/(top-bottom)+.09,-.48,-.23)]);
    }
    // Intersect the traced boundaries at each native ring level. The terminal
    // rings retain clearance for the loft caps and the nostril wall junction.
    const crossings=(points,y,axis)=>{
      const row=[];
      points.forEach((a,i)=>{
        const b=points[(i+1)%points.length];
        if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))row.push(a[axis]+(b[axis]-a[axis])*(y-a[1])/(b[1]-a[1]));
      });
      return row;
    };
    profile.landmarks=sections.map(([level,half,a,b],i)=>{
      const y=i===4?profile.tipLevel:level;
      const frontX=crossings(front,clamp(y*(top-bottom),bottom+.004,top-.004),0);
      const sideZ=side?crossings(side,clamp(y*height,sideBottom+.004,sideTop-.004),2):[];
      const halfWidth=half*(profile.front?.[i-5]??1);
      const widthCorrection=frontX.length?clamp((Math.max(...frontX)-Math.min(...frontX))*.5/width-halfWidth,-.14,.14):0;
      const lobule=i===0?profile.columellaShare*.55:i===1?profile.columellaShare:b;
      const sectionFront=a*bridge+(lobule+(profile.dorsum?.[i-5]??0))*tip;
      const forwardCorrection=sideZ.length?clamp((Math.max(...sideZ)-sectionFront)/tip,-.30,.38):0;
      // Match the alar span in both elevation and the basal plane, leaving
      // clearance for the existing transition faces around each cavity.
      const basalWidth=basalBorder&&i>=2&&i<=3?(limits(basalBorder,0)[1]-limits(basalBorder,0)[0])*.5/width:null;
      const basalCorrection=basalWidth===null?0:clamp(basalWidth-halfWidth,-.10,.10)*.16;
      return [widthCorrection*[.15,.30,.25,.25,1,1,1,1,1,1,1,.65][i]+basalCorrection,
        forwardCorrection*[.35,.34,.36,.60,1,1,1,1,1,1,1,1][i]];
    });
  }
  const isHole=({path})=>path.closed&&path.feature==='hole';
  const basalHoles=basal.filter(isHole);
  const observedAxis=basalHoles.length===2?2:1;
  const holes=observedAxis===2?basalHoles:frontal.filter(isHole);
  let draft={...source,width,height,tip,bridge,profile};
  if(holes.length===2){
    const measurements=holes.map(({points})=>{
      const [min,max]=limits(points,observedAxis),half=(max+min)*.5,[left,right]=limits(points,0);
      const height=max-min,mid=(left+right)*.5;
      if(height<.001)return null;
      const top=points.filter(p=>p[observedAxis]>half+height*.26),bottom=points.filter(p=>p[observedAxis]<half-height*.26);
      const average=rows=>rows.reduce((sum,p)=>sum+p[0],0)/rows.length;
      const side=Math.sign(mid),width=right-left;
      const normalized=points.map(p=>[(p[0]-mid)*side*2/width,(p[observedAxis]-half)*2/height]);
      const outline=Array.from({length:rimSamples},(_,i)=>{
        const angle=i*2*Math.PI/rimSamples,cos=Math.cos(angle),sin=Math.sin(angle);
        const distances=[];
        normalized.forEach(([x,z],j)=>{
          const [a,b]=normalized[(j+1)%normalized.length];
          const u=x*cos+z*sin,v=x*sin-z*cos,w=a*sin-b*cos;
          if((v<=0&&w>0)||(w<=0&&v>0))distances.push(u+((a-x)*cos+(b-z)*sin)*v/(v-w));
        });
        return Math.max(...distances.filter(n=>n>0));
      });
      return {sweep:side*(average(top)-average(bottom))/height,center:Math.abs(mid),width,height,z:half,outline,side};
    });
    if(measurements.every(Boolean)){
      measurements.sort((a,b)=>a.side-b.side);
      const mean=key=>(measurements[0][key]+measurements[1][key])*.5;
      profile.basalCenter=clamp(mean('center')/width,.16,.34);
      draft={...draft,nostrilSweep:clamp(mean('sweep'),-.4,.4)};
      if(!draft.asymmetry){
        draft=changeNoseParameter(draft,'nostrilWidth',clamp(mean('width')/(width*.92),.12,.31));
        draft=changeNoseParameter(draft,'nostrilHeight',clamp(mean('height')*.43/tip,.13,.28));
      }
      if(measurements[0].side<0&&measurements[1].side>0&&measurements.every(r=>r.outline.every(n=>n>=.1&&n<=2))){
        profile.rims=measurements.map(r=>({
          x:clamp(r.center/width,.16,.34),
          z:observedAxis===1?clamp(r.z/height,-.51,-.29):clamp(r.z/tip,.63,.94),
          width:clamp(r.width/(width*draft.nostrilWidth*.92),.55,1.12),
          height:clamp(r.height/(tip*draft.nostrilHeight*1.44),.55,1.12),
          outline:r.outline,sweep:draft.nostrilSweep
        }));
        if(observedAxis===1)profile.rimView='front';
      }
    }
  }
  return buildNose(draft,mesh);
}
