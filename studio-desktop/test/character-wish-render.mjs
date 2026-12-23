// The same production renderer exercised by genuine native Skia Canvas. Only
// the browser document/image factory is adapted, no synthetic render provider.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D,ImageData}=require('@napi-rs/canvas');
globalThis.window=globalThis;
globalThis.document={createElement:tag=>{if(tag!=='canvas')throw Error('Unsupported DOM element: '+tag);return createCanvas(1,1);}};
globalThis.Image=Image;globalThis.Path2D=Path2D;globalThis.ImageData=ImageData;
const [input,output,linepath]=process.argv.slice(2).map(p=>resolve(p));
process.chdir(fileURLToPath(new URL('../web/',import.meta.url)));
const {createCharacter,characterFile,openCharacterFile}=await import('../web/characters.mjs');
const {separateWishArtwork,drawWishArtwork,decodeWishArtwork}=await import('../web/semantic-artwork.mjs');
const {blankProject,readProject}=await import('../web/project.mjs');
const {loadArt,stage}=await import('../web/scene.mjs');
const source='data:image/png;base64,'+readFileSync(input).toString('base64');
const base=createCharacter('wdd-char','WDD Character',source);
const actor=await separateWishArtwork(source,base);
const round=openCharacterFile(JSON.parse(JSON.stringify(characterFile(actor))),'wdd-char');
const [w,h]=round.modelGuide.sourceSize,cv=createCanvas(w,h),ctx=cv.getContext('2d'),images=await decodeWishArtwork(round);
drawWishArtwork(ctx,round,images,w,h,0,{},[0,1]);
writeFileSync(output+'/rest.png',cv.toBuffer('image/png'));
const before=ctx.getImageData(0,0,w,h).data;ctx.clearRect(0,0,w,h);ctx.drawImage(images.get(round.art),0,0,w,h);
const after=ctx.getImageData(0,0,w,h).data;
let worst=0,failed=0,n=0;for(let i=0;i<after.length;i+=4){if(!after[i+3]&&!before[i+3])continue;n++;let d=0;for(let k=0;k<4;k++)d=Math.max(d,Math.abs(before[i+k]-after[i+k]));worst=Math.max(worst,d);if(d>3)failed++;}
const reconstruction={worst,failed,pixels:n};
writeFileSync(output+'/rig-report.json',JSON.stringify({meta:round.modelGuide,reconstruction},null,2));
writeFileSync(output+'/character.ltkactor',JSON.stringify(characterFile(round)));
console.log('Visible:',round.modelGuide.visible.length,'Missing face:',round.modelGuide.missingFace,'reconstruction:',reconstruction);
round.layers.head.joint.keys=[{time:0,rotation:0},{time:1.1,rotation:-2},{time:2.2,rotation:2},{time:3.5,rotation:0}];
if(round.layers.hair_curl)round.layers.hair_curl.joint.keys=[{time:0,rotation:0},{time:1.2,rotation:1.5},{time:2.2,rotation:-1.5},{time:3.5,rotation:0}];
round.layers.upper_arm_R.joint.keys=[{time:0,rotation:0},{time:1.2,rotation:-3},{time:2.2,rotation:3},{time:3.5,rotation:0}];
ctx.clearRect(0,0,w,h);drawWishArtwork(ctx,round,images,w,h,1.2,{blink:1,gaze:.4,brow:.4},[.8,1]);
writeFileSync(output+'/expression.png',cv.toBuffer('image/png'));
const project=blankProject({title:'WDD Character · native cutout performance'});project.duration=4;project.actors=[round];project.lines=[JSON.parse(readFileSync(linepath,'utf8'))];
project.shots=[{id:'master',name:'Full body',start:0,focal:35,target:'both'},{id:'detail',name:'Face performance',start:1.25,focal:65,target:'wdd-char'}];
readProject(project);writeFileSync(output+'/performance.ltkstudio',JSON.stringify(project));
if(process.env.WDD_PREVIEW_ONLY==='1')process.exit(0);
await loadArt(project);
const stageCanvas=createCanvas(1920,1080);mkdirSync(output+'/frames',{recursive:true});
for(let i=0;i<96;i++){
 stage(stageCanvas,project,i/24,null,false,true);
 writeFileSync(output+'/frames/frame-'+String(i).padStart(4,'0')+'.png',stageCanvas.toBuffer('image/png'));
 if(i%24===0)console.log('Frame',i+1);
}
