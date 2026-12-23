// Public synthetic reference or private, user-supplied, reviewed photographs.
// Exercises actual canvas painter, source recipe, independently painted
// anatomy, expressions, scene stage, and saved actor/project.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;globalThis.Path2D=Path2D;
const {compileGlamCharacter,measureGlamPhoto,newGlamRecipe,validateGlamRecipe}=await import('../web/glam-character.mjs');
const {drawChibi,chibiArtSources,chibiMatrices,validateChibiRig,setChibiKey}=await import('../web/chibi-rig.mjs');
const {defaultRig,blankProject,readProject,validateActor}=await import('../web/project.mjs');
const [out,photo,wardrobe,marksFile]=process.argv.slice(2);if(!out)throw Error('Choose evidence directory.');
mkdirSync(out,{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex'),bytes=a=>Buffer.from(a.split(',')[1],'base64'),save=(name,a)=>writeFileSync(join(out,name),bytes(a));
async function image(src){const im=new Image();im.src=src;await im.decode();return im;}
async function frame(file){const im=await image(readFileSync(file)),c=createCanvas(im.naturalWidth,im.naturalHeight),g=c.getContext('2d');g.drawImage(im,0,0);return g.getImageData(0,0,c.width,c.height);}
const fixture=createCanvas(600,800),fg=fixture.getContext('2d'),fixtureMarks={eyeLeft:[228,260],eyeRight:[372,260],cheekLeft:[156,305],cheekRight:[444,305],nose:[300,342],mouthLeft:[244,406],mouthRight:[356,406],chin:[300,471]},sampleNames=['skin','hairLight','hairDark','lip','iris','garment','accent'],sampleColors=['#aa6133','#c7834c','#341b1e','#a6526b','#2b1a1a','#271b1b','#b4a38e'],samplePoints={};
fg.fillStyle='#b58a73';fg.fillRect(0,0,600,800);for(const [i,k] of sampleNames.entries()){fg.fillStyle=sampleColors[i];fg.fillRect(20+i*80,620,48,48);samplePoints[k]=[40+i*80,640];}
writeFileSync(join(out,'public-reference.png'),fixture.toBuffer('image/png'));writeFileSync(join(out,'public-reference-marks.json'),JSON.stringify({marks:fixtureMarks,samples:samplePoints}));
const fixtureFrame=fg.getImageData(0,0,600,800),reference=photo?JSON.parse(readFileSync(marksFile)):{marks:fixtureMarks,samples:samplePoints,wardrobeSamples:{}};
const a=photo?await frame(photo):fixtureFrame,b=wardrobe?await frame(wardrobe):a;
const recipe=measureGlamPhoto(a,reference.marks,reference.samples,b,reference.wardrobeSamples);
assert.equal(recipe.source,'photo-measured');assert.ok(recipe.measurements.faceWidth>1.2);
assert.throws(()=>measureGlamPhoto(a,{...reference.marks,eyeLeft:reference.marks.eyeRight},reference.samples,b,reference.wardrobeSamples),/upright/);
assert.throws(()=>measureGlamPhoto(a,reference.marks,{},b,{}),/Sample all/);
assert.throws(()=>validateGlamRecipe({...recipe,controls:{...recipe.controls,eyeSize:900}}),/Invalid/);
if(!photo)assert.deepEqual(recipe.palette,Object.fromEntries(sampleNames.map((k,i)=>[k,sampleColors[i]])));
const result=await compileGlamCharacter(recipe);assert.equal(result.rig.parts.length,32);assert.equal(result.rig.bones.length,32);assert.equal(result.receipt.expressionVariants,16);
assert.equal(result.receipt.sourcePixelsCopied,0);assert.equal(result.rig.meta.glamRecipe.source,'photo-measured');
assert.deepEqual(result.rig.meta.glamRecipe,recipe);
assert.throws(()=>validateChibiRig({...result.rig,meta:{...result.rig.meta,glamRecipe:{...recipe,controls:{}}}}),/Invalid glamour/);
// Rebuilding the recipe, without access to the photos, is exactly reproducible.
const compiledAgain=await compileGlamCharacter(JSON.parse(JSON.stringify(recipe)));
assert.equal(hash(bytes(compiledAgain.art)),hash(bytes(result.art)));
assert.deepEqual(compiledAgain.rig.parts.map(p=>hash(bytes(p.art))),result.rig.parts.map(p=>hash(bytes(p.art))));
const rig=JSON.parse(JSON.stringify(result.rig));validateChibiRig(rig);
// Arms and hands must stay on the same side of the costume when posed in
// front; a hand painted over a hidden forearm appears to float.
const depthFor=n=>rig.parts.find(p=>p.name===n).z;
for(const s of ['l','r'])assert.ok(depthFor('arm_'+s)>depthFor('dress_bodice')&&depthFor('forearm_'+s)>depthFor('dress_bodice')&&depthFor('hand_'+s)>depthFor('forearm_'+s));

const images=new Map();for(const art of chibiArtSources(rig))if(!images.has(art))images.set(art,await image(art));
const parts=new Map(rig.parts.map(p=>[p.name,p]));
const alphaMaps=new Map();
for(const p of rig.parts){
 const im=images.get(p.art),cn=createCanvas(im.naturalWidth,im.naturalHeight),gg=cn.getContext('2d');gg.drawImage(im,0,0);const pix=gg.getImageData(0,0,cn.width,cn.height);assert(pix.data.some((v,i)=>i%4===3&&v>200),p.name+' empty');alphaMaps.set(p.name,pix);
}
function alphaAt(n,x,y){
 const p=parts.get(n),d=alphaMaps.get(n),X=Math.round((x-p.x)*d.width/p.w),Y=Math.round((y-p.y)*d.height/p.h);
 return X>=0&&Y>=0&&X<d.width&&Y<d.height?d.data[(Y*d.width+X)*4+3]:0;
}
// Shared joint centers are opaque in both independently painted plates, not
// duplicated visible pixels. Test the actual rest-space pixels.
const joints=['head','arm_l','arm_r','forearm_l','forearm_r','hand_l','hand_r','leg_l','leg_r','shin_l','shin_r','foot_l','foot_r'];
const contact={};for(const k of joints){const bone=rig.bones.find(b=>b.name===k),[x,y]=bone.pivot;contact[k]=[alphaAt(k,x,y),alphaAt(bone.parent,x,y)];assert.ok(contact[k].every(v=>v>=230),'missing painted joint overlap '+k+': '+contact[k]);}
// Underlying skin exists beneath wardrobe and expression layers at testable
// locations. The original-face plate has visible pixels even without eye art.
const hidden={torso:[[520,550],[520,790],[430,850],[600,850]],head:[[520,250],[520,362],[460,245],[585,245]],arm_l:[[660,525],[690,650]],leg_r:[[433,860],[411,1060]]};
for(const [name,points] of Object.entries(hidden))for(const [x,y] of points)assert.ok(alphaAt(name,x,y)>=230,'missing inferred underpaint '+name);
const render=(t,include=null)=>{const c=createCanvas(1024,1536),g=c.getContext('2d');drawChibi(g,include?{...rig,parts:rig.parts.filter(p=>include(p.name))}:rig,images,1024,1536,t);return c;};
const rest=render(0),pose=render(1.25),blink=render(.83);
assert.notEqual(hash(rest.toBuffer('image/png')),hash(pose.toBuffer('image/png')));
assert.notEqual(hash(blink.toBuffer('image/png')),hash(rest.toBuffer('image/png')));
for(const n of ['hair_curl','forearm_r','eye_l','mouth']){const transform=chibiMatrices(rig,1.25).get(n);assert.ok(transform.every(Number.isFinite));}
assert.notDeepEqual(chibiMatrices(rig,0).get('forearm_r'),chibiMatrices(rig,1.25).get('forearm_r'));
const manual=JSON.parse(JSON.stringify(rig));setChibiKey(manual,'hair_curl','rotate',1,[10]);assert.notDeepEqual(chibiMatrices(manual,1).get('hair_curl'),chibiMatrices(rig,1).get('hair_curl'));
for(const k of ['eye_l','eye_r','mouth'])assert.equal(new Set(Object.values(parts.get(k).variants).map(v=>hash(bytes(v.art)))).size,Object.keys(parts.get(k).variants).length);
// Build a second executable source style, verify raster output changed and
// hidden torso is still retained, and avoid any hard-coded benchmark pixels.
const alternative=JSON.parse(JSON.stringify(recipe));alternative.hair='short-wave';alternative.wardrobe='sleeveless';alternative.palette.garment='#563058';alternative.controls.eyeSize=1.12;
const variant=await compileGlamCharacter(alternative);assert.equal(variant.rig.parts.length,30);assert.notEqual(hash(bytes(variant.art)),hash(bytes(result.art)));assert.ok(variant.rig.parts.some(p=>p.name==='torso'));
const baseSkirt=parts.get('dress_skirt'),altSkirt=variant.rig.parts.find(p=>p.name==='dress_skirt');assert.notEqual(hash(bytes(baseSkirt.art)),hash(bytes(altSkirt.art)),'garment pigment must affect its own plate');
const anatomy=render(0,k=>!/^hair_|^dress_|^sleeve_|^earring_|^necklace|^shoe_/.test(k));
save('neutral.png',result.art);save('pose.png',pose.toDataURL('image/png'));save('blink.png',blink.toDataURL('image/png'));save('variant.png',variant.art);
save('anatomy.png',anatomy.toDataURL('image/png'));
writeFileSync(join(out,'recipe.json'),JSON.stringify(recipe,null,2));
writeFileSync(join(out,'rig.chibirig'),JSON.stringify(rig));
const actor={id:'glam-wdd',name:'Original glamour character',art:result.art,mouth:[.5,.24],mouthWidth:.12,voice:'warm',x:.5,depth:1.05,rig:defaultRig(),chibiRig:rig,layerMode:'flat'};validateActor(actor);
writeFileSync(join(out,'character.ltkactor'),JSON.stringify({format:'lightek.actor',version:1,character:actor}));
const project=blankProject({title:'Original glamour performance'});project.duration=3;project.actors=[actor];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:actor.id}];readProject(project);
writeFileSync(join(out,'performance.ltkstudio'),JSON.stringify(project));
const srcDescriptor=Object.getOwnPropertyDescriptor(Image.prototype,'src');
class LocalImage extends Image{set src(v){super.src=typeof v==='string'&&v.startsWith('./assets/')?readFileSync(new URL('../web/'+v.slice(2),import.meta.url)):v;}get src(){return srcDescriptor.get.call(this);}}
globalThis.Image=LocalImage;const {loadArt,stage}=await import('../web/scene.mjs');await loadArt(project);
const scene=createCanvas(1920,1080),detail=createCanvas(1920,1080),stageDir=join(out,'stage-frames'),detailDir=join(out,'detail-frames');mkdirSync(stageDir,{recursive:true});mkdirSync(detailDir,{recursive:true});
const stageHash=new Set(),detailHash=new Set();
for(let i=0;i<72;i++){
 if(i%8===0&&typeof globalThis.gc==='function')globalThis.gc();
 const at=i/24,name='frame-'+String(i).padStart(3,'0')+'.png';
 stage(scene,project,at,null,false,true);const sb=scene.toBuffer('image/png');stageHash.add(hash(sb));writeFileSync(join(stageDir,name),sb);
 const g=detail.getContext('2d');g.fillStyle='#202735';g.fillRect(0,0,1920,1080);g.save();g.translate((1920-1024*.69)/2,10);drawChibi(g,rig,images,1024*.69,1536*.69,at);g.restore();const db=detail.toBuffer('image/png');detailHash.add(hash(db));writeFileSync(join(detailDir,name),db);
}
assert.ok(stageHash.size>40&&detailHash.size>40);
const receipt={...result.receipt,technical:'pass',artistic:'not accepted; native illustrated study, not cinematic benchmark',jointAlpha:contact,underpaintSamples:Object.values(hidden).flat().length,deterministicRebuild:true,variantRebuild:true,manualHairKey:true,stageFrames:72,uniqueStageFrames:stageHash.size,uniqueDetailFrames:detailHash.size,resolution:[1920,1080],rate:24,photoSHA256:photo?hash(readFileSync(photo)):null,wardrobeSHA256:wardrobe?hash(readFileSync(wardrobe)):null};
writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
