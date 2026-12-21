import {dot, edgeKey, meshTriangles, normal, sub} from './mesh-topology.mjs';

const epsilon=1e-8;
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const segmentTriangle=(a,b,face)=>{
  const [v,w,x]=face, dir=sub(b,a), e=sub(w,v), f=sub(x,v);
  const p=cross(dir,f), det=dot(e,p);
  if(Math.abs(det)<epsilon)return false;
  const off=sub(a,v), u=dot(off,p)/det;
  if(u< -epsilon||u>1+epsilon)return false;
  const q=cross(off,e), t=dot(f,q)/det, j=dot(dir,q)/det;
  return j>=-epsilon&&u+j<=1+epsilon&&t>=-epsilon&&t<=1+epsilon;
};

function planarIntersection(a,b,n){
  const axis=n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
  const plane=p=>p.filter((_,i)=>i!==axis);
  const left=a.map(plane),right=b.map(plane);
  const orient=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const inside=(p,tri)=>{
    const sides=tri.map((q,i)=>orient(q,tri[(i+1)%3],p));
    return sides.every(v=>v>=-epsilon)||sides.every(v=>v<=epsilon);
  };
  if(left.some(p=>inside(p,right))||right.some(p=>inside(p,left)))return true;
  return left.some((a,i)=>right.some((c,j)=>{
    const b=left[(i+1)%3],d=right[(j+1)%3];
    return orient(a,b,c)*orient(a,b,d)<-(epsilon**2)&&orient(c,d,a)*orient(c,d,b)<-(epsilon**2);
  }));
}

function intersects(a,b){
  const n=cross(sub(a[1],a[0]),sub(a[2],a[0]));
  const length=Math.hypot(...n);
  if(b.every(p=>Math.abs(dot(sub(p,a[0]),n))<=epsilon*length))return planarIntersection(a,b,n);
  return a.some((p,i)=>segmentTriangle(p,a[(i+1)%3],b)) ||
    b.some((p,i)=>segmentTriangle(p,b[(i+1)%3],a));
}

const checked=new WeakMap();
export function validateStructuralSurface(mesh,reference=null) {
  if(reference&&mesh.faces.some((face,i)=>dot(normal(mesh,face),normal(reference,reference.faces[i]))<=epsilon)){
    throw new Error('The adjustment would invert a surface face.');
  }
  if(checked.get(mesh.points)?.has(mesh.faces))return mesh;
  const triangles=meshTriangles(mesh),edges=new Map(),neighbors=mesh.faces.map(()=>[]);
  let volume=0;
  for(const [index,face] of mesh.faces.entries()){
    face.forEach((a,i)=>{
      const b=face[(i+1)%face.length],key=edgeKey([a,b]),direction=a<b?1:-1,existing=edges.get(key);
      if(!existing){edges.set(key,{direction,index,paired:false});return;}
      if(existing.paired||existing.direction===direction)throw new Error('The surface has an inverted or non-manifold edge.');
      existing.paired=true;neighbors[index].push(existing.index);neighbors[existing.index].push(index);
    });
  }
  if(!mesh.faces.length||[...edges.values()].some(edge=>!edge.paired))throw new Error('The surface is open.');
  const remaining=[0],visited=new Set();
  while(remaining.length){
    const i=remaining.pop();
    if(!visited.has(i)){visited.add(i);remaining.push(...neighbors[i]);}
  }
  if(visited.size!==mesh.faces.length||new Set(mesh.faces.flat()).size!==mesh.points.length)throw new Error('The surface is disconnected.');

  const boxes=triangles.map(({ids})=>{
    const points=ids.map(i=>mesh.points[i]);
    volume+=dot(points[0],cross(points[1],points[2]));
    const bounds=[0,1,2].map(axis=>{
      const values=points.map(p=>p[axis]);
      return [Math.min(...values),Math.max(...values)];
    });
    return {ids,points,bounds};
  }).sort((a,b)=>a.bounds[1][0]-b.bounds[1][0]);
  if(volume<=epsilon)throw new Error('The surface volume is collapsed or inverted.');
  for(const [i,a] of boxes.entries()){
    for(let j=i+1;j<boxes.length;j++){
      const b=boxes[j];
      if(b.bounds[1][0]>a.bounds[1][1]+epsilon)break;
      if(a.bounds.some(([min,max],axis)=>min>b.bounds[axis][1]+epsilon||max<b.bounds[axis][0]-epsilon)||
          a.ids.some(id=>b.ids.includes(id)))continue;
      if(intersects(a.points,b.points))throw new Error('The adjustment would intersect the surface.');
    }
  }
  if(!checked.has(mesh.points))checked.set(mesh.points,new WeakSet());
  checked.get(mesh.points).add(mesh.faces);
  return mesh;
}
