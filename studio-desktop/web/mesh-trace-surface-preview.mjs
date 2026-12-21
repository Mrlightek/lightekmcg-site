// Affine UV preview for the existing modeling canvas. Stage uses the same
// atlas and coordinates with perspective-correct interpolation on the GPU.
export function paintTraceTriangle(ctx,atlas,uv,xy,shade){
  const [a,b,c]=uv.map(([u,v])=>[u*atlas.width,v*atlas.height]);
  const u=b[0]-a[0],v=b[1]-a[1],s=c[0]-a[0],t=c[1]-a[1];
  const det=u*t-s*v;
  const at=(axis,max)=>Math.min(max-1,Math.floor((a[axis]+b[axis]+c[axis])/3));
  const i=(at(1,atlas.height)*atlas.width+at(0,atlas.width))*4;
  const rgb=Array.from(atlas.bytes.subarray(i,i+3),n=>Math.round(n*shade));
  ctx.fillStyle='rgb('+rgb.join(',')+')';
  ctx.fill();
  if(Math.abs(det)<1e-5)return;
  const [p,q,r]=xy;
  const x=q[0]-p[0],y=q[1]-p[1],z=r[0]-p[0],w=r[1]-p[1];
  const m=(x*t-z*v)/det,n=(y*t-w*v)/det,k=(z*u-x*s)/det,l=(w*u-y*s)/det;
  ctx.save();ctx.clip();
  ctx.save();ctx.transform(m,n,k,l,p[0]-m*a[0]-k*a[1],p[1]-n*a[0]-l*a[1]);
  ctx.drawImage(atlas.canvas,0,0);
  ctx.restore();
  if(shade<1){
    ctx.fillStyle='rgba(0,0,0,'+(1-shade)+')';ctx.fill();
  }
  ctx.restore();
}
