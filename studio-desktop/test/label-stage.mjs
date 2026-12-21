import {buildStage} from '../web/rig-stage.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {compileSong,player} from '../web/lmmi-stage-song.mjs';
import {execFileSync} from 'node:child_process';
const root=new URL('../web/assets/empire/',import.meta.url);
const supplied=fs.readFileSync(new URL('Empire.kaiso',root),'utf8');
const source=supplied.split('\n').filter(l=>!l.includes('film.motion(')).join('\n');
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
for(const i of [0,2])pictures[i]=buildStage(rigs[i],pictures[i]);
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

const take=JSON.parse(fs.readFileSync(new URL('singing.json',root)));
const n=607;
const cue=take.cues.findIndex(c=>c.start<=n/24&&c.end>n/24)+1;
const corrected=value=>compileSong(source.replace('return film','film.viseme(cue: '+cue+', shape: .'+value+')\n    return film'),motion.length);
const render=(plan,frame,score=motion)=>player({...plan,light:0,camera:0,gesture:0},pictures,score,rigs,take)(frame);
assert.throws(()=>corrected('Z'));
const closed=render(corrected('A'),n);
const wide=render(corrected('D'),n);
assert.notDeepEqual(closed,wide);
assert.deepEqual(render(corrected('A'),690),render(corrected('D'),690));
const loud=motion.slice();
loud[n]=[255-motion[n][0],...motion[n].slice(1)];
assert.deepEqual(render(film,n,loud),render(film,n));
for(let i=0;i<closed.length;i+=4){
  const x=i/4%640,y=Math.floor(i/2560);
  if(x<410||x>448||y<118||y>158)assert.ok(closed[i]===wide[i]&&closed[i+1]===wide[i+1]&&closed[i+2]===wide[i+2]);
}
console.log('Rhubarb, Kaiso corrections, silent reactions and mix independence passed');
