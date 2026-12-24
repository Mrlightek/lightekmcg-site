import assert from 'node:assert/strict';
// Browser-only audio modules require a window object at import time.
// This test exercises only the production readiness decision function.
globalThis.window={};
const {liiStartupAvailability:gate}=await import('../web/lii.mjs');
const proof={status:'ready',code:'ARTIFACT_VERIFIED',size:'256x320',maxSteps:4,probeDigest:'a'.repeat(64),peakRSSBytes:300*1024**2};
assert(!gate(null,true,'256x320',4).allowed);
assert(!gate({status:'waiting'},true,'256x320',4).allowed);
assert(!gate({status:'checking'},true,'256x320',4).allowed);
assert(!gate({status:'blocked',message:'weights missing'},true,'256x320',4).allowed);
assert(!gate({...proof,probeDigest:null},true,'256x320',4).allowed);
assert(gate(proof,true,'256x320',4).allowed);
assert.match(gate(proof,true,'256x320',4).message,/300 MiB/);
assert(!gate(proof,true,'512x768',4).allowed);
assert(!gate(proof,true,'256x320',5).allowed);
assert(!gate(proof,true,'256x320',0).allowed);
assert(gate(null,false,'256x320',4).allowed); // existing server-side gate
console.log('PASS LII startup UI: waiting/blocked/ready, measured receipt, matching size/steps, standalone server gate.');
