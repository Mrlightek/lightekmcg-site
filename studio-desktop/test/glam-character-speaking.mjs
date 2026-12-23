// Actual Studio speech cue evaluator, chibi expression selector and scene
// renderer; this is not an independent animation simulator.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Path2D=Path2D;
const desc=Object.getOwnPropertyDescriptor(Image.prototype,'src');
class LocalImage extends Image{set src(v){super.src=typeof v==='string'&&v.startsWith('./assets/')?readFileSync(new URL('../web/'+v.slice(2),import.meta.url)):v;}get src(){return desc.get.call(this);}}
globalThis.Image=LocalImage;
const {readProject}=await import('../web/project.mjs');
const {speechPose}=await import('../web/mouth.mjs');
const {chibiPoses}=await import('../web/chibi-rig.mjs');
const {loadArt,stage}=await import('../web/scene.mjs');
const out=process.argv[2];if(!out)throw Error('Select a rendered character evidence folder.');
const doc=JSON.parse(readFileSync(join(out,'performance.ltkstudio'))),line=JSON.parse(readFileSync(join(out,'line.json')));
doc.lines=[line];readProject(doc);await loadArt(doc);
const actor=doc.actors[0],c=createCanvas(1920,1080),frames=join(out,'speech-frames');mkdirSync(frames,{recursive:true});
const hashes=new Set(),shapes=new Set(),sampled=[];
for(let i=0;i<72;i++){const t=i/24,shape=speechPose(doc,actor,t),p=chibiPoses(actor.chibiRig,t,{speech:shape[0],speechShape:shape}).get('mouth');
 if(shape[0]>0){shapes.add(p.shape);sampled.push({frame:i,mouthShape:p.shape,openness:shape[0]});}
 stage(c,doc,t,null,false,true);const png=c.toBuffer('image/png');hashes.add(createHash('sha256').update(png).digest('hex'));writeFileSync(join(frames,'frame-'+String(i).padStart(3,'0')+'.png'),png);}
assert.ok(shapes.size>=3&&sampled.length>=12,'Actual speech cues must drive distinct mouth variants.');assert.ok(hashes.size>40);
writeFileSync(join(out,'speaking.ltkstudio'),JSON.stringify(doc));
writeFileSync(join(out,'speech-receipt.json'),JSON.stringify({frames:72,uniqueFrames:hashes.size,activeSpeechFrames:sampled.length,actualMouthShapes:[...shapes],sampled},null,2));console.log('Actual scene speech variants:',[...shapes],sampled.length,'active speech frames');
