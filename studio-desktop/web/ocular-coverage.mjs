// Camera-independent orbital containment audit, evaluated in actual bind-space
// meshes. The aperture boundary is the canonical seam of the facial and
// interior socket surfaces, not an arbitrary painted bounding rectangle.
const eps=1e-8;
function hull(points){
 const p=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const chain=q=>{const out=[];for(const v of q){while(out.length>1&&cross(out.at(-2),out.at(-1),v)<=eps)out.pop();out.push(v);}return out;};
 return [...chain(p).slice(0,-1),...chain(p.reverse()).slice(0,-1)];
}
const inHull=(h,p,tol)=>h.every((a,i)=>{const b=h[(i+1)%h.length],dx=b[0]-a[0],dy=b[1]-a[1];return dx*(p[1]-a[1])-dy*(p[0]-a[0])>=-tol*Math.hypot(dx,dy);});
function triangles(parts,project){
 return parts.flatMap(p=>{const points=p.points.map(project),out=[];for(let i=0;i<p.indices.length;i+=3){
 const [a,b,c]=p.indices.slice(i,i+3).map(j=>points[j]);
 const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<eps)continue;
 out.push({a,b,c,den,l:Math.min(a[0],b[0],c[0]),r:Math.max(a[0],b[0],c[0]),t:Math.min(a[1],b[1],c[1]),v:Math.max(a[1],b[1],c[1])});}return out;});
}
function depth(tris,x,y){
 let z=-Infinity;
 for(const {a,b,c,den,l,r,t,v} of tris){
  if(x<l||x>r||y<t||y>v)continue;
  const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/den,w=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/den;
  if(u>=-eps&&w>=-eps&&u+w<=1+eps)z=Math.max(z,u*a[2]+w*b[2]+(1-u-w)*c[2]);
 }
 return z;
}
export function auditOrbitalCoverage(rig,angles=[0,30,-30,60,-60,90,-90]){
 const skin=rig.parts.filter(p=>p.surfaceGroup==='head+facial-anatomy+neck+trunk'),result=[];
 for(const side of ['R','L']){
  const socket=skin.find(p=>p.name==='orbital_socket_'+side),eye=rig.parts.filter(p=>p.surfaceGroup==='ocular-globe-'+side);
  if(!socket||!eye.length)continue;
  const skinLinks=new Set(skin.filter(p=>p!==socket).flatMap(p=>p.surfaceLinks));
  const rim=socket.points.filter((p,i)=>skinLinks.has(socket.surfaceLinks[i]));
  const radius=rig.nodes.find(n=>n.gaze?.side===side)?.gaze.radius;
  if(!radius||rim.length<8)throw Error('Orbital aperture dependencies missing.');
  for(const angle of angles){
   const a=angle*Math.PI/180,s=Math.sin(a),c=Math.cos(a),project=([x,y,z])=>[c*x-s*z,y,s*x+c*z];
   const boundary=hull(rim.map(project)),eyeTri=triangles(eye,project),skinTri=triangles(skin,project);
   const l=Math.min(...eyeTri.map(t=>t.l)),r=Math.max(...eyeTri.map(t=>t.r)),t=Math.min(...eyeTri.map(q=>q.t)),v=Math.max(...eyeTri.map(q=>q.v));
   let samples=0,exposed=0,leaks=0,maximum=0,worst=null;
   for(let j=0;j<32;j++)for(let i=0;i<32;i++){
    const x=l+(r-l)*(i+.5)/32,y=t+(v-t)*(j+.5)/32,z=depth(eyeTri,x,y);if(!Number.isFinite(z))continue;samples++;
    const cover=depth(skinTri,x,y);if(z<=cover+radius*.012)continue;exposed++;
    if(!inHull(boundary,[x,y],radius*.025)){leaks++;const gap=Number.isFinite(cover)?z-cover:radius;if(gap>maximum){maximum=gap;worst=[x,y,z,Number.isFinite(cover)?cover:null];}}
   }
   result.push({side,angle,samples,exposed,leaks,maximum:Math.round(maximum*1e6)/1e6,worst});
  }
 }
 return result;
}
