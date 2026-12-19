// Production plan derived from the existing screenplay, pack and Studio scene.
// No second project model or independent readiness flags.
import {assignedActor,blockScreenplayScene,parseScreenplay,speakerKey} from './screenplay.mjs';
import {activeTake,blankProject,readProject} from './project.mjs';

export const isStoryProduction=p=>Boolean(p.productionPack&&!p.productionPack.documentary&&p.planning?.script?.trim());

export function productionScenes(p){
  const scenes=parseScreenplay(p.planning?.script??'').scenes;
  const segments=p.productionPack?.segments??[];
  const characters=Array.isArray(p.showBible?.body?.characters)?p.showBible.body.characters:[];
  return scenes.map((scene,i)=>{
    const segment=segments.find(s=>s.screenplay?.heading===scene.heading) ??
      (segments.length===scenes.length&&!segments[i]?.screenplay?.heading?segments[i]:null);
    const speakers=[...new Set(scene.dialogue.map(line=>line.speaker))];
    // Bible order also establishes A/B coverage when the author provided a cast.
    const roles=speakers.map(speaker=>({speaker,character:characters.find(c=>typeof c?.name==='string'&&speakerKey(c.name)===speaker),
      actor:assignedActor(p,speaker)}));
    return {scene,segment,name:segment?.name??scene.heading,seconds:segment?.duration_seconds??null,
      roles,cuts:scene.shots,lines:scene.dialogue,current:p.scene===scene.heading.slice(0,100)};
  });
}

export function workbenchState(p,index){
  const scenes=productionScenes(p);
  const selected=scenes[Math.max(0,Math.min(index,scenes.length-1))];
  if(!selected)return {scenes,selected:null};
  const missing=selected.roles.filter(r=>!r.actor);
  const current=selected.current;
  const hasPicture=Boolean(p.ground||p.measuredSet||p.procedural||p.stage3d?.objects?.length||p.shots.some(s=>s.media));
  const hasTimeline=Boolean(p.lines.length||p.shots.length>1||p.timelineEdited||p.motionGraphics||p.titles?.length||p.captions?.length||p.storyboard?.blocks?.length);
  // Once the named scene is in production, editing its actual timeline must
  // not send the creator back to the original plan or suggest replacing it.
  const matchingTimeline=current&&(hasTimeline||(selected.cuts.length<=1&&!selected.lines.length));
  const recorded=current?p.lines.filter(l=>activeTake(l)).length:0;
  return {scenes,selected,missing,current,hasPicture,hasTimeline,matchingTimeline,recorded};
}

export function prepareStoryScene(p,index,fps,{separate=false}={}){
  const {selected,missing,hasTimeline,current}=workbenchState(p,index);
  if(!selected)throw Error('Select a screenplay scene.');
  if(missing.length)throw Error('Cast '+missing.map(r=>r.speaker).join(', ')+' first.');
  if(!separate&&hasTimeline)throw Error('The current project already has an edited timeline. Save a separate scene draft instead.');
  if(!separate&&!current&&productionScenes(p).some(s=>s.current))throw Error('Save a separate scene draft to preserve the current scene.');
  const duration=selected.seconds??p.duration;
  if(duration>60)throw Error('Split this scene into sections of 60 seconds or less before staging.');
  // Keep the original cast, references and authored screenplay. Isolate newly
  // saved scene drafts from the currently edited set and scene-specific keys.
  const actors=separate?p.actors.map(actor=>{
    const a=JSON.parse(JSON.stringify(actor));delete a.poses;delete a.heldProps;
    if(a.chibiRig){a.chibiRig.clips=[];delete a.chibiRig.manual;delete a.chibiRig.ik;}
    return a;
  }):p.actors;
  const basis=separate?{...blankProject({title:p.title,show:p.show}),planning:p.planning,
    showBible:p.showBible,productionPack:p.productionPack,actors}:{...p,actors};
  const order=Array.isArray(p.showBible?.body?.characters)?p.showBible.body.characters:[];
  const preferred=order.filter(c=>typeof c?.name==='string').map(c=>assignedActor(p,speakerKey(c.name))?.id).filter(Boolean);
  const rank=a=>preferred.includes(a.id)?preferred.indexOf(a.id):preferred.length;
  const sorted=[...actors].sort((a,b)=>rank(a)-rank(b));
  const draft=blockScreenplayScene({...basis,actors:sorted,duration},selected.scene,p.show,fps);
  // Anchor provisional speech to the preceding authored shot instead of
  // dumping all lines at the start of an establishing shot.
  let end=0;
  draft.lines.forEach((line,i)=>{
    const source=selected.lines[i];
    const preceding=selected.cuts.filter(c=>c.line<source.line&&Number.isFinite(c.time));
    const cue=preceding[preceding.length-1];
    line.start=Math.ceil(Math.max(end,cue?.time??0)*fps)/fps;
    end=line.start+line.plannedDuration+.44;
  });
  const length=Math.max(duration,draft.duration,Math.ceil(end*fps)/fps);
  if(length>60)throw Error('The draft dialogue does not fit within the scene limit. Split or shorten the scene.');
  return readProject({...draft,title:p.title,show:p.show,duration:length,
    planning:p.planning,showBible:p.showBible,productionPack:p.productionPack});
}
