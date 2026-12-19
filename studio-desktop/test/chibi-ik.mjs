import assert from 'node:assert/strict';
import {chibiMatrices,chibiPoses,validateChibiRig} from '../web/chibi-rig.mjs';
import {applyPoint,solveTwoBone} from '../web/chibi-ik.mjs';
const bone=(name,parent,x,y)=>({name,parent,pivot:[x,y]});
const bones=[bone('root',null,50,50),bone('body','root',50,50),
 bone('arm_l','body',40,30),bone('forearm_l','arm_l',30,45),bone('hand_l','forearm_l',30,65),
 bone('arm_r','body',60,30),bone('forearm_r','arm_r',70,45),bone('hand_r','forearm_r',70,65),
 bone('thigh_l','body',45,60),bone('shin_l','thigh_l',45,75),bone('foot_l','shin_l',45,95),
 bone('thigh_r','body',55,60),bone('shin_r','thigh_r',55,75),bone('foot_r','shin_r',55,95)];
const r={canvas:{w:100,h:100},bones,parts:[],animations:{
 base:{duration:3,loop:false,tracks:{body:{rotate:[[0,20],[3,20]]}}},
 next:{duration:2,loop:false,tracks:{body:{rotate:[[0,-20],[2,-20]]}}},
 hand:{duration:3,loop:false,tracks:{},ik:{hand_l:[[0,.35,.52,1,-1],[3,.35,.52,1,-1]],hand_r:[[0,.65,.5,1,1],[3,.65,.5,1,1]],foot_l:[[0,.42,.88,1,1],[3,.42,.88,1,1]],foot_r:[[0,.58,.88,1,-1],[3,.58,.88,1,-1]]}}
 },clips:[{name:'base',start:0,duration:3},{name:'next',start:1,duration:2,blend:{mode:'replace',weight:1,in:1,out:0}},{name:'hand',start:0,duration:3}]};
assert.equal(chibiPoses(r,1).get('body').rotate,20);
assert.ok(Math.abs(chibiPoses(r,1.5).get('body').rotate)<1e-9);
assert.equal(chibiPoses(r,2).get('body').rotate,-20);
for(const endpoint of ['hand_l','hand_r','foot_l','foot_r']){
 const t=1.5,m=chibiMatrices(r,t),b=bones.find(b=>b.name===endpoint),tip=applyPoint(m.get(endpoint),b.pivot),keys=r.animations.hand.ik[endpoint][0];
 assert.ok(Math.hypot(tip[0]-keys[1]*100,tip[1]-keys[2]*100)<.001,endpoint+' endpoint must reach the target');
 const parent=bones.find(p=>p.name===b.parent),joint=applyPoint(m.get(parent.name),parent.pivot);
 assert.ok(Math.abs(Math.hypot(tip[0]-joint[0],tip[1]-joint[1])-Math.hypot(b.pivot[0]-parent.pivot[0],b.pivot[1]-parent.pivot[1]))<.001,'segment length');
}
const unreachable=solveTwoBone([0,0],[10,0],[20,0],[100,0],1);
assert.ok(!unreachable.reachable&&Math.hypot(...unreachable.tip)<20);
console.log('2.5D IK: four simultaneous limb contacts, parent-space transform, segment length, eased override crossfade, reach clamp passed.');
