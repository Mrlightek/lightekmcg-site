import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;
const {traceIllustration,importAuthoredLayers,samplePhotoPalette}=await import('../web/chibi-layered.mjs');
const {drawChibi,chibiMatrices,importChibiDirectory,validateChibiRig,setChibiKey}=await import('../web/chibi-rig.mjs');
const [out,source,profilePath,photoPath]=process.argv.slice(2);
if(!out)throw Error('Choose evidence directory.');
mkdirSync(out,{recursive:true});
const data=p=>'data:image/png;base64,'+p.toString('base64');
const png=c=>c.toDataURL('image/png');
const fromPath=p=>data(readFileSync(p));
const image=async a=>{const im=new Image();im.src=a;await im.decode();return im;};
const save=(path,a)=>writeFileSync(join(out,path),Buffer.from(a.split(',')[1],'base64'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const w=240,h=360, fixture=createCanvas(w,h),g=fixture.getContext('2d');
// Public original artwork independently painted, including concealed portions.
const definitions=[
 ['hair_back','head',0,[120,60],[65,15,110,145],'#b9762e'],
 ['leg_l','torso',5,[97,230],[78,216,36,121],'#bd724d'],
 ['leg_r','torso',5,[143,230],[126,216,36,121],'#bd724d'],
 ['torso',null,10,[120,210],[75,119,90,126],'#221d29'],
 ['arm_l','torso',20,[80,134],[49,126,37,105],'#bd724d'],
 ['arm_r','torso',20,[160,134],[154,126,37,105],'#bd724d'],
 ['head','torso',30,[120,125],[82,42,76,94],'#d89767'],
 ['hair_front','head',40,[120,42],[68,22,33,113],'#e8a853']
];
const layers=new Map(),manifest={canvas:[w,h],parts:definitions.map(([name,parent,z,pivot,box,color])=>{
 const c=createCanvas(w,h),cx=c.getContext('2d');cx.fillStyle=color;cx.fillRect(...box);
 layers.set(name+'.png',png(c));g.drawImage(c,0,0);
 return {name,parent,z,pivot,file:name+'.png',x:0,y:0};
})};
const authoredFolder=join(out,'authored-folder');mkdirSync(authoredFolder,{recursive:true});
writeFileSync(join(authoredFolder,'rig.json'),JSON.stringify(manifest));
for(const [name,art] of layers)writeFileSync(join(authoredFolder,name),Buffer.from(art.split(',')[1],'base64'));
const fakeFiles=[{name:'rig.json',size:JSON.stringify(manifest).length,text:async()=>JSON.stringify(manifest)},...Array.from(layers,([name,art])=>({name,size:Buffer.from(art.split(',')[1],'base64').length,art}))];
const imported=await importChibiDirectory(fakeFiles,async file=>file.art);
assert.equal(imported.rig.parts.length,8);
assert.equal(imported.rig.meta.concealedSurfaces,'unknown; completeness of supplied layers is not automatically verified');
const actual=await image(imported.art), compare=createCanvas(w,h), cg=compare.getContext('2d');cg.drawImage(actual,0,0);
assert.deepEqual(cg.getImageData(0,0,w,h).data,g.getImageData(0,0,w,h).data,'neutral full-canvas composition exact');
assert.equal(imported.rig.parts.find(p=>p.name==='head').x,82);
assert.equal(imported.rig.parts.find(p=>p.name==='head').w,76);
const trim=createCanvas(76,94);trim.getContext('2d').drawImage(fixture,82,42,76,94,0,0,76,94);
const cropped=structuredClone(manifest);const head=cropped.parts.find(p=>p.name==='head');head.x=82;head.y=42;head.file='head_cropped.png';
const cropImport=await importAuthoredLayers(cropped,async file=>file==='head_cropped.png'?png(trim):layers.get(file));
assert.equal(cropImport.rig.parts.find(p=>p.name==='head').x,82);
const bad=structuredClone(manifest);bad.parts[0].parent='hair_back';await assert.rejects(importAuthoredLayers(bad,k=>layers.get(k)),/Cyclic/);
const traversal=structuredClone(manifest);traversal.parts[0].file='../hair_back.png';await assert.rejects(importAuthoredLayers(traversal,k=>layers.get(k)),/Invalid layer/);
const blank=createCanvas(40,40);await assert.rejects(importAuthoredLayers(manifest,k=>k==='head.png'?png(blank):layers.get(k)),/no visible/);
await assert.rejects(importAuthoredLayers({...manifest,canvas:[64,64]},k=>layers.get(k)),/pivot|canvas|parent/);
const synthetic={root:'torso',root_z:10,root_pivot:[120,210],alpha_floor:8,joint_overlap:12,parts:definitions.filter(p=>['head','leg_l','leg_r','arm_l','arm_r'].includes(p[0])).map(([name,parent,z,pivot,[x,y,a,b]])=>({name,parent,z,pivot,polygon:[[x,y],[x+a,y],[x+a,y+b],[x,y+b]]}))};
const trace=await traceIllustration(png(fixture),synthetic);
assert.equal(trace.receipt.sourcePixels,trace.receipt.assignedPixels);
assert.ok(trace.receipt.underlapPixels>0);assert.ok(trace.receipt.seamSupportPixels>0);
assert.equal(trace.rig.meta.concealedSurfaces,'not reconstructed; visible-pixel joint and seam overlap only');
const invalid=structuredClone(synthetic);invalid.parts[0].polygon=[[0,0],[4,0],[0,4]];
await assert.rejects(traceIllustration(png(fixture),invalid),/own visible/);
const opaque=createCanvas(w,h);opaque.getContext('2d').fillRect(0,0,w,h);
await assert.rejects(traceIllustration(png(opaque),synthetic),/background/);
const swatch=samplePhotoPalette(g.getImageData(0,0,w,h),{hair:[75,50]},4);
assert.equal(swatch.hair,'#e8a853');assert.throws(()=>samplePhotoPalette(g.getImageData(0,0,w,h),{skin:[0,0]},4),/outside/);
save('fixture.png',png(fixture));writeFileSync(join(out,'fixture-profile.json'),JSON.stringify({canvas:[w,h],rig:synthetic}));
const result=source?await (async()=>{
 const cfg=JSON.parse(readFileSync(profilePath));let palette={};
 if(photoPath){
  const im=new Image();im.src=readFileSync(photoPath);await im.decode();
  const p=createCanvas(im.naturalWidth,im.naturalHeight),ctx=p.getContext('2d');ctx.drawImage(im,0,0);
  palette=samplePhotoPalette(ctx.getImageData(0,0,p.width,p.height),cfg.spec.points,cfg.spec.patch_radius);
  writeFileSync(join(out,'photo-palette.json'),JSON.stringify({schema:'chibi-palette/1',colors:palette,sourceSHA256:hash(readFileSync(photoPath)),points:cfg.spec.points},null,2));
 }
 return traceIllustration(fromPath(source),cfg,palette);
})():trace;
validateChibiRig(result.rig);
const saved=JSON.parse(JSON.stringify(result.rig));saved.clips=[{name:'pose_check',start:0,duration:2.01}];
validateChibiRig(saved);
assert.notDeepEqual(chibiMatrices(saved,0).get('head'),chibiMatrices(saved,1).get('head'));
const moved=JSON.parse(JSON.stringify(saved));setChibiKey(moved,'arm_l','rotate',1,[4]);assert.notDeepEqual(chibiMatrices(moved,1).get('arm_l'),chibiMatrices(saved,1).get('arm_l'));
const artMap=new Map();for(const p of saved.parts)artMap.set(p.art,await image(p.art));
const {w:W,h:H}=saved.canvas,frames=createCanvas(1920,1080),fc=frames.getContext('2d'),scale=Math.min(1920/W,1080/H)*.92;
let before,atOne;
const folder=join(out,'frames');mkdirSync(folder,{recursive:true});
for(let i=0;i<=48;i++){
 fc.clearRect(0,0,1920,1080);fc.fillStyle='#252f3e';fc.fillRect(0,0,1920,1080);
 fc.save();fc.translate((1920-W*scale)/2,(1080-H*scale)/2);drawChibi(fc,saved,artMap,W*scale,H*scale,i/24);fc.restore();
 const buffer=frames.toBuffer('image/png');if(i===0){before=hash(buffer);writeFileSync(join(out,'neutral.png'),buffer);}if(i===24){atOne=hash(buffer);writeFileSync(join(out,'posed.png'),buffer);}
 writeFileSync(join(folder,'frame-'+String(i).padStart(3,'0')+'.png'),buffer);
}
assert.notEqual(before,atOne);
const actor={id:'layered-wdd',name:'Layered character',art:result.art,mouth:[.5,.24],mouthWidth:.12,voice:'warm',x:.5,depth:1.05,rig:{},chibiRig:saved,layerMode:'flat'};
const {defaultRig,blankProject,readProject,validateActor}=await import('../web/project.mjs');
actor.rig=defaultRig();validateActor(actor);
const actorFile={format:'lightek.actor',version:1,character:actor};
writeFileSync(join(out,'character.ltkactor'),JSON.stringify(actorFile));
const project=blankProject({title:'Layered WDD performance'});project.duration=2.1;project.actors=[actor];
project.shots=[{id:'master',name:'Master',start:0,focal:35,target:actor.id}];readProject(project);
writeFileSync(join(out,'performance.ltkstudio'),JSON.stringify(project));
writeFileSync(join(out,'actor-raw.json'),JSON.stringify(actor));
writeFileSync(join(out,'rig.chibirig'),JSON.stringify(saved));save('composite.png',result.art);
const exportFolder=join(out,'layer-folder');mkdirSync(exportFolder,{recursive:true});
const exported={sourceKind:'traced-cutout',canvas:[W,H],parts:saved.parts.map(p=>{
 const bone=saved.bones.find(b=>b.name===p.bone),file=p.name+'.png';writeFileSync(join(exportFolder,file),Buffer.from(p.art.split(',')[1],'base64'));return {name:p.name,parent:bone.parent,pivot:bone.pivot,z:p.z,x:p.x,y:p.y,file};
})};
writeFileSync(join(exportFolder,'rig.json'),JSON.stringify(exported,null,2));
const reimport=await importAuthoredLayers(exported,async f=>data(readFileSync(join(exportFolder,f))));
assert.equal(reimport.rig.parts.length,saved.parts.length);assert.equal(reimport.rig.meta.concealedSurfaces,'not reconstructed; imported cutout');
const two=await image(reimport.art),check=createCanvas(W,H);check.getContext('2d').drawImage(two,0,0);
const first=await image(result.art),original=createCanvas(W,H);original.getContext('2d').drawImage(first,0,0);
assert.deepEqual(check.getContext('2d').getImageData(0,0,W,H).data,original.getContext('2d').getImageData(0,0,W,H).data,'exported and reopened neutral pixels');
// Same production stage function; only the raster implementation is Skia.
const srcDescriptor=Object.getOwnPropertyDescriptor(Image.prototype,'src');
class LocalImage extends Image {set src(v){super.src=typeof v==='string'&&v.startsWith('./assets/')?readFileSync(new URL('../web/'+v.slice(2),import.meta.url)):v;} get src(){return srcDescriptor.get.call(this);}}
globalThis.Image=LocalImage;
const {loadArt,stage}=await import('../web/scene.mjs');await loadArt(project);
const stageFolder=join(out,'stage-frames');mkdirSync(stageFolder,{recursive:true});const stageHashes=new Set();
for(let i=0;i<48;i++){stage(frames,project,i/24,null,false,true);const b=frames.toBuffer('image/png');stageHashes.add(hash(b));writeFileSync(join(stageFolder,'frame-'+String(i).padStart(3,'0')+'.png'),b);}
assert.ok(stageHashes.size>24,'Studio scene stage must show real animation');
const receipt={...result.receipt,stageFrames:48,uniqueStageFrames:stageHashes.size,authoredImportParts:imported.rig.parts.length,authoredImportExactPixels:w*h,neutralHash:before,poseHash:atOne,frameCount:49,rate:24,dimensions:[1920,1080],reopened:true,sourceSHA256:source?hash(readFileSync(source)):null};
writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
