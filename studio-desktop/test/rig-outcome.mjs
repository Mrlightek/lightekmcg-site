// Acceptance contract: an authored moving mesh can be exported and re-targeted.
import assert from 'node:assert/strict';
import {meshRig,exportMotion,retargetMotion} from '../web/rig-authoring.mjs';
import {interpolate} from '../web/stage3d-assets.mjs';

const source=meshRig([0,0,0,1,0,0,0,1,0]);
source.nodes[1].translation=[1,0,0];
const clip={name:'Crossing',channels:[{node:1,path:'translation',mode:'LINEAR',times:[0,1],values:[[1,0,0],[3,0,0]]}]};
source.clips.push(clip);
const document=exportMotion(source,clip);
const target=meshRig([0,0,0,1,0,0,0,1,0]);
target.nodes[1].name='Pelvis';
target.nodes[1].translation=[4,0,0];
const unchanged=JSON.stringify(target);
const motion=retargetMotion(target,document,{Root:'Pelvis'});
assert.deepEqual(interpolate(motion.channels[0],0),[4,0,0]);
assert.deepEqual(interpolate(motion.channels[0],.5),[5,0,0]);
assert.deepEqual(interpolate(motion.channels[0],1),[6,0,0]);
assert.equal(JSON.stringify(target),unchanged);
const partial=structuredClone(document);
partial.channels.push({...partial.channels[0],node:'Missing'});
assert.throws(()=>retargetMotion(target,partial,{Root:'Pelvis'}),/Missing/);
assert.equal(retargetMotion(target,partial,{Root:'Pelvis',Missing:null}).channels.length,1);
const repeated=structuredClone(document);
repeated.channels.push({...repeated.channels[0]});
assert.throws(()=>retargetMotion(target,repeated,{Root:'Pelvis'}),/Duplicate/);
console.log('Rig authoring, source motion, rest-relative retarget and sampled output passed');
