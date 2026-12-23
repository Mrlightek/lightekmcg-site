// Final output: two independently editable arm layers moving through
// the intended angular range from a locally captured performance.
import assert from 'node:assert/strict';
import {captureCutout,prepareCutoutMotion,applyCutoutMotion} from '../web/pose-capture.mjs';
import {cutoutChain,cutoutPivot,validArtwork} from '../web/artwork.mjs';
const payload={aspect:1,frames:[0,.5,1].map((time)=>{
  const angle=time*Math.PI/2;
  return {time,joints:{
    leftShoulder:[.35,.35,1],leftElbow:[.35+.2*Math.cos(angle),.35+.2*Math.sin(angle),1],
    rightShoulder:[.65,.35,1],rightElbow:[.65+.2*Math.cos(-angle),.35+.2*Math.sin(-angle),1]
  }};
})};
const motion=captureCutout(payload);
assert.deepEqual(Object.keys(motion.bones).sort(),['upper_arm_L','upper_arm_R']);
const layer=role=>({art:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQ03H6DwACZAGET3y54AAAAABJRU5ErkJggg==',x:0,y:0,depth:0,opacity:1,
  joint:{pivot:cutoutPivot(role).slice(),rotation:0}});
const layers={upper_arm_L:layer('upper_arm_L'),upper_arm_R:layer('upper_arm_R')};
const source=JSON.stringify(layers);
assert.deepEqual(prepareCutoutMotion(layers,motion,2,4).requiredLayers.sort(),['upper_arm_L','upper_arm_R']);
const animated=applyCutoutMotion(layers,motion,2,4);
assert.equal(JSON.stringify(layers),source);
assert.ok(validArtwork(animated,art=>art===layers.upper_arm_L.art));
for(const [role,direction] of [['upper_arm_L',1],['upper_arm_R',-1]]){
  for(const [time,angle] of [[2,0],[2.5,Math.PI/4],[3,Math.PI/2]])
    assert.ok(Math.abs(cutoutChain(animated,role,time).at(-1).angle-direction*angle)<1e-6);
}
assert.throws(()=>applyCutoutMotion({upper_arm_R:layers.upper_arm_R},motion,2,4),/upper_arm_L/);
assert.throws(()=>applyCutoutMotion(layers,motion,-1,4),/range|time/i);
assert.throws(()=>applyCutoutMotion(layers,motion,3.5,4),/end/);
const corrupt=structuredClone(motion);
corrupt.bones.upper_arm_L[1][1][1][2]=NaN;
assert.throws(()=>applyCutoutMotion(layers,corrupt,2,4),/rotation/);
const unsupported=structuredClone(motion);
unsupported.bones.unknown=unsupported.bones.upper_arm_R;
assert.throws(()=>applyCutoutMotion(layers,unsupported,2,4),/unknown/);
assert.equal(JSON.stringify(layers),source);
console.log('Cutout capture, complete layer requirements, and evaluated arm motion passed');
