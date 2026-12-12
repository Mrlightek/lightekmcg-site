import {planePoint,resolveWorkplane} from './mesh-workplanes.mjs';
import {contourRing,loftContours,sampleContour} from './mesh-contours.mjs';
import {resolveStructure} from './mesh-structure.mjs';
import {validateStructuralSurface} from './mesh-integrity.mjs';
import {add,edgeKey,emptyMesh,meshEdit,mirrorSurfaceChanges,scale} from './mesh-topology.mjs';

export const noseFields=[
  ['width','Alar width',.32,.84,.01],['height','Nose height',.40,1.05,.01],
  ['bridge','Bridge depth',.09,.30,.01],['tip','Tip projection',.18,.58,.01],
  ['nostrilWidth','Nostril width / nose width',.12,.31,.01],['nostrilHeight','Nostril height / tip projection',.13,.37,.01],
  ['nostrilDepth','Nostril internal depth',.015,.09,.005],['nostrilAngle','Nostril opening angle (°)',28,58,1],['nostrilSweep','Nostril rim sweep',-.4,.4,.02],['offset','Asymmetric tip offset',-.15,.15,.005],
  ['rightScale','Right nostril scale',.75,1.30,.05],
  ['leftWidth','Left opening width / nose width',.12,.31,.01],['rightWidth','Right opening width / nose width',.12,.31,.01],
  ['leftHeight','Left opening height / tip projection',.13,.37,.01],['rightHeight','Right opening height / tip projection',.13,.37,.01],
  ['leftAngle','Left opening angle (°)',28,58,1],['rightAngle','Right opening angle (°)',28,58,1],
  ['leftDepth','Left internal depth',.015,.09,.005],['rightDepth','Right internal depth',.015,.09,.005],
  ['leftAla','Left alar fullness',.75,1.28,.01],['rightAla','Right alar fullness',.75,1.28,.01],
  ['samples','Samples per contour',16,48,8],['subdivisions','Subdivisions',1,2,1],
  ['smoothing','Smoothing',0,.55,.05]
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
    nostrilDepth:.055,nostrilAngle:44,nostrilSweep:0,asymmetry:false,offset:0,rightScale:1,
    leftWidth:.22,rightWidth:.22,leftHeight:.25,rightHeight:.25,leftAngle:44,rightAngle:44,
    leftDepth:.055,rightDepth:.055,leftAla:1,rightAla:1,samples:24,subdivisions:1,smoothing:.20,local:false};
}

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
    const front=bridge*nose.bridge+(projection+(nose.profile?.dorsum?.[i-5]??0))*nose.tip;
    const frontal=nose.profile?.front?.[i-5]??1;
    const rear=-back*nose.tip;
    return {id:'contour'+i,dimensions:{x:relative(2*x*frontal),y:0,z:front-rear},position:{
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

export function noseWithContour(mesh,index,curve){
  const nose=mesh.nose,frame=noseFrames(nose)[index],size=scaleOf(frame,nose);
  const knots=mapKnots(curve.knots,p=>p.map((n,i)=>(n-frame.center[i])/size[i]));
  const previous=nose.edits?.[index]??template;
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
  const prefix=nose.asymmetry?(side>0?'right':'left'):'nostril';
  const rightScale=nose.asymmetry&&side>0?nose.rightScale:1;
  const angle=nose[prefix+'Angle']*Math.PI/180;
  const up=Math.sin(angle),forward=Math.cos(angle);
  const inward=[-side*.32,forward,-up];
  const width=nose.width*nose[prefix+'Width']*.46*rightScale;
  const height=nose.tip*nose[prefix+'Height']*.72*rightScale;
  const depth=nose[prefix+'Depth'];
  // Map the rectangular loft patch onto an elliptical mouth in the basal plane.
  // The surrounding exterior stays connected to the new rim by a transition ring.
  const vertices=rim.map(id=>{
    const u=(id%n-middle)/((hi-lo)/2),v=(Math.floor(id/n)-(from+to)/2)/((to-from)/2);
    const theta=Math.atan2(v,u),y=height*Math.sin(theta);
    const sweep=nose.nostrilSweep;
    const x=-width*Math.cos(theta)*(1-.13*Math.abs(sweep)*Math.sin(theta))+side*sweep*y;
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
    const tipDetail=nose.profile?.dorsum&&i>=4*nose.samples&&i<7*nose.samples&&sector>.155&&sector<.345;
    if((i>=nose.samples&&i<4*nose.samples)||tipDetail)localFaces.push(faces.length);
    faces.push(face);
  }
  let next={...mesh,points:[...mesh.points],faces};
  for(const patch of patches){
    const mouth=patch.vertices.map(p=>next.points.push(p)-1);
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
  const inlets=patches.map(({center,inward,width,height,depth})=>({center,inward,width,height,depth}));
  return {mesh:{...next,points,faces:next.faces.map(face=>face.map(id=>remap.get(id)))},localFaces,inlets};
}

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
  const bell=(n,center,radius)=>Math.exp(-(((n-center)/radius)**2));
  const points=mesh.points.map(([x,y,z])=>{
    const u=Math.abs(x)/nose.width,v=y/nose.height,w=z/nose.tip;
    const front=Math.min(1,Math.max(0,(w-.07)/.47));
    const fullness=nose.asymmetry?(x>0?nose.rightAla:nose.leftAla):1;
    const ala=.23*fullness*bell(u,.375,.14)*bell(v,-.392,.09);
    const lobule=.12*bell(u,0,.16)*bell(v,-.328,.079);
    const groove=.16*bell(u,.242,.066)*bell(v,-.287,.115);
    const columella=.063*bell(u,0,.105)*bell(v,-.47,.065);
    return [x,y-front*nose.height*columella,z+front*nose.tip*(lobule+ala-groove)];
  });
  const basal=openNostrils({...mesh,points},nose);
  mesh=basal.mesh;
  if(nose.local)mesh=meshEdit(mesh,'subdivide',basal.localFaces,[0,0,0],'face');
  for(let i=0;i<nose.subdivisions;i++)mesh=meshEdit(mesh,'subdivide-all');
  if(nose.smoothing)mesh=meshEdit(mesh,'smooth',mesh.points.map((_,i)=>i),[],'vertex',{strength:nose.smoothing});
  if(nose.profile?.dorsum){
    // Relax the supratip and dorsum without pulling on the rims or adding faces.
    const exterior=mesh.points.flatMap(([x,y,z],i)=>{
      const bridge=y>-.26*nose.height&&y<.32*nose.height&&z>.34*nose.tip&&Math.abs(x)<.32*nose.width;
      const tip=y>-.408*nose.height&&y<=-.26*nose.height&&z>.72*nose.tip&&Math.abs(x)<.16*nose.width;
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

export function buildNose(input=newNose(),source={}){
  const nose=upgradedNose(input),base=baseNose(nose),delta=nose.detail?.[detailKey(nose)];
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
  const border=curves=>curves.find(({path})=>path.closed&&!['hole','detail'].includes(path.feature))?.points;
  const front=border(frontal),side=border(profilePaths);
  if(!front||!side)throw new Error('Add closed exterior contours to aligned local XY and YZ tracing sheets.');
  const limits=(points,axis)=>[Math.min(...points.map(p=>p[axis])),Math.max(...points.map(p=>p[axis]))];
  const [left,right]=limits(front,0),[bottom,top]=limits(front,1);
  const [rear,forward]=limits(side,2),[sideBottom,sideTop]=limits(side,1);
  const bridgeBand=side.filter(p=>p[1]>sideBottom+.62*(sideTop-sideBottom)&&p[1]<sideBottom+.77*(sideTop-sideBottom));
  if(!bridgeBand.length)throw new Error('Trace the exterior bridge in the side sheet.');
  const depth=forward-rear,datum=rear+depth*.16,sideHeight=sideTop-sideBottom;
  const tipPoint=side.reduce((peak,p)=>p[2]>peak[2]?p:peak);
  const baseBand=side.filter(p=>p[1]<sideBottom+.09*sideHeight);
  const columella=limits(baseBand,2)[1];
  const bridgeFront=limits(bridgeBand,2)[1]-datum;
  // Solve the bridge and lobule contributions against the traced front edge.
  const tip=(forward-datum-.07*bridgeFront)/(1.18-.07*.14);
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const profile={tipLevel:clamp((tipPoint[1]-sideBottom)/sideHeight-.515,-.382,-.315),
    columellaShare:clamp((columella-datum)/tip,.30,.65)};
  const width=right-left,bridge=bridgeFront-.14*tip;
  const dorsum=profilePaths.find(({path})=>!path.closed&&path.feature==='dorsum')?.points;
  if(dorsum){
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
  const holes=basal.filter(({path})=>path.closed&&path.feature==='hole');
  let draft={...mesh.nose,width,height:top-bottom,tip,bridge,profile};
  if(holes.length===2){
    const measurements=holes.map(({points})=>{
      const [min,max]=limits(points,2),half=(max+min)*.5,[left,right]=limits(points,0);
      const height=max-min,mid=(left+right)*.5;
      if(height<.001)return null;
      const top=points.filter(p=>p[2]>half+height*.26),bottom=points.filter(p=>p[2]<half-height*.26);
      const average=rows=>rows.reduce((sum,p)=>sum+p[0],0)/rows.length;
      return {sweep:Math.sign(mid)*(average(top)-average(bottom))/height,center:Math.abs(mid),width:right-left,height};
    });
    if(measurements.every(Boolean)){
      const mean=key=>(measurements[0][key]+measurements[1][key])*.5;
      profile.basalCenter=clamp(mean('center')/width,.16,.34);
      draft={...draft,nostrilSweep:clamp(mean('sweep'),-.4,.4)};
      if(!draft.asymmetry){
        draft=changeNoseParameter(draft,'nostrilWidth',clamp(mean('width')/(width*.92),.12,.31));
        draft=changeNoseParameter(draft,'nostrilHeight',clamp(mean('height')*.43/tip,.13,.28));
      }
    }
  }
  return buildNose(draft,mesh);
}
