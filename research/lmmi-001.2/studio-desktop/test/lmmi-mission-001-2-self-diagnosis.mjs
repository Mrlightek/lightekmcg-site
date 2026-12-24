import assert from 'node:assert/strict';
import {test} from 'node:test';
import {diagnoseVocalPCM} from '../web/lmmi-vocal-self-diagnosis.mjs';
import {renderAcousticSpeech} from '../web/lmmi-acoustic-generator.mjs';

const plan=(...entries)=>{
  let time=0;const segments=entries.map(([phone,ms])=>{const s={phone,ms,startMs:time};time+=ms;return s;});
  return {segments,durationMs:time};
};
const p=plan(['AOPEN',100],['REST',100],['IBASE',100]);
function tone(hz=200) {
  const x=new Float32Array(p.durationMs*24);
  for(const [a,b] of [[0,2400],[4800,7200]])for(let i=a;i<b;i++)x[i]=.2*Math.cos(2*Math.PI*hz*(i-a)/24000);
  return x;
}
test('actual hard cuts are measured, candidate tapered, untouched source and silence',()=>{
  const x=tone(),original=x.slice(),{candidate,report}=diagnoseVocalPCM(x,p);
  assert.equal(report.status,'signal_repair_candidate');
  assert.deepEqual(x,original);assert.equal(candidate.length,x.length);
  assert.equal(report.before.edges.filter(e=>e.abrupt).length,2);
  assert.equal(report.after.edges.filter(e=>e.abrupt).length,0);
  assert.equal(report.after.edges[0].jump,0);assert.equal(report.after.edges[1].jump,0);
  for(let i=0;i<x.length;i++)if(!(i>=2304&&i<2400)&&!(i>=4800&&i<4896))assert.equal(candidate[i],x[i]);
  assert.deepEqual(diagnoseVocalPCM(x,p),diagnoseVocalPCM(x,p));
  assert.equal(report.releaseAuthorized,false);
});
test('PCM16 candidate is quantized and keeps every original unmodified sample',()=>{
  const q=Float32Array.from(tone(),x=>Math.round(x*32767)/32767);
  const {candidate,report}=diagnoseVocalPCM(q,p,{pcm16:true});
  assert.equal(report.status,'signal_repair_candidate');
  assert.ok(candidate.every(x=>Math.abs(x*32767-Math.round(x*32767))<.001));
  assert.equal(report.after.edges[0].jump,0);
});
test('already smooth pause abstains',()=>{
  const x=tone();for(let j=0;j<96;j++){x[2399-j]*=j/95;x[4800+j]*=j/95;}
  const r=diagnoseVocalPCM(x,p);assert.equal(r.candidate,null);assert.equal(r.report.status,'no_supported_repair');
});
test('pitch measurements and pause lengths do not classify dialect',()=>{
  const x=tone(160),r=diagnoseVocalPCM(x,p).report.before;
  assert.equal(r.pauses[0].ms,100);assert.equal(r.pauses[0].rms,0);
  assert.ok(r.periodicity.detectedFrames>0);assert.ok(r.periodicity.observations.every(f=>Math.abs(f.hz-160)<5));
  assert.equal(r.durationMs,300);
});
test('clipping prevents repair, quiet segments reported',()=>{
  const x=tone();x[100]=1;x.fill(0,4800);
  const r=diagnoseVocalPCM(x,p);assert.equal(r.candidate,null);
  assert.equal(r.report.before.nearClipSamples,1);assert.deepEqual(r.report.before.quietSpeechSegments,[2]);
});
test('noise or signal in planned pause not automatically altered',()=>{
  const x=tone();x.fill(.02,2400,4800);
  const r=diagnoseVocalPCM(x,p);assert.equal(r.candidate,null);assert.ok(r.report.before.pauses[0].rms>.01);
});
test('short segments protected',()=>{
  const q=plan(['AOPEN',20],['REST',100],['IBASE',20]),x=new Float32Array(q.durationMs*24);
  x.fill(.2,0,480);x.fill(.2,2880);
  const r=diagnoseVocalPCM(x,q);assert.equal(r.candidate,null);assert.ok(r.report.before.edges.every(e=>e.abrupt&&!e.repairable));
});
test('large relative energy loss rejects candidate',()=>{
  const q=plan(['REST',20],['AOPEN',30],['REST',20]),x=new Float32Array(q.durationMs*24);
  x.fill(.2,480,1200);
  const r=diagnoseVocalPCM(x,q);assert.equal(r.report.status,'retain_original');assert.equal(r.candidate,null);
});
test('malformed PCM or timing rejected',()=>{
  const x=tone();assert.throws(()=>diagnoseVocalPCM(x,{...p,durationMs:1}),/Invalid/);
  assert.throws(()=>diagnoseVocalPCM(x,{...p,segments:[{phone:'X',startMs:1,ms:300}]}),/discontinuous/);
  x[0]=NaN;assert.throws(()=>diagnoseVocalPCM(x,p),/amplitude/);
});
const evidence='synthetic_fixture',corpus_sha256='self-diagnosis-test-fixture';
const provenance={evidence,corpus_sha256,acceptance:'research_only',version:1};
const target={spectrum_db:Array.from({length:64},(_,i)=>-i/2),voicing:.95,energy_db:0,train_speakers:3,heldout_speakers:1};
const model={...provenance,kind:'lmmi-pooled-acoustic',sample_rate:24000,bands:64,
  languages:{'ht-native':{AOPEN:[target,target,target],IBASE:[target,target,target]}},
  prosody:{...provenance,kind:'lmmi-pooled-prosody',features:['bias','position','position_squared','stress','initial','final'],
    models:{'ht-native':Object.fromEntries(['AOPEN','IBASE'].map(k=>[k,{coefficients:{log_duration_ms:[Math.log(200),0,0,0,0,0]}}]))}}};
test('actual native two-identity fixture renderer produces diagnosable planned PCM',()=>{
  const speech={text:'ay. ay.',region:'haiti',language:'ht-native',delivery:'neutral',rate:1,pronunciations:{ay:'AOPEN1 IBASE0'}};
  for(const pitch of [48,65]){
    const profile={pitch,resonance:1,breath:.12,brightness:.4,vibrato:.08};
    assert.throws(()=>renderAcousticSpeech(speech,profile,model),/Reviewed/);
    const result=renderAcousticSpeech(speech,profile,model,{allowFixture:true});
    const raw=result.pcm.slice(),r=diagnoseVocalPCM(result.pcm,result.plan);
    assert.deepEqual(raw,result.pcm);assert.ok(r.report.before.pauses.length>0);
    assert.ok(r.report.before.periodicity.frames>0);
    assert.equal(r.report.before.durationMs,result.plan.durationMs);
    assert.equal(result.plan.acousticGenerator.evidence,'synthetic_fixture');
    assert.equal(r.report.status,pitch===48?'no_supported_repair':'signal_repair_candidate');
    if(pitch===65){assert.ok(r.report.before.edges[1].jump>.035);assert.equal(r.report.after.edges[1].jump,0);}
    console.log('fixture pitch',pitch,'edges',r.report.before.edges.map(e=>e.jump),'after',r.report.after?.edges.map(e=>e.jump),'status',r.report.status);
    if(r.candidate)assert.equal(r.candidate.length,raw.length);
  }
});
