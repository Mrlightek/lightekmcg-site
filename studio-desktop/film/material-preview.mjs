import fs from 'node:fs';
import {prepareLook} from '../web/look-material.mjs';
import {ff,png} from './studio-raster.mjs';
const {study,texture,target}=JSON.parse(fs.readFileSync(0,'utf8'));
const shade=prepareLook(study,[texture]);
const [w,h]=study.sourceSize,data=Buffer.alloc(w*h*4);
const selected=study.chibiRig.parts.find(p=>p.name===target);
for(const p of study.chibiRig.parts){
  if(p!==selected&&!(target.endsWith('_face')&&p.group===selected.group&&p.material==='skin'))continue;
  const raw=ff(Buffer.from(p.art.split(',')[1],'base64'),['-i','pipe:0','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-']);
  if(raw.length!==p.w*p.h*4)throw Error('Unexpected sample dimensions');
  const rgba=shade(p,raw);
  for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){
    const k=4*(y*p.w+x);
    if(rgba[k+3])data.set(rgba.subarray(k,k+4),4*((p.y+y)*w+p.x+x));
  }
}
process.stdout.write(png({w,h,data}));
