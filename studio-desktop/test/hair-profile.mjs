// Production groom profile selection with real EGL pixels, not synthetic scores.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {wishVolumeProject} from '../web/cast-volume.mjs';
import {selectHairStudy,reviewHairGroom,compareHairReviews} from '../web/hair-review.mjs';
import {validateRig} from '../web/stage3d-assets.mjs';
const require=createRequire(import.meta.url),{createCanvas,Image}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;
const [input,dir,prior]=process.argv.slice(2),out=resolve(dir),root=fileURLToPath(new URL('../',import.meta.url));
mkdirSync(out,{recursive:true});const actor=JSON.parse(readFileSync(input)).character;
const actual=[];
const chosen=await selectHairStudy(async profile=>{
 const doc=await wishVolumeProject(actor,'profile-review',actor.name,{hairProfile:profile});
 assert.equal(doc.reconstruction.hairGroom.geometryProfile,profile);
 assert(validateRig(doc.stage3d.objects[0].rig)<=60000);
 writeFileSync(out+'/'+profile+'.ltkstudio',JSON.stringify(doc));
 return doc;
},async doc=>{
 const profile=doc.reconstruction.hairGroom.geometryProfile;
 return reviewHairGroom(actor,doc,async(canvas,scene)=>{
  const path=out+'/'+profile+'-diagnostic.ltkstudio',dest=out+'/'+profile;
  writeFileSync(path,JSON.stringify(scene));
  execFileSync('python3',['-c','import sys,json;from pathlib import Path;from film.stage_preview import render;render(json.loads(Path(sys.argv[1]).read_text()),Path(sys.argv[2]),[0],960,540)',path,dest],{cwd:root,stdio:'inherit'});
  const image=new Image();image.src=readFileSync(dest+'/stage-0000.png');await image.decode();
  canvas.getContext('2d').drawImage(image,0,0);
  actual.push(profile);
 });
});
assert.deepEqual(actual,['curl-ridge','layered','sculpted','contour']);
const selection=chosen.reconstruction.hairProfileSelection;
assert(selection.candidates.every(c=>c.review&&Number.isFinite(c.review.foreheadBandHairIoU)),'All real profile reviews must succeed');
assert.equal(new Set(selection.candidates.map(c=>c.review.sourceHash)).size,1);
const scored=selection.candidates.map(c=>c.review.approximateFrontSilhouetteIoU);
assert.equal(chosen.reconstruction.hairReview.approximateFrontSilhouetteIoU,Math.max(...scored));
if(prior)assert(compareHairReviews(JSON.parse(readFileSync(prior)),chosen.reconstruction.hairReview).automaticReplacement,'Profile selection regressed against the prior measured study');
writeFileSync(out+'/selected.ltkstudio',JSON.stringify(chosen));writeFileSync(out+'/receipt.json',JSON.stringify(selection,null,2));console.log('PASS',JSON.stringify(selection));
