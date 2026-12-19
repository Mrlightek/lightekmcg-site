import assert from 'node:assert/strict';
import {blankProject,readProject} from '../web/project.mjs';
import {readSequence,sceneFrames} from '../web/sequence.mjs';
import {mixMotionSignature,validateMotionGraphics} from '../web/motion-graphics.mjs';

const base=blankProject({title:'Original signature'});
const graphic={version:1,aspect:'9:16',logo:'data:image/png;base64,AAAA',
  cards:[{kind:'brand',seconds:4,heading:'LIGHTEK',lines:['ORIGINALS']}],
  signature:[{at:.36,midi:37,strength:.82},{at:.96,midi:44,strength:.78},{at:1.56,midi:49,strength:1}]};
const project=readProject({...base,duration:4,motionGraphics:graphic});
assert.deepEqual(readProject(JSON.parse(JSON.stringify(project))).motionGraphics,graphic);
assert.equal(readProject(base).motionGraphics,undefined);
const seq=readSequence({format:'lightek.sequence',version:1,title:'Signature',clips:[
  {id:'signature',name:'Signature',scene:project,inFrame:0,outFrame:sceneFrames(project)}
]});
assert.equal(seq.clips[0].outFrame,96);
assert.deepEqual(seq.clips[0].scene.motionGraphics,graphic);
assert.throws(()=>validateMotionGraphics({...graphic,aspect:'16:9'},4),/Invalid motion/);
assert.throws(()=>validateMotionGraphics(graphic,3),/duration/);
assert.throws(()=>validateMotionGraphics({...graphic,logo:undefined},4),/image/);
assert.throws(()=>validateMotionGraphics({...graphic,cards:[{kind:'title',seconds:4,heading:'Title',lines:[]}]},4),/subtitle/);
assert.throws(()=>validateMotionGraphics({...graphic,cards:[{kind:'receipt',seconds:4,heading:'Receipt',lines:['a','b','c']}]},4),/label\/value/);
assert.throws(()=>validateMotionGraphics({...graphic,signature:[{at:4,midi:37,strength:1}]},4),/sonic signature/);
const rate=48000,a=new Float32Array(4*rate),b=new Float32Array(4*rate);
mixMotionSignature(a,graphic,rate);mixMotionSignature(b,graphic,rate);
assert.deepEqual(a,b);
assert.ok(a.slice(0,Math.floor(.36*rate)).every(x=>x===0));
assert.ok(a.some(x=>Math.abs(x)>.2));
assert.ok(a.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
const old=new Float32Array(100);
mixMotionSignature(old,undefined,rate);assert.ok(old.every(x=>x===0));
console.log('Motion graphics contract, sequence round-trip, legacy fallback and deterministic bounded audio passed.');
