import {applyPerformance,cueDuration,validPerformance} from './performance.mjs';
import {fps,readProject} from './project.mjs';

const normalized=value=>value.normalize('NFKC').replace(/[’‘]/g,"'").toLowerCase();
const expression=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const pattern=actor=>expression(normalized(actor.name));
const chronological=project=>[...project.lines].sort((a,b)=>a.start-b.start);
const actorsNamed=(actors,text)=>actors.map(actor=>({
  actor,index:text.search(new RegExp(`(?:^|[^\\p{L}\\p{N}])${pattern(actor)}(?=$|[^\\p{L}\\p{N}])`,'u'))
})).filter(match=>match.index>=0).sort((a,b)=>a.index-b.index).map(match=>match.actor);

function parsePerformance(project,text,lines) {
  const quiet=/\bquiet(?:ly)?\b/.test(text), wantsLook=/\blook (?:at|down at|down to) (?:the )?notice\b/.test(text);
  const holdMatch=/\bhold(?: on (.+?))? for (?:(half|a half) a second|(\d+(?:\.\d+)?) seconds?|a second)/.exec(text);
  if(!quiet&&!wantsLook&&!holdMatch)return null;
  const quote=/["“]([^"”]+)["”]/.exec(text)?.[1];
  const scrub=value=>normalized(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  let index=quote?lines.findIndex(line=>scrub(line.text)===scrub(quote)):-1;
  if(quote&&index<0)throw new Error('The quoted dialogue was not found in this scene.');
  if(index<0){
    const explicit=/\b(?:line) (\d+)\b/.exec(text)?.[1];
    const speaker=actorsNamed(project.actors,text.split(/\b(?:say|deliver|speak)\b/,1)[0])[0];
    if(explicit)index=Number(explicit)-1;
    else if(speaker)index=lines.reduce((last,line,i)=>line.actor===speaker.id?i:last,-1);
  }
  const cue=lines[index];
  if(!cue)throw new Error('Quote the dialogue or name its line number to direct the performance.');
  const subject=holdMatch?.[1]&&actorsNamed(project.actors,holdMatch[1])[0];
  const listener=subject ?? project.actors.find(actor=>actor.id!==cue.actor);
  if(!listener)throw new Error('Choose a listener for the performance.');
  const hold=holdMatch?(holdMatch[2]?.includes('half')?.5:Number(holdMatch[3]??1)):0;
  return {line:index+1,listener:listener.id,delivery:quiet?'quiet':cue.delivery??'neutral',
    look:wantsLook?'notice':'natural',hold};
}

export function requestPlan(project,request) {
  const text=normalized(request);
  const staging=/\b(?:stage|block)\s+(.+?)(?=,|[.!?]|\s+(?:and\s+)?(?:put|add|place|insert)\b|$)/.exec(text);
  const marks=staging?actorsNamed(project.actors,staging[1]).map(actor=>actor.id):[];
  if(staging&&!marks.length)throw new Error('Name the cast members you want to stage.');
  const lines=chronological(project);
  const performance=parsePerformance(project,text,lines);
  const wantsReaction=/\breaction (?:shot|cut)\b/.test(text);
  let reaction=null;
  if(wantsReaction){
    const cue=/\bafter\s+(?:line\s+(\d+)|(.+?)'s\s+(?:(first|last)\s+)?line)\b/.exec(text);
    if(!cue)throw new Error('Say which line the reaction follows, such as “after Havic’s line” or “after line 2.”');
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
  if(!reaction&&performance&&/\bhold on\b/.test(text))reaction={line:performance.line,target:performance.listener};
  if(!marks.length&&!reaction&&!performance)throw new Error('Try staging named actors, adding a reaction shot, or directing a line.');
  return {marks,reaction,...(performance?{performance}:{})};
}

export function sceneContext(project) {
  return {
    scene:project.scene,
    cast:project.actors.map(({id,name})=>({id,name})),
    lines:chronological(project).map(({actor,text,delivery},i)=>({line:i+1,actor,text:text.slice(0,180),delivery:delivery??'neutral'})).slice(0,80),
    shots:project.shots.map(({start,target,name})=>({start,target,name}))
  };
}

export function buildDraft(project,plan) {
  const actors=new Map(project.actors.map(actor=>[actor.id,actor]));
  const lines=chronological(project);
  if(!plan||!Array.isArray(plan.marks)||plan.marks.length>8||new Set(plan.marks).size!==plan.marks.length
      ||plan.marks.some(id=>!actors.has(id))||!(plan.reaction===null||(
        Number.isInteger(plan.reaction?.line)&&lines[plan.reaction.line-1]&&actors.has(plan.reaction.target)))
      ||(plan.performance!=null&&!validPerformance(plan.performance,lines,actors))
      ||(!plan.marks.length&&!plan.reaction&&!plan.performance)) {
    throw new Error('Nevaeh did not return a usable plan for this scene.');
  }
  const draft=JSON.parse(JSON.stringify(project));
  const marks=plan.marks.map((id,i)=>{
    const actor=draft.actors.find(item=>item.id===id), x=.5+(i-(plan.marks.length-1)/2)*Math.min(.28,.65/Math.max(1,plan.marks.length-1));
    // Shift the authored animation with its base mark when the actor already has staging keys.
    moveDraftActor(actor,x);
    return id;
  });
  const original=lines.map(({id,start,level})=>({id,start,level}));
  const performance=plan.performance??null;
  const performanceLine=performance?applyPerformance(draft,performance,original):null;
  const draftLines=chronological(draft);
  let cutId=null, line=null, cutMinFrame=null;
  if(plan.reaction){
    if(draft.shots.length>=48)throw new Error('This scene already has 48 cuts.');
    const cue=draftLines[plan.reaction.line-1], target=actors.get(plan.reaction.target);
    const hold=cueDuration(cue);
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
  return {scene:readProject(draft),marks,cutId,line,cutMinFrame,performance,performanceLine,original};
}

export function moveDraftActor(actor,x) {
  const shift=x-actor.x;
  actor.x=x;
  if(actor.poses)actor.poses=actor.poses.map(pose=>({...pose,x:Math.min(1,Math.max(0,pose.x+shift))}));
}

// Shared local character preparation capability. The input is a local raster
// already produced by LII or supplied by the creator; never contact a hosted
// image endpoint, and never interpret an unavailable provider as success.
// The actor is a reviewable draft, not automatically committed to a project.
export async function prepareLocalCharacterRig({source,id,name,guide}={}){
 if(typeof source!=='string'||source.length>16_000_100||!/^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/.test(source))
  throw Error('Choose a verified local transparent PNG or WebP before rigging.');
 if(typeof id!=='string'||!id.length||id.length>100||typeof name!=='string'||!name.trim()||name.length>100)
  throw Error('Give the character a valid identity and name.');
 const [{createCharacter},{separateWishArtwork}]=await Promise.all([import('./characters.mjs'),import('./semantic-artwork.mjs')]);
 return separateWishArtwork(source,createCharacter(id,name,source),guide??null);
}


// The workshop and the local planner share the same measured illustration
// provider. An explicitly reviewed guide is required; no hosted fallback.
export async function prepareLocalPhotoIllustration({frame,guide,recipe,options}={}){
 const {compilePhotoIllustration}=await import('./photo-illustration.mjs');
 return compilePhotoIllustration(frame,guide,recipe,options);
}

// A semantic actor is a prerequisite, not a generated result. This keeps
// inferred volume distinct from independently generated source artwork.
export async function prepareLocalCharacterVolume({actor,id,name,options}={}){
 const {validateActor}=await import('./project.mjs');
 if(actor?.modelGuide?.schema!=='character-wish-rig/1')throw Error('Prepare a reviewed semantic character rig before reconstructing volume.');
 validateActor(actor);
 const {wishVolumeProject}=await import('./cast-volume.mjs');
 return wishVolumeProject(actor,id,name??actor.name,options);
}


// Native character finishing uses the same LOM revision and production jobs
// as Film Stage. The pin is authoritative; don't render a newer project head
// behind the creator's back, or label the viewport as a cinema render.
export async function prepareNativeCharacterReview({send,study,renderer='mitsuba'}={}){
 if(typeof send!=='function'||!study?.project||!study?.commit||!study?.source||!['mitsuba','cycles'].includes(renderer))
  throw Error('Choose a saved character study and supported local renderer.');
 const opened=await send({action:'open',project:study.project});
 const {project,document}=opened;
 if(project?.head!==study.commit||(document?.artistryFit?.source||document?.conceptSource)!==study.source)
  throw Error('The saved study revision changed. Reopen it before rendering.');
 if(!document.stage3d?.objects?.some(o=>o.kind==='character'&&o.rig?.parts?.length))
  throw Error('Create an editable 3D character first.');
 if(document.filmScene?.stageBinding&&(document.filmScene.renderer??'mitsuba')===renderer)return opened;
 const bound=await send({action:'filmBindStage',project:project.id,revision:project.revision,shot:document.shots[0].id,profile:'character-review',renderer});
 if(bound.project?.id!==project.id||!bound.project.head||!Number.isInteger(bound.project.revision)||!bound.document?.filmScene?.stageBinding||bound.document.filmScene.renderer!==renderer||
    (bound.document.artistryFit?.source||bound.document.conceptSource)!==study.source)
  throw Error('The native film binding did not return the same character revision.');
 return bound;
}

export function verifiedNativeCharacterReview(job,{project,commit}){
 const r=job?.receipt;
 return job?.status==='completed'&&job.mode==='still'&&job.provider!=='stage'&&job.project===project&&job.commit===commit&&r?.stageBinding===true&&
  Number.isInteger(r.skinnedCharacters)&&r.skinnedCharacters>0&&typeof r.renderer==='string'&&/^(Mitsuba|Cycles)/.test(r.renderer)&&
  Number.isInteger(r.frames)&&r.frames>0&&Number.isInteger(r.width)&&r.width>0&&Number.isInteger(r.height)&&r.height>0;
}
