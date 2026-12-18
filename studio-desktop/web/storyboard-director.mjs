import {activeBible} from './series-bible.mjs';
import {assignedActor,parseScreenplay,speakerKey} from './screenplay.mjs';
import {boardSpans,storyboardLimit} from './storyboard.mjs';
import {directorMoves,storyboardShots} from './storyboard-camera.mjs';

export const directorApproaches={
  comedy:'Brisk Comedy / Spoof Pacing',drama:'Intimate Micro-Drama',tension:'High-Tension / Dynamic Coverage'
};
export const directorInputLimit=24000;
const fps=24;
const automaticFX=new Set(['flash_hit','speed_lines','shake_light']);
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
const words=text=>text.match(/\S+/g)??[];
const hasName=(text,name)=>(' '+speakerKey(text).replace(/[^\p{L}\p{N} ]/gu,' ')+' ')
  .includes(' '+speakerKey(name).replace(/[^\p{L}\p{N} ]/gu,' ')+' ');

function castContext(project,profile){
  const actors=project.actors.filter(actor=>!actor.voiceOnly).map(actor=>({id:actor.id,name:actor.name,x:actor.x??.5}));
  const entries=profile?.characters.map(({id,actor,identity,acting})=>({id,actor,identity,acting}))??[];
  return {actors,entries};
}

function actionParts(text,splitSentences=false){
  const parts=[];
  let start=0;
  for(const end of text.matchAll(splitSentences?/[.!?]+[”"']?(?=\s|$)|[\r\n]+/g:/[\r\n]+/g)){
    if(text.lastIndexOf('[',end.index)>text.lastIndexOf(']',end.index))continue;
    const after=end.index+end[0].length;
    parts.push(text.slice(start,after));start=after;
  }
  parts.push(text.slice(start));
  return parts.filter(part=>part.trim()).flatMap(part=>{
    const line=part.trim();
    if(line.length<=1200)return [line];
    const result=[];
    let rest=line;
    while(rest.length>1200){
      const cut=rest.lastIndexOf(' ',1200)>0?rest.lastIndexOf(' ',1200):1200;
      result.push(rest.slice(0,cut));rest=rest.slice(cut).trimStart();
    }
    return [...result,rest];
  });
}

function dialogueParts(text,limit){
  const phrases=[];
  let phrase='',count=0;
  for(const word of words(text)){
    if(word.length>450)throw new Error('Break up the dialogue word that exceeds 450 characters.');
    if(phrase&&(count===limit||phrase.length+word.length>=450)){
      phrases.push(phrase);phrase='';count=0;
    }
    phrase+=(phrase?' ':'')+word;count++;
    if(count>=limit-3&&/[.!?…]["”']?$/.test(word)){
      phrases.push(phrase);phrase='';count=0;
    }
  }
  return phrase?[...phrases,phrase]:phrases;
}

function scriptBeats(project,input,approach,preserveDialogue){
  const parsed=parseScreenplay(input);
  const scenes=parsed.scenes.length?parsed.scenes:parseScreenplay('INT. SCENE\n\n'+input).scenes;
  const limit=approach==='drama'?9:approach==='comedy'?12:10;
  const result=[];
  function dialogue(speaker,text){
    const key=speakerKey(speaker);
    const character=activeBible(project)?.characters.find(entry=>speakerKey(entry.identity.name)===key);
    const actor=assignedActor(project,key)??project.actors.find(actor=>actor.id===character?.actor);
    if(!actor)throw new Error('Assign '+speaker+' to a cast rig in Plan before directing this dialogue.');
    for(const piece of dialogueParts(text,preserveDialogue?Infinity:limit))result.push({actor:actor.id,text:piece,action:''});
  }
  for(const scene of scenes){
    if(parsed.scenes.length)result.push({actor:'',text:'',action:scene.heading,establish:true});
    const rows=[...scene.dialogue.map(cue=>({line:cue.line,cue})),...scene.actions.map((action,index)=>({
      line:scene.actionLines[index],action
    }))].sort((a,b)=>a.line-b.line);
    for(const {cue,action} of rows){
      if(cue)dialogue(cue.speaker,cue.text);
      else{
        const inline=/^([^:]{1,65}):\s+(.+)$/u.exec(action);
        if(inline&&/^[\p{L}][\p{L}\p{N} .’'-]*$/u.test(inline[1])&&
          (assignedActor(project,speakerKey(inline[1]))||inline[1]===speakerKey(inline[1]))){
          dialogue(inline[1],inline[2]);
        }else{
          for(const part of actionParts(action))result.push({actor:'',text:'',action:part});
        }
      }
    }
  }
  return result;
}

function conceptBeats(input,actors,approach){
  const parts=actionParts(input,true);
  if(parts.length>=3)return parts.map((action,index)=>({actor:'',text:'',action,establish:index===0}));
  const featured=actors.filter(actor=>hasName(input,actor.name));
  const first=featured[0],listener=featured[1]??first;
  const setup=first?'Establish '+first.name+(featured[1]?' and '+featured[1].name:'')+' in the space before the action. ':
    'Establish the location and starting relationship. ';
  const response=listener?'Hold on '+listener.name+' as the last beat lands. ':'Hold on the response to the last beat. ';
  const timing={comedy:'Cut as the reaction lands.',drama:'Let the reaction settle before the cut.',
    tension:'Cut on the first visible change in attention.'}[approach];
  return [
    {actor:'',text:'',action:setup+'Premise: '+parts[0].slice(0,980),establish:true,context:input},
    ...parts.map(action=>({actor:'',text:'',action,context:input})),
    {actor:'',text:'',action:response+timing,react:true,context:input}
  ];
}

function focalLength(shot,style){
  const nominal=storyboardShots[shot].focal;
  const framing=style?.framing??'';
  const range=/(\d{1,3})\s*(?:mm\s*)?(?:[-–—]|\bto\b)\s*(\d{1,3})\s*mm/i.exec(framing);
  if(range){
    const low=Math.max(8,Math.min(+range[1],+range[2])),high=Math.min(600,Math.max(+range[1],+range[2]));
    if(low<=high)return Math.max(low,Math.min(high,nominal));
  }
  const fixed=/\b(\d{1,3})\s*mm\s+(?:only|fixed)\b/i.exec(framing);
  return fixed&&+fixed[1]>=8&&+fixed[1]<=600?+fixed[1]:nominal;
}

export function directorDraft(project,{mode,source,approach,input,planScene=0,preserveDialogue=false},model){
  if(!own(directorApproaches,approach)||!['concept','script','redirect'].includes(mode))throw new Error('Choose a Director mode and approach.');
  const profile=activeBible(project);
  const {actors,entries}=castContext(project,profile);
  const current=mode==='redirect'&&source==='board';
  let text=(source==='plan'?project.planning?.script??'':input??'').trim();
  if(source==='plan'){
    const {scenes}=parseScreenplay(text);
    const index=Math.min(planScene,scenes.length-1),scene=scenes[index];
    if(scene)text=text.slice(scene.offset,scenes[index+1]?.offset).trim();
  }
  if(!current&&(!text||text.length>directorInputLimit))throw new Error('Enter one script excerpt or concept up to 24,000 characters.');
  const beats=current?(project.storyboard?.blocks??[]):
    (mode==='concept'?conceptBeats(text,actors,approach):scriptBeats(project,text,approach,preserveDialogue));
  if(!beats.length)throw new Error(current?'Add storyboard blocks first.':'No action or dialogue was found in the script.');
  if(beats.length>storyboardLimit)throw new Error('Direct a shorter excerpt. A storyboard can hold up to 32 blocks.');
  if(model&&(!Array.isArray(model.shots)||model.shots.length!==beats.length))throw new Error('The model must return one camera plan for each beat.');
  const style=profile?.style;
  const order=[...actors].sort((a,b)=>a.x-b.x);
  const byId=id=>actors.find(actor=>actor.id===id);
  const named=value=>actors.filter(actor=>hasName(value,actor.name)||entries.some(entry=>entry.actor===actor.id&&hasName(value,entry.identity.name)));
  const castForBeat=beats.map(beat=>[...new Set([byId(beat.actor)?.id,...named([beat.action,beat.context].join(' ')).map(actor=>actor.id)].filter(Boolean))]);
  const sequenceCast=[...new Set(castForBeat.flat())];
  const cameraAnchor=order.find(actor=>sequenceCast.includes(actor.id))?.id;
  const nextBlocks=beats.map((beat,index)=>{
    if(current&&beat.detached)return beat;
    const action=beat.action??'', dialogue=beat.text??'';
    const involved=castForBeat[index];
    const subject=(beat.react?involved.find(id=>hasName(action,byId(id).name)):null)??involved[0]??sequenceCast[0]??'both';
    const listeners=order.filter(actor=>actor.id!==subject&&sequenceCast.includes(actor.id));
    const partner=listeners.find(actor=>actor.id===beats[index-1]?.actor)??listeners[0];
    const turns=Boolean(dialogue&&partner);
    const movement=/\b(enters?|crosses?|runs?|chases?|rushes?|walks?)\b/i.test(action);
    const reveal=/\b(reveals?|notices?|looks up|looms?)\b/i.test(action);
    const impact=/\b(slams?|crashes?|impacts?|bursts?)\b/i.test(action);
    const reaction=beat.react||(!dialogue&&/\b(reacts?|stares?|beat of silence|double take)\b/i.test(action));
    const establish=index===0&&!dialogue||beat.establish;
    const locked=/\b(?:static camera|locked[- ]off|no camera movement)\b/i.test((style?.framing??'')+' '+(style?.negative??''));
    const shot=establish?'wide':reaction?'reaction':turns&&index%2===0?'shoulder':
      dialogue&&approach!=='comedy'?'close':'medium';
    const goingLeft=byId(subject)?.id===cameraAnchor;
    const move=locked||establish?'locked':approach==='tension'&&(impact||movement)?
      (goingLeft?'snapLeft':'snapRight'):reveal?'tilt':movement?(goingLeft?'left':'right'):approach==='drama'&&!reaction?'push':'locked';
    const proposed=model?.shots[index];
    if(model&&!validModelShot(proposed,actors))throw new Error('The model returned invalid camera direction for beat '+(index+1)+'.');
    const suggestedShot=proposed?.shot??shot;
    const finalShot=suggestedShot==='shoulder'&&sequenceCast.length<2?'medium':suggestedShot;
    const target=finalShot==='wide'||finalShot==='master'?'both':proposed?.subject??subject;
    if(target!=='both'&&!sequenceCast.includes(target))throw new Error('The model selected a performer outside this scene.');
    const finalPartner=finalShot==='shoulder'?order.find(actor=>actor.id!==target&&actor.id===partner?.id)
      ??order.find(actor=>actor.id!==target&&sequenceCast.includes(actor.id)):null;
    const noImpactFX=/\b(?:no|avoid|without) (?:camera shake|flashes|flash effects|vfx|visual effects)\b/i.test(style?.negative??'');
    const fx=noImpactFX?'':proposed?.fx??(impact&&approach!=='drama'&&!/\[FX:/i.test(action)?'flash_hit':'');
    const explicit=/\[(?:FX|PHYS):[^\]\r\n]+\]/i.test(action);
    const fall=/^(.+?)\s+(?:is dropped|falls from|free[- ]?falls?)\b/i.exec(action);
    const falls=fall&&named(fall[1]).some(actor=>actor.id===subject)
      &&(speakerKey(fall[1])===speakerKey(byId(subject)?.name??'')||
        entries.some(entry=>entry.actor===subject&&speakerKey(fall[1])===speakerKey(entry.identity.name)));
    const inferredPhysics=!explicit&&falls?'[PHYS: rigid_drop actor='+subject+']':'';
    const frames=beat.frames??(dialogue?Math.max(48,Math.min(96,Math.ceil((.36+words(dialogue).length/
      (approach==='comedy'?3.45:approach==='drama'?2.55:3))*fps))):establish?72:reaction?48:approach==='drama'?84:60);
    const mood=[style?.lighting,proposed?.mood??({
      comedy:'Keep the reaction readable and time the cut to the payoff.',
      drama:'Favor motivated light and hold through the emotional turn.',
      tension:'Define the point of attention and tighten coverage as pressure rises.'
    }[approach])].filter(Boolean).join(' ').slice(0,1400);
    const continuity=[order.filter(actor=>sequenceCast.includes(actor.id)).map(actor=>actor.name).join(' → '),
      'Keep cameras on the established side of the action axis.',finalPartner?'Frame past '+finalPartner.name+' toward the subject.':'',
      style?.aspect==='9:16'?'Keep the point of attention inside the vertical safe area.':''].filter(Boolean).join(' ').slice(0,400);
    const focus=target==='both'?sequenceCast:[target,...involved,...(finalPartner?[finalPartner.id]:[])];
    const tags=entries.filter(entry=>focus.includes(entry.actor)||hasName(action,entry.identity.name)||
      hasName(beat.context??'',entry.identity.name)||current&&beat.castTags?.[profile.id]?.includes(entry.id)).map(entry=>entry.id);
    const finalMove=locked?'locked':proposed?.move??move;
    const frameX=finalPartner?(order.findIndex(actor=>actor.id===finalPartner.id)<order.findIndex(actor=>actor.id===target)?-5:5):0;
    return {...beat,action:mode==='concept'&&proposed?.action?proposed.action:action,text:dialogue,actor:beat.actor??'',
      shot:finalShot,frames,castTags:{...beat.castTags,...(profile?{[profile.id]:tags}:{})},
      director:{move:finalMove,subject:target,...(finalPartner&&target!=='both'?{shoulder:finalPartner.id}:{}),
        focal:focalLength(finalShot,style),amount:finalMove.startsWith('snap')?16:finalMove==='tilt'?8:10,
        frameX,axis:'stage-front',mood,continuity,cues:[fx?'[FX: '+fx+']':'',inferredPhysics].filter(Boolean).join(' ')}};
  });
  return {blocks:nextBlocks,current,profile:profile?.id??null,context:{mode,approach,premise:mode==='concept'?text:undefined,
    bible:profile?{name:profile.name,style}:null,cast:actors,characters:entries,
    beats:beats.map(({actor,text,action,shot,frames})=>({actor,text,action,shot,frames}))}};
}

function validModelShot(shot,actors){
  return shot&&own(storyboardShots,shot.shot)&&own(directorMoves,shot.move)
    &&(shot.subject===undefined||shot.subject==='both'||actors.some(actor=>actor.id===shot.subject))
    &&(shot.fx===undefined||shot.fx===''||automaticFX.has(shot.fx))
    &&(shot.mood===undefined||typeof shot.mood==='string'&&shot.mood.length<=300&&!/\[(?:FX|PHYS):/i.test(shot.mood))
    &&(shot.action===undefined||typeof shot.action==='string'&&shot.action.length<=1200&&!/\[(?:FX|PHYS):/i.test(shot.action));
}

export function applyDirectorDraft(project,draft,append,frame,id){
  const source=project.storyboard;
  if(!append&&!draft.current&&source?.blocks.length)throw new Error('Use Append Beats to keep the existing storyboard.');
  const next=draft.blocks.map(block=>{
    const {context,establish,react,...clean}=block;
    if(draft.current&&!append)return clean;
    const {detached, ...copy}=clean;
    return {...copy,id:id()};
  });
  const start=source?.start??Math.min(frame,Math.round(project.duration*fps)-1);
  const blocks=append?[...(source?.blocks??[]),...next]:next;
  if(blocks.length>storyboardLimit)throw new Error('The draft would exceed the 32-block storyboard limit.');
  const board={start,blocks};
  const spans=boardSpans(board);
  if(spans[spans.length-1]?.to>60*fps)throw new Error('The draft would exceed the 60-second scene limit.');
  return board;
}
