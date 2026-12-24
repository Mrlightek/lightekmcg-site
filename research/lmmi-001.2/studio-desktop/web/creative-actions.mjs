import {composeStarter,productionStarters} from './lmmi-starters.mjs';
import {changeStoryDNA} from './story-dna.mjs';
import {canvasChange,creativeBoard,shotCast} from './creative-canvas.mjs';
import {neutralLight,standardPractical} from './cinematography.mjs';
import {productionDraft} from './lmmi.mjs';
import {newVoiceSketch,newArticulationStudy,validateVoiceSketch,voiceIdentityFields,voiceSketchFromIdentity} from './lmmi-voice.mjs';
import {defaultSpeechText} from './lmmi-speech.mjs';
import {readProject,activeTake,expressions} from './project.mjs';
import {generateSet,setRecipes} from './procedural-set.mjs';
import {emptyPattern} from './score.mjs';
import {parseScreenplay,emptyPlanning} from './screenplay.mjs';

export const creativeObjectives={animation:'Tell a story',commercial:'Show something you made',documentary:'Explain something real',
  musicVideo:'Make pictures for a song',character:'Create a character',environment:'Build a place',effects:'Create a visual effect',audio:'Make music or sound'};
export const lightLooks={warm:'Warm',cool:'Cool',soft:'Soft daylight'};
export const placeChoices={interior:'Furnished room',park:'Open park',street:'Quiet road'};
const has=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);

function line(value,max,label){
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\r\n\[\]]/.test(value))
    throw new Error('Enter '+label+' on one line, up to '+max+' characters.');
  return value.trim();
}

export function storyFields(project){
  const {scenes}=parseScreenplay(project.planning?.script??'');
  const scene=scenes[0];
  return {place:scene?.heading?.replace(/^(?:INT\.|EXT\.|I\/E\.)\s+/,'')??'',
    action:scene?.actions?.join(' ')??'',
    dialogue:scene?.dialogue?.map(cue=>{
      const casting=project.planning?.casting??{};
      const actor=project.actors.find(actor=>actor.id===casting[cue.speaker]||actor.name.toUpperCase()===cue.speaker);
      return {actor:actor?.id??'',text:cue.text,speaker:cue.speaker};
    })??[],protected:scenes.length>1||scenes.some(item=>item.shots.length||item.directions.length)};
}

// Both the visual editor and Nevaeh use these same commands. No remote calls or
// document changes happen while interpreting or previewing a creative request.
export function creativeChange(project,command,id){
  if(typeof command?.kind==='string'&&command.kind.startsWith('canvas-')){
    const change=canvasChange(project,command,id);
    return {...change,scene:readProject(change.scene)};
  }
  if(command?.kind==='production-pack'){
    if(project.creator||!productionStarters(command.objective).some(pack=>pack.key===command.pack))
      throw new Error('Choose a pack that matches your objective from a fresh project.');
    return {scene:composeStarter(command,id),label:'Create editable production',at:0};
  }
  if(typeof command?.kind==='string'&&command.kind.startsWith('dna-'))return changeStoryDNA(project,command,id);
  let next;
  let label;
  let affected;
  switch(command.kind){
    case 'project': {
      if(!has(creativeObjectives,command.objective))throw new Error('Choose what you want to make.');
      const title=line(command.title,100,'a project name');
      next={...project,title,creator:{objective:command.objective,intent:project.creator?.intent??''}};
      label='Name this project';
      break;
    }
    case 'story': {
      if(storyFields(project).protected)throw new Error('This script contains multiple scenes or camera directions. Edit it in Studio tools to preserve those details.');
      const place=line(command.place,85,'where it happens');
      const action=line(command.action,450,'what happens');
      if(!Array.isArray(command.dialogue)||command.dialogue.length>20)throw new Error('Use up to 20 spoken lines in this scene.');
      const casting={};
      const spoken=command.dialogue.map(({actor:id,text})=>{
        const actor=project.actors.find(actor=>actor.id===id);
        if(!actor)throw new Error('Choose who speaks each line.');
        const name=line(actor.name,78,'a speaker name').replace(/\s+/g,' ').toUpperCase();
        if(casting[name]&&casting[name]!==id)throw new Error('Give the speakers different names before writing their dialogue.');
        casting[name]=id;
        return '@'+name+'\n'+line(text,400,'what they say');
      });
      const script=['Title: '+project.title,'INT. '+place.toUpperCase(),action,...spoken].join('\n\n');
      const parsed=parseScreenplay(script).scenes[0];
      if(!parsed||parsed.actions[0]!==action||parsed.dialogue.length!==spoken.length)
        throw new Error('Use plain text for the scene and dialogue. Add camera directions in Studio tools.');
      next={...project,scene:place,planning:{...emptyPlanning(),...project.planning,script,casting}};
      label='Save the story';
      break;
    }
    case 'place': {
      if(!has(placeChoices,command.choice)||!has(setRecipes,command.choice))throw new Error('Choose a place.');
      if(project.stage3d&&project.use3D!==false)throw new Error('This scene uses 3D. Use Studio tools to change its environment.');
      const seed=project.procedural?.seed??1;
      next={...project,measuredSet:undefined,ground:undefined,emptyStage:false,showChair:false,
        chair:{...project.chair,attachment:undefined},...generateSet(command.choice,seed),
        procedural:{recipe:command.choice,seed}};
      label=project.measuredSet||project.ground?'Replace the setting with '+placeChoices[command.choice]:'Use '+placeChoices[command.choice];
      break;
    }
    case 'light': {
      if(!has(lightLooks,command.look))throw new Error('Choose a lighting mood.');
      if(project.stage3d&&project.use3D!==false)throw new Error('Set 3D lighting in Studio tools.');
      const color={warm:'#ffd0a0',cool:'#aacfff',soft:'#f5eeff'}[command.look];
      next={...project,shots:project.shots.map(shot=>({...shot,lighting:{
        cast:Object.fromEntries(project.actors.filter(actor=>!actor.voiceOnly).map(actor=>[actor.id,
          {...neutralLight,...shot.lighting?.cast?.[actor.id],color,key:34,fill:18}])),
        practical:{...standardPractical,...shot.lighting?.practical,color}
      }}))};
      affected=creativeBoard(project).shots.map(shot=>shot.id);
      label='Use '+lightLooks[command.look].toLowerCase()+' light across the scene';
      break;
    }
    case 'starter-budget': {
      if(!project.productionStarter||!Number.isInteger(command.seconds)||command.seconds<1||command.seconds>60)
        throw new Error('Set a target between 1 and 60 seconds.');
      next={...project,productionStarter:{...project.productionStarter,plannedSeconds:command.seconds}};
      label='Update runtime target';
      break;
    }
    case 'wardrobe': {
      const actor=project.actors.find(item=>item.id===command.actor&&!item.voiceOnly);
      if((project.stage3d&&project.use3D!==false)||!actor?.layers?.torso||
        !Number.isFinite(command.opacity)||command.opacity<0||command.opacity>1)
        throw new Error('Select a 2.5D character with a wardrobe layer and choose its opacity.');
      affected=creativeBoard(project).shots.filter(shot=>shotCast(project,shot.item).includes(actor)).map(shot=>shot.id);
      next={...project,actors:project.actors.map(item=>item!==actor?item:{...actor,
        layers:{...actor.layers,torso:{...actor.layers.torso,opacity:command.opacity}}})};
      label='Change '+actor.name+'’s shared wardrobe layer';
      break;
    }
    case 'position': {
      if(!project.actors.some(actor=>actor.id===command.actor&&!actor.voiceOnly)||
        !Number.isFinite(command.x)||command.x<.1||command.x>.9)throw new Error('Choose a person and a position on the stage.');
      next={...project,actors:project.actors.map(actor=>actor.id!==command.actor?actor:{...actor,x:command.x,
        ...(actor.poses?.length?{poses:actor.poses.map(key=>({...key,x:Math.max(0,Math.min(1,key.x+command.x-actor.x))}))}:{})})};
      label='Change where the person stands';
      break;
    }
    case 'coverage': {
      if(project.creativeCanvas)throw new Error('Arrange and time the shots on Story to keep this canvas intact.');
      if(storyFields(project).protected)throw new Error('Use Studio tools to direct your existing multi-scene script or camera directions.');
      if(!parseScreenplay(project.planning?.script??'').scenes.length)throw new Error('Write the story before planning its shots.');
      const draft=productionDraft(project,{sceneIndex:0,seconds:command.seconds,id}).scene;
      // Keep the project name and exact written scene. The production engine
      // derives framing from its own separate block and clip representations.
      next={...draft,title:project.title,show:project.show,scene:project.scene};
      label=project.timelineEdited||project.lines.length||project.titles?.length||project.captions?.length||project.scoreClips?.length
        ?'Replace the current cut, takes and titles with new coverage':'Use this shot plan';
      break;
    }
    case 'delivery': {
      const speech=project.lines.find(item=>item.id===command.line);
      if(!speech||!has(expressions,command.feeling))throw new Error('Choose a spoken line and how it should feel.');
      next={...project,lines:project.lines.map(item=>item===speech?{...item,delivery:command.feeling}:item)};
      label='Use a '+expressions[command.feeling].label.toLowerCase()+' delivery for this line';
      break;
    }
    case 'voice-sketch': {
      const modes=['foundation','settings','identityName','identitySnapshot'].filter(k=>command[k]!==undefined);
      if(modes.length!==1)throw new Error('Choose one voice operation.');
      const previous=project.voiceSketch??newVoiceSketch();
      let sketch;
      if(command.foundation!==undefined){if(previous.recordedCorpus?.clips.length)throw Error('This voice has recordings. Remove them or create another project before replacing the foundation.');sketch=newVoiceSketch(command.foundation);}
      else if(command.identitySnapshot!==undefined){if(previous.recordedCorpus?.clips.length)throw Error('This voice has recordings. Import a different identity in a new project or remove recordings first.');sketch=voiceSketchFromIdentity(command.identitySnapshot);}
      else if(command.identityName!==undefined){
        const name=line(command.identityName,80,'a voice name');
        const identity=previous.identity
          ?{...previous.identity,name,revision:previous.identity.revision+(previous.identity.name===name?0:1)}
          :{id:id(),name,revision:1};
        sketch={...previous,identity};
      }else{
        if(!command.settings||typeof command.settings!=='object'||Array.isArray(command.settings)||
          !Object.keys(command.settings).length||Object.keys(command.settings).some(key=>!['pitch','resonance','breath','brightness','vibrato','vowel','seconds','phrase','speech','speechMode','recordedCorpus'].includes(key)))
          throw new Error('Choose editable voice settings.');
        sketch={...previous,...command.settings};
        if(command.settings.speech) {
          for(const key of ['region','language','cadence']){
            if(command.settings.speech[key]===undefined&&previous.speech?.[key]!==undefined)
              sketch.speech={...sketch.speech,[key]:previous.speech[key]};
          }
          if(command.settings.speech.pronunciations===undefined&&previous.speech?.pronunciations)
            sketch.speech={...sketch.speech,pronunciations:{...previous.speech.pronunciations}};
          sketch.phrase=null;
          if(!sketch.identity)sketch.identity={id:id(),name:'Original '+sketch.foundation+' voice',revision:1};
        }else if(command.settings.phrase!==undefined)sketch.speech=null;
        if(previous.identity&&voiceIdentityFields.some(k=>sketch[k]!==previous[k]))
          sketch.identity={...previous.identity,revision:previous.identity.revision+1};
      }
      validateVoiceSketch(sketch);
      next={...project,voiceSketch:{...sketch,...(sketch.identity?{identity:{...sketch.identity}}:{}),...(sketch.speech?{speech:{...sketch.speech,...(sketch.speech.pronunciations?{pronunciations:{...sketch.speech.pronunciations}}:{})}}:{}),...(sketch.phrase?{phrase:sketch.phrase.map(segment=>({...segment}))}:{}),...(sketch.recordedCorpus?{recordedCorpus:{version:1,clips:sketch.recordedCorpus.clips.map(c=>({...c}))}}:{})}};
      label=project.voiceSketch?'Revise the original voice sketch':'Create an original voice sketch';
      break;
    }
    case 'music': {
      if(!['pulse','silence'].includes(command.mood))throw new Error('Choose a music setting.');
      const pattern=emptyPattern();
      pattern.steps.kick=[0,10];
      pattern.bass=[{step:0,pitch:36},{step:7,pitch:43},{step:13,pitch:39}];
      next={...project,music:command.mood==='pulse',...(command.mood==='pulse'?{scorePattern:pattern,musicGain:.24}:{})};
      label=command.mood==='pulse'?(project.scorePattern?'Replace the score with a quiet pulse':'Use a quiet pulse'):'Mute the scene music';
      break;
    }
    default: throw new Error('Choose an available Studio action.');
  }
  return {scene:readProject(next),label,affected};
}

export function interpretCreative(request){
  const text=request.trim().toLowerCase().replace(/[.!?]+$/,'').replace(/\s+/g,' ');
  const match=/^(?:use|build|create|make) (?:a |an )?(?:furnished )?(room|interior|park|road|street)$/.exec(text);
  if(match)return {kind:'place',choice:{room:'interior',interior:'interior',park:'park',road:'street',street:'street'}[match[1]]};
  const light=/^(?:use|add|give me) (warm|cool|soft) (?:light|lighting)$/.exec(text);
  if(light)return {kind:'light',look:light[1]};
  const shots=/^(?:plan|draft) (\d{1,2})(?: |-)(?:seconds?|second scene)$/.exec(text);
  if(shots)return {kind:'coverage',seconds:Number(shots[1])};
  const speak=/^prepare original voice speech: ([\s\S]+)$/i.exec(request.trim());
  if(speak)return {kind:'voice-sketch',settings:{speech:{text:speak[1],rate:1,delivery:'neutral'}}};
  if(text==='prepare original voice speech study')return {kind:'voice-sketch',settings:{speech:{text:defaultSpeechText,rate:1,delivery:'neutral'}}};
  const named=/^name my original voice (.+)$/i.exec(request.trim());
  if(named)return {kind:'voice-sketch',identityName:named[1]};
  if(text==='prepare original voice articulation study')return {kind:'voice-sketch',settings:{phrase:newArticulationStudy()}};
  const voice=/^create (?:a |an )?(lower|higher) synthetic voice$/.exec(text);
  if(voice)return {kind:'voice-sketch',foundation:voice[1]};
  if(text==='add a quiet score')return {kind:'music',mood:'pulse'};
  if(text==='mute the music')return {kind:'music',mood:'silence'};
  if(text==='record the dialogue'||text==='generate dialogue')return {kind:'dialogue'};
  const alternate=/^explore an alternative called (.+)$/i.exec(request.trim());
  if(alternate)return {kind:'dna-fork',name:alternate[1]};
  if(text==='add a scene')return {kind:'canvas-scene'};
  if(text==='add a shot')return {kind:'canvas-shot'};
  if(text==='duplicate this shot')return {kind:'canvas-duplicate'};
  const reorder=/^move this shot (earlier|later)$/.exec(text);
  if(reorder)return {kind:'canvas-move',direction:reorder[1]};
  throw new Error('Try “Add a scene”, “Add a shot”, “Move this shot earlier” or “Use warm light”.');
}

export function dialoguePending(project){
  return project.lines.filter(item=>{
    const take=activeTake(item);
    return !take||(!project.actors.find(actor=>actor.id===item.actor)?.voiceOnly&&
      (take.alignment!=='rhubarb'||!take.cues.length));
  });
}
