import assert from 'node:assert/strict';
import {automationDefaults,buildTraceCurves,colorTrace,pigmentTrace,referenceUV,foregroundPixels,rasterPoint,referenceSignature,stippleSignature,
  stippleTrace,traceBoundaries,traceRaster} from '../web/mesh-trace-automation.mjs';
import {changeTracingLayer,newTracingSheet,useTracingOutline,validateTracingSheet} from '../web/mesh-tracing.mjs';
import {emptyMesh} from '../web/mesh-topology.mjs';

const width=128,height=96;
function bitmap(transparent=false){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const foreground=x>=20&&x<108&&y>=12&&y<84&&!(x>=72&&x<90&&y>=30&&y<50);
    let rgb=foreground?[106,141,72]:[248,244,232];
    if(foreground&&x<63)rgb=[24,67,42];
    if(foreground&&y>=51&&y<55)rgb=[220,196,118];
    data.set([...rgb,foreground||!transparent?255:0],4*(y*width+x));
  }
  return traceRaster(width,height,data);
}
const raster=bitmap(), image={src:'fixture',width:1.6,aspect:4/3,u:.13,v:-.17};
const result=traceBoundaries(raster);
assert.ok(result.paths.some(p=>p.type==='boundary'));
assert.ok(result.paths.some(p=>p.type==='hole'));
assert.ok(result.paths.some(p=>p.type==='detail'));
assert.deepEqual(traceBoundaries(raster),result);
assert.deepEqual(foregroundPixels(bitmap(true)),result.mask);
const bounds=result.paths.find(path=>path.type==='boundary');
assert.equal(Math.min(...bounds.points.map(p=>p[0])),20);
assert.deepEqual(rasterPoint(raster,image,[width/2,height/2]),[.13,-.17,0]);

const curves=buildTraceCurves(raster,image,result);
assert.ok(curves.every(c=>c.kind==='bezier'&&c.knots.length<=32));
const dots=stippleTrace(raster,image,result.mask);
assert.deepEqual(stippleTrace(raster,image,result.mask),dots);
assert.ok(dots.filter(d=>d.p[0]<image.u).length>dots.filter(d=>d.p[0]>image.u).length);
const colored=colorTrace(raster,image,dots);
assert.deepEqual(colored.map(d=>d.p),dots.map(d=>d.p));
assert.deepEqual(colored.map(d=>d.radius),dots.map(d=>d.radius));
assert.ok(colored.some(d=>d.ink==='#18432a'));
assert.ok(colored.some(d=>d.ink==='#6a8d48'));
assert.throws(()=>colorTrace(raster,image,[{p:[8,0,0],radius:.1}]),/outside the reference/);
assert.notEqual(referenceSignature(image),referenceSignature({...image,u:.14}));
assert.equal(referenceSignature(image),referenceSignature({...image,opacity:.2}));
assert.equal(stippleSignature(dots),stippleSignature(colored));
assert.notEqual(stippleSignature(dots),stippleSignature(dots.slice(1)));

let sheet=changeTracingLayer(newTracingSheet(),'outline',{paths:curves});
sheet=changeTracingLayer(sheet,'stipple',{dots});
sheet=changeTracingLayer(sheet,'pigment',{dots:colored});
assert.doesNotThrow(()=>validateTracingSheet(sheet,()=>{}));
const mesh=useTracingOutline(emptyMesh(),sheet,([x,y,z])=>[x,y,z+.3],'generated','1:0');
assert.equal(mesh.curves.length,curves.length);
const transferred=useTracingOutline(mesh,sheet,([x,y,z])=>[x,y,z+.4],'generated','1:0');
assert.equal(transferred.curves.length,mesh.curves.length);
assert.equal(transferred.curves[0].knots[0].p[2],.4);
assert.throws(()=>traceRaster(3,3,new Uint8ClampedArray(35)),/pixel array/);
assert.throws(()=>traceBoundaries(traceRaster(8,8,new Uint8ClampedArray(256))),/No reference boundary/);
console.log('Deterministic exterior, holes, internal edges, tonal density, exact RGB registration, and native refresh passed.');

const focus={...automationDefaults,focusX:35,focusY:50,focusSize:30,dotSize:.6};
const concentrated=stippleTrace(raster,image,result.mask,1,focus);
const rightZone=dot=>referenceUV(image,dot.p)[0]>.56;
assert.deepEqual(concentrated.filter(rightZone).map(d=>d.p),dots.filter(rightZone).map(d=>d.p));
assert.ok(concentrated.filter(rightZone)[0].radius<dots.filter(rightZone)[0].radius);
assert.ok(concentrated.length>dots.length);
assert.ok(pigmentTrace(raster,image,dots,{...automationDefaults,pointDensity:1.7}).length>dots.length);
assert.ok(pigmentTrace(raster,image,dots,{...automationDefaults,pointDensity:.5}).length<dots.length);

const interrupted=new Uint8ClampedArray(width*height*4);
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const inside=x>=10&&x<118&&y>=10&&y<86;
  const contrast=.12+.88*Math.min(1,Math.max(0,Math.abs(x-64)-1)/10);
  const value=inside?Math.round(202-Math.exp(-((y-43)**2)/2)*106*contrast):0;
  interrupted.set([value,value,value,inside?255:0],4*(y*width+x));
}
const interruptedRaster=traceRaster(width,height,interrupted);
const lengths=connect=>traceBoundaries(interruptedRaster,{detail:18,connect}).paths
  .filter(path=>path.type==='detail').map(path=>path.points.length);
assert.ok(Math.max(...lengths(8))>1.8*Math.max(...lengths(0)));
assert.equal(lengths(8).length,2);
console.log('Localized dot sampling, independent pointillism density and connected weak features passed.');
