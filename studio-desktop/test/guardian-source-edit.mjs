import assert from 'node:assert/strict';
import {blankProject,readProject} from '../web/project.mjs';
import {guardianTemplate} from '../web/guardian-ident.mjs';
const sr=48000,n=16*sr,L=new Float32Array(n),R=new Float32Array(n);
for(let k=0;k<n;k++){L[k]=.37*Math.sin(2*Math.PI*53*k/sr);R[k]=.23*Math.cos(2*Math.PI*67*k/sr)}
const source={sampleRate:sr,length:n,numberOfChannels:2,getChannelData:i=>i?R:L};
let decoded=false;
globalThis.window={AudioContext:class{decodeAudioData(bytes,ok){decoded=true;ok(source)}}};
const {cutGuardianCue,importGuardianCue}=await import('../web/sound.mjs');
const opts={start:7.663,rate:.94,seconds:8};
const wav=await cutGuardianCue(source,opts).arrayBuffer(),v=new DataView(wav);
assert.equal(wav.byteLength,44+8*sr*4);
assert.equal(v.getUint16(22,true),2);assert.equal(v.getUint32(24,true),sr);
assert.equal(v.getInt16(44,true),0);
for(const k of [sr,Math.round(4.55*sr),6*sr]){
 const u=(opts.start+k/sr*opts.rate)*sr,j=Math.floor(u),f=u-j;
 for(let c=0;c<2;c++){
  const A=source.getChannelData(c),expect=A[j]*(1-f)+A[j+1]*f;
  assert.ok(Math.abs(v.getInt16(44+k*4+c*2,true)/32767-expect)<.00004);
 }
}
assert.ok(Math.abs(v.getInt16(wav.byteLength-2,true))<2);
for(const invalid of [{start:15},{rate:.2},{rate:2},{seconds:25},{start:NaN},{start:-1}])
 assert.throws(()=>cutGuardianCue(source,{...opts,...invalid}),/excerpt/);
const added=await importGuardianCue(new Blob([new Uint8Array(16)]),opts);
assert.ok(decoded);assert.deepEqual(await added.arrayBuffer(),wav);
await assert.rejects(()=>importGuardianCue({size:31_000_000},opts),/30 MB/);
const hall='data:image/jpeg;base64,AAAA',art='data:image/png;base64,AAAA',newHall='data:image/jpeg;base64,BBBB';
const card=guardianTemplate(hall,art,'kneel');
const edited={...card,hall:newHall,sound:{label:'Local source excerpt',source:'data:audio/wav;base64,'+Buffer.from(wav).toString('base64'),gain:1}};
const doc=readProject({...blankProject(),duration:8,motionGraphics:{version:1,aspect:'9:16',cards:[edited]}});
assert.deepEqual(readProject(JSON.parse(JSON.stringify(doc))).motionGraphics.cards[0],edited);
assert.equal(edited.art,card.art);assert.deepEqual(edited.choreography,card.choreography);
assert.throws(()=>readProject({...doc,motionGraphics:{...doc.motionGraphics,cards:[{...edited,hall:'https://remote.example/image.png'}]}}),/ident/i);
console.log('Local soundtrack excerpt speed/sample accuracy, stereo, fades, duration, invalid source/settings, local decode handoff, backdrop substitution and round-trip passed.');
