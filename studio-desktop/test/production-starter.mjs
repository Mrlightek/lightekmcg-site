import assert from 'node:assert/strict';
import {productionStarters,reusableStarterSequence,starterOutputTitle} from '../web/lmmi-starters.mjs';
import {assembleProduction,recapExcerpt,titleSequence} from '../web/creative-sequences.mjs';
import {creativeChange,interpretCreative} from '../web/creative-actions.mjs';
import {blankProject,readProject,fps} from '../web/project.mjs';
import {pictureTrack,timelineRanges,scoreTrack} from '../web/timeline-edit.mjs';
import {shotCast,shotPlace} from '../web/creative-canvas.mjs';

let serial=0;
const id=()=>String(++serial);
const fresh=blankProject();
const run=(project,kind,fields={})=>creativeChange(project,{kind,...fields},id).scene;
const create=(key,episode=1)=>run(fresh,'production-pack',{objective:'animation',pack:key,title:'Founder review',episode});
const recipes=productionStarters('animation');
assert.deepEqual(recipes.map(recipe=>recipe.format),['Episodic series','Feature film','Animated short','Vertical animated short','Episodic series']);
assert.equal(productionStarters('commercial').length,0);
for(const [objective,key] of [['audio','night-frequency'],['environment','lantern-workshop']]){
  const result=run(fresh,'production-pack',{objective,pack:key,title:'Workflow output'});
  assert.equal(result.creator.objective,objective);
  assert.equal(result.actors.length,0);
  assert.equal(result.music,objective==='audio');
  assert.equal(Boolean(result.measuredSet),objective==='environment');
  assert.deepEqual(timelineRanges(result),[[0,result.duration*fps]]);
}
const [series,film,short]=recipes.map(recipe=>create(recipe.key));
for(const project of [series,film,short]){
  const track=pictureTrack(project);
  assert.deepEqual(timelineRanges(project),[[0,project.duration*fps]]);
  assert.equal(track.reduce((n,clip)=>n+clip.length,0),project.duration*fps);
  assert.equal(scoreTrack(project)[0].length,project.duration*fps);
  assert.ok(track.slice(1,-1).every(clip=>shotCast(project,clip.item).length&&!shotPlace(project,clip.item).emptyStage));
  assert.equal(project.productionStarter.sections[0].role,'opening');
  assert.equal(project.productionStarter.sections.at(-1).role,'closing');
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(project))),JSON.parse(JSON.stringify(project)));
}
assert.notDeepEqual(series.scoreNotes,film.scoreNotes);
assert.notEqual(film.procedural.recipe,short.procedural.recipe);
assert.notDeepEqual(pictureTrack(series).map(clip=>clip.length),pictureTrack(film).map(clip=>clip.length));

const opener=reusableStarterSequence(series,'opening',id);
assert.equal(opener.duration,3);
assert.equal(opener.titles[0].text,'Founder review');
assert.equal(opener.sequenceRole.sourceRevision,series.productionStarter.reusableSequences[0].revision);
assert.equal(run(series,'starter-budget',{seconds:44}).productionStarter.plannedSeconds,44);
assert.equal(series.productionStarter.plannedSeconds,30);
const schedule={format:'series',episode:1,target:30};
const baseline=assembleProduction(series,schedule,id);
assert.equal(baseline.actual,30);
assert.equal(baseline.cut.clips.length,1);
assert.equal(baseline.cut.clips[0].outFrame,30*fps);
const replacement=titleSequence({role:'opening',name:'New opening',detail:'',seconds:5},id);
const replaced=assembleProduction(series,{...schedule,opening:replacement},id);
assert.equal(replaced.actual,32);
assert.equal(replaced.cut.clips[1].inFrame,3*fps);
assert.equal(replaced.cut.clips[1].outFrame,30*fps);
assert.equal(series.titles[0].text,'Founder review');
const movedOpening={...series,shots:series.shots.map((shot,index)=>index===0?{...shot,start:7}:
  index===1?{...shot,start:0}:shot)};
assert.throws(()=>assembleProduction(movedOpening,{...schedule,opening:replacement},id),/opening to the start/);
const original=JSON.stringify(series);
const episodeTwo=create('harbour-light',2);
assert.equal(episodeTwo.productionStarter.recap,'awaiting-reviewed-source');
assert.equal(episodeTwo.titles[0].detail,'Episode 2');
assert.equal(starterOutputTitle(series),'Founder review · Episode 1');
assert.equal(starterOutputTitle(episodeTwo),'Founder review · Episode 2');
assert.equal(starterOutputTitle(film),'Founder review');
assert.notEqual(episodeTwo.shots[1].name,series.shots[1].name);
assert.equal(JSON.stringify(series),original);
assert.notEqual(episodeTwo.shots[1].id,series.shots[1].id);

const selected=series.shots[1];
const framed=run(series,'canvas-camera',{shot:selected.id,name:'Reframe the harbour',framing:'close'});
assert.equal(framed.shots[1].focal,63);
assert.equal(framed.shots[1].id,selected.id);
const moved=run(framed,'canvas-move',{shot:selected.id,direction:'later'});
const linkedTitle=moved.titles.find(title=>title.canvasShot===selected.id);
assert.equal(linkedTitle.start,moved.shots.find(shot=>shot.id===selected.id).start+.5);
assert.throws(()=>run(series,'canvas-remove',{shot:selected.id}),/title/);
assert.throws(()=>run(series,'canvas-length',{shot:selected.id,seconds:1}),/titles attached/);
assert.throws(()=>create('last-mile',2),/episode number/);
assert.throws(()=>run(fresh,'production-pack',{objective:'audio',pack:'harbour-light'}),/matches your objective/);
assert.throws(()=>readProject({...series,productionStarter:{...series.productionStarter,sections:[{scene:'missing',role:'story'}]}}),/invalid sequence/);
assert.equal(fresh.actors.length,0);
console.log('Production starter packs passed for canonical data, full runtime, independent episodes, editable titles and dependency checks.');

const pilot=create('last-lantern');
const followup=create('last-lantern',2);
assert.equal(pilot.lines.length,3);
assert.ok(pilot.actors.every(actor=>actor.art.startsWith('assets/production/')));
assert.notDeepEqual(pilot.lines.map(line=>line.text),followup.lines.map(line=>line.text));
const linkedShot=pilot.shots.find(shot=>shot.canvasLinks.lantern);
assert.equal(linkedShot.canvasLinks.lantern,'mira');
assert.equal(run(pilot,'canvas-lantern',{shot:linkedShot.id,actor:'jonah'}).shots.find(shot=>shot.id===linkedShot.id).canvasLinks.lantern,'jonah');
assert.throws(()=>run(pilot,'canvas-lantern',{shot:pilot.shots[1].id,actor:'mira'}),/visible performer/);
const origin=pilot.shots.find(shot=>shot.name==='Mira counts the crossings');
const linkedStory=run(run(pilot,'dna-link-shot',{shot:origin.id}),'dna-link-shot',{shot:linkedShot.id});
assert.deepEqual(linkedStory.storyDNA.revisions.at(-1).story.events.map(event=>event.shot),[origin.id,linkedShot.id]);
assert.throws(()=>run(linkedStory,'dna-link-shot',{shot:origin.id}),/already linked/);
const movedGroup=run(pilot,'canvas-group-move',{scene:linkedShot.canvasLinks.scene,direction:'earlier'});
assert.equal(movedGroup.shots[1].name,'Mira makes the call');
const relocated=movedGroup.shots.find(shot=>shot.name==='Mira makes the call');
assert.equal(movedGroup.lines.find(line=>line.canvasShot===relocated.id).start,3.5);
assert.equal(pilot.shots[1].name,'Port Mercy after the storm');
const reviewed=pilot.shots.find(shot=>shot.name==='Port Mercy after the storm');
assert.throws(()=>recapExcerpt(pilot,{shotId:reviewed.id,reviewed:false},id),/authorize/);
const reuse=recapExcerpt(pilot,{shotId:reviewed.id,reviewed:true},id);
assert.equal(reuse.component.episode,1);
const nextCut=assembleProduction(followup,{format:'series',episode:2,target:39,recap:reuse},id);
assert.equal(nextCut.actual,39);
assert.equal(nextCut.cut.clips[0].scene.shots.length,1);
assert.throws(()=>assembleProduction(pilot,{format:'series',episode:1,target:39,recap:reuse,useRecap:true},id),
  /premiere/);
const bogus={...reuse,component:{...reuse.component,episode:2}};
assert.throws(()=>assembleProduction(followup,{format:'series',episode:2,target:39,recap:bogus},id),/earlier episode/);

const budgeted=run(pilot,'starter-budget',{seconds:36});
const fitted=creativeChange(budgeted,interpretCreative('Match the runtime target'),id);
assert.equal(fitted.scene.duration,36);
assert.equal(fitted.scene.shots.at(-1).start,33);
assert.equal(fitted.scene.titles.at(-1).start,33);
assert.deepEqual(fitted.scene.lines,budgeted.lines);
assert.equal(fitted.scene.shots.find(shot=>shot.name==='The light stays on').edit.length,
  budgeted.shots.find(shot=>shot.name==='The light stays on').edit.length+48);
assert.equal(pilot.duration,34);
const shortBudget=run(pilot,'starter-budget',{seconds:33});
assert.equal(run(shortBudget,'canvas-fit-runtime').duration,33);
assert.throws(()=>run(run(pilot,'starter-budget',{seconds:10}),'canvas-fit-runtime'),/shot length/);
assert.throws(()=>run({...budgeted,scoreClips:[{id:'locked',start:0,length:24,inFrame:0}]},'canvas-fit-runtime'),/timed media/);

const reel=create('kite-for-morning');
assert.equal(reel.deliveryFrame,'portrait');
assert.equal(reel.duration,24);
assert.deepEqual(timelineRanges(reel),[[0,576]]);
assert.equal(reel.lines.length,2);
assert.equal(reel.actors[0].art,'assets/production/abeni.svg');
assert.equal(run(reel,'delivery-frame',{shape:'landscape'}).deliveryFrame,'landscape');
const close=reel.shots.at(-1);
assert.equal(run(reel,'canvas-fade',{shot:close.id,fadeIn:0,fadeOut:.7}).shots.at(-1).fadeOut,.7);
assert.throws(()=>run(reel,'canvas-fade',{shot:close.id,fadeIn:2,fadeOut:2}),/fit within/);
