import assert from 'node:assert/strict';
import {planSpeech,renderSpeech} from '../web/lmmi-speech.mjs';
import {applyLearnedProsody} from '../web/lmmi-learned-prosody.mjs';
import {newVoiceSketch} from '../web/lmmi-voice.mjs';
const speech={text:'test',rate:1,delivery:'neutral',region:'haiti',language:'ht-native',pronunciations:{test:'AOPEN1'}};
const profile=newVoiceSketch('lower');
const plan=planSpeech(speech,profile.pitch);
const model={version:1,kind:'lmmi-pooled-prosody',evidence:'synthetic_fixture',acceptance:'research_only',
  features:['bias','position','position_squared','stress','initial','final'],
  models:{'ht-native':{AOPEN:{coefficients:{log_duration_ms:[Math.log(210),0,0,0,0,0],relative_pitch_start_st:[2,0,0,0,0,0]}}}}};
assert.throws(()=>renderSpeech(speech,profile,model),/Valid local/);
const applied=applyLearnedProsody(plan,model,'ht-native',profile.pitch,{allowFixture:true});
assert.equal(applied.segments[0].ms,210);
assert.equal(applied.segments[0].pitch,profile.pitch+2);
assert.equal(applied.durationMs,applied.segments.reduce((a,s)=>a+s.ms,0));
assert.throws(()=>applyLearnedProsody(plan,model,'en-TT',profile.pitch,{allowFixture:true}),/Valid local/);
const baseline=renderSpeech(speech,profile);
assert.ok(baseline.pcm.length>0);
console.log('Learned prosody: numeric changes, timing, mismatch and synthetic model refusal verified; no human speech claim.');
