import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sample} from '../web/project.mjs';
import {parseScreenplay} from '../web/screenplay.mjs';
import {productionDraft,productionReadiness} from '../web/lmmi.mjs';

const script=readFileSync(new URL('fixtures/signed-mission-001.fountain',import.meta.url),'utf8');
const project=sample();
project.planning={script,notes:'',casting:{}};
project.shots[0].lighting={cast:{},practical:{intensity:35,x:70,y:32,radius:22,color:'#ffc483'}};
const initial=structuredClone(project);
let next=0;
const draft=(source=project,options={})=>productionDraft(source,{sceneIndex:0,seconds:20,id:()=>String(++next),...options});
const {scene}=draft();
assert.deepEqual(project,initial);
assert.equal(scene.duration,20);
assert.equal(scene.storyboard.blocks.reduce((n,block)=>n+block.frames,0),480);
assert.deepEqual(scene.lines.map(line=>line.text),parseScreenplay(script).scenes[0].dialogue.map(cue=>cue.text));
assert.ok(scene.lines.every(line=>line.direction?.look==='notice'&&line.direction.listener!==line.actor));
assert.ok(scene.shots.every(shot=>shot.lighting?.practical.intensity===35));
assert.ok(scene.shots.some(shot=>shot.move==='push'));
assert.equal(productionReadiness(scene,{ffmpeg:true}).length,8);

const authored=structuredClone(project);
authored.planning.script=script+'\n[[SHOT 3 PUSH_B]]\n';
assert.deepEqual(draft(authored).scene.shots.map(({start,target,move})=>[start,target,move]),
  [[0,'both',undefined],[3,'havic','push']]);
assert.deepEqual(draft(authored).scene.lines.map(line=>line.text),scene.lines.map(line=>line.text));
authored.planning.script=script+'\n[[SHOT 21 PUSH_B]]\n';
assert.throws(()=>draft(authored),/authored camera cue/);
authored.planning.script=script.replace('HAVIC','UNASSIGNED');
assert.throws(()=>draft(authored),/Assign UNASSIGNED/);
assert.throws(()=>draft(project,{seconds:5}),/needs at least/);
assert.throws(()=>draft(project,{sceneIndex:1}),/Choose a Fountain scene/);
console.log('LMMI timing, source dialogue, authored cameras, listener cues, lighting and draft isolation passed.');
