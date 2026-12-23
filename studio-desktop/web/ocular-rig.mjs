// Canonical rigid eye control and nonlinear lid contact. All dimensions are
// in the original bind-space coordinates (before fit or stage placement).
export const directions=['left','right','up','down'];
export const gazeNames=s=>directions.map(d=>'Gaze '+s+' '+d);
export function facialControls(rig){
 return new Set([...rig.parts.flatMap(p=>(p.morphs??[]).map(m=>m.name)),...rig.nodes.flatMap(n=>n.gaze?gazeNames(n.gaze.side):[])]);
}
export function gazeAngles(g,weights){
 const v=d=>weights['Gaze '+g.side+' '+d]??0;
 return [(v('right')-v('left'))*g.yaw,-(v('up')-v('down'))*g.pitch];
}
export function gazeRotation(g,weights){
 const [y,x]=gazeAngles(g,weights).map(v=>v*Math.PI/360);
 return [Math.sin(x)*Math.cos(y),Math.cos(x)*Math.sin(y),-Math.sin(x)*Math.sin(y),Math.cos(x)*Math.cos(y)];
}
export function contactDepth(g,x,y){
 const rr=(g.radius*1.04)**2-(x-g.center[0])**2-(y-g.center[1])**2;
 return rr>0?g.center[2]+Math.sqrt(rr)+g.clearance:-Infinity;
}
export function morphedPoint(part,i,weights){
 return (part.morphs??[]).reduce((p,m)=>{
  const w=weights[m.name]??0;return w>0?p.map((v,k)=>v+m.deltas[i][k]*w):p;
 },part.points[i]);
}
// Shared roots and dependent lashes use an identical correction from the
// canonical source point, even under authored facial morphs or lid edits.
export function lidCorrections(rig,weights){
 const eyes=new Map(rig.nodes.filter(n=>n.gaze).map(n=>[n.gaze.side,n.gaze])),links=new Map(),result=new Map();
 for(const p of rig.parts)for(const e of p.lidContact??[]){
  const v=morphedPoint(p,e.index,weights),z=Math.max(0,contactDepth(eyes.get(e.side),v[0],v[1])-v[2]);
  let corrections=result.get(p);if(!corrections)result.set(p,corrections=new Map());
  corrections.set(e.index,z);links.set(p.surfaceGroup+'|'+p.surfaceLinks[e.index],z);
 }
 for(const p of rig.parts)if(p.lidAttachments){
  const a=p.lidAttachments;
  for(const root of a.roots){
   const z=links.get(a.surfaceGroup+'|'+root.lidLink)??0;if(!z)continue;
   let c=result.get(p);if(!c)result.set(p,c=new Map());
   for(let i=root.rootVertices[0];i<=root.tipVertex;i++)c.set(i,z);
  }
 }
 return result;
}
export function validateOcularRig(rig){
 const eyes=new Map(),error=()=>{throw Error('Invalid ocular globe or lid contact dependency.');};
 for(const [i,n] of rig.nodes.entries())if(n.gaze!==undefined){
  const g=n.gaze;
  if(!g||!['R','L'].includes(g.side)||eyes.has(g.side)||n.parent<0||rig.nodes[n.parent]?.name!=='head'||!Array.isArray(g.center)||g.center.length!==3||!g.center.every(Number.isFinite)||
    !Number.isFinite(g.radius)||g.radius<=0||g.radius>.5||!Number.isFinite(g.clearance)||g.clearance<0||g.clearance>g.radius*.15||
    ![g.yaw,g.pitch].every(v=>Number.isFinite(v)&&v>0&&v<=45))error();
  const skin=rig.skins.find(s=>s.joints.includes(i)),bind=skin?.bind[skin.joints.indexOf(i)];
  const parentBind=skin?.bind[skin.joints.indexOf(n.parent)];
  if(!bind||!parentBind||!Array.isArray(n.translation)||n.matrix||g.center.some((v,k)=>Math.abs(v+bind[12+k])>2e-6||Math.abs(n.translation[k]-v-parentBind[12+k])>2e-6))error();
  for(const role of ['eye_','iris_']){
   const p=rig.parts.find(p=>p.name===role+g.side),s=rig.skins[p?.skin];
   if(!p||!s||p.surfaceGroup!=='ocular-globe-'+g.side||(rig.materials[p.material]?.physicalSurface!=='ocular/1'&&rig.materials[p.material]?.traceUnlit!==true)||
    p.weights.some((w,k)=>w[0]!==1||w.slice(1).some(Boolean)||s.joints[p.joints[k][0]]!==i)||
    p.points.some(v=>Math.hypot(...v.map((x,k)=>x-g.center[k]))>g.radius*1.04+2e-6)||
    p.morphs?.some(m=>m.deltas.some(d=>d.some(Boolean))))error();
  }
  if(rig.parts.some(p=>p.morphs?.some(m=>gazeNames(g.side).includes(m.name))))error();
  const socket=rig.parts.find(p=>p.name==='orbital_socket_'+g.side);
  if(!socket||!socket.lidContact?.some(e=>e.side===g.side)||!socket.surfaceLinks)error();
  eyes.set(g.side,g);
 }
 const links=new Map(),contacted=new Set();
 for(const p of rig.parts){
  if(p.lidContact!==undefined&&(!Array.isArray(p.lidContact)||!p.surfaceLinks||!p.surfaceGroup))error();
  const map=new Map();
  for(const e of p.lidContact??[]){
   if(!e||!Number.isInteger(e.index)||e.index<0||e.index>=p.points.length||map.has(e.index)||!eyes.has(e.side))error();
   map.set(e.index,e.side);contacted.add(e.side);
  }
  for(const [i,link] of (p.surfaceLinks??[]).entries()){
   const key=p.surfaceGroup+'|'+link,side=map.get(i)??null;
   if(links.has(key)&&links.get(key)!==side)error();links.set(key,side);
  }
 }
 for(const side of eyes.keys())if(!contacted.has(side))error();
 for(const p of rig.parts)if(p.lidAttachments&&eyes.has(p.name?.at(-1))){
  const a=p.lidAttachments;
  if(a.roots.some(r=>links.get(a.surfaceGroup+'|'+r.lidLink)!==p.name.at(-1)))error();
 }
}
