// Structural rules resolve to local frames consumed by the existing contour/mesh operations.
export const axes = ['x','y','z'];
const indexOf = axis => axes.indexOf(axis);
const zero = [0,0,0];
const finite = (value,label) => {
  if (!Number.isFinite(value)) throw new Error('Invalid structural ' + label + '.');
  return value;
};
const unit = axis => {
  const index = indexOf(axis);
  if (index < 0) throw new Error('Unknown structural axis.');
  return index;
};
const anchor = name => {
  const value = {min:-.5,center:0,max:.5}[name ?? 'center'];
  if (!Number.isFinite(value)) throw new Error('Unknown structural anchor.');
  return value;
};

export function resolveStructure(root, components) {
  if (!Array.isArray(root.dimensions) || root.dimensions.length !== 3 ||
      root.dimensions.some(n=>!Number.isFinite(n)||n<=0)) throw new Error('Invalid parent dimensions.');
  const origin = root.center ?? zero, orientation = root.orientation ?? zero;
  if (![origin,orientation].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))) {
    throw new Error('Invalid parent frame.');
  }
  const definitions = new Map();
  for (const component of components) {
    if (!component?.id || component.id==='root' || definitions.has(component.id)) throw new Error('Component IDs must be unique.');
    definitions.set(component.id,component);
  }
  const result = new Map([['root',{dimensions:root.dimensions,center:origin,orientation}]]);
  const resolving=new Set();
  function visit(id) {
    if (result.has(id)) return result.get(id);
    if (resolving.has(id)) throw new Error('Circular component relationship.');
    const node=definitions.get(id);
    if (!node) throw new Error('Unknown structural component: '+id+'.');
    resolving.add(id);
    const parentId=node.parent ?? 'root', parent=visit(parentId);
    const overrides=node.override ?? {};
    const measure=(rule,axis,fallback) => {
      if (rule===undefined) return fallback;
      if (typeof rule==='number') return finite(rule,'measurement');
      if (rule.mode==='absolute') return finite(rule.value,'measurement');
      if (rule.mode!=='relative') throw new Error('Unknown structural measurement mode.');
      return visit(rule.ref ?? parentId).dimensions[unit(rule.axis ?? axis)]*finite(rule.value,'proportion');
    };
    const dimensions=axes.map((axis,i)=>{
      const rule=node.dimensions?.[axis], size=measure(overrides.dimensions?.[axis] ?? rule,axis,parent.dimensions[i]);
      const min=rule?.min ?? 0, max=rule?.max ?? Infinity;
      if(!Number.isFinite(min)||min<0||!(max>=min)||!Number.isFinite(size)||size<0) throw new Error('Invalid component dimension or bounds.');
      return Math.min(max,Math.max(min,size));
    });
    const center=axes.map((axis,i)=>{
      const rule=node.position?.[axis];
      if (overrides.position?.[axis]!==undefined) return finite(overrides.position[axis],'position override');
      if (typeof rule==='number') return finite(rule,'position');
      if (rule?.mode==='absolute') return finite(rule.value,'position');
      return visit(rule?.ref ?? parentId).center[i] +
        (rule ? anchor(rule.anchor)*visit(rule.ref ?? parentId).dimensions[i]-anchor(rule.self)*dimensions[i] : 0) +
        measure(rule?.offset,axis,0);
    });
    const rotation=axes.map((axis,i)=>{
      const setting=overrides.orientation?.[axis] ?? node.orientation?.[axis];
      if (typeof setting==='number') return finite(setting,'orientation');
      if (setting?.mode==='absolute') return finite(setting.value,'orientation');
      return (setting ? visit(setting.ref ?? parentId) : parent).orientation[i] +
        finite(setting?.value ?? 0,'orientation offset');
    });
    for(const axis of node.symmetry ?? root.symmetry ?? []){
      const i=unit(axis);
      if (!overrides.breakSymmetry?.includes(axis)) center[i]=parent.center[i];
    }
    resolving.delete(id);
    const worldCenter=node.space==='parent'?
      rotateStructuralPoint(center.map((n,i)=>n-parent.center[i]),parent.orientation).map((n,i)=>n+parent.center[i]):center;
    const relativeRotation=axes.map(axis=>overrides.orientation?.[axis]??node.orientation?.[axis]);
    let worldRotation=rotation;
    if(relativeRotation.every(setting=>setting===undefined||
        (typeof setting==='object'&&setting.mode!=='absolute'&&(setting.ref??parentId)===parentId))){
      const local=relativeRotation.map(setting=>setting?.value??0);
      if(local.some(Boolean)&&parent.orientation.some(Boolean))worldRotation=composeOrientation(parent.orientation,local);
    }
    const frame={dimensions,center:worldCenter,orientation:worldRotation};
    result.set(id,frame);
    return frame;
  }
  for (const id of definitions.keys()) visit(id);
  return result;
}

export function rotateStructuralPoint(point,orientation,inverse=false) {
  let p=[...point];
  for(const i of inverse?[2,1,0]:[0,1,2]){
    const a=orientation[i]*Math.PI/180*(inverse?-1:1);
    const j=(i+1)%3,k=(i+2)%3;
    const c=Math.cos(a),s=Math.sin(a);
    [p[j],p[k]]=[c*p[j]-s*p[k],s*p[j]+c*p[k]];
  }
  return p;
}

function composeOrientation(parent,local) {
  const [x,y,z]=[[1,0,0],[0,1,0],[0,0,1]].map(point=>
    rotateStructuralPoint(rotateStructuralPoint(point,local),parent));
  const pitch=Math.asin(Math.max(-1,Math.min(1,-x[2])));
  const roll=Math.abs(Math.cos(pitch))>1e-8?Math.atan2(y[2],z[2]):0;
  const yaw=roll===0&&Math.abs(Math.cos(pitch))<=1e-8?Math.atan2(-y[0],y[1]):Math.atan2(x[1],x[0]);
  return [roll,pitch,yaw].map(radians=>radians*180/Math.PI);
}

// Monotone Hermite interpolation follows neighboring samples without overshooting a span.
export function smoothStructuralSpan(previous,start,end,next,t,strength=1) {
  const slope=(a,b)=>a*b>0?2*a*b/(a+b):0;
  return start.map((a,i)=>{
    const b=end[i], delta=b-a;
    const m0=slope(a-(previous?.[i]??a-delta),delta);
    const m1=slope(delta,(next?.[i]??b+delta)-b);
    const tt=t*t, ttt=tt*t;
    const cubic=(2*ttt-3*tt+1)*a+(ttt-2*tt+t)*m0+(-2*ttt+3*tt)*b+(ttt-tt)*m1;
    return a+delta*t+(cubic-a-delta*t)*strength;
  });
}

export function checkContourSeparation(rows, axis='y', gap=1e-5) {
  const i=unit(axis);
  for(let row=1;row<rows.length;row++){
    const before=Math.max(...rows[row-1].map(p=>p[i])), after=Math.min(...rows[row].map(p=>p[i]));
    if(after-before<gap) throw new Error('Neighboring contour bands intersect. Separate the contours or reduce tilt.');
  }
}
