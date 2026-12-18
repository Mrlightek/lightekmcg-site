// Local production decisions compose Studio's authored screenplay, Director and timeline tools.
import {buildDraft} from './nevaeh.mjs';
import {applyPerformance} from './performance.mjs';
import {fps,readProject,activeTake} from './project.mjs';
import {assignedActor,blockScreenplayScene,parseScreenplay} from './screenplay.mjs';
import {applyDirectorDraft,directorDraft} from './storyboard-director.mjs';
import {bindStoryboard} from './storyboard.mjs';
import {pictureTrack,timelineRanges} from './timeline-edit.mjs';

const master={id:'master',name:'Master shot',start:0,focal:35,target:'both'};

export function productionDraft(project,{sceneIndex,seconds,id}){
  if(!Number.isInteger(seconds)||seconds<5||seconds>60)throw new Error('Choose a scene duration from 5 to 60 seconds.');
  const {title,scenes}=parseScreenplay(project.planning?.script??'');
  const selected=scenes[sceneIndex];
  if(!selected)throw new Error('Choose a Fountain scene in Nevaeh.');
  const speakers=[...new Set(selected.dialogue.map(({speaker})=>speaker))];
  const cast=speakers.map(speaker=>{
    const actor=assignedActor(project,speaker);
    if(!actor)throw new Error('Assign '+speaker+' to a cast member in Plan first.');
    return actor.voiceOnly?null:actor.id;
  }).filter(Boolean);
  const source=blockScreenplayScene(project,selected,title,fps);
  const staged=cast.length?buildDraft(source,{marks:[...new Set(cast)],reaction:null}).scene:source;
  // Existing authored camera cues keep their timing. The generated board still
  // supplies all beat descriptions and dialogue for the editor to review.
  const draft=directorDraft(staged,{mode:'script',source:'plan',approach:'drama',planScene:sceneIndex,preserveDialogue:true});
  const frames=seconds*fps;
  const minimums=draft.blocks.map(block=>block.text?Math.max(fps,Math.ceil((.45+.37*block.text.trim().split(/\s+/).length)*fps)):
    Math.min(block.frames,Math.round(.75*fps)));
  const minimum=minimums.reduce((sum,n)=>sum+n,0);
  if(minimum>frames)throw new Error('The scene needs at least '+Math.ceil(minimum/fps)+' seconds for the scripted beats.');
  const weight=draft.blocks.reduce((sum,block)=>sum+block.frames,0);
  let elapsed=0,allocated=0;
  for(const [index,block] of draft.blocks.entries()){
    elapsed+=block.frames;
    const additional=Math.floor((frames-minimum)*elapsed/weight);
    block.frames=minimums[index]+additional-allocated;
    allocated=additional;
  }
  const board=applyDirectorDraft({...staged,storyboard:undefined},draft,false,0,id);
  const candidate={...staged,storyboard:board,duration:seconds,shots:[master],lines:[],timelineEdited:false,
    captions:[],titles:[],scoreClips:undefined};
  const tracks=bindStoryboard(candidate,fps);
  if(selected.shots.length){
    if(source.shots.some(shot=>shot.start>=seconds))throw new Error('The selected duration ends before an authored camera cue.');
    tracks.shots=source.shots;
  }
  const lighting=project.shots.find(shot=>shot.lighting)?.lighting;
  if(lighting)tracks.shots=tracks.shots.map(shot=>({...shot,lighting:shot.lighting??lighting}));
  const scene={...candidate,...tracks};
  const speakersOnStage=[...new Set(tracks.lines.map(line=>line.actor).filter(actor=>cast.includes(actor)))];
  if(speakersOnStage.length===2){
    const original=tracks.lines.map(line=>({...line}));
    tracks.lines.forEach((cue,index)=>{
      if(speakersOnStage.includes(cue.actor))
        applyPerformance(scene,{line:index+1,
          listener:speakersOnStage.find(actor=>actor!==cue.actor),delivery:'neutral',look:'notice',hold:0},original);
    });
  }
  readProject(scene);
  return {scene,marks:[...new Set(cast)],source:'script',production:true};
}

export function productionReadiness(project,capabilities){
  const board=project.storyboard;
  const lines=project.lines;
  const aligned=lines.filter(line=>{
    const take=activeTake(line);
    return take?.alignment==='rhubarb'&&take.cues.length>0;
  }).length;
  const occupied=timelineRanges(project).reduce((total,[start,end])=>total+end-start,0);
  const frameCount=Math.round(project.duration*fps);
  return [
    ['Story and narrative',board?.blocks.length?'Staged '+board.blocks.length+' screenplay beats':'Apply a screenplay draft'],
    ['Character and costume',project.actors.length+' cast members · review artwork, costume and rig'],
    ['Art direction and world building',project.emptyStage?'Review the empty stage and lighting':'Review the set, materials and lighting'],
    ['Animation, motion and performance',project.actors.filter(actor=>actor.poses?.length).length+' actors with staging keys · review performance'],
    ['Direction and cinematography',pictureTrack(project).length+' picture clips · review the camera coverage'],
    ['Voice, music and sound',aligned+' of '+lines.length+' dialogue lines have Rhubarb cues'+(project.music?' · score enabled':'')],
    ['Editorial and post-production',occupied+' of '+frameCount+' scene frames covered · review the cut'],
    ['Rendering, quality assurance and distribution',capabilities.ffmpeg?'MP4 export available · review the rendered master before publishing':'FFmpeg is required for MP4 export']
  ];
}
