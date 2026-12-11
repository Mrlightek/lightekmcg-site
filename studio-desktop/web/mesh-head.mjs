import {resolveStructure, rotateStructuralPoint} from './mesh-structure.mjs';
import {validateStructuralSurface} from './mesh-integrity.mjs';
import {contourRing, loftContours} from './mesh-contours.mjs';
import {emptyMesh, meshEdit, mirrorSurfaceChanges} from './mesh-topology.mjs';

export const headRegions = ['Chin','Jaw','Lower head','Mid-head','Upper head','Crown','Crown top'];
const reference = [
  [-.70,.08,.11,.10],[-.48,.35,.38,.07],[-.23,.43,.43,.01],
  [.05,.46,.47,0],[.30,.45,.45,-.02],[.64,.23,.25,-.04],[.69,.09,.11,-.045]
];
export const headDimensions = [
  ['width','Head width',.2,2.4,.01], ['height','Head height',.3,3,.01], ['depth','Head depth',.2,2.4,.01]
];
export const contourDimensions = [
  ['x','Center X',-.75,.75,.01], ['y','Center Y',-1,1,.01], ['z','Center Z',-.75,.75,.005],
  ['rx','X radius',.025,.8,.005], ['rz','Z radius',.025,.8,.005]
];
export const headSurfaceControls = [
  ['samples','Samples per contour',8,48,4], ['subdivisions','Subdivisions',0,2,1], ['smoothing','Smoothing',0,1,.01]
];

export function newHead() {
  return {width:.92,height:1.39,depth:.94,samples:24,subdivisions:1,smoothing:.35,
    structure:{symmetry:'x',transitions:0},rings:reference.map(([y,rx,rz,z]) => ({x:0,y,z,rx,rz}))};
}

const extent = (points, axis) => {
  let lo = Infinity, hi = -Infinity;
  for (const p of points) { lo = Math.min(lo,p[axis]); hi = Math.max(hi,p[axis]); }
  return hi - lo;
};
const detailKey = spec => spec.samples + ':' + spec.subdivisions + (spec.structure?.transitions ? ':' + spec.structure.transitions : '');
const units = spec => [spec.width,spec.height,spec.depth];

function validateValues(object, rules) {
  if (!object || rules.some(([key,,min,max]) => !Number.isFinite(object[key]) || object[key]<min || object[key]>max)) {
    throw new Error('Enter head and contour values within the displayed limits.');
  }
}

export function validateHead(spec) {
  validateValues(spec,[...headDimensions,...headSurfaceControls]);
  if (spec.samples % 4 || !Number.isInteger(spec.subdivisions)) throw new Error('Use sample counts in steps of 4 and whole subdivisions.');
  if (!Array.isArray(spec.rings) || spec.rings.length !== headRegions.length) throw new Error('A Head needs its seven source contours.');
  if (spec.structure !== undefined && (!spec.structure ||
      !['none','x','z','xz'].includes(spec.structure.symmetry) ||
      (spec.structure.surfaceAsymmetry!==undefined&&typeof spec.structure.surfaceAsymmetry!=='boolean')||
      !Number.isInteger(spec.structure.transitions)||spec.structure.transitions<0||spec.structure.transitions>3)) {
    throw new Error('Invalid Head structure settings.');
  }
  spec.rings.forEach((ring,i) => {
    validateValues(ring,contourDimensions);
    if (i && ring.y - spec.rings[i-1].y < .00999) throw new Error('Keep contours in ascending Y order, at least 0.01 apart.');
    if (ring.relationship !== undefined) {
      const r=ring.relationship;
      if(!r||typeof r.asymmetric!=='boolean'||!vector(r.tilt,25)||
        (r.fixed!==undefined&&(!vector(r.fixed,3)||r.fixed.some(n=>n<=0)))||
        (r.neighbor!==undefined&&(!Number.isInteger(r.neighbor)||r.neighbor<0||r.neighbor>=7))||
        (r.offset!==undefined&&!Number.isFinite(r.offset))||
        (r.fixedProfile!==undefined&&(!vector(r.fixedProfile,4)||r.fixedProfile.some(n=>n<=0)))||
        !['min','center','max'].includes(r.anchor)||
        !Number.isFinite(r.minWidth)||!Number.isFinite(r.maxWidth)||
        r.minWidth<.02||r.maxWidth>3||r.minWidth>r.maxWidth)throw new Error('Invalid contour relationship.');
    }
    if (ring.knots !== undefined && (!Array.isArray(ring.knots) || ring.knots.length !== 4 ||
      ring.knots.some(k => !k || ['p','in','out'].some(part => !vector(k[part],64))))) {
      throw new Error('A Head contour needs four valid Bézier knots and handles.');
    }
  });
  if (spec.detail !== undefined && (!spec.detail || typeof spec.detail !== 'object' || Array.isArray(spec.detail) ||
      Object.entries(spec.detail).some(([key,offsets]) => {
        const [samples,subdivisions,transitions] = key.split(':').map(Number);
        return key !== samples+':'+subdivisions+(transitions?':'+transitions:'') ||
          (transitions!==undefined&&(!Number.isInteger(transitions)||transitions<1||transitions>3)) || !Number.isInteger(samples) || samples<8 || samples>48 ||
          samples%4 || !Number.isInteger(subdivisions) || subdivisions<0 || subdivisions>2 ||
          !Array.isArray(offsets) || offsets.length>6000 || offsets.some(offset=>offset !== null && !vector(offset,64));
      }))) throw new Error('Invalid Head surface edits.');
  return spec;
}

function vector(p, limit) {
  return Array.isArray(p) && p.length === 3 && p.every(n=>Number.isFinite(n) && Math.abs(n)<=limit);
}

export const defaultHeadRelationship=()=>({asymmetric:false,tilt:[0,0,0],anchor:'center',minWidth:.02,maxWidth:3});

const relative=(value,ref)=>({mode:'relative',value,ref});
function proportions(spec) {
  // Relative offsets and radii share the authored reference frame. Moving or
  // resizing one region must not silently renormalize unrelated contours.
  if(spec.structure)return [.92,1.39,.94];
  const bounds=(axis,radius)=>spec.rings.flatMap(r=>{
    const center=spec.structure?.symmetry.includes(axis)&&!r.relationship?.asymmetric?0:r[axis];
    return [center-r[radius],center+r[radius]];
  });
  const xBounds=bounds('x','rx'), zBounds=bounds('z','rz');
  return [Math.max(...xBounds)-Math.min(...xBounds),spec.rings[6].y-spec.rings[0].y,Math.max(...zBounds)-Math.min(...zBounds)];
}
export function headFrames(spec) {
  const spans=proportions(spec);
  const symmetry=spec.structure?.symmetry?.split('').filter(axis=>axis==='x'||axis==='z')??[];
  const components=spec.rings.map((r,i)=>{
    const link=r.relationship??defaultHeadRelationship(), fixed=link.fixed;
    const basis=link.fixedProfile??spans;
    const widths=[2*r.rx,0,2*r.rz].map((n,j)=>n/basis[j]);
    const positions=[r.x,r.y,r.z].map((n,j)=>n/basis[j]);
    const dimension=(value,j)=>fixed?value*fixed[j]:relative(value);
    const yOffset=link.offset??positions[1];
    const mirror=link.asymmetric?[]:symmetry;
    const tilt=link.tilt.map((value,j)=>mirror.every(axis=>axis===['x','y','z'][j])?value:0);
    return {id:'ring'+i,symmetry:mirror,dimensions:{
      x:fixed?{mode:'absolute',value:widths[0]*fixed[0],min:link.minWidth,max:link.maxWidth}:
        {...relative(widths[0]),min:link.minWidth,max:link.maxWidth},
      y:0,z:dimension(widths[2],2)
    },position:{
      x:fixed?positions[0]*fixed[0]:{offset:relative(positions[0])},
      y:link.neighbor===undefined?{anchor:link.anchor,offset:fixed?yOffset*fixed[1]:relative(yOffset)}:
        {ref:'ring'+link.neighbor,anchor:link.anchor,offset:fixed?yOffset*fixed[1]:relative(yOffset,'root')},
      z:fixed?positions[2]*fixed[2]:{offset:relative(positions[2])}
    },orientation:{x:{value:tilt[0]},y:{value:tilt[1]},z:{value:tilt[2]}}};
  });
  const frames=resolveStructure({dimensions:units(spec)},components);
  return spec.rings.map((r,i)=>{
    const frame=frames.get('ring'+i);
    return {...frame,size:[frame.dimensions[0]/2,(r.relationship?.fixed?.[1]??spec.height)/(r.relationship?.fixedProfile?.[1]??spans[1]),frame.dimensions[2]/2],symmetry:components[i].symmetry};
  });
}

export function updateHeadRelationship(spec,index,update) {
  const prior=spec.rings[index].relationship??defaultHeadRelationship();
  let next={...prior,...update};
  if('fixed' in update){
    if(update.fixed){next.fixed=units(spec);next.fixedProfile=proportions(spec);}
    else {delete next.fixed;delete next.fixedProfile;}
  }
  if('neighbor' in update||'anchor' in update||'fixed' in update){
    if(next.neighbor===index)throw new Error('A contour cannot follow itself.');
    if(next.neighbor===undefined)delete next.neighbor;
    const frames=headFrames(spec);
    const target=next.neighbor===undefined?0:frames[next.neighbor].center[1];
    const alignment=next.neighbor===undefined?({min:-.5,center:0,max:.5}[next.anchor])*spec.height:0;
    next.offset=(frames[index].center[1]-target-alignment)/(next.fixed?.[1]??spec.height);
  }
  return {...spec,structure:spec.structure??{symmetry:'none',transitions:0},
    rings:spec.rings.map((ring,i)=>i===index?{...ring,relationship:next}:ring)};
}

export function changeHeadRing(spec,index,key,value) {
  const ring=spec.rings[index],link=ring.relationship;
  let changed={...ring,[key]:value};
  if(key==='y'&&link?.offset!==undefined) {
    changed.relationship={...link,offset:link.offset+(value-ring.y)/(link.fixedProfile??proportions(spec))[1]};
  }
  return {...spec,rings:spec.rings.map((r,i)=>i===index?changed:r)};
}

const mirrorPair={x:[2,1,0,3],z:[0,3,2,1]};
const mirrorPart={p:'p',in:'out',out:'in'};
function symmetricKnots(knots,symmetry,previous=null){
  let result=knots;
  for(const axis of symmetry){
    const j=axis==='x'?0:2;
    const reflect=p=>p.map((n,i)=>j===i?-n:n);
    result=result.map((node,i)=>Object.fromEntries(['p','in','out'].map(part=>{
      const other=mirrorPair[axis][i],otherPart=mirrorPart[part],p=node[part],q=result[other][otherPart];
      const a=previous?Math.hypot(...p.map((n,k)=>n-previous[i][part][k])):0;
      const b=previous?Math.hypot(...q.map((n,k)=>n-previous[other][otherPart][k])):0;
      const r=reflect(q);
      return [part,a>b+1e-8?p:b>a+1e-8?r:p.map((n,k)=>(n+r[k])/2)];
    })));
  }
  return result;
}

const standardKnots=contourRing([0,0,0],1,1).knots;
export function headWithContour(spec,index,curve){
  const {center,size,orientation,symmetry}=headFrames(spec)[index];
  const knots=curve.knots.map(k=>Object.fromEntries(['p','in','out'].map(part=>[
    part,rotateStructuralPoint(k[part].map((n,i)=>n-center[i]),orientation,true).map((n,i)=>n/size[i])
  ])));
  const old=symmetricKnots(spec.rings[index].knots??standardKnots,symmetry);
  return {...spec,rings:spec.rings.map((r,i)=>i===index?{...r,knots:symmetricKnots(knots,symmetry,old)}:r)};
}

// The cached base is the existing contour -> loft -> subdivide -> smooth pipeline.
const bases = new WeakMap();
function baseHead(spec) {
  if (bases.has(spec)) return bases.get(spec);
  validateHead(spec);
  const curves=headFrames(spec).map(({center,size,orientation,symmetry},i)=>{
    const template=symmetricKnots(spec.rings[i].knots??standardKnots,symmetry);
    return {closed:true,knots:template.map(k=>Object.fromEntries(['p','in','out'].map(part=>[
      part,rotateStructuralPoint(k[part].map((n,axis)=>n*size[axis]),orientation).map((n,axis)=>n+center[axis])
    ])))};
  });
  const transitions=spec.structure?.transitions??0;
  const count=6*(1+transitions);
  const triangles=spec.subdivisions?(count+1)*spec.samples*2*4**spec.subdivisions:
    count*spec.samples*2+2*(spec.samples-2);
  if(triangles>12000)throw new Error('Reduce samples, transitions or subdivisions to stay within the mesh budget.');
  let surface=loftContours({...emptyMesh(),curves},curves,spec.samples,true,{axis:'y',transitions});
  for (let level=0;level<spec.subdivisions;level++) surface=meshEdit(surface,'subdivide-all');
  if (spec.smoothing>0) {
    const smoothed=meshEdit(surface,'smooth',surface.points.map((_,i)=>i),[],'vertex',{strength:spec.smoothing});
    const ratios=[0,1,2].map(axis=>extent(surface.points,axis)/extent(smoothed.points,axis));
    surface=meshEdit(smoothed,'scale-all',[],ratios);
  }
  validateStructuralSurface(surface);
  bases.set(spec,surface);
  return surface;
}

export function buildHead(spec = newHead()) {
  const base = baseHead(spec);
  const offsets = spec.detail?.[detailKey(spec)];
  if (offsets && offsets.length !== base.points.length) throw new Error('Head surface edits do not match the current resolution.');
  const dimensions = units(spec);
  const points = offsets ? base.points.map((p,i)=>p.map((n,axis)=>n+(offsets[i]?.[axis]??0)*dimensions[axis])) : base.points;
  const model={...(offsets?mirrorSurfaceChanges(base,{...base,points},surfaceAxes(spec)):{...base,points}),head:spec};
  if(offsets)validateStructuralSurface(model,base);
  return model;
}

const surfaceAxes=spec=>spec.structure?.surfaceAsymmetry?[]:
  [0,2].filter(axis=>spec.structure?.symmetry.includes(axis===0?'x':'z'));
export function withHeadDetail(mesh, edited) {
  const spec=mesh.head, base=baseHead(spec), dimensions=units(spec);
  edited=mirrorSurfaceChanges(base,edited,surfaceAxes(spec));
  const offsets=edited.points.map((p,i)=>p.map((n,axis)=>(n-base.points[i][axis])/dimensions[axis]))
    .map(delta=>delta.every(n=>Math.abs(n)<1e-10)?null:delta);
  const next={...spec,detail:{...spec.detail,[detailKey(spec)]:offsets}};
  validateHead(next);
  validateStructuralSurface(edited,base);
  bases.set(next,base);
  return {...edited,head:next};
}

export function copyHeadMesh(topology) {
  const {head,...baked}=topology;
  return JSON.parse(JSON.stringify(baked));
}
