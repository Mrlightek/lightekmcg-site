import assert from 'node:assert/strict';
import {midnightMas} from '../web/caribbean-production.mjs';
import {emptySession,newRhythmTrack,validateSession} from '../web/music-session.mjs';
import {newRhythm,rhythmFromSession,rhythmEvents,layerRhythm,phraseBars,validateRhythm,laneHits,toggleRhythmHit,duplicateRhythmLane,deleteRhythmLane,materializeLane,stepEvents,changeGrid,clearRhythm,resizePhrase,allRhythmPatches} from '../web/rhythm-pattern.mjs';
const original=midnightMas(),full=rhythmFromSession(original);
assert.equal(full.lanes.length,16);assert.equal(phraseBars(full),34);assert.equal(full.bars,34);
const all=rhythmEvents({startBeat:0,pattern:full});
assert.equal(all.reduce((n,x)=>n+x.notes.length,0),2150);
for(const [i,x] of all.entries()){
 const track=original.tracks[i];assert.equal(x.lane.patch,track.performance.patch);
 assert.deepEqual(x.notes,track.performance.notes.map(({id,...n})=>n));
 assert.equal(x.lane.mix.gainDb,track.gainDb);
}
const pan=rhythmFromSession(original,{fromBar:12,bars:8,trackIds:[original.tracks[0].id]});
assert.equal(pan.lanes.length,1);assert.equal(pan.lanes[0].events.length,50);assert.equal(pan.lanes[0].events[0].pitch,81);
const beat=newRhythm('dancehall');layerRhythm(beat,pan);assert.equal(phraseBars(beat),8);assert.equal(beat.lanes.length,9);
const piano=beat.lanes[8],before=piano.events.length,step=laneHits(beat,piano)[0];toggleRhythmHit(beat,piano.id,step);assert.ok(piano.events.length<before);toggleRhythmHit(beat,piano.id,step);
const clone=duplicateRhythmLane(beat,piano.id);assert.notEqual(clone.id,piano.id);assert.deepEqual(clone.events,piano.events);deleteRhythmLane(beat,clone.id);
const h=beat.lanes[0];materializeLane(beat,h);assert.ok(h.events.length);const old=h.events.map(n=>n.beat);changeGrid(beat,32);assert.deepEqual(h.events.map(n=>n.beat),old);
const session=emptySession();session.tempo=90;session.tracks=[newRhythmTrack(beat)];validateSession(JSON.parse(JSON.stringify(session)));
const sample=beat.lanes[8];sample.patch='custom';sample.sourceId='sample';sample.trimIn=.1;sample.trimOut=.5;sample.rate=.9;sample.events.forEach(n=>delete n.articulation);assert.throws(()=>validateSession({...session,tracks:[newRhythmTrack(beat)]}),/sample is missing/);
const small=newRhythm('soca');resizePhrase(small,4);assert.equal(laneHits(small,small.lanes[0]).length,16);clearRhythm(small);assert.equal(laneHits(small,small.lanes[0]).length,0);
assert.equal(allRhythmPatches().length,45);
console.log('34 bars / 16 tracks / all 2,150 original events exactly preserved; original pan section, layered drums, CRUD, grid conversion, persistence and sample validation passed.');
