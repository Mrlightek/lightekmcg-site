import {contourKnot,smoothContour} from './mesh-contours.mjs';

export const automationFields=[
  ['resolution','Maximum pixel dimension',96,768,1,256],
  ['boundary','Background tolerance',1,255,1,30],
  ['precision','Contour precision',.5,2,.05,1],
  ['simplify','Bézier simplification',.25,2,.05,1],
  ['detail','Feature threshold',1,255,1,17],
  ['connect','Connect gaps (pixels)',0,8,1,0],
  ['density','Stipple density',.25,3,.05,1],
  ['dotSize','Stipple dot size',.3,2,.05,1],
  ['pointDensity','Pointillism density',.25,2,.05,1],
  ['focusX','Detail region center X (%)',0,100,1,50],
  ['focusY','Detail region center Y (%)',0,100,1,50],
  ['focusSize','Detail region width (%)',0,70,1,0]
];
export const automationDefaults=Object.fromEntries(automationFields.map(([key,,,,,value])=>[key,value]));

export function validateAutomationSettings(values){
  if(!values||automationFields.some(([key,,min,max,step])=>{
    const n=values[key]===undefined?automationDefaults[key]:values[key];
    return !Number.isFinite(n)||n<min||n>max||(step===1&&!Number.isInteger(n));
  }))throw new Error('Tracing settings are outside their displayed limits.');
}

export function inDetailRegion(options,u,v){
  const size=options.focusSize??0;
  return size>0&&Math.abs(u*100-options.focusX)<=size/2&&Math.abs(v*100-options.focusY)<=size/2;
}

export function referenceUV(reference,[u,v]){
  return [.5+(u-reference.u)/reference.width,.5-(v-reference.v)*reference.aspect/reference.width];
}
const orthogonal=[[1,0],[0,1],[-1,0],[0,-1]];
const diagonals=[[1,1],[-1,1],[-1,-1],[1,-1]];
const around=[...orthogonal,...diagonals];
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function traceRaster(width,height,data){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<3||height<3||width>768||height>768||
    !(data instanceof Uint8ClampedArray)||data.length!==width*height*4)throw new Error('Invalid tracing pixel array.');
  const gray=new Uint8Array(width*height);
  const border=[[],[],[]];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,j=i*4;
    gray[i]=Math.round((2126*data[j]+7152*data[j+1]+722*data[j+2])/10000);
    if(data[j+3]>16&&(x===0||y===0||x===width-1||y===height-1)){
      for(let c=0;c<3;c++)border[c].push(data[j+c]);
    }
  }
  const background=border.map(values=>values.length?values.sort((a,b)=>a-b)[Math.floor(values.length/2)]:255);
  return {width,height,data,gray,background,transparent:border[0].length<width+height-2};
}

export function foregroundPixels(raster,threshold=automationDefaults.boundary){
  const {width,height,data,background,transparent}=raster,mask=new Uint8Array(width*height);
  if(!Number.isFinite(threshold)||threshold<1||threshold>255)throw new Error('Boundary sensitivity must be from 1 to 255.');
  for(let i=0;i<mask.length;i++){
    const j=i*4,alpha=data[j+3]/255;
    const difference=Math.hypot(data[j]-background[0],data[j+1]-background[1],data[j+2]-background[2])*alpha;
    mask[i]=transparent?+(alpha>=.5):+(alpha>.2&&difference>=threshold);
  }
  const seen=new Uint8Array(mask.length),limit=Math.max(4,Math.ceil(mask.length*.00045));
  for(let i=0;i<mask.length;i++){
    if(!mask[i]||seen[i])continue;
    const region=[i];seen[i]=1;
    for(let j=0;j<region.length;j++){
      const p=region[j], x=p%width,y=Math.floor(p/width);
      for(const [dx,dy] of orthogonal){
        const a=x+dx,b=y+dy,n=b*width+a;
        if(a<0||a>=width||b<0||b>=height||!mask[n]||seen[n])continue;
        seen[n]=1;region.push(n);
      }
    }
    if(region.length<limit)for(const p of region)mask[p]=0;
  }
  return mask;
}

// Walk the oriented cell edges of the foreground mask. Right-turn priority
// keeps diagonally touching components separate at ambiguous vertices.
function boundaries(mask,width,height){
  const stride=width+1, edges=new Map();
  function add(from,to,dir){
    const list=edges.get(from)??[];
    list.push({to,dir,used:false});
    edges.set(from,list);
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,p=y*stride+x;
    if(!mask[i])continue;
    if(!y||!mask[i-width])add(p,p+1,0);
    if(x===width-1||!mask[i+1])add(p+1,p+1+stride,1);
    if(y===height-1||!mask[i+width])add(p+1+stride,p+stride,2);
    if(!x||!mask[i-1])add(p+stride,p,3);
  }
  const loops=[];
  for(const [start,list] of edges)for(const first of list){
    if(first.used)continue;
    const points=[],vertex=p=>[p%stride,Math.floor(p/stride)];
    let edge=first,from=start;
    while(edge&&!edge.used){
      points.push(vertex(from));edge.used=true;
      from=edge.to;
      if(from===start)break;
      const candidates=edges.get(from)??[];
      edge=[1,0,3,2].map(turn=>(edge.dir+turn)%4)
        .map(dir=>candidates.find(next=>!next.used&&next.dir===dir)).find(Boolean);
    }
    if(from!==start||points.length<8)continue;
    const area=points.reduce((area,p,i)=>{
      const q=points[(i+1)%points.length];
      return area+p[0]*q[1]-q[0]*p[1];
    },0)/2;
    if(Math.abs(area)>=10)loops.push({points,closed:true,type:area>0?'boundary':'hole',score:Math.abs(area)});
  }
  return loops.sort((a,b)=>b.score-a.score);
}

function segmentDistance(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const t=length?clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length,0,1):0;
  return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t);
}

function simplify(points,tolerance,weight){
  const keep=new Uint8Array(points.length), pending=[[0,points.length-1]];
  keep[0]=keep[points.length-1]=1;
  while(pending.length){
    const [a,b]=pending.pop();
    let peak=tolerance,index=-1;
    for(let i=a+1;i<b;i++){
      const error=segmentDistance(points[i],points[a],points[b])*(weight?.(points[i])??1);
      if(error>peak){peak=error;index=i;}
    }
    if(index!==-1){keep[index]=1;pending.push([a,index],[index,b]);}
  }
  return points.filter((_,i)=>keep[i]);
}
function controls(path,options,weight){
  const input=path.closed?[...path.points,path.points[0]]:path.points;
  let tolerance=(path.type==='detail'?.95:.75)*options.simplify/options.precision, knots;
  const limit=Math.min(64,Math.round(32*options.precision));
  do{
    knots=simplify(input,tolerance,weight);
    if(path.closed)knots.pop();
    tolerance*=1.28;
  }while(knots.length>limit);
  return knots;
}

function details(raster,mask,threshold=automationDefaults.detail,options=automationDefaults){
  const {width:w,height:h,gray}=raster;
  if(!Number.isFinite(threshold)||threshold<1||threshold>255)throw new Error('Feature sensitivity must be from 1 to 255.');
  const magnitude=new Float32Array(mask.length),direction=new Uint8Array(mask.length);
  const fringe=[4,-4,4*w,-4*w,3*w+3,3*w-3,-3*w+3,-3*w-3];
  for(let y=4;y<h-4;y++)for(let x=4;x<w-4;x++){
    const i=y*w+x;
    if(!mask[i]||fringe.some(offset=>!mask[i+offset]))continue;
    const a=gray[i-w-1],b=gray[i-w],c=gray[i-w+1],d=gray[i-1],f=gray[i+1];
    const g=gray[i+w-1],j=gray[i+w],k=gray[i+w+1];
    const sx=c+2*f+k-a-2*d-g,sy=g+2*j+k-a-2*b-c;
    magnitude[i]=Math.hypot(sx,sy)/4;
    direction[i]=(Math.round(Math.atan2(sy,sx)*4/Math.PI)+4)%4;
  }
  const thin=new Uint8Array(mask.length), dirs=[1,w+1,w,w-1];
  for(let i=0;i<thin.length;i++){
    if(magnitude[i]<threshold*(inDetailRegion(options,(i%w)/w,Math.floor(i/w)/h)?.7:1))continue;
    const d=dirs[direction[i]];
    if(magnitude[i]>=magnitude[i-d]&&magnitude[i]>magnitude[i+d])thin[i]=1;
  }
  const neighbors=p=>{
    const x=p%w,y=Math.floor(p/w);
    return around.filter(([dx,dy])=>thin[(y+dy)*w+x+dx]&&
      (!dx||!dy||(!thin[y*w+x+dx]&&!thin[(y+dy)*w+x]))).map(([dx,dy])=>(y+dy)*w+x+dx);
  };
  const bridges=new Map();
  const linked=p=>bridges.has(p)?[...neighbors(p),bridges.get(p)]:neighbors(p);
  if(options.connect){
    const ends=[];
    for(let p=0;p<thin.length;p++){
      if(!thin[p])continue;
      const adjacent=neighbors(p);
      if(adjacent.length===1)ends.push([p,adjacent[0]]);
    }
    const byPixel=new Map(ends);
    const xy=p=>[p%w,Math.floor(p/w)];
    const alignment=(p,inside,q)=>{
      const [x,y]=xy(p),[a,b]=xy(inside),[u,v]=xy(q);
      return ((x-a)*(u-x)+(y-b)*(v-y))/(Math.hypot(x-a,y-b)*Math.hypot(u-x,v-y));
    };
    const gap=options.connect;
    for(const [p,inside] of ends){
      if(bridges.has(p))continue;
      const [x,y]=xy(p);
      let target,nearest=gap+.01;
      for(let dy=-gap;dy<=gap;dy++)for(let dx=-gap;dx<=gap;dx++){
        const length=Math.hypot(dx,dy),q=(y+dy)*w+x+dx;
        if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h||length<=Math.SQRT2||length>=nearest||!byPixel.has(q)||bridges.has(q)||
          alignment(p,inside,q)<.62||alignment(q,byPixel.get(q),p)<.62)continue;
        const steps=Math.ceil(length);
        const joins=Array.from({length:steps-1},(_,k)=>{
          const t=(k+1)/steps;
          return (y+Math.round(dy*t))*w+x+Math.round(dx*t);
        });
        if(joins.some(i=>!mask[i]||thin[i])||!joins.some(i=>magnitude[i]>=threshold*.25))continue;
        target=q;nearest=length;
      }
      if(target!==undefined){bridges.set(p,target);bridges.set(target,p);}
    }
  }
  const used=new Set(), paths=[];
  const edge=(a,b)=>Math.min(a,b)*thin.length+Math.max(a,b);
  function walk(start,first){
    let a=start,b=first;
    const nodes=[a];
    while(!used.has(edge(a,b))){
      used.add(edge(a,b));nodes.push(b);
      if(b===start)break;
      const neighbors=linked(b);
      if(neighbors.length!==2)break;
      const next=neighbors.find(n=>n!==a);
      a=b;b=next;
    }
    const closed=nodes.length>3&&nodes[0]===nodes[nodes.length-1];
    if(closed)nodes.pop();
    if(nodes.length<9)return;
    const points=nodes.map(p=>[p%w+.5,Math.floor(p/w)+.5]);
    const span=distance(points[0],points[Math.floor(points.length/2)])+distance(points[Math.floor(points.length/2)],points[points.length-1]);
    if(span>=8)paths.push({points,closed,type:'detail',score:span*nodes.reduce((s,i)=>s+magnitude[i],0)/nodes.length});
  }
  for(let i=0;i<thin.length;i++)if(thin[i]&&linked(i).length!==2)for(const n of linked(i))walk(i,n);
  for(let i=0;i<thin.length;i++)if(thin[i])for(const n of linked(i))walk(i,n);
  return paths.sort((a,b)=>b.score-a.score).slice(0,32);
}

export function traceBoundaries(raster,settings={}){
  const options={...automationDefaults,...settings},{boundary,detail}=options;
  validateAutomationSettings(options);
  const mask=foregroundPixels(raster,boundary);
  const exterior=boundaries(mask,raster.width,raster.height).slice(0,24);
  if(!exterior.some(path=>path.type==='boundary'))throw new Error('No reference boundary found. Try changing the background tolerance.');
  return {mask,paths:[...exterior,...(exterior.length<24?details(raster,mask,detail,options).slice(0,24-exterior.length):[])]};
}

export function rasterPoint(raster,reference,[x,y]){
  return [reference.u+(x/raster.width-.5)*reference.width,
    reference.v+(.5-y/raster.height)*reference.width/reference.aspect,0];
}

export function buildTraceCurves(raster,reference,result,settings={}){
  const options={...automationDefaults,...settings};
  const weight=options.focusSize?([x,y])=>inDetailRegion(options,x/raster.width,y/raster.height)?2:1:null;
  const paths=[];
  for(const path of result.paths){
    const points=controls(path,options,weight);
    if(points.length<(path.closed?3:2))continue;
    const knots=points.map(point=>contourKnot(rasterPoint(raster,reference,point)));
    paths.push({...smoothContour({kind:'bezier',closed:path.closed,knots},(path.type==='detail'?.55:.42)/Math.max(1,options.precision)),
      width:clamp(reference.width/raster.width*(path.type==='detail'?1:1.45),.0001,.05),
      generated:true,feature:path.type});
  }
  if(!paths.some(path=>path.feature==='boundary'))throw new Error('The reference boundary is too small to trace.');
  return paths;
}

function hash(x,y,salt=0){
  let n=Math.imul(x+11,374761393)^Math.imul(y+7,668265263)^salt;
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}

export function stippleTrace(raster,reference,mask,density=1,settings={},salt=0){
  const options={...automationDefaults,...settings};
  validateAutomationSettings({...options,density});
  const {width,height,gray}=raster,dots=[],step=Math.max(5,Math.ceil(Math.sqrt(width*height/2800)));
  function sample(x,y,stride){
    const a=Math.min(width-1,x+Math.floor(hash(x,y,1+salt)*stride));
    const b=Math.min(height-1,y+Math.floor(hash(x,y,2+salt)*stride));
    const i=b*width+a,ink=gray[i];
    if(mask[i]&&hash(x,y,3+salt)<clamp((1-ink/255)*density,0,1)){
      const radius=clamp(reference.width/width*stride*.22*options.dotSize,.0001,.15);
      dots.push({p:rasterPoint(raster,reference,[a+.5,b+.5]),radius,ink,generated:true});
    }
  }
  for(let y=0;y<height;y+=step)for(let x=0;x<width;x+=step){
    if(inDetailRegion(options,(x+step/2)/width,(y+step/2)/height)){
      const stride=Math.max(2,Math.floor(step/2));
      for(const dx of [0,stride])for(const dy of [0,stride])sample(x+dx,y+dy,stride);
    }else sample(x,y,step);
  }
  return dots.slice(0,2800);
}

export function pigmentTrace(raster,reference,dots,options){
  const density=options.pointDensity;
  if(density===1)return colorTrace(raster,reference,dots);
  const count=Math.min(4000,Math.round(dots.length*density));
  if(density<1){
    const picked=Array.from({length:count},(_,i)=>dots[Math.floor(i*dots.length/count)]);
    return colorTrace(raster,reference,picked);
  }
  const extra=stippleTrace(raster,reference,foregroundPixels(raster,options.boundary),options.density,options,11);
  const used=new Set(dots.map(d=>d.p.join(',')));
  return colorTrace(raster,reference,[...dots,...extra.filter(dot=>!used.has(dot.p.join(',')))].slice(0,count));
}

export function colorTrace(raster,reference,dots){
  return dots.map(({p,radius})=>{
    const [u,v]=referenceUV(reference,p);
    if(u<0||v<0||u>1||v>1)throw new Error('A stipple point falls outside the reference. Move it into the image before assigning color.');
    const x=Math.min(raster.width-1,Math.floor(u*raster.width)),y=Math.min(raster.height-1,Math.floor(v*raster.height));
    const i=(y*raster.width+x)*4;
    const ink='#'+[raster.data[i],raster.data[i+1],raster.data[i+2]].map(n=>n.toString(16).padStart(2,'0')).join('');
    return {p:[...p],radius,ink,generated:true};
  });
}

export function traceSignature(value){
  const text=typeof value==='string'?value:JSON.stringify(value);
  let result=2166136261;
  for(let i=0;i<text.length;i++)result=Math.imul(result^text.charCodeAt(i),16777619);
  return text.length+':'+(result>>>0).toString(16);
}

const imageSignatures=new WeakMap();
export function referenceSignature(reference){
  if(!reference)return '';
  if(!imageSignatures.has(reference))imageSignatures.set(reference,traceSignature([
    traceSignature(reference.src),reference.u,reference.v,reference.width,reference.aspect
  ]));
  return imageSignatures.get(reference);
}
export const stippleSignature=dots=>traceSignature(dots.map(({p,radius})=>[p,radius]));
