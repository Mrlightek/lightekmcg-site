import fs from 'node:fs';
import assert from 'node:assert/strict';
import {ff} from '../film/studio-raster.mjs';
import {prepareLook} from '../web/look-material.mjs';

const look=JSON.parse(fs.readFileSync(process.argv[2]));
const [w,h]=look.sourceSize,shade=prepareLook(look);
const decode=input=>ff(input,['-i','pipe:0','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-']);
const image=Buffer.alloc(w*h*4);
let skin;
for(const p of look.chibiRig.parts){
  const raw=decode(Buffer.from(p.art.split(',')[1],'base64'));
  assert.equal(raw.length,p.w*p.h*4);
  const pixels=shade(p,raw);
  for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){
    const k=4*(y*p.w+x);
    if(pixels[k+3])image.set(pixels.subarray(k,k+4),4*((p.y+y)*w+p.x+x));
  }
  if(p.name==='Crown_face')skin={p,raw};
}
assert.ok(image.equals(decode(fs.readFileSync('web/assets/empire/0.gif'))),'Native reconstruction differs from the supplied raster');
const {p,raw}=skin;
const before=shade(p,raw,true);
look.edits[p.name]={nose:1.45,light:.82};
assert.notDeepEqual(before,shade(p,raw,true));
assert.ok(!raw.equals(Buffer.from(shade(p,raw))));
assert.ok(raw.equals(Buffer.from(shade({...p,name:'Set_gallery'},raw))));
console.log('Neutral raster fidelity, portrait depth and material isolation passed');
