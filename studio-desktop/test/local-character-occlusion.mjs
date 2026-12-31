// Native Canvas test of the shared Nevaeh/Look & Cast operation. No model,
// network access or person's likeness. Synthetic geometry is a unit fixture.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createCanvas,Image,ImageData,Path2D}=require('@napi-rs/canvas');
globalThis.window=globalThis;
globalThis.document={createElement(tag){assert.equal(tag,'canvas');return createCanvas(1,1);}};
Object.assign(globalThis,{Image,ImageData,Path2D});
const {prepareLocalCharacterRig}=await import('../web/nevaeh.mjs');
const {characterFile,openCharacterFile}=await import('../web/characters.mjs');
const {decodeWishArtwork,drawWishArtwork}=await import('../web/semantic-artwork.mjs');
const canvas=createCanvas(256,384),ctx=canvas.getContext('2d');
ctx.fillStyle='#9a6848';ctx.fillRect(95,16,65,83);
ctx.fillStyle='#e4dfd5';ctx.fillRect(80,85,96,150);
ctx.fillStyle='#d9d1c2';ctx.fillRect(62,110,42,100);ctx.fillRect(49,185,42,65);
ctx.fillRect(83,221,44,145);ctx.fillRect(132,221,44,145);
const source=canvas.toDataURL('image/png');
const region=(role,pivot,x,y,x2,y2)=>({role,pivot:[pivot[0]/256,pivot[1]/384],polygon:[[x/256,y/384],[x2/256,y/384],[x2/256,y2/384],[x/256,y2/384]]});
const guide={schema:'character-wish-guide/1',source:'artist-adjusted',review:'pending',regions:[
 region('hips',[128,230],80,204,176,257),
 region('thigh_R',[105,241],82,222,127,302),region('shin_R',[105,299],82,288,127,366),
 region('thigh_L',[155,241],132,222,176,302),region('shin_L',[155,299],132,288,176,366),
 region('torso',[128,215],80,86,176,235),region('head',[128,91],95,16,160,99),
 region('upper_arm_R',[83,111],58,108,104,209),region('forearm_R',[73,188],47,187,94,250)
]};
await assert.rejects(()=>prepareLocalCharacterRig({id:'sample',name:'Fixture',source:'https://example.invalid/image.png',guide}),/local transparent/);
const actor=await prepareLocalCharacterRig({id:'sample',name:'Fixture',source,guide});
assert.ok(actor.modelGuide.overlapUnderpaint.some(x=>x.role==='forearm_R'&&x.target==='upper_arm_R'));
assert.ok(actor.layers.forearm_R.jointOverlap);
assert.ok(actor.modelGuide.missingFace.length,'Incomplete fixture must not be reported complete');
const round=openCharacterFile(JSON.parse(JSON.stringify(characterFile(actor))),'sample');
const original=ctx.getImageData(0,0,256,384).data;
ctx.clearRect(0,0,256,384);
const images=await decodeWishArtwork(round);
drawWishArtwork(ctx,round,images,256,384,0);
assert.deepEqual(ctx.getImageData(0,0,256,384).data,original);
const before=canvas.toBuffer('image/png');
round.layers.forearm_R.joint.rotation=12;
ctx.clearRect(0,0,256,384);drawWishArtwork(ctx,round,images,256,384,0);
assert.notDeepEqual(canvas.toBuffer('image/png'),before);
const invalid=JSON.parse(JSON.stringify(characterFile(round)));
invalid.character.layers.forearm_R.occlusionPatches[0].target='forearm_R';
assert.throws(()=>openCharacterFile(invalid,'sample'),/invalid rig/);
console.log('PASS: local-only routing, overlap patches, joint caps, exact rest, motion, persistence, invalid patch rejection.');
