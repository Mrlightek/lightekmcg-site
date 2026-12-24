import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {glamourVolumeProject,glamourSemanticActor} from '../web/glam-volume.mjs';
import {compileGlamCharacter} from '../web/glam-character.mjs';
import {sculptRoles} from '../web/glam-sculpt.mjs';
import {newGlamRecipe,newGlamFinish} from '../web/glam-schema.mjs';
import {validateRig,poseRigForObject} from '../web/stage3d-assets.mjs';
import {readProject} from '../web/project.mjs';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
Object.assign(globalThis,{Image,Path2D,document:{createElement:()=>createCanvas(1,1)}});
const [source,output,guide]=process.argv.slice(2),recipe=source==='public'?{...newGlamRecipe(),finish:newGlamFinish()}:JSON.parse(readFileSync(source));
if(guide==='generated-public'){
 // Generate independent synthetic contour inputs entirely from the built-in
 // original-style actor; no private reference measurements in the fixture.
 assert.equal(source,'public','Generated fixture must use the original public recipe');
 const actor=await glamourSemanticActor(await compileGlamCharacter(recipe),'Synthetic actor');
 const regions=actor.modelGuide.guide.regions.filter(r=>sculptRoles.includes(r.role)).map(r=>structuredClone(r));
 const nose=regions.find(r=>r.role==='nose').pivot;
 recipe.sculpt={schema:'glamour-sculpt/1',regions,noseHoop:{center:[nose[0]-.015,nose[1]+.005],radius:.005,tube:.0008}};
}else if(guide)recipe.sculpt=JSON.parse(readFileSync(guide));
const doc=await glamourVolumeProject(recipe,'glam-volume','Original glamour');
const o=doc.stage3d.objects[0],rig=o.rig,triangles=validateRig(rig),a=doc.reconstruction.facialAnatomy;
assert.ok(a.mouthConstruction&&a.neckConstruction&&a.gazeConstruction.schema==='wish-ocular-globe/1');
assert.ok(rig.parts.some(p=>p.name==='head'&&p.morphs.length>=3));assert.ok(new Set(rig.parts.flatMap(p=>(p.morphs??[]).map(m=>m.name))).size>=8);
assert.ok(doc.reconstruction.hairGroom&&rig.hairDynamics);
assert.equal(doc.reconstruction.glamour.sourcePixelsCopied,0);
assert.equal(doc.reconstruction.approval,'pending');
const group=rig.parts.filter(p=>p.surfaceGroup==='head+facial-anatomy+neck+trunk'),edges=new Map();
for(const p of group)for(let i=0;i<p.indices.length;i+=3)for(let k=0;k<3;k++){const a=p.points[p.indices[i+k]].join(','),b=p.points[p.indices[i+(k+1)%3]].join(','),key=[a,b].sort().join('|');edges.set(key,(edges.get(key)||0)+1);}
assert.ok(group.length>=10&&[...edges.values()].every(n=>n===2),'Anatomical shell must be manifold');
const head=rig.parts.find(p=>p.name==='head'),lo=[0,1,2].map(k=>Math.min(...head.points.map(p=>p[k]))),hi=[0,1,2].map(k=>Math.max(...head.points.map(p=>p[k])));
const close={azimuth:0,elevation:0,distance:Math.max(1.45,(hi[1]-lo[1])*o.height*4.0),targetX:(lo[0]+hi[0])/2*o.width,targetY:((lo[1]+hi[1])/2-rig.fit.bottom)*o.height,targetZ:hi[2]*o.depth*.35};
doc.duration=16;doc.shots=[0,45,90,135,180,-135,-90,-45].map((azimuth,i)=>({...doc.shots[0],id:'view-'+i,name:'Angle '+azimuth,start:i*2,focal:55,camera3d:{...close,azimuth}}));readProject(doc);
assert.equal(doc.reconstruction.glamour.faceOpening.length,4);
if(recipe.sculpt){const c=a.surfaceRefinement;assert.ok(c?.maximum<.02&&c.maximum<c.legacyMaximum*.1,'Cranial cap depth must remove the abrupt slope change');assert.ok(c.frontColumns>40&&triangles<=60000,'refine face within existing mesh budget');assert.deepEqual(a.complexion.featureRoles.sort(),['brow_L','brow_R','lower_lip','upper_lip']);
 for(const side of ['R','L']){const rim=rig.parts.find(p=>p.name==='lash_'+side),socket=rig.parts.find(p=>p.name==='orbital_socket_'+side),links=new Set(socket.surfaceLinks);assert.ok(rim.indices.length>0);for(let i=0;i<rim.indices.length;i+=3)assert.ok(rim.indices.slice(i,i+3).some(k=>links.has(rim.surfaceLinks[k])),'Liner must belong to the actual wet-eye rim');}
 assert.equal(doc.reconstruction.hairGroom.hairlineFit.length,17);assert.equal(doc.reconstruction.glamour.orbitalCoverage.length,14);assert.ok(doc.reconstruction.glamour.orbitalCoverage.every(a=>a.samples>500&&a.leaks===0));if(recipe.sculpt.noseHoop){
 const p=rig.parts.find(p=>p.name==='nose_hoop');assert.ok(p);
 const edges=new Map();let volume=0;
 for(let i=0;i<p.indices.length;i+=3){const [a,b,c]=p.indices.slice(i,i+3).map(k=>p.points[k]);volume+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);for(let j=0;j<3;j++){const e=[p.indices[i+j],p.indices[i+(j+1)%3]].sort((a,b)=>a-b).join(':');edges.set(e,(edges.get(e)||0)+1);}}
 assert.ok(volume>0&&[...edges.values()].every(n=>n===2),'nose hoop must be closed and outward wound');
 }}
mkdirSync(output,{recursive:true});writeFileSync(output+'/face-views.ltkstudio',JSON.stringify(doc));
const performance=structuredClone(doc);performance.duration=4;performance.shots=[{...performance.shots[0],id:'performance',name:'Jaw, gaze, blink, and articulation'}];
const keys=values=>values.map(([time,value])=>({time,value}));
const performer=performance.stage3d.objects[0];performer.clip=0;
performer.filmExpressions={'Jaw open':keys([[0,0],[.9,1],[1.8,0],[4,0]]),'Blink R':keys([[0,0],[1.8,1],[2.4,0],[4,0]]),'Blink L':keys([[0,0],[1.8,1],[2.4,0],[4,0]]),'Gaze R left':keys([[0,0],[2.7,1],[4,0]]),'Gaze L left':keys([[0,0],[2.7,1],[4,0]]),'Brow R':keys([[0,0],[2.7,.8],[4,0]]),'Brow L':keys([[0,0],[2.7,.7],[4,0]])};
readProject(performance);
const rest=poseRigForObject(performer,0),opened=poseRigForObject(performer,.9),lip=rig.parts.findIndex(p=>p.name==='lower_lip');
assert.ok(rest[lip].positions.some((v,i)=>Math.abs(v-opened[lip].positions[i])>.002),'Native posed lower lip must move');
let browGaps=null;
if(recipe.sculpt){
 const links=new Map();for(const [pi,p] of rig.parts.entries())if(p.surfaceGroup==='head+facial-anatomy+neck+trunk')for(const [vi,id] of p.surfaceLinks.entries())if(!links.has(id))links.set(id,[pi,vi]);
 const posed=[rest,opened,poseRigForObject(performer,2.7)];
 const posedPoint=(frame,pi,vi)=>{const at=rig.parts[pi].indices.indexOf(vi);assert.ok(at>=0);return frame[pi].positions.slice(at*3,at*3+3);};
 browGaps={fibers:0,maximum:0};
 for(const [side,brow] of Object.entries(a.browConstruction)){
  const pi=rig.parts.findIndex(p=>p.name==='eyebrow_fibers_'+side);assert.ok(pi>=0&&brow.fibers>=24);
  assert.ok(rig.parts[pi].morphs.some(m=>m.name==='Brow '+side));
  for(const root of brow.roots){
   browGaps.fibers++;
   for(const frame of posed){
    const expected=[0,1,2].map(axis=>root.triangle.reduce((sum,id,i)=>sum+root.weights[i]*posedPoint(frame,...links.get(id))[axis],0));
    const mean=[0,1,2].map(axis=>root.rootVertices.reduce((sum,id)=>sum+posedPoint(frame,pi,id)[axis]/3,0));
    const gap=Math.hypot(...expected.map((v,k)=>v-mean[k]));browGaps.maximum=Math.max(browGaps.maximum,gap);
   }
  }
 }
 assert.ok(browGaps.maximum<1e-5,'Brow fibers must follow actual posed shell triangles: '+JSON.stringify(browGaps));
}
writeFileSync(output+'/face-performance.ltkstudio',JSON.stringify(performance));writeFileSync(output+'/receipt.json',JSON.stringify({source:recipe.source,triangles,parts:rig.parts.length,joints:rig.nodes.length,weldedEdges:edges.size,sourcePixelsCopied:0,surfaceRefinement:a.surfaceRefinement??null,browGaps,lashFibers:Object.values(a.lashConstruction).reduce((s,x)=>s+x.fibers,0),hairlineFit:doc.reconstruction.hairGroom?.hairlineFit?.map(({confidence})=>confidence)??null,orbitalCoverage:doc.reconstruction.glamour.orbitalCoverage??null,angles:doc.shots.map(s=>s.camera3d.azimuth),approval:'pending'},null,2));
console.log('PASS',triangles,rig.parts.length,rig.nodes.length,edges.size);
