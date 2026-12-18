import assert from 'node:assert/strict';
import {blankProject,defaultRig,readProject} from '../web/project.mjs';
import {creatorObjectives,creatorEvidence,interpretCreator,productDraft} from '../web/creator.mjs';
import {blankSequence} from '../web/sequence.mjs';
import {primitives} from '../web/stage3d-geometry.mjs';

assert.equal(Object.keys(creatorObjectives).length,8);
const project=blankProject();
project.creator={objective:'commercial',intent:'Make an adjustable table lamp.'};
const original=structuredClone(project);
let serial=0;
const options={id:()=>String(++serial),name:'Desk light',height:1.2,color:'#abcabc',seconds:18};
const draft=productDraft(project,options);
assert.equal(draft.creator.intent,project.creator.intent);
assert.deepEqual(project,original);
assert.equal(draft.stage3d.objects.length,7);
assert.equal(draft.shots.length,3);
assert.equal(draft.stage3d.floorGrid,false);
assert.ok(draft.stage3d.shadows);
assert.ok(draft.shots.every(shot=>shot.camera3d&&shot.move!=='locked'));
assert.equal(productDraft(project,{...options,height:.75}).stage3d.objects.length,7);
assert.throws(()=>productDraft(draft,options),/empty scene/);
assert.throws(()=>productDraft({...project,ground:{surface:'grass'}},options),/empty scene/);
assert.throws(()=>productDraft(project,{...options,seconds:35}),/15 to 30/);
assert.throws(()=>readProject({...project,creator:{objective:'invalid',intent:''}}),/production brief/);
assert.equal(interpretCreator('Please build a room.').choice,'interior');
assert.equal(interpretCreator('Draft my script scene').operation,'screenplay');
assert.throws(()=>interpretCreator('Build an interior and delete the project'),/no mapped/);

const narrator={id:'speaker',name:'Narrator',voiceOnly:true,voice:'deep',x:.5,depth:1,
  rig:defaultRig(),mouth:[.5,.5]};
const voiced=readProject({...draft,actors:[narrator],lines:[
  {id:'narration',actor:narrator.id,start:1,text:'The lamp casts a shadow.',takes:[],active:null}
]});
assert.equal(creatorEvidence(voiced,blankSequence()).cast,'Add original character artwork');
assert.throws(()=>readProject({...voiced,actors:[{...narrator,voiceOnly:false}]}),/invalid rig or artwork/);
assert.throws(()=>readProject({...voiced,actors:[{...narrator,art:'assets/nia.webp'}]}),/invalid rig or artwork/);

const {cylinder}=primitives();
assert.equal(cylinder.length,64*12*8);
assert.deepEqual([...cylinder.slice(3,6)].map(v=>Number(v.toFixed(3))),[.995,0,.098]);
assert.deepEqual([...cylinder.slice(6*8+3,6*8+6)],[0,1,0]);
console.log('Creator validation, local command safety, revision inputs, editability, narration and smooth product geometry passed.');
