import assert from 'node:assert/strict';
import {contourKnot,smoothContour} from '../web/mesh-contours.mjs';
import {constructionDefaults,detachTraceConstruction,refreshTraceConstruction,setTraceConstruction} from '../web/mesh-trace-construction.mjs';
import {bakeTraceSurface,traceSurfaceDefaults,traceSurfaceMapping,traceTriangleUVs,validateTraceSurface} from '../web/mesh-trace-surface.mjs';
import {newTracingSheet} from '../web/mesh-tracing.mjs';
import {newWorkplane} from '../web/mesh-workplanes.mjs';

const outline=smoothContour({closed:true,knots:[[-.4,0],[0,-.55],[.4,0],[0,.55]].map(p=>contourKnot([...p,0]))});
const samples=[[-.25,-.18],[-.25,.18],[.25,-.18],[.25,.18]];
const sheet=newTracingSheet();
const registered={...sheet,layers:sheet.layers.map(layer=>{
  if(layer.kind==='outline')return {...layer,paths:[outline]};
  if(layer.kind==='stipple')return {...layer,dots:samples.map(([x,y])=>({p:[x,y,0],radius:.02,ink:y>0?195:40}))};
  if(layer.kind==='pigment')return {...layer,dots:samples.map(([x,y])=>({p:[x,y,0],radius:.02,ink:x<0?'#557730':'#98a94f'}))};
  return layer;
})};
const plane={...newWorkplane(1),rotation:[14,37,22],axes:'XZ',sheets:{0:registered}};
const source={points:[],edges:[],faces:[],workplanes:{units:'m',nextId:2,planes:[plane]}};
const spec={...constructionDefaults,smoothing:0};
const build=(mesh,params=spec)=>refreshTraceConstruction(setTraceConstruction(mesh,1,0,params,'finish'),mesh);
const mesh={...build(source),traceSurface:{...traceSurfaceDefaults,appearance:'smooth',light:'reference'}};
validateTraceSurface(mesh);
const mapping=traceSurfaceMapping(mesh), atlas=bakeTraceSurface(mapping);
const pixel=(map,u,v)=>{
  const i=(Math.floor(v*map.height)*map.width+Math.floor(u*map.width))*4;
  return Array.from(map.bytes.slice(i,i+4));
};
assert.ok(pixel(atlas,.19,.48)[0]<pixel(atlas,.81,.48)[0]);
assert.ok(pixel(atlas,.19,.48)[0]<pixel(atlas,.50,.48)[0]);
assert.ok(pixel(atlas,.81,.48)[0]>pixel(atlas,.50,.48)[0]);
assert.ok(atlas.bytes.every((n,i)=>i%4!==3||n===255));
assert.deepEqual(bakeTraceSurface(mapping),atlas);
assert.equal(traceTriangleUVs(mesh,mapping).length,mesh.faces.length*6);

const wider=build(mesh,{...spec,width:1.4,height:1.6,depth:.23});
const revised=traceSurfaceMapping(wider);
for(let i=0;i<mapping.uv.length;i++)for(let axis=0;axis<2;axis++)
  assert.ok(Math.abs(mapping.uv[i][axis]-revised.uv[i][axis])<1e-9);
assert.deepEqual(bakeTraceSurface(revised),atlas);

const styles=(appearance,light='reference')=>traceSurfaceMapping({...mesh,traceSurface:{...mesh.traceSurface,appearance,light}});
assert.notDeepEqual(bakeTraceSurface(styles('smooth','studio')).bytes,atlas.bytes);
const values=bakeTraceSurface(styles('values'));
const gray=pixel(values,.5,.22);
assert.equal(gray[0],gray[1]);
assert.ok(gray[0]>pixel(values,.5,.78)[0]);
const dots=bakeTraceSurface(styles('points'));
assert.deepEqual(pixel(dots,.5,.5),[157,164,165,255]);
assert.notDeepEqual(pixel(dots,.19,.34),[157,164,165,255]);

function editInk(kind,ink){
  const layers=registered.layers.map(layer=>layer.kind!==kind?layer:
    {...layer,dots:layer.dots.map((dot,i)=>i?dot:{...dot,ink})});
  return {...mesh,workplanes:{...mesh.workplanes,planes:[{...plane,sheets:{0:{...registered,layers}}}]}};
}
assert.notDeepEqual(bakeTraceSurface(traceSurfaceMapping(editInk('pigment','#a65a42'))).bytes,atlas.bytes);
const modifiedValue=editInk('stipple',230);
assert.deepEqual(bakeTraceSurface(traceSurfaceMapping(modifiedValue)),atlas);
modifiedValue.traceSurface={...modifiedValue.traceSurface,appearance:'values'};
assert.notDeepEqual(bakeTraceSurface(traceSurfaceMapping(modifiedValue)).bytes,values.bytes);
const moved={...plane,origin:[.03,.11,-.08],rotation:[25,52,12]};
const aligned=refreshTraceConstruction({...mesh,workplanes:{...mesh.workplanes,planes:[moved]}},mesh);
traceSurfaceMapping(aligned).uv.forEach((uv,i)=>uv.forEach((n,k)=>assert.ok(Math.abs(n-mapping.uv[i][k])<1e-9)));

const detached=detachTraceConstruction(mesh);
validateTraceSurface(detached);
assert.deepEqual(traceSurfaceMapping(detached).uv,mapping.uv);
assert.deepEqual(bakeTraceSurface(traceSurfaceMapping(JSON.parse(JSON.stringify(mesh)))),atlas);
assert.throws(()=>validateTraceSurface({...mesh,traceSurface:{...mesh.traceSurface,valueStrength:2}}),/Invalid linked trace surface/);
console.log('Registered UVs, continuous and pointillist pigment, stipple values, resize, detach and save round-trip passed.');

const veins=[[[0,-.5],[0,.5]],[[-.24,.31],[0,.10],[.24,.31]]].map(points=>({
  kind:'line',closed:false,width:.016,knots:points.map(p=>contourKnot([...p,0]))
}));
const detailedSheet={...registered,layers:registered.layers.map(layer=>layer.kind==='outline'?
  {...layer,paths:[outline,...veins]}:layer)};
const detailedPlane={...plane,sheets:{0:detailedSheet}};
const detailSettings={detailPaths:'drawn',detailWidth:1.4,detailColor:'#e9e9a2',detailRelief:.4,valueStrength:0};
const detailed={...mesh,workplanes:{...mesh.workplanes,planes:[detailedPlane]},traceSurface:{...mesh.traceSurface,...detailSettings}};
const detailAtlas=model=>bakeTraceSurface(traceSurfaceMapping(model));
const unlit=detailAtlas(detailed);
const lit=detailAtlas({...detailed,traceSurface:{...detailed.traceSurface,light:'studio'}});
assert.ok(pixel(unlit,.5,.45)[0]>205);
assert.ok(pixel(unlit,.35,.314)[0]>205);
assert.deepEqual(pixel(unlit,.12,.52),pixel(atlas,.12,.52));
assert.deepEqual(lit.bytes,unlit.bytes,'relief is separate from pigmentation');
assert.ok(lit.normalBytes.some((n,i)=>i%4===0&&n!==128));
assert.notDeepEqual(lit.previewBytes,lit.bytes);
assert.equal(unlit.normalBytes,undefined);
const styleAtlas=update=>detailAtlas({...detailed,traceSurface:{...detailed.traceSurface,...update}});
assert.notDeepEqual(styleAtlas({detailWidth:2.2}).bytes,unlit.bytes);
assert.notDeepEqual(styleAtlas({detailColor:'#abc369'}).bytes,unlit.bytes);
assert.equal(styleAtlas({light:'studio',detailRelief:0}).normalBytes,undefined);
assert.deepEqual(detailAtlas(build(detailed,{...spec,width:1.1,depth:.18})),unlit);
const outlineEdit={...outline,knots:outline.knots.map((knot,i)=>i!==0?knot:
  Object.fromEntries(Object.entries(knot).map(([part,[x,y,z]])=>[part,[x-.06,y,z]])))};
const reshapedPlane={...detailedPlane,sheets:{0:{...detailedSheet,layers:detailedSheet.layers.map(layer=>
  layer.kind==='outline'?{...layer,paths:[outlineEdit,...veins]}:layer)}}};
const reshape=refreshTraceConstruction({...detailed,workplanes:{...mesh.workplanes,planes:[reshapedPlane]}},detailed);
const reshapeMapping=traceSurfaceMapping(reshape);
const centerU=.5-reshapeMapping.bounds[0].mid/reshapeMapping.bounds[0].size;
assert.ok(pixel(detailAtlas(reshape),centerU,.45)[0]>205);
assert.deepEqual(reshapedPlane.sheets[0].layers.find(l=>l.kind==='outline').paths.slice(1),veins);
console.log('Vein registration, independent relief, color and thickness, resize and contour edits passed.');
