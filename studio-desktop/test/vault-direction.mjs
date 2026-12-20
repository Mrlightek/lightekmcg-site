// Shot-by-shot technical acceptance of the portable production, not artistic
// or Mac certification. Run after the native review script.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readSequence} from '../web/sequence.mjs';
import {chibiMatrices} from '../web/chibi-rig.mjs';
import {opticalCamera} from '../web/cinema-performance.mjs';
import {applyPoint} from '../web/chibi-ik.mjs';
import {sections} from '../web/vault-horizon.mjs';
const cut=readSequence(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
assert.equal(cut.clips.length,8);
const cards=cut.clips.map(c=>c.scene.motionGraphics.cards[0]),has=(s,id)=>cards[s].planes.find(p=>p.id===id);
for(let i=0;i<8;i++){const d=cut.clips[i].scene.musicVideoDirection;assert.equal(d.startFrame,sections[i].start*24);assert.equal(d.shot,sections[i].shot);assert.equal(d.acceptance,'Unreviewed');assert.equal(cut.clips[i].scene.musicSession.tempo,95);}
assert.ok(has(0,'blue-orb')?.planeFX.kind==='orb'&&has(0,'orb-reflection')?.planeFX.kind==='reflection'&&has(0,'wet-stone-floor')&&has(0,'foreground-grass'));
assert.equal(has(0,'gatekeeper'),undefined);
const walking=has(1,'gatekeeper').characterRig;
assert.ok(walking.parts.length>=12);assert.equal(walking.animations.performance.duration,120/95);
const foot=walking.bones.find(b=>b.name==='foot_l'),at=t=>applyPoint(chibiMatrices(walking,t).get(foot.name),foot.pivot);
assert.notDeepEqual(at(0),at(.35));assert.deepEqual(chibiMatrices(walking,0).get('torso'),chibiMatrices(walking,.35).get('torso'));
assert.ok(has(1,'split-rail-fence-left')&&cards[1].lightCues.some(x=>x.kind==='dust'));
assert.equal(has(2,'central-vault-fracture').planeFX.kind,'dissolve');assert.equal(has(2,'fracturing-vault-walls').planeFX.kind,'dissolve');
assert.ok(cards[2].camera[1].y<cards[2].camera[0].y&&cards[2].lightCues.some(x=>x.kind==='flare'));
assert.ok(has(3,'staff-and-original-gloved-grip')&&cards[3].optics.orbit>0);
assert.equal(has(4,'gatekeeper').characterRig.meta.view,'rear');
assert.ok(has(4,'practical-lantern')&&has(4,'worn-boots-roadside')&&has(4,'distant-skyline'));
assert.ok(cards[5].optics.handheld>0&&cards[5].lightCues.some(x=>x.kind==='shaft')&&cards[5].lightCues.some(x=>x.kind==='beacon'));
assert.ok(has(6,'distant-gathering')&&has(6,'near-ridge-gathering')&&cards[6].optics.whips.length);
const wh=cards[6].optics.whips[0];assert.ok(opticalCamera(cards[6],wh.at+.31).smear>0);
const a=opticalCamera(cards[7],0),b=opticalCamera(cards[7],cards[7].seconds);
assert.equal(a.x,b.x);assert.equal(a.y,b.y);assert.equal(a.zoom,b.zoom);assert.notEqual(a.focus,b.focus);
assert.equal(cards[7].endTitle.text,'LIGHTEK SHINING BRIGHT');
assert.ok(cut.clips[2].scene.musicVideoDirection.hookCues.every(c=>c.verified===false));
const master=cut.clips[0].scene.musicSession.sources[0].data;
for(const c of cut.clips)assert.equal(c.scene.musicSession.sources[0].data,master);
console.log('Eight exact section structures; orb/reflection, actual IK cadence and fixed torso, fracture, focus/orbit, rear view, practical props, shafts, whips, tripod, title and unchanged master verified. Lyric cue timing remains unreviewed.');
