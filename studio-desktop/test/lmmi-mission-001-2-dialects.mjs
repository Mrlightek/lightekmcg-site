import assert from 'node:assert/strict';
import {speechRegions,speechCadences,speechLanguages,speakingStyle,phoneticStudyTokens} from '../web/lmmi-speaking-style.mjs';
import {planSpeech,renderSpeech} from '../web/lmmi-speech.mjs';
import {parsePronunciationOverrides} from '../web/lmmi-pronunciation.mjs';
import {newVoiceSketch,voiceIdentitySnapshot,renderVoiceSketch} from '../web/lmmi-voice.mjs';
import {voiceSketchView} from '../web/lmmi-voice-view.mjs';
import {blankProject,readProject} from '../web/project.mjs';
import {creativeChange,interpretCreative} from '../web/creative-actions.mjs';
const speech={text:'We can create music together. Are you ready?',delivery:'neutral',rate:1};
const profile=newVoiceSketch(),base=renderSpeech(speech,profile);
for(const region of Object.keys(speechRegions)){
 const regional=renderSpeech({...speech,region},profile);
 assert.deepEqual(regional.pcm,base.pcm); // no unreviewed automatic accent inference
 assert.equal(regional.plan.speakingStyle.region,region);
 assert.equal(regional.plan.speakingStyle.regionalStatus,region==='general'?'general_english':'unreviewed');
}
for(const cadence of ['even','expressive','deliberate']){
 const take=renderSpeech({...speech,cadence},profile);
 assert.notEqual(take.plan.durationMs,base.plan.durationMs);
 assert.notDeepEqual(take.pcm,base.pcm);
 assert.ok(take.pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<=.85));
 assert.equal(take.plan.speakingStyle.cadence,cadence);
}
const phones=parsePronunciationOverrides('MÈSI = M EH0 S IY1');
assert.equal(phones['mèsi'],'M EH0 S IY1');
assert.deepEqual(phoneticStudyTokens('Me\u0300si!'),['mèsi','!']);
for(const [region,language] of [['haiti','ht'],['dominica','kweyol-dm']]){
 const line={text:'Mèsi!',delivery:'warm',rate:1,region,language,cadence:'even',pronunciations:phones};
 const take=renderSpeech(line,profile);
 assert.equal(take.plan.pronunciation[0].source,'authored_phonetic_study');
 assert.equal(take.plan.pronunciation[0].phones,phones['mèsi']);
 assert.equal(take.plan.speakingStyle.languageStatus,'explicit_phones_only');
 assert.ok(take.pcm.some(x=>x!==0));
 assert.throws(()=>planSpeech({...line,pronunciations:{}},48),/mèsi/);
 assert.throws(()=>planSpeech({...line,text:'music'},48),/music/); // no silent English fallback
 assert.throws(()=>planSpeech({...line,text:'Mèsi 123'},48),/spell out numbers/);
 let id=0;const next=()=>String(++id);
 const project=creativeChange(blankProject(),{kind:'voice-sketch',settings:{speech:line}},next).scene;
 const reopened=readProject(JSON.parse(JSON.stringify(project)));
 assert.deepEqual(renderVoiceSketch(project.voiceSketch),renderVoiceSketch(reopened.voiceSketch));
 assert.deepEqual(voiceIdentitySnapshot(project.voiceSketch),voiceIdentitySnapshot(reopened.voiceSketch));
 const changed=creativeChange(reopened,interpretCreative('Prepare original voice speech: Mèsi.'),next).scene;
 assert.equal(changed.voiceSketch.speech.language,language);
 assert.equal(changed.voiceSketch.speech.region,region);
 assert.equal(changed.voiceSketch.speech.cadence,'even');
 assert.deepEqual(changed.voiceSketch.identity,reopened.voiceSketch.identity);
 const view=voiceSketchView(reopened.voiceSketch);
 assert.match(view,/Haiti/);assert.match(view,/Dominica/);
 assert.match(view,/Regional profiles are unreviewed/);
}
for(const patch of [{region:'__proto__'},{language:'xx'},{cadence:'invalid'},{region:null},{cadence:2}])
 assert.throws(()=>planSpeech({...speech,...patch},48));
assert.equal(Object.keys(speechCadences).length,4);
assert.equal(Object.keys(speechLanguages).length,7);
console.log('Mission 001.2D: regional labels, independent cadence, Unicode phonetic study, no silent English fallback, deterministic PCM and canonical persistence passed.');
