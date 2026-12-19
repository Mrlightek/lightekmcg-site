import assert from 'node:assert/strict';
import {newVoiceSketch,validateVoiceSketch,renderVoiceSketch,voiceSketchWav,vocalSampleRate} from '../web/lmmi-voice.mjs';
import {voiceSketchView} from '../web/lmmi-voice-view.mjs';
const lower=newVoiceSketch('lower'), higher=newVoiceSketch('higher');
const a=renderVoiceSketch(lower), b=renderVoiceSketch(higher);
assert.equal(a.length,36000);
assert.equal(a[0],0);assert.equal(a.at(-1),0);
assert.ok(a.every(Number.isFinite));
assert.ok(a.every(x=>Math.abs(x)<=1));
assert.ok(a.reduce((n,x)=>n+x*x,0)/a.length>.0001);
assert.notDeepEqual(a,b);
assert.deepEqual(a,renderVoiceSketch(lower));
for(const settings of [{pitch:52},{vowel:'ee'},{resonance:1.2},{breath:.4},{brightness:.9},{vibrato:.9}]){
  assert.notDeepEqual(a,renderVoiceSketch({...lower,...settings}));
}
for(const settings of [{pitch:NaN},{seconds:5},{seconds:0},{vowel:'x'},{resonance:0},{foundation:'__proto__'},{version:2},{extra:true}]){
  assert.throws(()=>validateVoiceSketch({...lower,...settings}),/invalid settings/);
}
const wav=voiceSketchWav(lower), header=new DataView(wav.buffer);
assert.equal(new TextDecoder().decode(wav.slice(0,4)),'RIFF');
assert.equal(header.getUint32(4,true),wav.length-8);
assert.equal(header.getUint32(24,true),vocalSampleRate);
assert.equal(header.getUint32(40,true),a.length*2);
assert.equal(wav.length,44+a.length*2);
assert.match(voiceSketchView(lower),/data-voice-audition/);
assert.match(voiceSketchView(higher),/value="60"/);
console.log('Original voice V0: deterministic non-silent PCM, distinct foundations, audible parameter changes, valid WAV, validation and view passed.');
