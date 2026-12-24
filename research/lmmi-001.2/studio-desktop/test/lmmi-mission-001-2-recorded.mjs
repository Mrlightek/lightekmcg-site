import assert from 'node:assert/strict';
import {makeSpeechRecording,planRecordedSpeech,renderRecordedSpeech,recordingPCM,validateRecordedCorpus} from '../web/lmmi-recorded-speech.mjs';
import {renderVoiceSketch,voiceSketchWav,voiceIdentitySnapshot} from '../web/lmmi-voice.mjs';
import {blankProject,readProject} from '../web/project.mjs';
import {creativeChange,interpretCreative} from '../web/creative-actions.mjs';
import {voiceSketchView} from '../web/lmmi-voice-view.mjs';
// Synthetic marker signals test transport and joining, not naturalness.
const pcm=Float32Array.from({length:2400},(_,i)=>Math.round(3276*Math.sin(i*.08))/32768);
const meta={region:'trinidad',language:'en-tt',delivery:'neutral',source:'creator-authorized'};
const make=(id,text,extra={})=>makeSpeechRecording({id,text,pcm,...meta,...extra});
const a=make('1','We go'),b=make('2','home.'),exact=make('3','We go home.');
const request={text:'We go home.',rate:1,region:'trinidad',language:'en-tt',delivery:'neutral'};
const joined={version:1,clips:[a,b]},whole={version:1,clips:[a,b,exact]};
assert.equal(planRecordedSpeech(request,whole).status,'exact_recording');
assert.deepEqual(renderRecordedSpeech(request,whole).pcm,pcm);
const result=renderRecordedSpeech(request,joined);
assert.equal(result.plan.status,'joined_recordings');assert.equal(result.pcm.length,5280);assert.ok(result.pcm.slice(2400,2880).every(x=>x===0));
for(const req of [{...request,text:'We go outside.'},{...request,language:'en'},{...request,region:'jamaica'},{...request,delivery:'warm'}]){
 assert.equal(planRecordedSpeech(req,whole).status,'missing_recordings');assert.throws(()=>renderRecordedSpeech(req,whole),/no synthetic fallback/);
}
assert.throws(()=>renderRecordedSpeech({...request,rate:1.2},whole),/original speaking rate/);
assert.throws(()=>make('4','same',{source:'unknown'}),/permission/);
assert.throws(()=>make('4','same',{pcm:new Float32Array(2400)}),/audible/);
assert.throws(()=>validateRecordedCorpus({version:1,clips:[a,a]}),/metadata/);
assert.throws(()=>validateRecordedCorpus({version:1,clips:[{...a,pcm16:'AAAA!'}]}),/audio/);
const stereo={sampleRate:48000,length:4800,numberOfChannels:2,getChannelData:()=>Float32Array.from({length:4800},(_,i)=>i%2?.5:-.5)};
assert.ok(recordingPCM(stereo).every(x=>x===0));
let serial=40;const id=()=>String(++serial);
const initial=blankProject();
const p=creativeChange(initial,{kind:'voice-sketch',settings:{speech:request,speechMode:'recorded',recordedCorpus:whole}},id).scene;
assert.deepEqual(renderVoiceSketch(p.voiceSketch),pcm);
assert.equal(voiceSketchWav(p.voiceSketch).length,44+4800);
const reopened=readProject(JSON.parse(JSON.stringify(p)));
assert.deepEqual(renderVoiceSketch(reopened.voiceSketch),pcm);
assert.match(voiceSketchView(reopened.voiceSketch),/Exact original utterance/);
assert.ok(!('recordedCorpus' in voiceIdentitySnapshot(p.voiceSketch)));
assert.throws(()=>creativeChange(p,{kind:'voice-sketch',foundation:'higher'},id),/recordings/);
const q=creativeChange(reopened,interpretCreative('Prepare original voice speech: We go outside.'),id).scene;
assert.equal(q.voiceSketch.speechMode,'recorded');assert.throws(()=>renderVoiceSketch(q.voiceSketch),/no synthetic fallback/);
assert.match(voiceSketchView(q.voiceSketch),/Missing matching recordings/);
assert.deepEqual(initial,blankProject()); // project defaults deterministic
console.log('Mission 001.2G: exact PCM, bounded chunk joins, permission, language/delivery isolation, missing-content refusal, local import resampling and project roundtrip passed.');
