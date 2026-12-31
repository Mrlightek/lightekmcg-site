import {createRequire} from 'node:module';import {readFileSync,writeFileSync} from 'node:fs';import {resolve} from 'node:path';import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{createCanvas,Image,ImageData,Path2D}=require('@napi-rs/canvas');
globalThis.window=globalThis;globalThis.document={createElement:tag=>{if(tag!=='canvas')throw Error(tag);return createCanvas(1,1);}};Object.assign(globalThis,{Image,ImageData,Path2D});
const input=resolve(process.argv[2]),output=resolve(process.argv[3]);
process.chdir(fileURLToPath(new URL('../web/',import.meta.url)));
const {openCharacterFile}=await import('../web/characters.mjs');const {blankProject,readProject}=await import('../web/project.mjs');const {stage,loadArt}=await import('../web/scene.mjs');
const actor=openCharacterFile(JSON.parse(readFileSync(input,'utf8')),'cinematic-female');
const project=blankProject({title:'Lightek · Cinematic character motion review'});
project.duration=4;project.actors=[actor];project.lines=[];project.shots=[{id:'master',name:'Body articulation',start:0,focal:35,target:'both'}];readProject(project);
writeFileSync(output+'/motion.ltkstudio',JSON.stringify(project));
await loadArt(project);const canvas=createCanvas(960,540);
for(const t of [0,1,2,3]){stage(canvas,project,t,null,false,true);writeFileSync(output+'/stage-'+t+'.png',canvas.toBuffer('image/png'));}
console.log('Stage loaded actor and rendered 4 actual motion frames');
