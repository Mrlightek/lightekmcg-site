import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{createCanvas,Image,Path2D,ImageData}=require('@napi-rs/canvas');
globalThis.window=globalThis;globalThis.document={createElement:tag=>{if(tag!=='canvas')throw Error('Unsupported DOM element '+tag);return createCanvas(1,1);}};
globalThis.Image=Image;globalThis.Path2D=Path2D;globalThis.ImageData=ImageData;
const [input,guideFile,output]=process.argv.slice(2).map(p=>resolve(p));
mkdirSync(output,{recursive:true});
const {createCharacter,characterFile,openCharacterFile}=await import('../web/characters.mjs');
const {separateWishArtwork,drawWishArtwork,decodeWishArtwork}=await import('../web/semantic-artwork.mjs');
const src='data:image/png;base64,'+readFileSync(input).toString('base64'),guide=JSON.parse(readFileSync(guideFile,'utf8'));
const {prepareLocalCharacterRig}=await import('../web/nevaeh.mjs');
const actor=await prepareLocalCharacterRig({source:src,id:'cinematic-female',name:'Cinematic Character',guide});
const file=characterFile(actor),round=openCharacterFile(JSON.parse(JSON.stringify(file)),'cinematic-female');
const [w,h]=round.modelGuide.sourceSize,cv=createCanvas(w,h),ctx=cv.getContext('2d'),images=await decodeWishArtwork(round);
function render(t,face={},speech=[0,1]){ctx.clearRect(0,0,w,h);drawWishArtwork(ctx,round,images,w,h,t,face,speech);return cv.toBuffer('image/png')}
const rest=render(0);
writeFileSync(output+'/rest.png',rest);
const before=ctx.getImageData(0,0,w,h).data;ctx.clearRect(0,0,w,h);ctx.drawImage(images.get(round.art),0,0,w,h);
const raw=ctx.getImageData(0,0,w,h).data;
let worst=0,failed=0,pixels=0;for(let i=0;i<raw.length;i+=4){if(!raw[i+3]&&!before[i+3])continue;pixels++;let d=0;for(let k=0;k<4;k++)d=Math.max(d,Math.abs(raw[i+k]-before[i+k]));worst=Math.max(worst,d);if(d>3)failed++;}
const report={reconstruction:{worst,failed,pixels},meta:round.modelGuide,peakRSSKiB:process.resourceUsage().maxRSS};
if(failed/pixels>.001)throw Error('Rest reconstruction failed: '+JSON.stringify(report.reconstruction));
if(round.modelGuide.missingFace.length||round.modelGuide.missingBody.length)throw Error('Missing required roles '+JSON.stringify({face:round.modelGuide.missingFace,body:round.modelGuide.missingBody}));
if(!round.modelGuide.overlapUnderpaint.length)throw Error('No inferred overlap material');
const artDir=output+'/parts';mkdirSync(artDir,{recursive:true});
const decode=u=>Buffer.from(u.split(',')[1],'base64');
const layers=[];
for(const [role,l] of Object.entries(round.layers)){
 if(l.controlOnly)continue;
 writeFileSync(artDir+'/'+role+'.png',decode(l.art));layers.push({role,file:role+'.png',pivot:l.joint.pivot,visible:true});
 if(l.jointOverlap){writeFileSync(artDir+'/'+role+'-joint-overlap.png',decode(l.jointOverlap));layers.push({role,file:role+'-joint-overlap.png',visible:false,target:role});}
 if(l.underpaint){writeFileSync(artDir+'/'+role+'-underpaint.png',decode(l.underpaint));layers.push({role,file:role+'-underpaint.png',visible:false,target:'parent'});}
 for(const patch of l.occlusionPatches??[]){let filename=role+'-behind-'+patch.target+'.png';writeFileSync(artDir+'/'+filename,decode(patch.art));layers.push({role,file:filename,visible:false,target:patch.target});}
}
writeFileSync(output+'/layers.json',JSON.stringify(layers,null,2));
writeFileSync(output+'/character.ltkactor',JSON.stringify(file));
const keys=(r,a)=>{round.layers[r].joint.keys=[{time:0,rotation:0},{time:1,rotation:a},{time:2,rotation:0},{time:3,rotation:-a},{time:4,rotation:0}];};
for(const [r,a] of Object.entries({head:1,hair_curl:1,upper_arm_R:-3,forearm_R:5,hand_R:-3,upper_arm_L:2,forearm_L:-4,thigh_R:2,shin_R:-3,thigh_L:-1.5,shin_L:2}))keys(r,a);
const posed=render(1,{blink:.3,gaze:.2,brow:.15},[.25,1]);
writeFileSync(output+'/posed.png',posed);
if(rest.equals(posed))throw Error('Posed render identical to rest');
writeFileSync(output+'/motion-actor.ltkactor',JSON.stringify(characterFile(round)));
writeFileSync(output+'/rig-report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({reconstruction:report.reconstruction,visible:report.meta.visible.length,detailUnderpaint:report.meta.inferredUnderpaint.length,overlaps:report.meta.overlapUnderpaint.length,missingFace:report.meta.missingFace,missingBody:report.meta.missingBody,rssKiB:report.peakRSSKiB}));
