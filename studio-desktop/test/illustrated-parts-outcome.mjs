// Run with a reviewed layered .ltkactor and a destination evidence directory.
// For the private benchmark use BENCHMARK=1; no private inputs in this repo.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;globalThis.Path2D=Path2D;
const {illustratedPackFromActor,renderIllustratedPack,silverColorway,adjustIllustratedPart,selectIllustratedParts}=await import('../web/illustrated-character-parts.mjs');
const {drawChibi,chibiMatrices}=await import('../web/chibi-rig.mjs');
const {validateActor,blankProject,readProject}=await import('../web/project.mjs');
const [source,out]=process.argv.slice(2),benchmark=process.env.BENCHMARK==='1';
if(!source||!out)throw Error('Provide a layered actor fixture and evidence path.');
mkdirSync(out,{recursive:true});mkdirSync(join(out,'parts'),{recursive:true});
const doc=JSON.parse(readFileSync(source)),actor=doc.character;
const p=await illustratedPackFromActor(doc,{family:benchmark?'female-benchmark-v1':'fixture-illustration-v1',name:benchmark?'Black female · approved evening illustration':'Fixture illustration',benchmark});
const neutral=await renderIllustratedPack(p);
const img=async a=>{const im=new Image();im.src=a;await im.decode();return im;};
const png=a=>Buffer.from(a.split(',')[1],'base64'),save=(name,data)=>writeFileSync(join(out,name),data);
const pixels=async art=>{const im=await img(art),c=createCanvas(im.naturalWidth,im.naturalHeight),g=c.getContext('2d');g.drawImage(im,0,0);return g.getImageData(0,0,c.width,c.height).data;};
const old=await pixels(actor.art),now=await pixels(neutral.art);let count=0,diff=0;assert.equal(old.length,now.length);
for(let i=0;i<old.length;i+=4){if(old[i+3]||now[i+3]){count++;if(old.subarray(i,i+4).some((x,j)=>x!==now[i+j]))diff++;}}
assert.equal(diff,0,'Recombining source parts must preserve every visible benchmark pixel.');
assert.deepEqual(p.rig.bones,actor.chibiRig.bones);
const oldPart=new Map(actor.chibiRig.parts.map(a=>[a.name,a]));
for(const a of p.parts.filter(a=>['face','hair','jewelry'].includes(a.category)))assert.deepEqual(a.part,oldPart.get(a.slot),a.slot);
if(benchmark){
 assert.equal(p.parts.length,33,'Expect 27 original plates plus six visible-material separations.');
 assert.deepEqual(p.parts.filter(a=>a.category==='shoes').map(a=>a.slot).sort(),['shoe_ankle_l','shoe_ankle_r','shoe_l','shoe_r']);
}
const replacements={};for(const a of p.parts.filter(a=>['clothes','shoes'].includes(a.category)))replacements[a.slot]=await silverColorway(a);
if(!Object.keys(replacements).length){const source=p.parts.find(a=>a.category==='hair');replacements[source.slot]=adjustIllustratedPart(source,{dx:2});}
const variant=await renderIllustratedPack(p,replacements);
assert.notEqual(neutral.art,variant.art);
const stable=neutral.pack.parts.filter(a=>!replacements[a.slot]);for(const a of stable)assert.deepEqual(a,variant.pack.parts.find(v=>v.slot===a.slot));
const faceRegion=await pixels(variant.art);if(benchmark){let changes=0;for(let y=0;y<440;y++)for(let x=0;x<p.rig.canvas.w;x++){const i=(y*p.rig.canvas.w+x)*4;if(now.subarray(i,i+4).some((v,j)=>v!==faceRegion[i+j]))changes++;}assert.equal(changes,0,'Wardrobe variant may not change any face-region pixels');}
const first=p.parts.find(a=>a.category==='face');const adjusted=adjustIllustratedPart(first,{dx:2,dy:0,scale:1});assert.equal(adjusted.part.art,first.part.art);assert.throws(()=>selectIllustratedParts(p,{[first.slot]:{...first,family:'unrelated'}}),/incompatible/);assert.throws(()=>selectIllustratedParts(p,{[first.slot]:{...first,part:{...first.part,x:first.part.x+100}}}),/footprint/);
const c=createCanvas(p.rig.canvas.w,p.rig.canvas.h),g=c.getContext('2d');drawChibi(g,neutral.rig,neutral.images,c.width,c.height,1.1);
const motion=c.toDataURL('image/png');assert.notEqual(motion,neutral.art);assert.ok(chibiMatrices(neutral.rig,1.1).get('head').every(Number.isFinite));
for(const a of p.parts)save('parts/'+a.slot+'.ltkpart',JSON.stringify(a));for(const a of Object.values(replacements))save('parts/'+a.slot+'-silver.ltkpart',JSON.stringify(a));
save('LS-Female-Benchmark.ltkparts',JSON.stringify(p));save('reassembled.png',png(neutral.art));save('silver-variant.png',png(variant.art));save('pose.png',png(motion));save('part-variant.ltkpart',JSON.stringify(Object.values(replacements)[0]));
const assembled={...actor,id:'illustrated-wdd',name:'Approved female · assembled',art:neutral.art,chibiRig:neutral.rig};validateActor(assembled);
save('LS-Illustrated-Female.ltkactor',JSON.stringify({format:'lightek.actor',version:1,character:assembled}));const project=blankProject({title:'Illustration-derived female'});project.duration=3;project.actors=[assembled];project.shots=[{id:'master',name:'Master',start:0,focal:35,target:assembled.id}];readProject(project);save('LS-Illustrated-Female.ltkstudio',JSON.stringify(project));
const sheet=createCanvas(1480,1300),sg=sheet.getContext('2d');sg.fillStyle='#161c25';sg.fillRect(0,0,1480,1300);sg.fillStyle='#f8f9fb';sg.font='bold 27px sans-serif';sg.fillText('Approved illustration · assembled entirely from reusable parts',24,44);sg.font='18px sans-serif';sg.fillStyle='#aeb9c8';sg.fillText(count.toLocaleString()+' visible pixels preserved · '+p.parts.length+' independent assets · '+p.rig.bones.length+' source joints',24,77);
for(const [i,art] of [neutral.art,variant.art,motion].entries()){const im=await img(art),x=24+i*490,y=110;sg.fillStyle='#232b38';sg.fillRect(x,y,460,680);const scale=Math.min(450/im.naturalWidth,675/im.naturalHeight);sg.drawImage(im,x+230-im.naturalWidth*scale/2,y+340-im.naturalHeight*scale/2,im.naturalWidth*scale,im.naturalHeight*scale);sg.fillStyle='#f4f5f8';sg.font='bold 17px sans-serif';sg.fillText(['Exact assembly','Silver wardrobe variant','Articulated motion proof'][i],x,y+708);}
for(const [i,a] of p.parts.entries()){const x=20+(i%11)*133,y=856+Math.floor(i/11)*147;const im=await img(a.part.art),s=Math.min(120/im.naturalWidth,112/im.naturalHeight);sg.fillStyle='#232b38';sg.fillRect(x,y,124,121);sg.drawImage(im,x+62-im.naturalWidth*s/2,y+60-im.naturalHeight*s/2,im.naturalWidth*s,im.naturalHeight*s);sg.fillStyle='#d9e1eb';sg.font='11px sans-serif';sg.fillText(a.slot,x+2,y+137);}
save('LS-Illustrated-Parts-Review.png',sheet.toBuffer('image/png'));
const receipt={schema:'ls.illustrated-parts-wdd/1',sourceVisiblePixels:count,changedSourcePixels:diff,individualParts:p.parts.length,originalBones:p.rig.bones.length,expressionVariants:p.parts.reduce((n,a)=>n+Object.keys(a.part.variants??{}).length,0),shoeParts:p.parts.filter(a=>a.category==='shoes').map(a=>a.slot),unchangedPartsDuringWardrobeVariant:stable.length,variantFaceRegionExact:benchmark,actualMotion:true,actorAndProjectValidated:true,privateBenchmark:benchmark,hiddenAnatomy:'Not reconstructed; source-specific visible material and seam masks only.'};
save('receipt.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
