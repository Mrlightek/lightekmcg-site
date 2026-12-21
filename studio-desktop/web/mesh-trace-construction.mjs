import {inDetailRegion,referenceUV,traceSignature} from './mesh-trace-automation.mjs';
import {loftContours,sampleContour} from './mesh-contours.mjs';
import {validateStructuralSurface} from './mesh-integrity.mjs';
import {resolveStructure} from './mesh-structure.mjs';
import {add,emptyMesh,meshEdit,scale,triangulate} from './mesh-topology.mjs';
import {planeCoordinates,planePoint,resolveWorkplane} from './mesh-workplanes.mjs';

export const constructionFields=[
  ['width','Width (m)',.02,8,.001,.85],['height','Height (m)',.02,8,.001,1.16],
  ['depth','Depth (m)',.004,3,.001,.12],['thickness','Thickness (m)',.001,2.99,.001,.025],
  ['curvature','Curvature',0,1,.01,.55],['samples','Contour samples',12,64,1,32],
  ['subdivisions','Subdivision passes',0,2,1,1],['smoothing','Smoothing strength',0,.65,.01,.28]
];
export const constructionDefaults=Object.fromEntries(constructionFields.map(([key,,,,,value])=>[key,value]));
const parts=['Back cap','Back shoulder','Front shoulder','Front cap'];
const stages=['profiles','loft','finish'];
const controls=['p','in','out'];
const sampled=(curve,n)=>Array.from({length:n},(_,i)=>sampleContour(curve,i/n));
const span=(points,axis)=>{
  const coordinates=points.map(p=>p[axis]);
  const min=Math.min(...coordinates),max=Math.max(...coordinates);
  return {size:max-min,mid:(min+max)/2};
};

const areas=new WeakMap();
function area(path){
  if(!areas.has(path)){
    const points=sampled(path,128);
    areas.set(path,Math.abs(points.reduce((sum,[x,y],i)=>{
      const [nx,ny]=points[(i+1)%points.length];
      return sum+x*ny-y*nx;
    },0)));
  }
  return areas.get(path);
}

function source(mesh,spec=mesh.construction){
  if(spec?.version!==1||!stages.includes(spec.stage)||!Number.isInteger(spec.layer))
    throw new Error('Invalid tracing construction recipe.');
  const plane=mesh.workplanes?.planes.find(item=>item.id===spec.plane);
  const frame=plane&&spec.layer>=0&&spec.layer<plane.count&&resolveWorkplane(plane,{},spec.layer);
  if(!frame)throw new Error('Use a tracing plane anchored to Mesh origin for linked construction.');
  const paths=plane.sheets?.[spec.layer]?.layers.find(layer=>layer.kind==='outline')?.paths??[];
  const candidates=paths.filter(path=>path.closed&&path.knots.length>=3&&!['hole','detail'].includes(path.feature));
  const boundary=candidates.map(path=>({path,area:area(path)})).sort((a,b)=>b.area-a.area)[0];
  if(!boundary||boundary.area<1e-8)throw new Error('Trace a closed exterior Bézier outline first.');
  return {plane,frame,boundary:boundary.path};
}

function sizes(p){
  if(!p||constructionFields.some(([key,,min,max,step])=>{
    const value=p[key];
    return !Number.isFinite(value)||value<min||value>max||(step===1&&!Number.isInteger(value));
  }))throw new Error('Use the displayed construction parameter limits.');
  if(p.depth-p.thickness<.002)throw new Error('Depth must exceed thickness by at least 0.002 m.');
  return [p.width,p.height,p.depth];
}

const localFrames=p=>{
  const taper=1-p.curvature*.37;
  const gap=(p.depth-p.thickness)/2;
  return resolveStructure({dimensions:sizes(p)},parts.map((id,i)=>{
    const ratio=i===0||i===3?taper:1;
    const relative=value=>({mode:'relative',value});
    return {id,dimensions:{x:relative(ratio),y:relative(ratio),z:0},
      position:{z:{offset:relative([0,gap,gap+p.thickness,p.depth][i]/p.depth)}}};
  }));
};
const toWorld=(frame,point)=>add(planePoint(frame,point[0],point[1]),scale(frame.normal,point[2]));
const mapCurve=(curve,convert)=>({...curve,knots:curve.knots.map(knot=>
  Object.fromEntries(controls.map(part=>[part,convert(knot[part])])))});
function refinement(plane,spec){
  const sheet=plane.sheets?.[spec.layer];
  const options=sheet?.tracingSettings;
  const image=sheet?.layers.find(layer=>layer.kind==='reference')?.image;
  return options?.focusSize>0&&image?{options,image}:null;
}
function offsetKey(spec,mesh){
  const key=[spec.stage,spec.params.samples,spec.stage==='finish'?spec.params.subdivisions:0].join(':');
  return mesh.constructionLocalFaces?key+':'+traceSignature(mesh.faces):key;
}

function profileCurves(boundary,p,offsets){
  const points=sampled(boundary,p.samples);
  const bounds=[0,1].map(axis=>span(points,axis));
  if(bounds.some(bound=>bound.size<1e-6))throw new Error('The exterior trace is collapsed.');
  const frames=localFrames(p);
  return parts.map((id,i)=>{
    const {dimensions,center}=frames.get(id);
    const curve=mapCurve(boundary,point=>[
      bounds[0].mid+(point[0]-bounds[0].mid)*dimensions[0]/bounds[0].size,
      bounds[1].mid+(point[1]-bounds[1].mid)*dimensions[1]/bounds[1].size,center[2]
    ]);
    const edit=offsets?.[i];
    if(edit?.length===curve.knots.length){
      curve.knots=curve.knots.map((knot,k)=>Object.fromEntries(controls.map(part=>[
        part,add(knot[part],[(edit[k]?.[part]?.[0]??0)*p.width,(edit[k]?.[part]?.[1]??0)*p.height,0])
      ])));
    }
    return {closed:true,knots:curve.knots,constructionProfile:i};
  });
}

const boundsOf=mesh=>[0,1,2].map(axis=>span(mesh.points,axis));
function finishSurface(surface,p){
  // Triangulate the longitudinal strips and concave caps before finishing.
  // Triangle subdivision keeps the caps inside their traced boundary.
  surface={...surface,faces:surface.faces.flatMap(face=>triangulate(surface,face))};
  for(let pass=0;pass<p.subdivisions;pass++)surface=meshEdit(surface,'subdivide-all');
  if(!p.smoothing)return {surface,strength:0};
  const initial=boundsOf(surface);
  const selection=surface.points.map((_,i)=>i);
  for(let attempt=0;attempt<8;attempt++){
    const strength=p.smoothing/2**attempt;
    try{
      const smoothed=meshEdit(surface,'smooth',selection,[],'vertex',{strength});
      const adjusted=boundsOf(smoothed);
      if(adjusted.some(({size})=>size<1e-9))continue;
      const points=smoothed.points.map(point=>point.map((value,i)=>
        initial[i].mid+(value-adjusted[i].mid)*initial[i].size/adjusted[i].size));
      return {surface:validateStructuralSurface({...smoothed,points},surface),strength};
    }catch(error){
      if(attempt===7)throw new Error('The surface cannot be smoothed at this resolution. Try changing the contour samples.');
    }
  }
  throw new Error('Smoothing collapsed the construction.');
}

function refineSurface(surface,local,dimensions,region){
  if(!region)return {surface,localFaces:0};
  // Recover the source sheet coordinates from the full-width construction profile.
  const source=[0,1].map(axis=>span(sampled(local.boundary,local.samples),axis));
  const select=surface.faces.flatMap((face,i)=>{
    const center=[0,1].map(axis=>face.reduce((sum,id)=>sum+surface.points[id][axis],0)/face.length);
    const sheetPoint=center.map((n,axis)=>source[axis].mid+
      (n-source[axis].mid)*source[axis].size/dimensions[axis]);
    return inDetailRegion(region.options,...referenceUV(region.image,sheetPoint))?[i]:[];
  });
  if(!select.length)return {surface,localFaces:0};
  const refined=meshEdit(surface,'subdivide',select,[0,0,0],'face');
  return {surface:validateStructuralSurface(refined),localFaces:select.length};
}

function build(mesh,details=true){
  const spec=mesh.construction,p=spec.params,{plane,frame,boundary}=source(mesh),dimensions=sizes(p);
  const local=profileCurves(boundary,p,spec.profiles);
  // A loft is also a cheap integrity check when only the guides are visible.
  let surface=validateStructuralSurface(loftContours(emptyMesh(),local,p.samples,true,{axis:'z'}));
  let strength=0,localFaces=0;
  if(spec.stage==='finish'){
    ({surface,strength}=finishSurface(surface,p));
    ({surface,localFaces}=refineSurface(surface,{boundary,samples:p.samples},dimensions,refinement(plane,spec)));
  }
  if(spec.stage==='profiles')surface=emptyMesh();
  const curves=[...(mesh.curves??[]).filter(c=>c.constructionProfile===undefined&&c.traceSource!==spec.plane+':'+spec.layer),
    ...local.map(curve=>mapCurve(curve,point=>toWorld(frame,point)))];
  const points=surface.points.map(p=>toWorld(frame,p));
  const base={...mesh,...surface,points,curves,constructionSmoothing:strength};
  delete base.constructionLocalFaces;
  if(localFaces)base.constructionLocalFaces=localFaces;
  const offsets=details?spec.detail?.[offsetKey(spec,base)]:null;
  if(!offsets)return base;
  if(offsets.length!==points.length)throw new Error('Surface edits do not match the construction resolution.');
  const edited={...base,points:points.map((point,i)=>offsets[i]?
    toWorld(frame,add(surface.points[i],offsets[i].map((n,axis)=>n*dimensions[axis]))):point)};
  return validateStructuralSurface(edited,base);
}

export function setTraceConstruction(mesh,plane,layer,params,stage){
  const prior=mesh.construction;
  if(mesh.head||(!prior&&(mesh.points.length||mesh.edges.length||mesh.faces.length)))
    throw new Error('Start linked construction on a mesh with tracing and an empty surface.');
  if(prior&&(prior.plane!==plane||prior.layer!==layer))
    throw new Error('This mesh already has a linked tracing source.');
  return {...mesh,construction:{...prior,version:1,plane,layer,params,stage}};
}

export function refreshTraceConstruction(next,previous){
  if(!next.construction)return next;
  if(next.construction===previous?.construction&&next.workplanes===previous.workplanes)return next;
  if(next.construction===previous?.construction){
    const a=source(next),b=source(previous);
    const region=({plane})=>{
      const detail=refinement(plane,next.construction);
      return detail?[detail.options.focusX,detail.options.focusY,detail.options.focusSize,
        detail.image.u,detail.image.v,detail.image.width,detail.image.aspect]:null;
    };
    if(a.boundary===b.boundary&&JSON.stringify(a.frame)===JSON.stringify(b.frame)&&
      JSON.stringify(region(a))===JSON.stringify(region(b)))return next;
  }
  return build(next);
}

const detailBases=new WeakMap();
export function editConstructionSurface(before,edited){
  if(!detailBases.has(before))detailBases.set(before,build(before,false));
  const spec=before.construction,base=detailBases.get(before),{frame}=source(before),dimensions=sizes(spec.params);
  validateStructuralSurface(edited,base);
  const offsets=edited.points.map((point,i)=>{
    const a=planeCoordinates(frame,point),b=planeCoordinates(frame,base.points[i]);
    const offset=a.map((n,axis)=>(n-b[axis])/dimensions[axis]);
    return offset.every(n=>Math.abs(n)<1e-10)?null:offset;
  });
  return {...edited,construction:{...spec,detail:{...spec.detail,[offsetKey(spec,base)]:offsets}}};
}

export function editConstructionProfile(mesh,index,curve){
  const spec=mesh.construction,{frame,boundary}=source(mesh),p=spec.params;
  const base=profileCurves(boundary,p)[index];
  const offsets=curve.knots.map((knot,i)=>Object.fromEntries(controls.map(part=>{
    const point=planeCoordinates(frame,knot[part]),origin=base.knots[i][part];
    return [part,[(point[0]-origin[0])/p.width,(point[1]-origin[1])/p.height]];
  })));
  return {...mesh,construction:{...spec,profiles:{...spec.profiles,[index]:offsets}}};
}

export function constructionRegistration(mesh,spec=mesh.construction){
  const {plane,frame,boundary}=source(mesh,spec);
  const samples=sampled(boundary,spec.params.samples);
  return {frame,sheet:plane.sheets[spec.layer],bounds:[span(samples,0),span(samples,1)],
    dimensions:[spec.params.width,spec.params.height]};
}

export function constructionGuides(mesh){
  if(!mesh.construction)return [];
  const {plane,frame}=source(mesh);
  const frames=localFrames(mesh.construction.params);
  return parts.map(id=>({label:id,plane,frame:{...frame,origin:toWorld(frame,[0,0,frames.get(id).center[2]])}}));
}

export function detachTraceConstruction(mesh){
  const {construction,constructionSmoothing,constructionLocalFaces,...ordinary}=mesh;
  if(ordinary.traceSurface){
    const {version,plane,layer,stage,params}=construction;
    ordinary.traceSurface={...ordinary.traceSurface,anchor:{version,plane,layer,stage,params}};
  }
  return {...ordinary,curves:ordinary.curves.map(({constructionProfile,...curve})=>curve)};
}

export function validateTraceConstruction(mesh){
  const spec=mesh.construction;
  if(!spec)return;
  const {frame,boundary}=source(mesh);
  const frames=localFrames(spec.params);
  const profiles=mesh.curves?.filter(c=>c.constructionProfile!==undefined)??[];
  if(mesh.head||profiles.length!==parts.length||profiles.some((curve,index)=>
    curve.constructionProfile!==index||!curve.closed||curve.knots.length!==boundary.knots.length||
    curve.knots.some(knot=>controls.some(part=>
      Math.abs(planeCoordinates(frame,knot[part])[2]-frames.get(parts[index]).center[2])>1e-8))))
    throw new Error('Linked tracing construction requires four aligned, closed profiles.');
  if(spec.stage==='profiles'){
    if(mesh.points.length||mesh.edges.length||mesh.faces.length)throw new Error('Construction profiles must precede lofting.');
  }else{
    validateStructuralSurface(mesh);
  }
}
