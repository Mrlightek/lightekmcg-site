import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {hairReviewScene,hairReviewSource,measureHairReview,compareHairReviews} from '../web/hair-review.mjs';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;
const [mode,actorPath,scenePath,output,prior]=process.argv.slice(2);
const actor=JSON.parse(fs.readFileSync(actorPath)).character;
if(mode==='scene'){
 const scene=JSON.parse(fs.readFileSync(scenePath));const before=JSON.stringify(scene);
 const diagnostic=hairReviewScene(scene);assert.equal(JSON.stringify(scene),before);
 fs.writeFileSync(output,JSON.stringify(diagnostic));
}else if(mode==='measure'){
 const source=await hairReviewSource(actor),im=new Image();im.src=fs.readFileSync(scenePath);await im.decode();
 const c=createCanvas(im.width,im.height),ctx=c.getContext('2d');ctx.drawImage(im,0,0);
 const score=measureHairReview(source,ctx.getImageData(0,0,im.width,im.height).data,im.width,im.height);
 assert.equal(score.artistic,'pending');assert.equal(compareHairReviews(score,score).automaticReplacement,true);
 assert.equal(compareHairReviews(score,{...score,approximateFrontSilhouetteIoU:score.approximateFrontSilhouetteIoU*.8}).automaticReplacement,false);
 assert.equal(compareHairReviews(score,null).automaticReplacement,false);
 assert.equal(compareHairReviews(score,{...score,sourceHash:'different'}).automaticReplacement,true);
 assert.throws(()=>measureHairReview(source,new Uint8Array(im.width*im.height*4),im.width,im.height));
 if(prior){
  const baseline=JSON.parse(fs.readFileSync(prior));const gate=compareHairReviews(baseline,score);
  assert.ok(gate.automaticReplacement,JSON.stringify(gate));assert.ok(gate.delta>0,JSON.stringify(gate));
  score.comparison=gate;
 }
 fs.writeFileSync(output,JSON.stringify(score,null,2));console.log('PASS',JSON.stringify(score));
}else throw Error('Choose scene or measure.');
