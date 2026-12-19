import assert from 'node:assert/strict';
import {blankProject,readProject} from '../web/project.mjs';
import {guardianTemplate,guardianPose,guardianChoreography} from '../web/guardian-ident.mjs';
import {seriesAspect} from '../web/caption-paint.mjs';
import {readSequence,sceneFrames} from '../web/sequence.mjs';
import {readFileSync} from 'node:fs';
const png='data:image/png;base64,AAAA',jpeg='data:image/jpeg;base64,AAAA';
const card=guardianTemplate(jpeg,png);
assert.equal(card.heading,'LIGHTEK');assert.equal(card.seconds,12);
const graphics={version:1,aspect:'9:16',cards:[card]};
const scene=readProject({...blankProject(),duration:12,motionGraphics:graphics});
assert.equal(seriesAspect(scene),9/16);
assert.equal(seriesAspect(blankProject()),16/9);
assert.deepEqual(readProject(JSON.parse(JSON.stringify(scene))).motionGraphics,graphics);
const sequence=readSequence({format:'lightek.sequence',version:1,title:'Opening',clips:[{id:'signature',name:'Opening',scene,inFrame:0,outFrame:sceneFrames(scene)}]});
assert.equal(sequence.clips[0].outFrame,288);
const q=card.choreography;
const pose=t=>guardianPose(card,t);
assert.equal(pose(0).reveal,0);assert.equal(pose(q.stand).upright,1);
assert.equal(pose(q.walk).travel,0);assert.equal(pose(q.kneel).travel,1);
assert.equal(pose(q.title).upright,0);assert.equal(pose(q.title).walk,0);
assert.equal(pose(q.hold).word,1);
let prior=pose(0);for(let i=1;i<=1200;i++){
 const next=pose(i/100);for(const k of ['upright','travel','walk','reveal','word'])assert.ok(Math.abs(next[k]-prior[k])<.05,k);
 assert.ok(next.travel>=prior.travel);prior=next;
}
for(const bad of [
 {...card,art:'https://external.example/image.png'},
 {...card,heading:'<script>'},
 {...card,choreography:{...q,walk:2}},
 {...card,choreography:{...q,hold:12}},
 {...card,plasma:Infinity},
 {...card,approach:0},
 {...card,sound:{source:'https://external.example/score.mp3',gain:1,label:'bad'}},
 {...card,sound:{source:'data:audio/wav;base64,AAAA',gain:2,label:'bad'}}
]){
 assert.throws(()=>readProject({...scene,motionGraphics:{...graphics,cards:[bad]}}),/ident|Ident|timing/i);
}
const withAudio={...card,sound:{source:'data:audio/wav;base64,AAAA',gain:.76,label:'Original cue'}};
assert.deepEqual(readProject({...scene,motionGraphics:{...graphics,cards:[withAudio]}}).motionGraphics.cards[0],withAudio);
// Test actual stereo mix path with controlled WebAudio-compatible decoded PCM.
const left=Float32Array.from({length:48000},(_,i)=>.3*Math.sin(i*.011));
const right=Float32Array.from({length:48000},(_,i)=>.2*Math.cos(i*.017));
globalThis.window={AudioContext:class {
 decodeAudioData(_,ok){ok({sampleRate:48000,numberOfChannels:2,getChannelData:i=>i?right:left})}
}};
const {makeMix}=await import('../web/sound.mjs');
const mixed=await makeMix({...scene,motionGraphics:{...graphics,cards:[withAudio]}});
const bytes=new DataView(await mixed.arrayBuffer());
assert.equal(bytes.getUint16(22,true),2);assert.equal(bytes.getUint32(24,true),48000);
assert.equal(bytes.getUint32(40,true),12*48000*4);
assert.ok(Math.abs(bytes.getInt16(44+4*101,true)/32767-left[101]*.76)<.001);
assert.ok(Math.abs(bytes.getInt16(46+4*101,true)/32767-right[101]*.76)<.001);
assert.notEqual(bytes.getInt16(44+4*101,true),bytes.getInt16(46+4*101,true));
const trim=new DataView(await (await makeMix({...scene,motionGraphics:{...graphics,cards:[withAudio]}},12,24,.1)).arrayBuffer());
assert.equal(trim.getUint32(40,true),(.5+.1)*48000*4);
const old=new DataView(await (await makeMix(scene)).arrayBuffer());
assert.equal(old.getUint16(22,true),1);
console.log('Guardian contract, canonical save/reopen, aspect, continuity, invalid assets/timing, sample-accurate stereo, trim and legacy mono tests passed.');


// Direct kneeling variant preserves the original pose and stage anchor at
// every instant; legacy walking documents still use their original evaluator.
const direct=guardianTemplate(jpeg,png,'kneel');
assert.equal(direct.seconds,8);
const directGraphic={...graphics,cards:[direct]};
const directScene=readProject({...blankProject(),duration:8,motionGraphics:directGraphic});
assert.deepEqual(readProject(JSON.parse(JSON.stringify(directScene))).motionGraphics,directGraphic);
for(let i=0;i<=800;i++){
 const p=guardianPose(direct,i/100);
 assert.equal(p.upright,0);assert.equal(p.walk,0);assert.equal(p.phase,0);assert.equal(p.travel,1);
 assert.ok(p.reveal>=0&&p.reveal<=1);
}
assert.equal(guardianPose(direct,direct.choreography.material).reveal,0);
assert.equal(guardianPose(direct,direct.choreography.kneel).reveal,1);
assert.equal(guardianPose(direct,direct.choreography.hold).word,1);
for(const seconds of [6,8,12,20])for(const poseMode of ['walk','kneel']){
 const switched={...direct,seconds,poseMode,choreography:guardianChoreography(poseMode,seconds)};
 assert.doesNotThrow(()=>readProject({...blankProject(),duration:seconds,motionGraphics:{...graphics,cards:[switched]}}));
}
assert.throws(()=>readProject({...directScene,motionGraphics:{...graphics,cards:[{...direct,poseMode:'fly'}]}}),/performance mode/i);
assert.throws(()=>readProject({...directScene,motionGraphics:{...graphics,cards:[{...direct,choreography:{...direct.choreography,stand:3}}]}}),/timing/i);
console.log('Direct kneeling mode: fixed pose/anchor, duration-aware switching, backward compatibility and mode validation passed.');

// One silhouette, one material change. Art is not independently revealed
// while the original circle still exists.
const {guardianMorphState}=await import('../web/guardian-morph.mjs');
let lastContour=0,lastMaterial=0;
for(let i=0;i<=1000;i++){
 const p=i/1000,s=guardianMorphState(p);
 assert.ok(s.contour>=lastContour&&s.material>=lastMaterial);
 assert.ok(Math.abs(s.plasma+s.material-1)<1e-9);
 if(s.material>0)assert.ok(s.contour>.92);
 if(p<=.60)assert.equal(s.material,0);
 lastContour=s.contour;lastMaterial=s.material;
}
assert.deepEqual(guardianMorphState(1),{contour:1,material:1,plasma:0,complete:true});
assert.equal(guardianMorphState(0).contour,0);
const portrait=readProject({...directScene,deliveryFrame:'portrait'});
assert.equal(seriesAspect(portrait),9/16);
console.log('Single-surface material progression, exact final material and portrait compatibility passed.');

// Regalia finish is an opt-in field in existing project format; legacy files
// continue to render their original style. New templates get the new finish.
const {guardianFinish,regaliaLetter}=await import('../web/guardian-material.mjs');
assert.equal(guardianFinish({}),'classic');
assert.equal(guardianFinish(direct),'strike');
const finished=readProject({...directScene,motionGraphics:{...graphics,cards:[{...direct,finish:'regalia'}]}});
assert.equal(readProject(JSON.parse(JSON.stringify(finished))).motionGraphics.cards[0].finish,'regalia');
assert.throws(()=>readProject({...directScene,motionGraphics:{...graphics,cards:[{...direct,finish:'bogus'}]}}),/finish/i);
const swatch=new Uint8ClampedArray(192*192*4);
for(let i=0;i<swatch.length;i+=4)swatch.set([14,37,139,255],i);
const mat={a:swatch,b:swatch,palette:[[2,4,17],[6,25,90],[18,58,160],[61,106,230],[133,174,255]]};
const up=[0,0,0],down=[0,0,0],face=[0,0,0],repeat=[0,0,0];
regaliaLetter(mat,200,45,2,1,1,2,.9,up);
regaliaLetter(mat,200,45,2,-1,-1,2,.9,down);
regaliaLetter(mat,200,45,14,0,0,2,.9,face);
regaliaLetter(mat,200,45,14,0,0,2,.9,repeat);
for(const col of [up,down,face])assert.ok(col.every(v=>Number.isFinite(v)&&v>=0&&v<=255));
assert.ok(up[0]>down[0]&&up[1]>down[1]);assert.ok(face[2]>face[0]);assert.deepEqual(face,repeat);
console.log('Regalia finish round-trip, legacy defaults, bounded/directional bevel shading and deterministic material passed.');

// Pressure pulses expand and decay, and produce no time-dependent geometry
// for letters. Old finish values still round-trip without modification.
const {pressurePulses,pressureEmission,rigidWordLayout,rigidWordColor}=await import('../web/guardian-pulse.mjs');
assert.deepEqual(pressurePulses(0,1.8),[]);
assert.deepEqual(pressurePulses(5,1.8),[]);
assert.equal(pressureEmission(5,1.8),0);
const wave1=pressurePulses(.74,1.8)[0], wave2=pressurePulses(.98,1.8)[0];
assert.ok(wave2.radius>wave1.radius);assert.ok(wave2.amplitude<wave1.amplitude);
for(let i=0;i<300;i++){const t=i/100;const e=pressureEmission(t,1.8);assert.ok(Number.isFinite(e)&&e>=0&&e<=1);}
const layout=rigidWordLayout('LIGHTEK'),again=rigidWordLayout('LIGHTEK');
assert.equal(layout.length,7);assert.deepEqual(layout,again);
assert.equal(rigidWordLayout('OTHER'),null);
for(const l of layout){assert.ok(l.points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=960&&y>=0&&y<=194));}
const a1=[0,0,0],a2=[0,0,0];rigidWordColor(mat.palette,200,60,12,1,1,.3,.9,a1);rigidWordColor(mat.palette,200,60,12,1,1,1,.9,a2);
assert.ok([...a1,...a2].every(v=>Number.isFinite(v)&&v>=0&&v<=255));
const pulsed=readProject({...directScene,motionGraphics:{...graphics,cards:[{...direct,finish:'pulse'}]}});
assert.equal(readProject(JSON.parse(JSON.stringify(pulsed))).motionGraphics.cards[0].finish,'pulse');
console.log('Cinematic pulse expanding/decaying pressure, bounded emission, fixed geometric wordmark, and project round-trip passed.');

const {titleStrikeState,strikeWordReveal}=await import('../web/guardian-pulse.mjs');
const {strikeCueCompatible}=await import('../web/guardian-ident.mjs');
assert.equal(titleStrikeState(4.3,4.55).stroke,0);
assert.equal(titleStrikeState(4.5,4.55).impact,0);
assert.ok(titleStrikeState(4.59,4.55).stroke>0&&titleStrikeState(4.59,4.55).impact>0);
assert.equal(titleStrikeState(5.5,4.55).stroke,0);
assert.equal(strikeWordReveal(480,0),0);assert.ok(strikeWordReveal(480,.05)>strikeWordReveal(60,.05));
assert.equal(strikeWordReveal(60,1),1);
for(let x=0;x<960;x+=11){let prev=0;for(let i=0;i<=100;i++){const v=strikeWordReveal(x,i/100);assert.ok(v>=prev&&v>=0&&v<=1);prev=v;}}
assert.ok(strikeCueCompatible(direct));
assert.ok(!strikeCueCompatible({...direct,choreography:{...direct.choreography,title:4.75}}));
assert.ok(!strikeCueCompatible({...direct,finish:'pulse'}));
console.log('Strike timing, center-origin monotone title formation, sync-compatible score gating passed.');
