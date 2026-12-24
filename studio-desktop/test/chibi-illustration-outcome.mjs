import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;globalThis.Path2D=Path2D;
const {traceIllustration}=await import('../web/chibi-layered.mjs');const {addIllustratedExpressions}=await import('../web/photo-chibi.mjs');
const {drawChibi,chibiArtSources,validateChibiRig}=await import('../web/chibi-rig.mjs');const {defaultRig,blankProject,readProject,validateActor}=await import('../web/project.mjs');
const [out,photo,guideFile]=process.argv.slice(2);if(!out)throw Error('Choose evidence directory.');mkdirSync(out,{recursive:true});
const fixture=createCanvas(256,384),fg=fixture.getContext('2d');const rect=(x,y,w,h,c)=>{fg.fillStyle=c;fg.fillRect(x,y,w,h);};
rect(70,130,116,180,'#382131');rect(70,30,116,112,'#a86946');rect(85,60,33,18,'#202020');rect(138,60,33,18,'#202020');rect(109,104,38,14,'#8f4142');rect(65,24,125,20,'#8d5b34');
const poly=(name,parent,z,pivot,x,y,X,Y)=>({name,parent,z,pivot,polygon:[[x,y],[X,y],[X,Y],[x,Y]]});
let art=fixture.toDataURL('image/png'),guide={root:'torso',root_z:10,root_pivot:[128,200],alpha_floor:2,joint_overlap:5,seam_overlap:3,parts:[poly('eye_l','head',38,[101,69],84,59,119,79),poly('eye_r','head',38,[154,69],137,59,172,79),poly('mouth','head',40,[128,111],108,103,148,119),poly('hair_front','head',45,[128,36],65,24,190,45),poly('head','torso',30,[128,133],70,30,186,142)]};
if(photo){const im=new Image();im.src=readFileSync(photo);await im.decode();const c=createCanvas(im.naturalWidth,im.naturalHeight);c.getContext('2d').drawImage(im,0,0);art=c.toDataURL('image/png');guide=JSON.parse(readFileSync(guideFile));}
const raw=await traceIllustration(art,guide),result=await addIllustratedExpressions(art,raw,guide),rig=validateChibiRig(result.rig);
assert.equal(result.receipt.expressionVariants,16);assert.equal(rig.parts.length,guide.parts.length+1);
const images=new Map();for(const a of chibiArtSources(rig))if(!images.has(a)){const im=new Image();im.src=a;await im.decode();images.set(a,im);}
const hash=b=>createHash('sha256').update(b).digest('hex'),render=t=>{const c=createCanvas(rig.canvas.w,rig.canvas.h);drawChibi(c.getContext('2d'),rig,images,c.width,c.height,t);return c.toBuffer('image/png');};
const rest=render(0),blink=render(.83),pose=render(1.45);assert.notEqual(hash(rest),hash(blink));assert.notEqual(hash(rest),hash(pose));
writeFileSync(join(out,'neutral.png'),rest);writeFileSync(join(out,'blink.png'),blink);writeFileSync(join(out,'pose.png'),pose);
const actor={id:'illustrated-chibi',name:'Layered illustrated chibi',art:result.art,mouth:[.5,.24],mouthWidth:.12,voice:'warm',x:.5,depth:1.05,rig:defaultRig(),chibiRig:rig,layerMode:'flat'};validateActor(actor);
const project=blankProject({title:'Illustrated chibi performance'});project.duration=3;project.actors=[actor];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:actor.id}];readProject(project);
writeFileSync(join(out,'character.ltkactor'),JSON.stringify({format:'lightek.actor',version:1,character:actor}));writeFileSync(join(out,'performance.ltkstudio'),JSON.stringify(project));
// Exercise the production stage with the serialized project, not a mock actor.
const descriptor=Object.getOwnPropertyDescriptor(Image.prototype,'src');
class LocalImage extends Image{set src(v){super.src=typeof v==='string'&&v.startsWith('./assets/')?readFileSync(new URL('../web/'+v.slice(2),import.meta.url)):v;}get src(){return descriptor.get.call(this);}}
globalThis.Image=LocalImage;
const {loadArt,stage}=await import('../web/scene.mjs');const reopened=JSON.parse(readFileSync(join(out,'performance.ltkstudio'),'utf8'));readProject(reopened);await loadArt(reopened);
const stageCanvas=createCanvas(1920,1080),stageHashes=new Set();for(const [i,t] of [0,.83,1.45,2.35].entries()){stage(stageCanvas,reopened,t,null,false,true);const b=stageCanvas.toBuffer('image/png');stageHashes.add(hash(b));writeFileSync(join(out,'stage-'+i+'.png'),b);}
assert.ok(stageHashes.size>=2,'stage must show actual performance changes');
const receipt={...result.receipt,parts:rig.parts.length,stageResolution:[1920,1080],stageFrames:stageHashes.size,actualPosePixels:true,actualBlinkPixels:true,technical:'pass',artistic:'requires human review'};
writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
