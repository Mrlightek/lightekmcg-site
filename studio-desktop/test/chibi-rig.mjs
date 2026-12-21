import assert from 'node:assert/strict';
import {validateChibiRig,localMatrix,multiply,chibiMatrices,sampleTrack,setChibiKey} from '../web/chibi-rig.mjs';
const art='data:image/png;base64,iVBORw0KGgo=';
const r={format:'chibirig',version:1,mode:'authored',canvas:{w:400,h:720},
 bones:[{name:'root',parent:null,pivot:[200,700]},{name:'head',parent:'root',pivot:[200,180]}],
 parts:[{name:'head',bone:'head',art,x:50,y:50,w:300,h:200,z:1,depth:.5}],
 animations:{nod:{duration:1,loop:false,tracks:{head:{rotate:[[0,0],[.5,20],[1,0]]}}}},
 clips:[{name:'nod',start:1,duration:1}]};
validateChibiRig(r);
assert.deepEqual(chibiMatrices(r,0).get('head').map(x=>x||0),[1,0,0,1,0,0]);
assert.notDeepEqual(chibiMatrices(r,1.5).get('head'),[1,0,0,1,0,0]);
assert.deepEqual(chibiMatrices(r,2).get('head').map(x=>x||0),[1,0,0,1,0,0]);
assert.deepEqual(sampleTrack([[0,0,0],[1,20,10]],.5,[0,0]),[10,5]);
const m=localMatrix({pivot:[3,7]},{rotate:90,translate:[2,1],scale:[1,1]});
assert.ok(Math.abs(m[0]*3+m[2]*7+m[4]-5)<1e-10);
assert.ok(Math.abs(m[1]*3+m[3]*7+m[5]-8)<1e-10);
assert.deepEqual(multiply([1,0,0,1,2,3],[1,0,0,1,4,5]),[1,0,0,1,6,8]);
setChibiKey(r,'head','rotate',2,[30]);assert.equal(r.manual.head.rotate.length,2);
setChibiKey(r,'head','rotate',2,[35]);assert.equal(r.manual.head.rotate.length,2);
assert.equal(r.manual.head.rotate[1][1],35);validateChibiRig(JSON.parse(JSON.stringify(r)));
assert.throws(()=>validateChibiRig({...r,bones:[{name:'root',parent:null,pivot:[1,1]},{name:'head',parent:'head',pivot:[2,2]}]}),/Cyclic/);
assert.throws(()=>validateChibiRig({...r,parts:[{...r.parts[0],art:'https://example.com/layer.png'}]}),/layer/);
console.log('ChibiRig matrix contract, keyframe sampling, clip timing, persistence, hierarchy and asset validation passed.');
