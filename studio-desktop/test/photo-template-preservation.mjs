// WDD: compare actual independent layer composite with its untouched source.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const {createCanvas,Image,Path2D}=createRequire(import.meta.url)('@napi-rs/canvas');
Object.assign(globalThis,{document:{createElement:()=>createCanvas(1,1)},Image,Path2D});
const {builtinPhotoTemplates}=await import('../web/photo-template-profile.mjs');
const {renderTemplateIllustration,rigTemplateIllustration}=await import('../web/photo-template.mjs');
const {drawChibi,chibiArtSources,validateChibiRig}=await import('../web/chibi-rig.mjs');
const {defaultRig,blankProject,readProject,validateActor}=await import('../web/project.mjs');
const [out,customArt,customProfile]=process.argv.slice(2);assert.ok(out);mkdirSync(out,{recursive:true});
const preset=JSON.parse(readFileSync(new URL('../web/assets/production/photo-template-preset.json',import.meta.url)));
const builtin=builtinPhotoTemplates.find(t=>t.id==='nia');
const profile=customProfile?JSON.parse(readFileSync(customProfile)):builtin.profile;
async function img(src){const im=new Image();im.src=src;await im.decode();return im;}
const input=readFileSync(customArt??new URL('../web/'+builtin.url.slice(2),import.meta.url)),source=await img(input),w=source.naturalWidth,h=source.naturalHeight,c=createCanvas(w,h);c.getContext('2d').drawImage(source,0,0);
const art=customArt?'data:image/png;base64,'+input.toString('base64'):c.toDataURL('image/png');
const intentionallyWrong={...preset,proportion_sliders:{...preset.proportion_sliders,head_scale:2.2,eye_scale:1.89,jaw_width:.92}};
const illustration=await renderTemplateIllustration(art,profile,intentionallyWrong,null,{mouth_size:1.22,nose_size:.77});
assert.equal(illustration.art,art,'Default reuse must return identical PNG bytes even if an unrelated preset has different proportions.');
assert.equal(illustration.receipt.sourceArtworkUnchanged,true);assert.deepEqual(illustration.receipt.appliedMorphs,[]);
const {rig,art:neutralArt,receipt}=await rigTemplateIllustration(illustration);validateChibiRig(rig);assert.ok(rig.parts.length>5&&rig.meta.neutralVisiblePlates);assert.ok(rig.parts.some(p=>p.expressionBase));assert.ok(rig.parts.some(p=>p.motionSupport));assert.equal(receipt.expressionVariants,16);
const images=new Map();for(const url of chibiArtSources(rig))if(!images.has(url))images.set(url,await img(url));
function frame(t,options={}){const c=createCanvas(w,h);drawChibi(c.getContext('2d'),rig,images,w,h,t,options);return c;}
const ref=c.getContext('2d').getImageData(0,0,w,h).data,neutral=frame(0),actual=neutral.getContext('2d').getImageData(0,0,w,h).data;
let opaque=0,opaqueChanged=0,alphaChanged=0,alphaMax=0,premulMax=0,faceOpaqueChanged=0,visible=0,visibleChanged=0;
const head=profile.trace.parts.find(p=>p.name==='head').polygon,[dw,dh]=profile.design,faceBounds=[Math.min(...head.map(p=>p[0]))*w/dw,Math.min(...head.map(p=>p[1]))*h/dh,Math.max(...head.map(p=>p[0]))*w/dw,Math.max(...head.map(p=>p[1]))*h/dh];
for(let i=0;i<ref.length;i+=4){
 const a=ref[i+3],b=actual[i+3],delta=Math.abs(a-b);if(delta)alphaChanged++;alphaMax=Math.max(alphaMax,delta);
 for(let k=0;k<3;k++)premulMax=Math.max(premulMax,Math.abs(Math.round(ref[i+k]*a/255)-Math.round(actual[i+k]*b/255)));
 if(a>0){visible++;if(delta||[0,1,2].some(k=>Math.round(ref[i+k]*a/255)!==Math.round(actual[i+k]*b/255)))visibleChanged++;}
 if(a>=240){opaque++;if(ref[i]!==actual[i]||ref[i+1]!==actual[i+1]||ref[i+2]!==actual[i+2]||b!==a){opaqueChanged++;const p=i/4,x=p%w,y=Math.floor(p/w);if(x>=faceBounds[0]&&x<=faceBounds[2]&&y>=faceBounds[1]&&y<=faceBounds[3])faceOpaqueChanged++;}}
}
console.log({visible,visibleChanged,opaque,opaqueChanged,faceOpaqueChanged,alphaChanged,alphaMax,premulMax});
assert.ok(opaque>1000&&visible>1000);assert.equal(visibleChanged,0,'All visible premultiplied source pixels must be unchanged.');
assert.equal(opaqueChanged,0,'Every opaque source pixel must survive actual independent layer compositing.');
assert.equal(faceOpaqueChanged,0);assert.ok(alphaMax<=1&&premulMax<=2,'Only PNG premultiplication rounding is allowed on translucent edges.');
const hash=c=>createHash('sha256').update(c.toBuffer('image/png')).digest('hex');
const blink=frame(.83),speak=frame(1.45);assert.notEqual(hash(blink),hash(neutral));assert.notEqual(hash(speak),hash(neutral));
const rest=frame(0,{rest:true});assert.equal(hash(rest),hash(neutral));
const reopened=JSON.parse(JSON.stringify(rig)),ri=new Map();for(const a of chibiArtSources(reopened))if(!ri.has(a))ri.set(a,await img(a));const replay=createCanvas(w,h);drawChibi(replay.getContext('2d'),reopened,ri,w,h,0);assert.equal(hash(replay),hash(neutral));
const actor={id:'preserved-illustration',name:'Original illustration · preserved',art:neutralArt,mouth:[.5,.24],mouthWidth:.12,voice:'warm',x:.5,depth:1.05,rig:defaultRig(),chibiRig:rig,layerMode:'flat'};validateActor(actor);
const project=blankProject({title:'Original artwork preserved'});project.duration=3;project.actors=[actor];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:actor.id}];readProject(project);
const write=(n,b)=>writeFileSync(join(out,n),b),json=(n,v)=>write(n,JSON.stringify(v,null,2));
write('source.png',Buffer.from(art.split(',')[1],'base64'));write('neutral.png',neutral.toBuffer('image/png'));write('blink.png',blink.toBuffer('image/png'));write('speak.png',speak.toBuffer('image/png'));
json('character.ltkactor',{format:'lightek.actor',version:1,character:actor});json('performance.ltkstudio',project);
json('receipt.json',{...receipt,visible,visibleChanged,opaque,opaqueChanged,faceOpaqueChanged,alphaChanged,alphaMax,premulMax,exactSourcePNG:true,neutralRenderedFromParts:true,reopenedNeutralIdentical:true,distinctFrames:3});
