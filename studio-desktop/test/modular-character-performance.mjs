// Render the installed, validated project through Studio's real scene
// compositor. Encode a silent motion dailies clip (no external media).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D}=require('@napi-rs/canvas');
globalThis.document={createElement:()=>createCanvas(1,1)};globalThis.Path2D=Path2D;
const desc=Object.getOwnPropertyDescriptor(Image.prototype,'src');
class LocalImage extends Image{set src(v){super.src=typeof v==='string'&&v.startsWith('./assets/')?readFileSync(new URL('../web/'+v.slice(2),import.meta.url)):v;}get src(){return desc.get.call(this);}}
globalThis.Image=LocalImage;
const {readProject}=await import('../web/project.mjs');
const {loadArt,stage}=await import('../web/scene.mjs');
const out=process.argv[2],doc=readProject(JSON.parse(readFileSync(join(out,process.argv[3]??'LS-Modular-Character.ltkstudio'))));
await loadArt(doc);const canvas=createCanvas(1920,1080),dir=join(out,'motion-frames');mkdirSync(dir,{recursive:true});
const hashes=new Set();
for(let i=0;i<72;i++){stage(canvas,doc,i/24,null,false,true);const png=canvas.toBuffer('image/png');hashes.add(createHash('sha256').update(png).digest('hex'));writeFileSync(join(dir,'frame-'+String(i).padStart(3,'0')+'.png'),png);}
assert.ok(hashes.size>40,'Scene output must contain actual motion');
const output=join(out,process.argv[4]??'LS-Modular-Character-Motion.mp4'),ff=spawnSync('ffmpeg',['-v','error','-y','-framerate','24','-i',join(dir,'frame-%03d.png'),'-c:v','libx264','-pix_fmt','yuv420p','-r','24',output],{encoding:'utf8'});assert.equal(ff.status,0,ff.stderr);
const probe=spawnSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',output],{encoding:'utf8'});assert.equal(probe.status,0,probe.stderr);const video=JSON.parse(probe.stdout).streams[0];
assert.deepEqual([video.width,video.height,+video.nb_read_frames,video.r_frame_rate],[1920,1080,72,'24/1']);
const receipt={provider:'LS scene compositor plus FFmpeg',width:video.width,height:video.height,frames:+video.nb_read_frames,uniqueStageFrames:hashes.size,rate:video.r_frame_rate,silent:true};
writeFileSync(join(out,'motion-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
