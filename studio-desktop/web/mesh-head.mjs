import {contourRing, loftContours} from './mesh-contours.mjs';
import {emptyMesh, meshEdit, meshTriangles} from './mesh-topology.mjs';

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
    rings:reference.map(([y,rx,rz,z]) => ({x:0,y,z,rx,rz}))};
}

const extent = (points, axis) => {
  let lo = Infinity, hi = -Infinity;
  for (const p of points) { lo = Math.min(lo,p[axis]); hi = Math.max(hi,p[axis]); }
  return hi - lo;
};
const detailKey = spec => spec.samples + ':' + spec.subdivisions;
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
  spec.rings.forEach((ring,i) => {
    validateValues(ring,contourDimensions);
    if (i && ring.y - spec.rings[i-1].y < .00999) throw new Error('Keep contours in ascending Y order, at least 0.01 apart.');
    if (ring.knots !== undefined && (!Array.isArray(ring.knots) || ring.knots.length !== 4 ||
      ring.knots.some(k => !k || ['p','in','out'].some(part => !vector(k[part],64))))) {
      throw new Error('A Head contour needs four valid Bézier knots and handles.');
    }
  });
  if (spec.detail !== undefined && (!spec.detail || typeof spec.detail !== 'object' || Array.isArray(spec.detail) ||
      Object.entries(spec.detail).some(([key,offsets]) => {
        const [samples,subdivisions] = key.split(':').map(Number);
        return key !== samples + ':' + subdivisions || !Number.isInteger(samples) || samples<8 || samples>48 ||
          samples%4 || !Number.isInteger(subdivisions) || subdivisions<0 || subdivisions>2 ||
          !Array.isArray(offsets) || offsets.length>6000 || offsets.some(offset=>offset !== null && !vector(offset,64));
      }))) throw new Error('Invalid Head surface edits.');
  return spec;
}

function vector(p, limit) {
  return Array.isArray(p) && p.length === 3 && p.every(n=>Number.isFinite(n) && Math.abs(n)<=limit);
}

function transforms(spec) {
  const xBounds = spec.rings.flatMap(r => [r.x-r.rx,r.x+r.rx]);
  const zBounds = spec.rings.flatMap(r => [r.z-r.rz,r.z+r.rz]);
  const spans = [Math.max(...xBounds)-Math.min(...xBounds),spec.rings[6].y-spec.rings[0].y,Math.max(...zBounds)-Math.min(...zBounds)];
  const gain = units(spec).map((n,i) => n / spans[i]);
  return spec.rings.map(r => ({
    center:[r.x,r.y,r.z].map((n,i)=>n*gain[i]),
    size:[r.rx,1,r.rz].map((n,i)=>n*gain[i])
  }));
}

export function headWithContour(spec, index, curve) {
  const {center,size} = transforms(spec)[index];
  const knots = curve.knots.map(k=>Object.fromEntries(['p','in','out']
    .map(part=>[part,k[part].map((n,i)=>(n-center[i])/size[i])])));
  return {...spec,rings:spec.rings.map((r,i)=>i===index?{...r,knots}:r)};
}

// The cached base is the existing contour -> loft -> subdivide -> smooth pipeline.
const bases = new WeakMap();
function baseHead(spec) {
  if (bases.has(spec)) return bases.get(spec);
  validateHead(spec);
  const curves = transforms(spec).map(({center,size},i) => {
    const template = spec.rings[i].knots;
    if (!template) return contourRing(center,size[0],size[2]);
    return {closed:true,knots:template.map(k=>Object.fromEntries(['p','in','out']
      .map(part=>[part,k[part].map((n,axis)=>center[axis]+n*size[axis])])))};
  });
  let surface = loftContours({...emptyMesh(),curves},curves,spec.samples,true);
  for (let level=0;level<spec.subdivisions;level++) surface=meshEdit(surface,'subdivide-all');
  if (spec.smoothing>0) {
    const smoothed=meshEdit(surface,'smooth',surface.points.map((_,i)=>i),[],'vertex',{strength:spec.smoothing});
    const ratios=[0,1,2].map(axis=>extent(surface.points,axis)/extent(smoothed.points,axis));
    surface=meshEdit(smoothed,'scale-all',[],ratios);
  }
  bases.set(spec,surface);
  return surface;
}

export function buildHead(spec = newHead()) {
  const base = baseHead(spec);
  const offsets = spec.detail?.[detailKey(spec)];
  if (offsets && offsets.length !== base.points.length) throw new Error('Head surface edits do not match the current resolution.');
  const dimensions = units(spec);
  const points = offsets ? base.points.map((p,i)=>p.map((n,axis)=>n+(offsets[i]?.[axis]??0)*dimensions[axis])) : base.points;
  const model = {...base,points,head:spec};
  meshTriangles(model);
  return model;
}

export function withHeadDetail(mesh, edited) {
  const spec=mesh.head, base=baseHead(spec), dimensions=units(spec);
  const offsets=edited.points.map((p,i)=>p.map((n,axis)=>(n-base.points[i][axis])/dimensions[axis]))
    .map(delta=>delta.every(n=>Math.abs(n)<1e-10)?null:delta);
  const next={...spec,detail:{...spec.detail,[detailKey(spec)]:offsets}};
  validateHead(next);
  bases.set(next,base);
  return {...edited,head:next};
}

export function copyHeadMesh(topology) {
  const {head,...baked}=topology;
  return JSON.parse(JSON.stringify(baked));
}
