import assert from 'node:assert/strict';
import {blankProject,readProject} from '../web/project.mjs';
import {validateCinematicPlate} from '../web/cinematic-plates.mjs';
import {mixMotionSignature} from '../web/motion-graphics.mjs';
const k={at:0,opacity:1,scale:1,offsetY:0};
const plane={id:'source',image:'data:image/png;base64,AAAA',x:.5,y:.5,width:1,height:1,depth:1,performance:[k]};
const card={kind:'cinema',heading:'The Gate',lines:[],seconds:5,planes:[plane],camera:[{at:0,x:.5,y:.275,zoom:3},{at:3,x:.5,y:.5,zoom:1}],weather:{haze:.7,embers:.4},flashes:[{at:2.2,x:.65,y:.25,strength:.8}]};
const signature=[{at:0,midi:28,strength:.9,kind:'riser'},{at:2.2,midi:30,strength:.92,kind:'impact'}];
const graphics={version:1,aspect:'9:16',cards:[card],signature};
const project=readProject({...blankProject(),duration:5,motionGraphics:graphics});
assert.deepEqual(readProject(JSON.parse(JSON.stringify(project))).motionGraphics,graphics);
assert.throws(()=>validateCinematicPlate({...card,planes:[plane,plane]}),/Invalid cinema plane/);
assert.throws(()=>validateCinematicPlate({...card,planes:[{...plane,performance:[{...k,opacity:3}]}]}),/Invalid cinema plane/);
assert.throws(()=>validateCinematicPlate({...card,camera:[card.camera[1]]}),/Invalid cinema camera/);
assert.throws(()=>validateCinematicPlate({...card,flashes:[{at:6,x:.5,y:.5,strength:1}]}),/Invalid cinema light/);
const a=new Float32Array(5*48000),b=new Float32Array(a.length);
mixMotionSignature(a,graphics,48000);mixMotionSignature(b,graphics,48000);
assert.deepEqual(a,b);assert.ok(a.every(x=>Number.isFinite(x)&&Math.abs(x)<1));assert.ok(a.some(x=>Math.abs(x)>.25));
assert.equal(readProject(blankProject()).motionGraphics,undefined);
console.log('Cinema editing contract, round-trip, validated camera and planes, deterministic sound design passed.');

// Cinematic Foley must be a distinct deterministic, non-resonator profile,
// and optional cue lengths must be validated while keeping old scenes valid.
const newCues=[
 {at:0,midi:28,strength:.85,kind:'cinema-surge',duration:1.04},
 {at:.6,midi:28,strength:.74,kind:'cinema-strike',duration:.37},
 {at:2.64,midi:28,strength:1,kind:'cinema-strike',duration:.45},
 {at:2.67,midi:28,strength:.82,kind:'cinema-air',duration:2.31}
];
const newer={...graphics,signature:newCues};
assert.deepEqual(readProject({...blankProject(),duration:5,motionGraphics:newer}).motionGraphics,newer);
for(const duration of [.001,5,Infinity])assert.throws(()=>readProject({...blankProject(),duration:5,motionGraphics:{...newer,signature:[{...newCues[0],duration}]}}),/Invalid sonic signature/);
const c=new Float32Array(5*48000),d=new Float32Array(c.length);
mixMotionSignature(c,newer,48000);mixMotionSignature(d,newer,48000);
assert.deepEqual(c,d);assert.ok(c.every(x=>Number.isFinite(x)&&Math.abs(x)<1));assert.ok(c.some(x=>Math.abs(x)>.25));
assert.ok(c.slice(48000*1.1,48000*2.5).every(x=>x===0));
const short=new Float32Array(5*48000);
mixMotionSignature(short,{signature:[newCues[1]]},48000);
assert.ok(short.slice(0,Math.round(.6*48000)).every(x=>x===0));
assert.ok(short.slice(Math.round(.97*48000)).every(x=>x===0));
console.log('Cinema Foley cue lengths, bounded/deterministic mix, and precise timing passed.');
