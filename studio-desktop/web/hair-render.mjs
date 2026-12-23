// Render-only microbundle groom. Nothing here writes to the editable rig.
// The first swept UV shell is the canonical guide (other shell fibers are
// viewport-only). Sample that *posed* shell so all mesh/rig edits propagate.
const TAU=Math.PI*2, GOLD=2.399963229728653;
const add=(a,b,s=1)=>a.map((v,k)=>v+b[k]*s),sub=(a,b)=>add(a,b,-1);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=a=>Math.hypot(...a),unit=a=>{const l=len(a);return l>1e-12?a.map(v=>v/l):[0,1,0];};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),frac=x=>x-Math.floor(x);
const noise=(seed,n)=>((Math.imul(seed+n*977,1664525)+1013904223)>>>0)/4294967296;
const eligible=name=>/^hair_(?:back|front|curl)(?:_lock_\d+)?$|^hair_(?:crown|temple_sweep|edge)_\d+$/.test(name??'');
export function guideRows(part){
 if(!eligible(part.name)||!Array.isArray(part.uv)||part.uv.length!==part.points.length)return null;
 const uv=part.uv;if(!uv.length||uv[0][1]!==0)return null;
 const rows=[];let i=1,last=0;
 while(i<uv.length&&uv[i][1]<1){
  const t=uv[i][1],row=[];if(!(t>last&&t<1))return null;
  while(i<uv.length&&uv[i][1]===t)row.push(i++);
  const sides=row.length-1;
  if(sides<4||sides>16||sides%2||row.some((v,k)=>Math.abs(uv[v][0]-k/sides)>1e-6))return null;
  if(rows.length&&sides!==rows[0].length)return null;
  rows.push(row.slice(0,-1));last=t;
 }
 return rows.length>=3&&i<uv.length&&uv[i][1]===1?{rows,start:0,end:i}:null;
}
export function groomPlan(rig,quality='cinematic',scale=1){
 if(!rig.hairDynamics||quality==='guide')return [];
 if(!['cinematic','detail'].includes(quality))throw Error('Invalid hair render quality.');
 return rig.parts.flatMap((p,index)=>{
  if(!eligible(p.name))return [];
  const guide=guideRows(p);if(!guide)throw Error("Hair guide topology changed; rebuild groom: "+p.name);
  const edge=p.name.startsWith('hair_edge'),crown=/^hair_(crown|temple)/.test(p.name);
  const count=Math.max(1,Math.floor((edge?16:crown?112:164)*(quality==='detail'?.55:1)*scale));
  const segments=edge?10:crown?20:30;
  return [{index,guide,count,segments,seed:(index+1)*7919,triangles:count*segments*8}];
 });
}
export function groomScale(objects){
 // A stage-wide bound, independent of character count; preserve proportion.
 const count=objects.reduce((n,o)=>n+groomPlan(o.rig??{},o.hairPreview??'guide').reduce((s,v)=>s+v.triangles,0),0);
 const scale=Math.min(1,1_200_000/Math.max(1,count));
 if(objects.reduce((n,o)=>n+groomPlan(o.rig??{},o.hairPreview??'guide',scale).reduce((s,v)=>s+v.triangles,0),0)>1_200_000)throw Error("Render groom exceeds stage fiber budget.");
 return scale;
}
function controls(points,guide){
 const rows=guide.rows.map(row=>{
  const c=[0,0,0],a=[0,0,0],b=[0,0,0];
  row.forEach((id,j)=>{const p=points[id],th=TAU*j/row.length;for(let k=0;k<3;k++){c[k]+=p[k]/row.length;a[k]+=p[k]*Math.cos(th)*2/row.length;b[k]+=p[k]*Math.sin(th)*2/row.length;}});
  return [c,a,b];
 });
 const endpoint=(id,ref)=>[points[id],ref[1].map(v=>v*.24),ref[2].map(v=>v*.24)];
 return [endpoint(guide.start,rows[0]),...rows,endpoint(guide.end,rows.at(-1))];
}
function spline(rows,t){
 const q=t*(rows.length-1),i=Math.min(rows.length-2,Math.floor(q)),u=q-i,u2=u*u,u3=u2*u;
 const p=rows[Math.max(0,i-1)],a=rows[i],b=rows[i+1],n=rows[Math.min(rows.length-1,i+2)];
 return a.map((v,j)=>v.map((x,k)=>.5*((2*x)+(-p[j][k]+b[j][k])*u+(2*p[j][k]-5*x+4*b[j][k]-n[j][k])*u2+(-p[j][k]+3*x-3*b[j][k]+n[j][k])*u3)));
}
// The physical strands are tapered four-sided microbundles, with independent
// roots, phase and length. A polygonal fiber is a rendering approximation,
// not a simulated individual human hair.
export function fiberMesh(points,plan){
 const {guide,count,segments,seed}=plan,rows=controls(points,guide),sides=4,stride=segments+1;
 const vertices=new Float32Array(count*stride*sides*3),normals=new Float32Array(vertices.length),uv=new Float32Array(count*stride*sides*2),indices=new Uint32Array(count*segments*sides*6);
 let at=0;
 for(let f=0;f<count;f++){
  const rnd=noise(seed,f),r=Math.sqrt((f+.5)/count),angle=f*GOLD+seed*.017;
  // Four out of five bundles lie near the surface, with independently
  // staggered ends. The remaining interior fibers soften sparse silhouettes.
  const outer=f%5!==0,radial=outer?.72+.33*r:.12+.60*r,begin=.002+.024*noise(seed+11,f),end=.88+.12*noise(seed+37,f);
  const path=[],radius=[],ref=[],ts=[];
  for(let j=0;j<=segments;j++){
   const u=j/segments,t=begin+(end-begin)*u,[c,a,b]=spline(rows,t),th=angle+.09*Math.sin(TAU*t*1.25+rnd*TAU)+.035*Math.sin(TAU*t*3+angle);
   const flare=1+.045*Math.sin(Math.PI*u)*Math.sin(TAU*u*2+angle);
   path.push(add(add(c,a,Math.cos(th)*radial*flare),b,Math.sin(th)*radial*flare));
   ref.push(add(a,b,.31));ts.push(t);
   radius.push(Math.sqrt(Math.max(1e-14,len(a)*len(b))/count)*(outer?.69+.23*rnd:.83+.27*rnd)*Math.max(.06,Math.min(1,u*18,(1-u)*5+.06)));
  }
  for(let j=0;j<=segments;j++){
   const t=unit(sub(path[Math.min(j+1,segments)],path[Math.max(0,j-1)])),a=unit(cross(t,ref[j])),b=unit(cross(t,a));
   for(let k=0;k<sides;k++){
    const th=TAU*k/sides,n=add(a,b,0).map((v,m)=>v*Math.cos(th)+b[m]*Math.sin(th)),v=add(path[j],n,radius[j]),id=(f*stride+j)*sides+k;
    vertices.set(v,id*3);normals.set(n,id*3);uv.set([clamp(.025+.95*noise(seed+73,f)+.0008*k,.001,.999),ts[j]],id*2);
    if(j<segments){const q=(f*stride+j)*sides+(k+1)%sides;indices.set([id,q,id+sides,q,q+sides,id+sides],at);at+=6;}
   }
  }
 }
 return {vertices,normals,uv,indices};
}
export function fiberInterleaved(mesh){
 const {vertices,normals,uv,indices}=mesh,out=new Float32Array(indices.length*8);
 for(let i=0;i<indices.length;i++){const j=indices[i];out.set(vertices.subarray(j*3,j*3+3),i*8);out.set(normals.subarray(j*3,j*3+3),i*8+3);out.set(uv.subarray(j*2,j*2+2),i*8+6);}
 return out;
}
