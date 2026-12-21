import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {stageAssets} from '../web/empire-cast.mjs';
import {compileSong,player} from '../web/lmmi-stage-song.mjs';
import {validateHumanGraph} from '../web/human-character-graph.mjs';
const doc=JSON.parse(fs.readFileSync(process.argv[2]));
assert.equal(doc.surfaces,undefined);
for(const graph of Object.values(doc.characters))validateHumanGraph(graph,true);
const film=compileSong(doc.source,doc.motion.length);
const subset={...doc,sets:[doc.sets[0]]};
const [stage]=await stageAssets(subset,url=>new Uint8ClampedArray(execFileSync('ffmpeg',
  ['-v','error','-i','pipe:0','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-'],
  {input:Buffer.from(url.split(',')[1],'base64')})));
const rigs=doc.sets.map(s=>s.actors.map(a=>a.chibiRig));
const play=(plan,frame)=>player(plan,[stage],doc.motion,rigs,doc.singing)(frame);
const shot=film.shots[6],frame=shot.start+22;
assert.equal(shot.index,0);
assert.equal(shot.moves[0].name,'look_down');
const original=play(film,frame);
const without=compileSong(doc.source.split('\n').filter(s=>!s.includes('film.motion(shot: 7,')).join('\n'),doc.motion.length);
const neutral=play(without,frame);
assert.notDeepEqual(original,neutral);
assert.deepEqual(original.subarray(0,640*4*12),neutral.subarray(0,640*4*12));
stage.production.lmmi.specifications.find(s=>s.kind==='LMMI.VisualIntelligence').values.push=0;
assert.notDeepEqual(original,play(film,frame));
assert.throws(()=>play(compileSong(doc.source.replace('.look_down','.unknown'),doc.motion.length),frame),/Unknown performance/);
console.log('Independent native assets, motion retargeting and LMMI direction passed');
