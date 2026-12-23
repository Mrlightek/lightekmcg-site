import assert from 'node:assert/strict';
import {dialoguePlan,episodePlan,exrPlan,mixTracks,requireLine} from '../web/output-inputs.mjs';

const project={actors:[{id:'one',voiceOnly:true},{id:'two'}],
  lines:[{actor:'one',text:'Hi'},{actor:'two',text:'Good morning'}]};
const before=JSON.stringify(project);
const plan=(caps,slots=()=>{})=>dialoguePlan(project,project.lines,caps,slots,a=>a.id);
const caps={ffmpeg:true,rhubarb:true};
assert.throws(()=>plan({ffmpeg:true}),/Line 2/);
assert.throws(()=>plan(caps,l=>{if(l.actor==='two')throw Error('No slots')}),/No slots/);
assert.deepEqual(plan(caps).map(j=>j.voice),['one','two']);
assert.equal(JSON.stringify(project),before);
assert.throws(()=>requireLine('a'.repeat(451)),/450/);
requireLine('😀'.repeat(450));
const scene={cast:['Granny'],dialogue:[{text:'Morning',speaker:'Granny'}]};
assert.throws(()=>episodePlan({scenes:[scene,{...scene,cast:[]}]},()=>({})),/Scene 2/);
assert.equal(episodePlan({scenes:[scene]},()=>1)[0],1);
const sample={scene:{stage3d:{objects:[{}]}}};
assert.throws(()=>exrPlan({from:0},121,()=>sample),/120/);
assert.throws(()=>exrPlan({from:5},2,i=>i?{}:sample),/frame 6/);
assert.equal(exrPlan({from:0},120,()=>sample).length,120);
const session={tracks:[{id:'a',mute:true},{id:'b',solo:true},{id:'c'}]};
assert.equal(mixTracks(session,null)[0].id,'b');
assert.equal(mixTracks(session,'a')[0].id,'a');
assert.throws(()=>mixTracks(session,'missing'),/stem/);
console.log('Dialogue, episode, EXR and mix input checks passed');
