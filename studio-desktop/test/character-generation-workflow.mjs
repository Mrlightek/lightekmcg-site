// Contract tests only: synthetic gateway responses do not prove model inference.
import assert from 'node:assert/strict';
globalThis.window={};
const {liiStartupAvailability}=await import('../web/lii.mjs');
import {prepareNativeCharacterReview,verifiedNativeCharacterReview} from '../web/nevaeh.mjs';
const verified={status:'ready',code:'ARTIFACT_VERIFIED',probeDigest:'a'.repeat(64),peakRSSBytes:4*1024**3,size:'512x768',maxSteps:24};
for(const state of [undefined,{status:'blocked'}, {...verified,peakRSSBytes:6*1024**3},{...verified,probeDigest:'none'}])
  assert.equal(liiStartupAvailability(state,true,'512x768',24).allowed,false);
assert.equal(liiStartupAvailability(verified,true,'512x768',24).allowed,true);
assert.equal(liiStartupAvailability(verified,true,'512x768',25).allowed,false);
assert.equal(liiStartupAvailability(verified,true,'256x320',24).allowed,false);
const study={project:'actor',commit:'before',source:'a'.repeat(64)};
const stage3d={objects:[{kind:'character',rig:{parts:[{name:'test part'}]}}]};
const document={conceptSource:study.source,stage3d,shots:[{id:'main'}]};
const opened={project:{id:'actor',head:'before',revision:1},document};
const bound={project:{id:'actor',head:'after',revision:2},document:{...document,filmScene:{stageBinding:true,renderer:'mitsuba'}}};
const requests=[];
const send=async p=>{requests.push(p);return p.action==='open'?opened:bound;};
assert.equal(await prepareNativeCharacterReview({send,study}),bound);
assert.deepEqual(requests,[{action:'open',project:'actor'},{action:'filmBindStage',project:'actor',revision:1,shot:'main',profile:'character-review',renderer:'mitsuba'}]);
await assert.rejects(prepareNativeCharacterReview({send,study:{...study,commit:'stale'}}),/revision changed/);
await assert.rejects(prepareNativeCharacterReview({send,study,renderer:'network'}),/supported local/);
const expected={project:'actor',commit:'after'};
const job={...expected,status:'completed',mode:'still',receipt:{stageBinding:true,skinnedCharacters:1,renderer:'Mitsuba CPU',frames:1,width:896,height:504}};
assert.equal(verifiedNativeCharacterReview(job,expected),true);
for(const bad of [{...job,status:'failed'},{...job,mode:'clip'},{...job,provider:'stage'},{...job,commit:'old'},{...job,receipt:{...job.receipt,renderer:'WebGL'}},{...job,receipt:{...job.receipt,skinnedCharacters:0}}])
  assert.equal(verifiedNativeCharacterReview(bad,expected),false);
console.log('PASS: local 512x768 admission and native review routing/receipt contracts');
