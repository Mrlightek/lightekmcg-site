import assert from 'node:assert/strict';
import {blankProject,defaultRig,readProject} from '../web/project.mjs';
import {creativeChange,interpretCreative,storyFields,dialoguePending} from '../web/creative-actions.mjs';

let serial=0;
const id=()=>String(++serial);
const original=blankProject();
const named=creativeChange(original,{kind:'project',objective:'animation',title:'Night Signals'},id).scene;
assert.equal(original.title,'Untitled');
assert.equal(named.title,'Night Signals');
assert.equal(named.creator.objective,'animation');
assert.throws(()=>creativeChange(original,{kind:'publish'},id),/available Studio action/);
assert.throws(()=>interpretCreative('Build a room and publish it'),/Try/);
assert.throws(()=>creativeChange(original,{kind:'coverage',seconds:30},id),/Write the story/);
const room=creativeChange(named,{kind:'place',choice:'interior'},id);
assert.deepEqual(room,creativeChange(named,interpretCreative('Build a room.'),id));
assert.ok(room.scene.measuredSet.props.length);
assert.equal(named.measuredSet,undefined);
assert.match(creativeChange(room.scene,{kind:'place',choice:'park'},id).label,/Replace/);
assert.throws(()=>creativeChange(room.scene,{kind:'story',place:'Room',action:'[[SHOT 3 B]]',dialogue:[]},id),/one line/);

const narrator={id:'voice',name:'Sol',voiceOnly:true,mouth:[.5,.5],x:.5,depth:1,rig:defaultRig()};
const script=creativeChange({...room.scene,actors:[narrator]},{
  kind:'story',place:'Listening room',action:'A light reflects on the window.',
  dialogue:[{actor:narrator.id,text:'The city is finally quiet.'}]
},id).scene;
assert.equal(storyFields(script).dialogue[0].actor,'voice');
assert.equal(storyFields(script).action,'A light reflects on the window.');
const cut=creativeChange(script,interpretCreative('Draft 30 seconds'),id).scene;
assert.equal(cut.title,'Night Signals');
assert.equal(cut.duration,30);
assert.equal(cut.lines[0].text,'The city is finally quiet.');
assert.equal(dialoguePending(cut).length,1);
assert.equal(creativeChange(cut,{kind:'delivery',line:cut.lines[0].id,feeling:'quiet'},id).scene.lines[0].delivery,'quiet');
assert.match(creativeChange(cut,{kind:'coverage',seconds:30},id).label,/Replace/);
assert.throws(()=>creativeChange({...script,planning:{...script.planning,
  script:script.planning.script+'\n\nEXT. OTHER PLACE\n\nWind blows.'}},
  {kind:'story',place:'Room',action:'Wind blows.',dialogue:[]},id),/preserve those details/);
const lit=creativeChange(cut,interpretCreative('Use warm light'),id).scene;
assert.ok(lit.shots.every(shot=>shot.lighting.practical.color==='#ffd0a0'));
assert.equal(readProject(JSON.parse(JSON.stringify(lit))).creator.objective,'animation');
console.log('Creative decisions share the same validated Studio data and reject unsupported operations.');

const music=creativeChange(lit,interpretCreative('Add a quiet score'),id).scene;
const lower=creativeChange(music,interpretCreative('Set the score level to 18%'),id).scene;
assert.equal(lower.musicGain,.18);
assert.deepEqual(lower.scorePattern,music.scorePattern);
assert.throws(()=>creativeChange(music,{kind:'score-level',percent:101},id),/0% to 100%/);
