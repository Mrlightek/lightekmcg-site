import {meshEdit,meshEdges,edgeKey,meshTriangles} from './mesh-topology.mjs';
import {contourKnot,smoothContour} from './mesh-contours.mjs';

export const tracingLayers={reference:'Original reference',outline:'Transparent outlines',stipple:'Grayscale stippling',pigment:'Color pointillism'};
const kinds=Object.keys(tracingLayers);
const bounded=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const uv=p=>Array.isArray(p)&&p.length===3&&bounded(p[0],-12,12)&&bounded(p[1],-12,12)&&p[2]===0;
const inks=(kind,n)=>kind==='stipple'?Number.isInteger(n)&&bounded(n,0,255):/^#[a-fA-F0-9]{6}$/.test(n);
const checked=new WeakSet();

export function newTracingSheet(image){
  return {backlight:true,layers:kinds.map(kind=>{
    const layer={kind,visible:true,locked:kind==='reference'&&!!image,opacity:1};
    return kind==='reference'?{...layer,image}:kind==='outline'?{...layer,dots:[],paths:[]}:{...layer,dots:[]};
  })};
}

export function validateTracingSheet(sheet,validateImage){
  if(!sheet||typeof sheet.backlight!=='boolean'||!Array.isArray(sheet.layers)||sheet.layers.length!==4||
    new Set(sheet.layers.map(layer=>layer?.kind)).size!==4)throw new Error('A tracing sheet needs its four aligned layers.');
  if(checked.has(sheet))return;
  if(sheet.tracingSettings!==undefined){
    const settings=sheet.tracingSettings;
    if(!settings||!bounded(settings.boundary,1,255)||!bounded(settings.detail,1,255)||!bounded(settings.density,.25,2)){
      throw new Error('Invalid automated tracing settings.');
    }
  }
  for(const layer of sheet.layers){
    if(!kinds.includes(layer?.kind)||typeof layer.visible!=='boolean'||typeof layer.locked!=='boolean'||!bounded(layer.opacity,0,1)){
      throw new Error('Invalid tracing layer settings.');
    }
    if(layer.automation!==undefined&&(!layer.automation||typeof layer.automation.source!=='string'||
      layer.automation.source.length>128))throw new Error('Invalid tracing source registration.');
    if(layer.kind==='reference'){if(layer.image!==undefined)validateImage(layer.image);continue;}
    if(!Array.isArray(layer.dots)||layer.dots.length>4000||layer.dots.some(dot=>
      !uv(dot?.p)||!bounded(dot.radius,.0001,.5)||!inks(layer.kind,dot.ink)))throw new Error('Invalid tracing dots.');
    if(layer.kind==='outline'&&(!Array.isArray(layer.paths)||layer.paths.length>128||layer.paths.some(path=>
      !['line','bezier'].includes(path?.kind)||typeof path.closed!=='boolean'||!bounded(path.width,.0001,.5)||
      !Array.isArray(path.knots)||!path.knots.length||path.knots.length>32||(path.closed&&path.knots.length<3)||
      path.knots.some(k=>!k||!uv(k.p)||!uv(k.in)||!uv(k.out)))))throw new Error('Invalid tracing paths.');
  }
  checked.add(sheet);
}

export function changeTracingLayer(sheet,kind,update){
  return {...sheet,layers:sheet.layers.map(layer=>layer.kind===kind?{...layer,...update}:layer)};
}

export function addTracingDot(layer,p,radius,ink){
  if(layer.locked)throw new Error('Unlock this layer before editing its marks.');
  return {...layer,dots:[...layer.dots,{p,radius,ink}]};
}
export function addTracingKnot(layer,kind,p,pathIndex,width,tension){
  if(layer.locked)throw new Error('Unlock this layer before editing its marks.');
  const paths=[...layer.paths];
  const i=paths[pathIndex]?.kind===kind&&!paths[pathIndex].closed?pathIndex:paths.length;
  const current=paths[i]??{kind,closed:false,width,knots:[]};
  const path={...current,generated:false,knots:[...current.knots,contourKnot(p)]};
  paths[i]=kind==='bezier'?smoothContour(path,tension):path;
  return {layer:{...layer,paths},index:i,knot:path.knots.length-1};
}

export function editTracingKnot(layer,pathIndex,knotIndex,control,position){
  if(layer.locked)throw new Error('Unlock this layer before editing its marks.');
  const path=layer.paths[pathIndex],original=path?.knots[knotIndex];
  if(!original)throw new Error('Select a knot on this sheet.');
  const delta=position.map((n,i)=>n-original.p[i]);
  const knot=control==='p'?{p:position,in:original.in.map((n,i)=>n+delta[i]),out:original.out.map((n,i)=>n+delta[i])}:
    {...original,[control]:position};
  const knots=path.knots.map((value,i)=>i===knotIndex?knot:value);
  return {...layer,paths:layer.paths.map((value,i)=>i===pathIndex?{...path,generated:false,knots}:value)};
}

export function useTracingOutline(mesh,sheet,toWorld,scope='all',traceSource){
  const outline=sheet.layers.find(layer=>layer.kind==='outline');
  const layer=scope==='closed'?{dots:[],paths:outline.paths.filter(path=>path.closed)}:
    scope==='generated'?{dots:[],paths:outline.paths.filter(path=>path.feature)}:outline;
  if(!layer.dots.length&&!layer.paths.length)throw new Error('Draw points or paths on the outline layer first.');
  let next=traceSource?{...mesh,curves:(mesh.curves??[]).filter(curve=>curve.traceSource!==traceSource)}:mesh;
  const point=p=>{
    const world=toWorld(p), existing=next.points.findIndex(other=>Math.hypot(...other.map((n,i)=>n-world[i]))<1e-7);
    if(existing>=0)return existing;
    const id=next.points.length;
    next=meshEdit(next,'point',[],world);
    return id;
  };
  layer.dots.forEach(dot=>point(dot.p));
  for(const path of layer.paths){
    if(path.knots.length===1){point(path.knots[0].p);continue;}
    if(path.kind==='line'){
      const ids=path.knots.map(knot=>point(knot.p));
      for(let i=0;i<ids.length-(path.closed?0:1);i++){
        const edge=[ids[i],ids[(i+1)%ids.length]];
        if(edge[0]!==edge[1]&&!meshEdges(next).some(other=>edgeKey(other)===edgeKey(edge)))next=meshEdit(next,'connect',edge);
      }
    }
    const contour={...(traceSource?{traceSource}:{}),closed:path.closed,knots:path.knots.map(k=>({
      p:toWorld(k.p),in:toWorld(k.in),out:toWorld(k.out)
    }))};
    const curves=next.curves??[];
    if(!curves.some(curve=>JSON.stringify(curve)===JSON.stringify(contour)))next={...next,curves:[...curves,contour]};
  }
  meshTriangles(next);
  return next;
}
