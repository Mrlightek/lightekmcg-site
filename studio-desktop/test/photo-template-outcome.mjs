import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
Object.assign(globalThis,{document:{createElement:()=>createCanvas(1,1)},Image,Path2D});
const {prepareTemplatePhoto,renderTemplateIllustration,rigTemplateIllustration,decodeSRGB,encodeSRGB,linear709ToACEScg}=await import('../web/photo-template.mjs');
const {shellyTemplateProfile}=await import('../web/photo-template-profile.mjs');
const {drawChibi,chibiArtSources,validateChibiRig}=await import('../web/chibi-rig.mjs');
const {defaultRig,blankProject,readProject,validateActor}=await import('../web/project.mjs');
const [out,photo,guideFile,nativeIntakeFile,customArt,customProfile]=process.argv.slice(2);if(!out)throw Error('Output directory required');mkdirSync(out,{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex'),png=a=>Buffer.from(a.split(',')[1],'base64'),write=(n,b)=>writeFileSync(join(out,n),b),json=(n,v)=>write(n,JSON.stringify(v,null,2));
async function image(b){const im=new Image();im.src=b;await im.decode();return im;}
const fixture=createCanvas(600,800),g=fixture.getContext('2d');g.fillStyle='#3e4f6d';g.fillRect(0,0,600,800);
const slots=['skin_tone','hair_base','dress_primary','dress_accent','metal_gold','lip_tone'];
const colors=['#b66d4a','#a7753e','#27242a','#bb965c','#c7a258','#a65457'];
const guide={silhouette:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]],samples:{}};
slots.forEach((k,i)=>{const x=128+i%3*172,y=220+Math.floor(i/3)*300;g.fillStyle=colors[i];g.fillRect(x-48,y-48,96,96);guide.samples[k]=[[x/600,y/800]];});
let frame=g.getImageData(0,0,600,800),profile=guide;
if(photo){const im=await image(readFileSync(photo)),c=createCanvas(im.naturalWidth,im.naturalHeight),gc=c.getContext('2d');gc.drawImage(im,0,0);frame=gc.getImageData(0,0,c.width,c.height);profile=JSON.parse(readFileSync(guideFile));}
assert.ok(Math.abs(encodeSRGB(decodeSRGB(.5))-.5)<1e-10);
assert.ok(linear709ToACEScg([.5,.5,.5]).every(v=>Math.abs(v-.5)<1e-6));
let intake=prepareTemplatePhoto(frame,profile);if(nativeIntakeFile){const n=JSON.parse(readFileSync(nativeIntakeFile));assert.match(n.colorProvider,/OpenImageIO.*OpenColorIO/);assert.ok(n.roundtripMaxError<.003);intake={...n,normalized:'data:image/png;base64,'+readFileSync(join(nativeIntakeFile,'../normalized.png')).toString('base64')};}write('normalized.png',png(intake.normalized));json('swatches.json',intake.swatches);
const chip=createCanvas(720,slots.length*78),cg=chip.getContext('2d');cg.fillStyle='#17202c';cg.fillRect(0,0,720,chip.height);cg.font='22px sans-serif';
slots.forEach((k,i)=>{const y=i*78;cg.fillStyle=intake.swatches[k].display;cg.fillRect(16,y+12,95,54);cg.fillStyle='#f7f8fa';cg.fillText(k.replaceAll('_',' ')+'   '+intake.swatches[k].display,135,y+42);});write('swatches.png',chip.toBuffer('image/png'));
const preset=JSON.parse(readFileSync(new URL('../web/assets/production/photo-template-preset.json',import.meta.url)));
const template=customProfile?JSON.parse(readFileSync(customProfile)):shellyTemplateProfile;const tmpl=await image(readFileSync(customArt??new URL('../web/assets/production/shelly.webp',import.meta.url))),c=createCanvas(tmpl.naturalWidth,tmpl.naturalHeight);c.getContext('2d').drawImage(tmpl,0,0);const art=c.toDataURL('image/png');
const illustration=await renderTemplateIllustration(art,template,preset,intake,{},customArt?{}:{geometry:true,palette:true});
write('illustration.png',png(illustration.art));json('trace.json',illustration.trace);json('resolved-preset.json',illustration.resolved.preset);json('materialx-payload.json',illustration.resolved.materialx);json('ozz-config.json',illustration.resolved.ozz);
if(customArt)assert.equal(illustration.art,art);else assert.ok(illustration.receipt.materialPixels.skin_tone>1000&&illustration.receipt.materialPixels.dress_primary>1000&&illustration.receipt.materialPixels.hair_base>1000);
assert.equal(illustration.receipt.originalPhotoPixelsCopied,0);
if(!photo){
 const alternate=structuredClone(intake);alternate.swatches.skin_tone.rec709=[.08,.03,.02];alternate.swatches.skin_tone.acescg=linear709ToACEScg(alternate.swatches.skin_tone.rec709);
 const second=await renderTemplateIllustration(art,template,preset,alternate,{},{geometry:true,palette:true});assert.notEqual(hash(png(second.art)),hash(png(illustration.art)));
 const sized=structuredClone(preset);sized.proportion_sliders.head_scale=1.95;const third=await renderTemplateIllustration(art,template,sized,intake,{},{geometry:true,palette:true});assert.notEqual(hash(png(third.art)),hash(png(illustration.art)));assert.notDeepEqual(third.trace.parts[0].pivot,illustration.trace.parts[0].pivot);
}
const result=await rigTemplateIllustration(illustration),rig=validateChibiRig(result.rig);
assert.equal(rig.parts.length,template.trace.parts.length+1);
assert.equal(result.receipt.expressionVariants,16);
const images=new Map();for(const a of chibiArtSources(rig))if(!images.has(a))images.set(a,await image(a));
function render(t){const c=createCanvas(rig.canvas.w,rig.canvas.h);drawChibi(c.getContext('2d'),rig,images,c.width,c.height,t);return c.toBuffer('image/png');}
const neutral=render(0),blink=render(.83),pose=render(1.45);assert.notEqual(hash(neutral),hash(blink));assert.notEqual(hash(neutral),hash(pose));
write('neutral.png',neutral);write('blink.png',blink);write('pose.png',pose);
const actor={id:'photo-template',name:'Photo template',art:result.art,mouth:[.5,.24],mouthWidth:.12,voice:'warm',x:.5,depth:1.05,rig:defaultRig(),chibiRig:rig,layerMode:'flat'};validateActor(actor);
const project=blankProject({title:'Photo template performance'});project.duration=3;project.actors=[actor];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:actor.id}];readProject(project);
json('character.ltkactor',{format:'lightek.actor',version:1,character:actor});json('performance.ltkstudio',project);
const descriptor=Object.getOwnPropertyDescriptor(Image.prototype,'src');class LocalImage extends Image{set src(v){super.src=typeof v==='string'&&v.startsWith('./assets/')?readFileSync(new URL('../web/'+v.slice(2),import.meta.url)):v;}get src(){return descriptor.get.call(this);}}
globalThis.Image=LocalImage;
const {loadArt,stage}=await import('../web/scene.mjs'),reopened=JSON.parse(readFileSync(join(out,'performance.ltkstudio')));readProject(reopened);await loadArt(reopened);
const stageCanvas=createCanvas(1920,1080),hashes=new Set();for(const [i,t] of [0,.83,1.45,2.35].entries()){stage(stageCanvas,reopened,t,null,false,true);const b=stageCanvas.toBuffer('image/png');hashes.add(hash(b));write('stage-'+i+'.png',b);}assert.ok(hashes.size>=2);
const receipt={...result.receipt,technical:'pass',stageFrames:hashes.size,resolution:[1920,1080],actualBlinkPixels:true,actualPosePixels:true,embeddedProjectReopened:true,artistic:customArt?'explicit supplied-art calibration; not independent benchmark evidence':'not benchmark accepted; template wardrobe and identity are retained'};
json('receipt.json',receipt);console.log(JSON.stringify(receipt));
