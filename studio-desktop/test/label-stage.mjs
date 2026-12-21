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
const rigs=JSON.parse(fs.readFileSync(new URL('rigs.json',root)));
const fixed={...film,light:0,camera:0};
const sample=player(fixed,pictures,motion,rigs);
const control=player({...fixed,gesture:0,articulation:0},pictures,motion,rigs);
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
const keyed=source.replace('return film','film.key(shot: 6, actor: .Conductor, joint: .hand_l, frame: 22, degrees: 14)\n    return film');
const keyedPlan={...compileSong(keyed,motion.length),light:0,camera:0};
const edited=player(keyedPlan,pictures,motion,rigs)(607);
const original=sample(607);
assert.notDeepEqual(edited,original);
for(let y=0;y<360;y++){
  const row=y*640*4;
  assert.deepEqual(edited.subarray(row+320*4,row+640*4),original.subarray(row+320*4,row+640*4));
}
assert.throws(()=>player(compileSong(keyed.replace('.hand_l','.missing'),motion.length),pictures,motion,rigs),/Unknown joint/);
assert.throws(()=>compileSong(keyed.replace('frame: 22','frame: 83'),motion.length));
