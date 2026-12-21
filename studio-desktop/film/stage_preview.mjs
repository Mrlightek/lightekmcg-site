import {evaluate,gradePixels,delivery} from '../web/lmmi-engine.mjs';
// Drive the same stage renderer as the Studio viewport on a local EGL worker.
import fs from 'node:fs';
import {cameraView,filmStagePreview} from '../web/scene.mjs';
import {renderStage3D} from '../web/stage3d-render.mjs';
import {loadStageTextures} from '../web/stage3d-assets.mjs';
import {readProject} from '../web/project.mjs';
const [file,w,h,...times]=process.argv.slice(2);
const doc=readProject(JSON.parse(fs.readFileSync(file)));
if(w==='delivery'){console.log(JSON.stringify(delivery(doc,h==='clip')));process.exit(0);}
if(w==='sound'){
  globalThis.window=globalThis;
  await import('../../public/lightek/studio-music-core.js');
  const {makeMix}=await import('../web/sound.mjs');
  const {printPerformance}=await import('../web/lmmi-audition.mjs');
  const performance=await printPerformance(doc);
  const wave=performance?.wave??await makeMix(doc);
  if(performance?.audit)fs.writeFileSync(h+'.audit.json',JSON.stringify(performance.audit));
  fs.writeFileSync(h,Buffer.from(await wave.arrayBuffer()));
  process.exit(0);
}
const constants={ARRAY_BUFFER:34962,CLAMP_TO_EDGE:33071,COLOR_ATTACHMENT0:36064,COLOR_BUFFER_BIT:16384,
  DEPTH_ATTACHMENT:36096,DEPTH_BUFFER_BIT:256,DEPTH_COMPONENT16:33189,DEPTH_TEST:2929,DITHER:3024,
  DYNAMIC_DRAW:35048,FLOAT:5126,FRAGMENT_SHADER:35632,FRAMEBUFFER:36160,LINEAR:9729,LINES:1,NEAREST:9728,
  POINTS:0,RENDERBUFFER:36161,RGBA:6408,STATIC_DRAW:35044,TEXTURE_2D:3553,TEXTURE_MAG_FILTER:10240,
  TEXTURE_MIN_FILTER:10241,TEXTURE_WRAP_S:10242,TEXTURE_WRAP_T:10243,TRIANGLES:4,TRIANGLE_STRIP:5,
  UNSIGNED_BYTE:5121,VERTEX_SHADER:35633,COMPILE_STATUS:35713,LINK_STATUS:35714,HIGH_FLOAT:36338};
for(let i=0;i<8;i++)constants['TEXTURE'+i]=33984+i;
function send(bytes){
  for(let i=0;i<bytes.length;)i+=fs.writeSync(1,bytes,i,bytes.length-i);
}
function call(method,...args){
  const bytes=method==='bufferData'?Buffer.from(args[1].buffer,args[1].byteOffset,args[1].byteLength):null;
  if(bytes)args[1]=bytes.length;
  send(Buffer.from(JSON.stringify([method,...args])+'\n'));
  if(bytes)send(bytes);
  const buf=Buffer.alloc(4);
  if(fs.readSync(0,buf,0,4)!==4)throw Error('EGL worker closed');
  return buf.readInt32LE();
}
globalThis.Image=class{
  async decode(){
    const id=call('image',this.src);
    this.id=id;this.width=call('width',id);this.height=call('height',id);
  }
};
const gl=new Proxy(constants,{get(obj,key){
  if(key in obj)return obj[key];
  if(key==='getShaderPrecisionFormat')return ()=>({precision:call('precision')});
  if(key==='getExtension')return name=>call('extension',name);
  return (...args)=>call(key,...args);
}});
const canvas={getContext:k=>{if(k!='webgl')throw Error(k);return gl},addEventListener(){}};
let main=true;globalThis.document={createElement(){if(main){main=false;return canvas;}return {id:-1,getContext:()=>({fillText(text){if(text)throw Error('Lettering needs a desktop canvas');}})};}};
await loadStageTextures(doc.stage3d);
for(const time of times){
  const frame=doc.lmmi?evaluate(doc,Number(time)):{doc,time:Number(time)};
  const view=cameraView(frame.doc,frame.time);
  if(renderStage3D(filmStagePreview(frame.doc),view,+w,+h)!==canvas)throw Error('Requires a single stage camera.');
  if(!frame.post){call('capture');continue;}
  send(Buffer.from('["readback"]\n'));
  const pixels=Buffer.alloc(4*w*h);
  for(let i=0;i<pixels.length;){
    const count=fs.readSync(0,pixels,i,pixels.length-i);
    if(!count)throw Error('Incomplete EGL readback');
    i+=count;
  }
  const metrics=gradePixels(pixels,frame.post);
  send(Buffer.from(JSON.stringify(['composite',frame.post,metrics])+'\n'));
  send(pixels);
  if(fs.readSync(0,Buffer.alloc(4),0,4)!==4)throw Error('Missing capture receipt');
}
