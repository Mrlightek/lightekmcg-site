import fs from 'node:fs';
import assert from 'node:assert/strict';
import {compileSong,player} from '../web/lmmi-stage-song.mjs';
import {execFileSync} from 'node:child_process';
const root=new URL('../web/assets/empire/',import.meta.url);
const source=fs.readFileSync(new URL('Empire.kaiso',root),'utf8');
const motion=JSON.parse(fs.readFileSync(new URL('performance.json',root)));
const film=compileSong(source,motion.length);
assert.equal(film.frames,3669);
assert.equal(film.shots.length,41);
assert.throws(()=>compileSong(source.replace('.sky','.missing'),motion.length));
assert.throws(()=>compileSong(source.replace('170','169'),motion.length));
const pictures=[];
for(const id of [0,2]){
  pictures[id]=execFileSync('ffmpeg',['-v','error','-i',new URL(id+'.gif',root).pathname,'-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-']);
}
const fixed={...film,light:0,camera:0};
const sample=player(fixed,pictures,motion);
const control=player({...fixed,gesture:0,articulation:0},pictures,motion);
for(const [frame,x,y] of [[607,236,200],[690,300,154]]){
  const raw=sample(frame).slice(),still=control(frame);
  let moved=0;
  for(let i=y-18;i<y+18;i++)for(let j=x-18;j<x+18;j++){
    const off=4*(i*640+j);
    if(Math.abs(raw[off]-still[off])>9)moved++;
  }
  assert.ok(moved>60);
  sample(frame+4);
  assert.deepEqual(raw,sample(frame));
  console.log('Locked camera',frame,moved,'changed pixels');
}
