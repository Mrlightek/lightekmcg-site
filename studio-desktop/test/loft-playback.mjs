// Run with a portable project as the first argument. Requires only Node.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {readProject} from '../web/project.mjs';
import {chibiArtSources,drawChibi,chibiMatrices,validateChibiRig} from '../web/chibi-rig.mjs';
import {availableIK,applyPoint} from '../web/chibi-ik.mjs';
const project=readProject(JSON.parse(readFileSync(process.argv[2])));
const rig=project.actors.find(a=>a.chibiRig?.parts.some(p=>p.performance)).chibiRig;
const frames=rig.parts.find(p=>p.name==='head').performance;
assert.equal(availableIK(rig).length,4);
const images=new Map(chibiArtSources(rig).map((art,i)=>[art,i+1]));
const calls=[];
const ctx={save(){},restore(){},scale(){},translate(){},transform(){},drawImage(art){calls.push(art)}};
for(const f of frames){
  calls.length=0;
  drawChibi(ctx,rig,images,rig.canvas.w,rig.canvas.h,f.time);
  assert(calls.includes(images.get(f.art)));
}
const wrist=rig.bones.find(b=>b.name==='hand_l');
const [x,y]=wrist.pivot;
rig.ik={hand_l:[[0,(x+18)/rig.canvas.w,(y-32)/rig.canvas.h,1,1]]};
validateChibiRig(rig);
const target=applyPoint(chibiMatrices(rig,0).get(wrist.name),wrist.pivot);
assert(Math.hypot(target[0]-x-18,target[1]-y+32)<.1);
const t=frames[1].time;
frames[1].time=0;
assert.throws(()=>validateChibiRig(rig));
frames[1].time=t;
console.log('PASS',frames.length,'facial samples, four IK chains, solved wrist, rejected duplicate frame time');
