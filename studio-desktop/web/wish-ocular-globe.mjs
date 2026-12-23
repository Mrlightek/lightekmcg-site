// A closed spherical scleral shell with an anterior corneal/iris section.
// The two editable sections share canonical vertices and a single eye joint.
const round=v=>Math.round(v*1e6)/1e6;
const mix=(a,b,t)=>a+(b-a)*t;
export function ocularGlobe(side,g,irisRadius,j,material){
 const N=24,a=Math.asin(Math.min(.78,irisRadius/g.radius));
 const levels=[a*.33,a*.66,a,mix(a,Math.PI/2,.36),mix(a,Math.PI/2,.70),Math.PI/2,Math.PI*2/3,Math.PI*5/6];
 const points=[],normals=[],uvs=[],links=[],rings=[];
 function add(theta,phi,link,back=false){
  const x=Math.sin(theta)*Math.cos(phi),y=Math.sin(theta)*Math.sin(phi),z=Math.cos(theta);
  const cornea=theta<a?g.radius*.032*(1-(Math.sin(theta)/Math.sin(a))**2)**2:0;
  const p=[g.center[0]+g.radius*x,g.center[1]+g.radius*y,g.center[2]+g.radius*z+cornea].map(round);
  // Analytical corneal dome gradient blends continuously into the sclera.
  const k=theta<a?4*.032*(1-(Math.sin(theta)/Math.sin(a))**2)/(Math.sin(a)**2):0;
  const n=[x*(1+k*z),y*(1+k*z),z],l=Math.hypot(...n);
  const index=points.length;points.push(p);normals.push(n.map(v=>round(v/l)));
  uvs.push([(back?.75:.25)+.24*x,.5-.48*y]);links.push(link??index);return index;
 }
 const pole=add(0,0);
 for(const t of levels)rings.push(Array.from({length:N},(_,i)=>add(t,2*Math.PI*i/N)));
 const equator=rings[5],rearEquator=equator.map((k,i)=>add(Math.PI/2,2*Math.PI*i/N,k,true));
 // Rear rings require their own UV chart, not a second painted pupil.
 for(let r=6;r<rings.length;r++)for(let i=0;i<N;i++)uvs[rings[r][i]][0]+=.5;
 const rear=add(Math.PI,0,undefined,true),iris=[],sclera=[];
 for(let i=0;i<N;i++){
  const q=(i+1)%N;iris.push(pole,rings[0][i],rings[0][q]);
  for(let r=0;r<rings.length-1;r++){
   const a=r===5?rearEquator:rings[r],b=rings[r+1],f=r<2?iris:sclera;
   f.push(a[i],b[i],b[q],a[i],b[q],a[q]);
  }
  sclera.push(rings.at(-1)[i],rear,rings.at(-1)[q]);
 }
 const part=(role,indices)=>{
  const used=[...new Set(indices)],map=new Map(used.map((v,i)=>[v,i]));
  return {part:{name:role+'_'+side,node:0,skin:0,surfaceGroup:'ocular-globe-'+side,surfaceLinks:used.map(i=>links[i]),
   points:used.map(i=>points[i]),normals:used.map(i=>normals[i]),uv:used.map(i=>uvs[i]),indices:indices.map(i=>map.get(i)),
   joints:used.map(()=>[j,j,j,j]),weights:used.map(()=>[1,0,0,0])},material};
 };
 return [part('eye',sclera),part('iris',iris)];
}
