import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;globalThis.Path2D=Path2D;
const {validatePhotoChibiGuide,photoChibiRegions}=await import('../web/photo-chibi.mjs');
const {measurePhotoIllustration,draftIllustrationGuide}=await import('../web/photo-illustration.mjs');
const {prepareLocalPhotoIllustration}=await import('../web/nevaeh.mjs');
const {newGlamRecipe}=await import('../web/glam-character.mjs');
const {newComponents}=await import('../web/character-components.mjs');
const {drawChibi,chibiArtSources,chibiMatrices,validateChibiRig,setChibiKey}=await import('../web/chibi-rig.mjs');
const {defaultRig,blankProject,readProject,validateActor}=await import('../web/project.mjs');
const [out,photo,guideFile,recipeFile]=process.argv.slice(2);if(!out)throw Error('Choose evidence directory.');mkdirSync(out,{recursive:true});
const png=a=>Buffer.from(a.split(',')[1],'base64'),digest=b=>createHash('sha256').update(b).digest('hex'),save=(n,a)=>writeFileSync(join(out,n),png(a));
async function image(src){const im=new Image();im.src=src;await im.decode();return im;}
const fixture=createCanvas(600,800),fg=fixture.getContext('2d');fg.fillStyle='#30415f';fg.fillRect(0,0,600,800);
const ell=(x,y,a,b,color)=>{fg.beginPath();fg.ellipse(x,y,a,b,0,0,Math.PI*2);fg.fillStyle=color;fg.fill();};
ell(300,255,148,205,'#755139');ell(300,250,124,168,'#bd815f');ell(250,240,27,14,'#1c1518');ell(350,240,27,14,'#1c1518');ell(250,207,29,5,'#422b23');ell(350,207,29,5,'#422b23');ell(300,282,15,17,'#ad6e52');ell(300,333,37,15,'#9b4b54');ell(173,340,40,155,'#8e5b39');ell(427,330,37,140,'#8e5b39');
const rect=(x,y,X,Y)=>[[x/600,y/800],[X/600,y/800],[X/600,Y/800],[x/600,Y/800]];
const fixtureGuide={format:'lightek.photo-chibi',version:1,leftPupil:[250/600,240/800],rightPupil:[350/600,240/800],chin:[.5,416/800],crown:[.5,50/800],eyeScale:1.2,headScale:1,brightness:1.1,regions:{head:rect(198,91,402,409),hair_front:[[.25,.28],[.25,.13],[.39,.067],[.61,.067],[.75,.13],[.75,.28],[.68,.19],[.50,.13],[.32,.19]],hair_curl:rect(146,220,197,470),hair_back:rect(402,220,452,465),eye_l:rect(220,221,280,259),eye_r:rect(320,221,380,259),brow_l:rect(220,199,280,216),brow_r:rect(320,199,380,216),nose:rect(283,260,317,303),mouth:rect(260,315,340,351)}};
let frame=fg.getImageData(0,0,600,800),guide=fixtureGuide;
if(photo){const im=await image(readFileSync(photo)),c=createCanvas(im.naturalWidth,im.naturalHeight),g=c.getContext('2d');g.drawImage(im,0,0);frame=g.getImageData(0,0,c.width,c.height);guide=JSON.parse(readFileSync(guideFile));}
assert.throws(()=>validatePhotoChibiGuide({...guide,regions:{}}),/Trace/);
const measurements=measurePhotoIllustration(frame,guide),changed=structuredClone(guide);changed.eyeScale=guide.eyeScale<1.4?1.5:1.1;
assert.notEqual(measurePhotoIllustration(frame,changed).eyeScale,measurements.eyeScale);
assert.ok(measurements.complexionField.values.length===22*26&&measurements.complexionField.values.every(Number.isFinite));
assert.throws(()=>draftIllustrationGuide({eyes:[]},frame),/No valid/);
if(!photo){
 const mock={eyes:[fixtureGuide.leftPupil,fixtureGuide.rightPupil],lids:[fixtureGuide.regions.eye_l,fixtureGuide.regions.eye_r],contour:[[.33,.30],[.35,.41],[.42,.49],fixtureGuide.chin,[.58,.49],[.65,.41],[.67,.30]],nose:fixtureGuide.regions.nose,outerLips:fixtureGuide.regions.mouth};
 const draft=draftIllustrationGuide(mock,frame);validatePhotoChibiGuide(draft);assert.deepEqual(draft.leftPupil,fixtureGuide.leftPupil);
 const recolored=fg.getImageData(0,0,600,800);for(let i=0;i<recolored.data.length;i+=4)if(recolored.data[i]>160&&recolored.data[i+1]>90&&recolored.data[i+2]>70){recolored.data[i]=Math.max(0,recolored.data[i]-35);recolored.data[i+1]=Math.max(0,recolored.data[i+1]-19);}
 assert.notEqual(measurePhotoIllustration(recolored,guide).palette.skin,measurements.palette.skin);
}
// The public fixture exercises modular wardrobe and persistence, not just
// the default 32-part photo dress. No private reference is needed by CI.
if(!photo){
 const modular=newGlamRecipe();modular.components={...newComponents(),outfit:'street',bottomColor:'#eee8df'};
 const candidate=await prepareLocalPhotoIllustration({frame,guide,recipe:modular,options:{sampleWardrobe:false}});
 const restored=JSON.parse(JSON.stringify(candidate.rig));validateChibiRig(restored);
 assert.ok(restored.parts.length>32&&restored.parts.length<=48);
 assert.equal(restored.meta.photoIllustration.components.outfit,'street');
 assert.equal(restored.meta.glamRecipe,undefined,'do not regenerate the measured face as a generic glamour recipe');
 assert.throws(()=>validateChibiRig({...restored,meta:{...restored.meta,photoIllustration:{...restored.meta.photoIllustration,components:{outfit:'street'}}}}),/Invalid character component/);
}
const recipe=recipeFile?JSON.parse(readFileSync(recipeFile)):newGlamRecipe();
const result=await prepareLocalPhotoIllustration({frame,guide,recipe,options:{sampleWardrobe:!recipeFile}});validateChibiRig(result.rig);
assert.ok(result.rig.parts.length>=30);assert.equal(result.receipt.sourceDerived,10);assert.equal(result.receipt.sourcePixelsCopied,0);assert.equal(result.receipt.expressionVariants,16);
for(const n of photoChibiRegions)assert.ok(result.rig.parts.find(v=>v.name===n)?.art);
assert.equal(new Set(result.rig.parts.filter(p=>photoChibiRegions.includes(p.name)).map(p=>p.x+':'+p.y+':'+digest(png(p.art)))).size,photoChibiRegions.length);
save('neutral.png',result.art);
const images=new Map();for(const art of chibiArtSources(result.rig))if(!images.has(art))images.set(art,await image(art));
function render(t,filter=null){const r=filter?{...result.rig,parts:result.rig.parts.filter(filter)}:result.rig,c=createCanvas(1024,1536);drawChibi(c.getContext('2d'),r,images,c.width,c.height,t);return c.toBuffer('image/png');}
const rest=render(0),pose=render(1.45),blink=render(.83),underpaint=render(0,p=>!['eye_l','eye_r','mouth','brow_l','brow_r','nose','hair_front','hair_curl','hair_back','earring_l','earring_r'].includes(p.name));
assert.notEqual(digest(rest),digest(pose));assert.notEqual(digest(rest),digest(blink));assert.notEqual(digest(rest),digest(underpaint));
const editable=JSON.parse(JSON.stringify(result.rig));setChibiKey(editable,'hair_curl','rotate',1,[15]);assert.notDeepEqual(chibiMatrices(editable,1).get('hair_curl'),chibiMatrices(result.rig,1).get('hair_curl'));
const actor={id:'photo-illustration',name:'Photo illustration',art:result.art,mouth:[.5,.24],mouthWidth:.12,voice:'warm',x:.5,depth:1.05,rig:defaultRig(),chibiRig:result.rig,layerMode:'flat'};validateActor(actor);
const project=blankProject({title:'Photo illustration performance'});project.duration=3;project.actors=[actor];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:actor.id}];readProject(project);
save('neutral.png',result.art);writeFileSync(join(out,'pose.png'),pose);writeFileSync(join(out,'blink.png'),blink);writeFileSync(join(out,'underpaint.png'),underpaint);
writeFileSync(join(out,'character.ltkactor'),JSON.stringify({format:'lightek.actor',version:1,character:actor}));writeFileSync(join(out,'performance.ltkstudio'),JSON.stringify(project));
// Reopen and execute the production stage renderer using only saved plates.
const descriptor=Object.getOwnPropertyDescriptor(Image.prototype,'src');
class LocalImage extends Image{set src(v){super.src=typeof v==='string'&&v.startsWith('./assets/')?readFileSync(new URL('../web/'+v.slice(2),import.meta.url)):v;}get src(){return descriptor.get.call(this);}}
globalThis.Image=LocalImage;
const {loadArt,stage}=await import('../web/scene.mjs');const reopened=JSON.parse(readFileSync(join(out,'performance.ltkstudio'),'utf8'));readProject(reopened);await loadArt(reopened);
const stageCanvas=createCanvas(1920,1080),stageHashes=new Set();for(const [i,t] of [0,.83,1.45,2.35].entries()){stage(stageCanvas,reopened,t,null,false,true);const b=stageCanvas.toBuffer('image/png');stageHashes.add(digest(b));writeFileSync(join(out,'stage-'+i+'.png'),b);}
assert.equal(stageHashes.size,4,'four distinct stage frames must render');
const receipt={...result.receipt,stageResolution:[1920,1080],stageFrames:stageHashes.size,technical:'pass',artistic:'pending human approval',localEdit:true,actualPosePixels:true,actualBlinkPixels:true,embeddedProjectReopened:true};
writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));

