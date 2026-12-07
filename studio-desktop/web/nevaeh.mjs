import {activeTake,fps,readProject} from './project.mjs';

const normalized=value=>value.normalize('NFKC').replace(/[’‘]/g,"'").toLowerCase();
const expression=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const pattern=actor=>expression(normalized(actor.name));
const chronological=project=>[...project.lines].sort((a,b)=>a.start-b.start);
const actorsNamed=(actors,text)=>actors.map(actor=>({
  actor,index:text.search(new RegExp(`(?:^|[^\\p{L}\\p{N}])${pattern(actor)}(?=$|[^\\p{L}\\p{N}])`,'u'))
})).filter(match=>match.index>=0).sort((a,b)=>a.index-b.index).map(match=>match.actor);

export function requestPlan(project,request) {
  const text=normalized(request);
  const staging=/\b(?:stage|block)\s+(.+?)(?=,|[.!?]|\s+(?:and\s+)?(?:put|add|place|insert)\b|$)/.exec(text);
  const marks=staging?actorsNamed(project.actors,staging[1]).map(actor=>actor.id):[];
  if(staging&&!marks.length)throw new Error('Name the cast members you want to stage.');
  const wantsReaction=/\breaction (?:shot|cut)\b/.test(text);
  let reaction=null;
  if(wantsReaction){
    const cue=/\bafter\s+(?:line\s+(\d+)|(.+?)'s\s+(?:(first|last)\s+)?line)\b/.exec(text);
    if(!cue)throw new Error('Say which line the reaction follows, such as “after Havic’s line” or “after line 2.”');
    const lines=chronological(project);
    let line=Number(cue[1]);
    if(cue[2]){
      const speaker=actorsNamed(project.actors,cue[2]).pop();
      const matches=lines.map((item,i)=>item.actor===speaker?.id?i+1:0).filter(Boolean);
      line=cue[3]==='first'?matches[0]:matches[matches.length-1];
    }
    const speaker=lines[line-1]?.actor;
    if(!speaker)throw new Error('The requested dialogue line was not found in this scene.');
    const explicit=/\breaction (?:shot|cut)\s+(?:on|of)\s+(.+?)\s+after\b/.exec(text);
    const listener=explicit?actorsNamed(project.actors,explicit[1])[0]:project.actors.find(actor=>actor.id!==speaker);
    if(!listener)throw new Error('Name a cast member for the reaction shot.');
    reaction={line,target:listener.id};
  }
  if(!marks.length&&!reaction)throw new Error('Studio commands support staging named actors and adding reaction cuts after a line. Try a request with one of those actions.');
  return {marks,reaction};
}

export function sceneContext(project) {
  return {
    scene:project.scene,
    cast:project.actors.map(({id,name})=>({id,name})),
    lines:chronological(project).map(({actor,text},i)=>({line:i+1,actor,text:text.slice(0,180)})).slice(0,80),
    shots:project.shots.map(({start,target,name})=>({start,target,name}))
  };
}

export function buildDraft(project,plan) {
  const actors=new Map(project.actors.map(actor=>[actor.id,actor]));
  const lines=chronological(project);
  if(!plan||!Array.isArray(plan.marks)||plan.marks.length>8||new Set(plan.marks).size!==plan.marks.length
      ||plan.marks.some(id=>!actors.has(id))||!(plan.reaction===null||(
        Number.isInteger(plan.reaction?.line)&&lines[plan.reaction.line-1]&&actors.has(plan.reaction.target)))
      ||(!plan.marks.length&&!plan.reaction)) {
    throw new Error('Nevaeh did not return a usable plan for this scene.');
  }
  const draft=JSON.parse(JSON.stringify(project));
  const marks=plan.marks.map((id,i)=>{
    const actor=draft.actors.find(item=>item.id===id), x=.5+(i-(plan.marks.length-1)/2)*Math.min(.28,.65/Math.max(1,plan.marks.length-1));
    // Shift the authored animation with its base mark when the actor already has staging keys.
    moveDraftActor(actor,x);
    return id;
  });
  let cutId=null, line=null, cutMinFrame=null;
  if(plan.reaction){
    if(draft.shots.length>=48)throw new Error('This scene already has 48 cuts.');
    const cue=lines[plan.reaction.line-1], target=actors.get(plan.reaction.target);
    const hold=activeTake(cue)?.duration??cue.plannedDuration??Math.max(1,cue.text.trim().split(/\s+/).length*.42);
    const occupied=new Set(draft.shots.map(shot=>Math.round(shot.start*fps)));
    cutMinFrame=Math.max(1,Math.ceil((cue.start+hold)*fps-1e-8));
    let frame=cutMinFrame;
    while(occupied.has(frame))frame++;
    if(frame>=60*fps-1)throw new Error('The requested reaction falls outside the 60-second scene.');
    cutId='nevaeh-reaction-'+frame;
    while(draft.shots.some(shot=>shot.id===cutId))cutId+='-2';
    draft.shots.push({id:cutId,name:(target.name+' Reaction').slice(0,100),start:frame/fps,focal:65,target:target.id});
    draft.shots.sort((a,b)=>a.start-b.start);
    draft.duration=Math.min(60,Math.max(draft.duration,(frame+fps)/fps));
    line=plan.reaction.line;
  }
  return {scene:readProject(draft),marks,cutId,line,cutMinFrame};
}

export function moveDraftActor(actor,x) {
  const shift=x-actor.x;
  actor.x=x;
  if(actor.poses)actor.poses=actor.poses.map(pose=>({...pose,x:Math.min(1,Math.max(0,pose.x+shift))}));
}
