import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {buildStage} from '../web/rig-stage.mjs';
import {validateChibiRig,installMotion} from '../web/chibi-rig.mjs';
import {humanMotionLibrary} from '../web/performance-library.mjs';
import {identity,foundation} from '../web/empire-cast.mjs';

const ff=(input,args)=>execFileSync('ffmpeg',['-v','error','-threads','1',...args],{input,maxBuffer:4000000});
function png({w,h,data}){
  const pixels=Buffer.from(data);
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]&&pixels[i+3]<255){
    for(let c=0;c<3;c++)pixels[i+c]=Math.min(255,Math.round(pixels[i+c]*255/pixels[i+3]));
  }
  return 'data:image/png;base64,'+ff(pixels,['-f','rawvideo','-s',w+'x'+h,'-pix_fmt','rgba','-i','pipe:0','-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','-']).toString('base64');
}
function bind(source){
  let rig=validateChibiRig({...source,format:'chibirig',version:1,mode:'image',
    parts:source.parts.map(({data,...p})=>({...p,art:png({...p,data})}))});
  const bones=new Set(rig.bones.map(b=>b.name));
  for(const [name,animation] of Object.entries(humanMotionLibrary)){
    const tracks=Object.fromEntries(Object.entries(animation.tracks).filter(([b,v])=>!v.morph&&bones.has(b)&&!/^eye_|^mouth$/.test(b)));
    if(Object.keys(tracks).length&&rig.name!=='Microphone')
      rig=installMotion(rig,{format:'lightek.motion',version:1,name,referenceHeight:1553,animation:{...animation,tracks}});
  }
  return rig;
}
const {surfaces,stageRigs}=JSON.parse(fs.readFileSync(0,'utf8'));
const characters={};
const sets=surfaces.map((url,index)=>{
  const data=ff(Buffer.from(url.split(',')[1],'base64'),['-i','pipe:0','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-']);
  if(data.length!==640*360*4)throw Error('Unexpected original dimensions');
  const stage=buildStage(stageRigs[index],data);
  return {background:png(stage.plate),actors:stage.cast.map(r=>{
    const name=identity(index,r.name);
    if(r.name!=='Microphone')characters[name]??=foundation(name);
    return {id:name+'_'+index,name,chibiRig:bind(r)};
  })};
});
process.stdout.write(JSON.stringify({sets,characters}));
