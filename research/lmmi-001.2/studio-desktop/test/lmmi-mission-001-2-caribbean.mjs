import assert from 'node:assert/strict';
import {extendedVowel,extendedVowels,extendedConsonants} from '../web/lmmi-caribbean-phones.mjs';
import {caribbeanPronunciation} from '../web/lmmi-caribbean-language.mjs';
import {validatePronunciation} from '../web/lmmi-pronunciation.mjs';
import {articulatorTarget,tractAreas} from '../web/lmmi-vocal-anatomy.mjs';
import {planSpeech,renderSpeech} from '../web/lmmi-speech.mjs';
import {newVoiceSketch,renderVoiceSketch,voiceIdentitySnapshot} from '../web/lmmi-voice.mjs';
import {blankProject,readProject} from '../web/project.mjs';
import {creativeChange,interpretCreative} from '../web/creative-actions.mjs';
import {voiceSketchView} from '../web/lmmi-voice-view.mjs';
const say=(word,language)=>caribbeanPronunciation(word,language).phones;
assert.equal(say('mwen','ht-native'),'M W ENAS1');
assert.equal(say('renmen','ht-native'),'UVR ENAS0 M ENAS1');
assert.equal(say('bonjou','ht-native'),'B ONOPEN0 ZH UBASE1');
assert.equal(say('mwen','kweyol-dm-native'),'M W ECLNAS1');
assert.equal(say('tjè','kweyol-dm-native'),'CH EOPEN1');
assert.equal(say('djéwi','kweyol-dm-native'),'JH EMID0 W IBASE1');
assert.equal(say('mèsi','ht-native'),'M EOPEN0 S IBASE1');
assert.equal(say('kiek','jam-native'),'K JIE1 K');
assert.equal(say('gruo','jam-native'),'G R JUO1');
assert.equal(say('kyaahn','jam-native'),'K Y ANLONG1');
assert.equal(say('shuut','jam-native'),'SH ULONG1 T');
assert.equal(say('tii','jam-native'),'T ILONG1');
assert.throws(()=>say('xyz','ht-native'),/correction/);
assert.throws(()=>say('x','kweyol-dm-native'),/correction/);
for(const p of [...extendedVowels,...extendedConsonants]){
 const raw=extendedVowels.includes(p)?p+'1':p;
 assert.equal(validatePronunciation(raw),raw);
 for(const t of [0,.25,.5,.75,1])assert.ok(tractAreas(articulatorTarget(p,t),24).every(v=>v>=.045&&v<=8));
}
const a=articulatorTarget('EMID'), n=articulatorTarget('ECLNAS');
assert.equal(a.velum,0);assert.ok(n.velum>.7);
assert.deepEqual(extendedVowel('EMID').formants,extendedVowel('ECLNAS').formants);
assert.ok(extendedVowel('ALONG').length>extendedVowel('AOPEN').length);
assert.notDeepEqual(extendedVowel('JIE',0).formants,extendedVowel('JIE',1).formants);
const profile=newVoiceSketch(), speech={text:'Make way. Go home.',delivery:'warm',rate:1};
const tt={...speech,region:'trinidad',language:'en-tt'};
const standard=planSpeech(speech,profile.pitch), trini=planSpeech(tt,profile.pitch);
assert.ok(standard.segments.some(s=>s.phone==='EY'));
assert.ok(trini.segments.some(s=>s.phone==='ELONG'));
assert.ok(trini.segments.some(s=>s.phone==='OLONG'));
assert.equal(planSpeech({...tt,pronunciations:{make:'M EY1 K'}},48).pronunciation[0].phones,'M EY1 K');
assert.notDeepEqual(renderSpeech(speech,profile).pcm,renderSpeech(tt,profile).pcm);
const probe=phones=>renderSpeech({text:'test',rate:1,delivery:'neutral',pronunciations:{test:phones}},profile);
const oral=probe('EMID1'),nasal=probe('ECLNAS1');
assert.equal(oral.pcm.length,nasal.pcm.length);
assert.notDeepEqual(oral.pcm,nasal.pcm);
const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
assert.ok(rms(oral.pcm)>.01&&rms(nasal.pcm)>.01);
assert.ok(probe('ALONG1').pcm.length>probe('AOPEN1').pcm.length);
for(const [language,region,text] of [
 ['ht-native','haiti','Bonjou. Mwen renmen mizik.'],
 ['kweyol-dm-native','dominica','Bon jou. Sa kafèt?'],
 ['jam-native','jamaica','Mi laik di fuud.'],
 ['en-tt','trinidad','Today we make great music. We go home.']
]){
 const line={text,language,region,rate:1,delivery:'warm',cadence:'even'};
 const take=renderSpeech(line,profile);
 assert.ok(take.plan.estimatedWords.length);
 assert.ok(take.pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<=.85));
 assert.deepEqual(take.pcm,renderSpeech(line,profile).pcm);
 let id=0;const next=()=>String(++id);
 const project=creativeChange(blankProject(),{kind:'voice-sketch',settings:{speech:line}},next).scene;
 const reopened=readProject(JSON.parse(JSON.stringify(project)));
 assert.deepEqual(renderVoiceSketch(reopened.voiceSketch),take.pcm);
 assert.deepEqual(voiceIdentitySnapshot(project.voiceSketch),voiceIdentitySnapshot(reopened.voiceSketch));
 const newLine=creativeChange(reopened,interpretCreative('Prepare original voice speech: '+text),next).scene;
 assert.equal(newLine.voiceSketch.speech.language,language);
 assert.match(voiceSketchView(reopened.voiceSketch),/Review estimated pronunciation/);
}
assert.throws(()=>planSpeech({text:'xyz',language:'ht-native',rate:1,delivery:'neutral'},48),/correction/);
assert.equal(planSpeech({text:'xyz',language:'ht-native',rate:1,delivery:'neutral',pronunciations:{xyz:'Z IBASE1'}},48).pronunciation[0].source,'authored_phonetic_study');
console.log('Mission 001.2E: language-specific phones, spelling estimates, nasal/open tract, long vowels, dynamic glides, opt-in Trinidad vowels, preserved overrides and canonical roundtrip passed.');
