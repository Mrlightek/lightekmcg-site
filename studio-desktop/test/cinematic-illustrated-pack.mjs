// Compile a real saved illustrated actor into reusable attachment assets and
// actually render the result. Pass the output of chibi-illustration-outcome.mjs.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Image=Image;globalThis.Path2D=Path2D;
const {illustratedPackFromActor,validateIllustratedPack,renderIllustratedPack,adjustIllustratedPart}=await import('../web/illustrated-character-parts.mjs');
const {drawChibi}=await import('../web/chibi-rig.mjs');
const [actorPath,out]=process.argv.slice(2);if(!actorPath||!out)throw Error('Pass saved .ltkactor and evidence directory');mkdirSync(out,{recursive:true});
const actor=JSON.parse(readFileSync(actorPath,'utf8'));
const pack=await illustratedPackFromActor(actor,{family:'cinematic-wdd-study',name:'Cinematic local study'});
const serialized=JSON.stringify(pack);writeFileSync(join(out,'character.ltkparts'),serialized);
const reopened=validateIllustratedPack(JSON.parse(serialized));const result=await renderIllustratedPack(reopened);
const render=(r,t)=>{const c=createCanvas(r.rig.canvas.w,r.rig.canvas.h);drawChibi(c.getContext('2d'),r.rig,r.images,c.width,c.height,t);return c.toBuffer('image/png');};
const hash=b=>createHash('sha256').update(b).digest('hex');const rest=render(result,0),pose=render(result,1.45);assert.notEqual(hash(rest),hash(pose));
const candidate=reopened.parts.find(a=>a.category==='hair')??reopened.parts.find(a=>a.category==='face');assert.ok(candidate,'Expected editable face or hair');
const edited=adjustIllustratedPart(candidate,{dx:2,dy:0,scale:1});const variant=await renderIllustratedPack(reopened,{[candidate.slot]:edited});const changed=render(variant,0);assert.notEqual(hash(rest),hash(changed));
writeFileSync(join(out,'rest.png'),rest);writeFileSync(join(out,'pose.png'),pose);writeFileSync(join(out,'edited.png'),changed);
const receipt={technical:'pass',visual:'pending human review',parts:reopened.parts.length,bones:reopened.rig.bones.length,categories:[...new Set(reopened.parts.map(p=>p.category))],restSHA256:hash(rest),poseSHA256:hash(pose),editedSHA256:hash(changed),editedSlot:candidate.slot};writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
