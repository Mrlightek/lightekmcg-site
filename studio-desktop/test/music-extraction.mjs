import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
globalThis.crypto??=webcrypto;
import {spectralLayer} from '../web/music-extraction.mjs';
import {emptySession,newTrack,validateSession} from '../web/music-session.mjs';
const n=8192,a=Float32Array.from({length:n},(_,i)=>.3*Math.sin(i*2*Math.PI*440/48000)+(i%1024<12?.6:0));
const h=spectralLayer(a,true),p=spectralLayer(a,false);let err=0,energy=0,dist=0;
for(let i=0;i<n;i++){err+=(h[i]+p[i]-a[i])**2;energy+=a[i]**2;dist+=(h[i]-p[i])**2;}
assert.ok(err/energy<1e-6);assert.ok(dist/energy>.1);assert.ok(h.every(Number.isFinite));
const s=emptySession();for(let i=0;i<32;i++)s.tracks.push(newTrack('Audio '+i));assert.equal(validateSession(s).tracks.length,32);s.tracks.push(newTrack());assert.throws(()=>validateSession(s));console.log('Complementary local spectral masks and expanded independent audio tracks passed.');
