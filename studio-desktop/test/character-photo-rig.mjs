// Feed the actual local diffusion result (its local matte) to the same
// Look & Cast / Nevaeh semantic rig provider. Never approve a proposed guide.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D,ImageData}=require('@napi-rs/canvas');
globalThis.window=globalThis; globalThis.document={createElement:()=>createCanvas(1,1)};
Object.assign(globalThis,{Image,Path2D,ImageData});
const {prepareLocalCharacterRig}=await import('../web/nevaeh.mjs');
const {characterFile,openCharacterFile}=await import('../web/characters.mjs');
const {drawWishArtwork,decodeWishArtwork}=await import('../web/semantic-artwork.mjs');
const [matte,out]=process.argv.slice(2);
const src='data:image/png;base64,'+readFileSync(matte).toString('base64');
const actor=await prepareLocalCharacterRig({source:src,id:'native-photo',name:'Local photo candidate'});
const file=characterFile(actor),round=openCharacterFile(JSON.parse(JSON.stringify(file)),'native-photo');
const [w,h]=round.modelGuide.sourceSize,c=createCanvas(w,h),ctx=c.getContext('2d'),images=await decodeWishArtwork(round);
drawWishArtwork(ctx,round,images,w,h,0,{},[0,1]);
const rendered=ctx.getImageData(0,0,w,h).data;
writeFileSync(join(out,'rig-rest.png'),c.toBuffer('image/png'));
ctx.clearRect(0,0,w,h);ctx.drawImage(images.get(round.art),0,0,w,h);
const reference=ctx.getImageData(0,0,w,h).data;
let pixels=0,failed=0;
for(let i=0;i<rendered.length;i+=4){
 if(!rendered[i+3]&&!reference[i+3])continue;
 pixels++;if([0,1,2,3].some(k=>Math.abs(rendered[i+k]-reference[i+k])>3))failed++;
}
if(!pixels||failed/pixels>.001)throw Error('Local generation layer reconstruction failed');
if(round.modelGuide.approval!=='pending')throw Error('Automatic guide cannot certify likeness');
writeFileSync(join(out,'character.ltkactor'),JSON.stringify(file));
// Exercise actual keyed body deformation after the same actor save/reopen.
// A rest-pose pixel match is insufficient evidence of articulation.
const incomplete=round.modelGuide.missingBody.length>0||round.modelGuide.missingFace.length>0;
let posedPixels=0;
if(!incomplete){
 for(const [role,rotation] of [['upper_arm_R',-8],['forearm_R',-5],['upper_arm_L',8],['forearm_L',5]]){
  round.layers[role].joint.keys=[{time:0,rotation:0},{time:1,rotation}];
 }
 ctx.clearRect(0,0,w,h);drawWishArtwork(ctx,round,images,w,h,1,{},[0,1]);
 const pose=ctx.getImageData(0,0,w,h).data;
 for(let i=0;i<pose.length;i+=4)if([0,1,2,3].some(k=>Math.abs(pose[i+k]-rendered[i+k])>3))posedPixels++;
 if(posedPixels<Math.max(32,pixels*.001))throw Error('Keyed arm pose did not deform the rendered actor');
 writeFileSync(join(out,'rig-posed.png'),c.toBuffer('image/png'));
 // Regress the actual failure: a control-only shoulder with a visible
 // forearm cannot count as a present upper-arm surface.
 const guide=structuredClone(round.modelGuide.guide);
 guide.regions=guide.regions.filter(r=>!['upper_arm_R','sleeve_upper_R'].includes(r.role));
 const missing=await prepareLocalCharacterRig({source:src,id:'missing-shoulder',name:'Missing shoulder check',guide});
 if(!missing.modelGuide.missingBody.includes('upper_arm_R')||!missing.layers.upper_arm_R.controlOnly)
  throw Error('A visible child incorrectly completed its missing parent');
}
console.log(JSON.stringify({status:incomplete?'incomplete-draft':'editable-draft',guideReview:round.modelGuide.guide.review,
 visible:round.modelGuide.visible,controlOnly:round.modelGuide.controlOnly,missingFace:round.modelGuide.missingFace,
 missingBody:round.modelGuide.missingBody,missingViews:round.modelGuide.missingViews,pixels,failed,posedPixels}));
