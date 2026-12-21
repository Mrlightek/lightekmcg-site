import {pictureTrack,timelineClips} from './timeline-edit.mjs';
import {boardCamera,storyboardShots,validDirection} from './storyboard-camera.mjs';
export {storyboardShots} from './storyboard-camera.mjs';

export const storyboardLimit=32;
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,60}$/.test(id);
const hasPreset=shot=>Object.prototype.hasOwnProperty.call(storyboardShots,shot);
export const boardLineId=id=>'storyboard-line-'+id;
export const boardShotId=id=>'storyboard-shot-'+id;
const defaultShot=()=>({id:'master',name:'Master shot',start:0,focal:35,target:'both'});
const isDefaultShot=shot=>Object.entries(defaultShot()).every(([key,value])=>shot[key]===value)
  &&Object.keys(shot).length===5;
export const readyBlock=block=>Boolean(!block.detached&&block.actor&&block.text.trim());

export function validateStoryboard(board,actorIds,fps){
  if(!board||!Number.isInteger(board.start)||board.start<0||board.start>=60*fps
     ||!Array.isArray(board.blocks)||board.blocks.length>storyboardLimit
     ||new Set(board.blocks.map(block=>block?.id)).size!==board.blocks.length
     ||board.blocks.some(block=>!block||!validId(block.id)||(block.actor!==''&&!actorIds.has(block.actor))
       ||(block.director!==undefined&&!validDirection(block.director,actorIds))
       ||(block.detached!==undefined&&block.detached!==true)
       ||(block.videoBackend!==undefined&&!['headless_blender','pluggable_ai_video'].includes(block.videoBackend))
       ||(block.action!==undefined&&(typeof block.action!=='string'||block.action.length>1200))
       ||(block.castTags!==undefined&&(!block.castTags||typeof block.castTags!=='object'
         ||Array.isArray(block.castTags)||Object.keys(block.castTags).length>8
         ||Object.entries(block.castTags).some(([profile,ids])=>!validId(profile)||!Array.isArray(ids)
           ||ids.length>24||!ids.every(validId)||new Set(ids).size!==ids.length)))
       ||typeof block.text!=='string'||block.text.length>450||!hasPreset(block.shot)
       ||!Number.isInteger(block.frames)||block.frames<1||block.frames>60*fps)){
    throw new Error('The storyboard contains an invalid scene block.');
  }
}

export function boardSpans(board){
  let start=board.start;
  return board.blocks.map(block=>{
    const from=start;
    start+=block.frames;
    return {block,from,to:start};
  });
}

export function boundBlock(project,{block,from},fps){
  if(block.detached)return null;
  const shot=project.shots.find(shot=>shot.id===boardShotId(block.id));
  const line=project.lines.find(line=>line.id===boardLineId(block.id));
  const {focal,target}=boardCamera(block);
  return shot?.start===from/fps&&shot.focal===focal&&shot.target===target
    &&line?.start===from/fps&&line.actor===block.actor&&line.text===block.text.trim()
    &&line.plannedDuration===block.frames/fps?line:null;
}

export function bindStoryboard(project,fps,previous=project.storyboard.blocks){
  const ownedShots=new Set(previous.filter(block=>!block.detached).map(block=>boardShotId(block.id)));
  const ownedLines=new Set(previous.filter(block=>!block.detached).map(block=>boardLineId(block.id)));
  const directed=project.storyboard.blocks.some(block=>block.director&&!block.detached);
  const edited=project.timelineEdited||directed;
  const protectedPicture=directed?pictureTrack(project).filter(clip=>!ownedShots.has(clip.id)&&!isDefaultShot(clip.item)):[];
  const protectedDialogue=directed?timelineClips(project).filter(clip=>clip.kind==='voice'&&!ownedLines.has(clip.id)):[];
  const overlaps=(clip,from,to)=>clip.start<to&&clip.start+clip.length>from;
  const shots=project.shots.filter(shot=>!ownedShots.has(shot.id)&&!shot.timelineHidden);
  const lines=project.lines.filter(line=>!ownedLines.has(line.id));
  for(const {block,from,to} of boardSpans(project.storyboard)){
    if(block.detached)continue;
    const speaks=readyBlock(block);
    if(!speaks&&!block.director){
      if(project.lines.some(line=>line.id===boardLineId(block.id))){
        throw new Error('Complete the linked block or remove it from the storyboard.');
      }
      continue;
    }
    const start=from/fps,end=to/fps;
    if(end>project.duration+1e-8){
      throw new Error('Extend the scene or shorten the storyboard blocks to fit the timeline.');
    }
    if(block.director&&(protectedPicture.some(clip=>overlaps(clip,from,to))||
      speaks&&protectedDialogue.some(clip=>overlaps(clip,from,to)))){
      throw new Error('A Director beat overlaps an existing Picture or Dialogue clip. Move the storyboard or clear a range first.');
    }
    if(start===0||block.director){
      const placeholder=shots.findIndex(isDefaultShot);
      if(placeholder>=0)shots.splice(placeholder,1);
    }
    if(shots.some(shot=>!shot.media&&shot.start>=start-1e-8&&shot.start<end-1e-8)){
      throw new Error('An existing camera cut overlaps the storyboard. Move the storyboard or the existing camera cut.');
    }
    const shotId=boardShotId(block.id),lineId=boardLineId(block.id);
    const preset=boardCamera(block),text=block.text.trim();
    const previousShot=project.shots.find(shot=>shot.id===shotId);
    // Rebinding a generated shot should not silently discard Camera inspector adjustments.
    if(block.director&&previousShot?.directorBaseline&&
      Object.entries(previousShot.directorBaseline).some(([key,value])=>previousShot[key]!==value)){
      throw new Error('A linked camera was edited. Detach its Picture clip before applying new Director coverage.');
    }
    const camera=block.director?{...preset,directorBaseline:preset}:preset;
    const nextShot={...previousShot,id:shotId,...camera,start,
      ...(edited?{edit:{length:to-from,inFrame:0,sourceLength:to-from}}:{})};
    if(block.director&&!preset.directorShoulder)delete nextShot.directorShoulder;
    shots.push(nextShot);
    if(!speaks)continue;
    const previousLine=project.lines.find(line=>line.id===lineId);
    const sameScript=previousLine?.text===text&&previousLine.actor===block.actor;
    const fits=previousLine?.takes.find(take=>take.id===previousLine.active)?.duration<=block.frames/fps+.001;
    const line={...(sameScript?previousLine:{voiceRack:previousLine?.voiceRack}),id:lineId,actor:block.actor,text,start,
      plannedDuration:block.frames/fps,takes:previousLine?.takes??[],
      active:sameScript&&fits?previousLine.active:null};
    const unchanged=boundBlock(project,{block,from},fps);
    lines.push(unchanged&&unchanged.active===line.active?unchanged:line);
  }
  if(!shots.length||(!edited&&!shots.some(shot=>shot.start===0))){
    const shot=defaultShot();
    if(shots.some(existing=>existing.id===shot.id))shot.id='storyboard-base';
    if(edited)shot.timelineHidden=true;
    shots.push(shot);
  }
  return {...(directed?{timelineEdited:true}:{}),shots:shots.sort((a,b)=>a.start-b.start),lines:lines.sort((a,b)=>a.start-b.start)};
}
