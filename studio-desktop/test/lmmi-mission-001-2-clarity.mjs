import assert from 'node:assert/strict';
import {renderSpeech} from '../web/lmmi-speech.mjs';
import {newVoiceSketch} from '../web/lmmi-voice.mjs';
// Acoustic regression following founder's failed intelligibility audition.
// These are spectral checks, not a substitute for listeners or ASR.
function bandFractions(input){
 const x=input.slice(720,2160);
 const n=x.length;let low=0,mid=0,high=0,total=0;
 for(let k=1;k<=Math.floor(n*6500/24000);k++){
  let re=0,im=0;
  for(let i=0;i<n;i++){
   const y=x[i]*(.5-.5*Math.cos(2*Math.PI*i/(n-1))),a=2*Math.PI*k*i/n;
   re+=y*Math.cos(a);im+=y*Math.sin(a);
  }
  const e=re*re+im*im,f=k*24000/n;total+=e;
  if(f<400)low+=e;
  if(f>=1000&&f<3000)mid+=e;
  if(f>=1800&&f<3200)high+=e;
 }
 return {low:low/total,mid:mid/total,high:high/total};
}
const results={};
for(const foundation of ['lower','higher']){
 const profile=newVoiceSketch(foundation);
 const probe=phone=>renderSpeech({text:'test',rate:1,delivery:'neutral',pronunciations:{test:phone+'1'}},profile).pcm;
 const samples=Object.fromEntries(['AOPEN','IBASE','UBASE','EMID','ECLNAS','EOPEN'].map(p=>[p,bandFractions(probe(p))]));
 for(const [phone,s] of Object.entries(samples)){
  assert.ok(s.low<.80,foundation+' '+phone+' low-frequency domination '+s.low);
  assert.ok(s.mid>.065,foundation+' '+phone+' missing upper formant '+s.mid);
 }
 assert.ok(samples.IBASE.high>samples.UBASE.high+.10,'front/back vowel contrast');
 assert.ok(samples.EMID.high>samples.UBASE.high+.10,'front rounded contrast');
 results[foundation]=samples;
}
console.log('Mission 001.2F clarity: non-dominant low band and upper formant energy, front/back vowel separation (both foundations): '+JSON.stringify(results));
