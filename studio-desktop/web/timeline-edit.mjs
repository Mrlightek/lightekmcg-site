import {projectCaption,validateCaptions} from './captions.mjs';
// Timeline records use integer project frames. Dialogue keeps source takes and cues intact.
export const timelineFps=24;
export const timelineLimit=60*timelineFps;
const frame=seconds=>Math.round(seconds*timelineFps);
const ceiling=seconds=>Math.ceil(seconds*timelineFps-1e-7);
const active=line=>line.takes.find(take=>take.id===line.active);
export const timelineCapacity=project=>frame(project.duration);

export function dialogueWindow(line,take=active(line)){
  const start=(line.edit?.inFrame??0)/timelineFps;
  return {start,length:line.edit?line.edit.length/timelineFps:take?.duration??line.plannedDuration??2.4};
}

export function pictureTrack(project){
  const capacity=timelineCapacity(project);
  const shots=project.shots.filter(shot=>!shot.timelineHidden).slice().sort((a,b)=>a.start-b.start);
  return shots.flatMap((shot,index)=>{
    const start=frame(shot.start);
    const inferred=(index+1<shots.length?frame(shots[index+1].start):capacity)-start;
    const length=shot.edit?.length??inferred;
    return length>0?[{kind:'picture',id:shot.id,item:shot,start,length,inFrame:shot.edit?.inFrame??0,
      sourceLength:shot.edit?.sourceLength??length}]:[];
  });
}

export function scoreTrack(project){
  if(!project.music)return [];
  return project.scoreClips??[{id:'scene-score',start:0,length:timelineCapacity(project),inFrame:0}];
}

export function dialogueTrack(project){
  const capacity=timelineCapacity(project);
  return project.lines.flatMap(line=>{
    const start=frame(line.start);
    const length=line.edit?.length??Math.min(capacity-start,Math.max(1,ceiling(dialogueWindow(line).length)));
    return length>0?[{kind:'voice',id:line.id,item:line,start,length,inFrame:line.edit?.inFrame??0}]:[];
  });
}

export function captionTrack(project,voice){
  const captions=project.captions??[];
  if(!captions.some(cue=>cue.link))return captions;
  const clips=new Map((voice??dialogueTrack(project)).map(clip=>[clip.id,clip]));
  return captions.map(cue=>projectCaption(cue,clips.get(cue.link?.id))).filter(Boolean)
    .sort((a,b)=>a.start-b.start);
}

export function timelineClips(project){
  const voice=dialogueTrack(project);
  return [...pictureTrack(project),...voice,
    ...scoreTrack(project).map(item=>({...item,kind:'music',item})),
    ...captionTrack(project,voice).map(item=>({...item,kind:'caption',item}))];
}

export function timelineRanges(project,from=0,to=timelineCapacity(project)){
  const ranges=project.timelineEdited?[
    ...[...pictureTrack(project),...dialogueTrack(project),...scoreTrack(project)].map(({start,length})=>[start,start+length]),
    ...(project.titles??[]).map(title=>[frame(title.start),ceiling(title.start+title.duration)])
  ]:[[0,timelineCapacity(project)]];
  const merged=[];
  for(const [start,end] of ranges.sort((a,b)=>a[0]-b[0])){
    const a=Math.max(start,from),b=Math.min(end,to),last=merged[merged.length-1];
    if(b<=a)continue;
    if(last&&a<=last[1])last[1]=Math.max(last[1],b);
    else merged.push([a,b]);
  }
  return merged;
}

export function timelineBounds(project){
  const ranges=timelineRanges(project);
  return {start:ranges[0]?.[0]??0,end:ranges[ranges.length-1]?.[1]??0};
}

export const timelineEnd=project=>timelineBounds(project).end;

export function pictureAt(project,time,track=pictureTrack(project)){
  const at=time*timelineFps+1e-7;
  const visible=track.filter(clip=>clip.start<=at&&at<clip.start+clip.length).reverse();
  return visible.find(clip=>!clip.item.renderPlaceholder&&!clip.item.media)
    ??visible.find(clip=>clip.item.media)??visible[0];
}

const limit=(value,low,high)=>Math.max(low,Math.min(high,value));
export function adjustedRange(project,clip,operation,at,capacity=timelineCapacity(project)){
  const {start,length,inFrame,kind}=clip,end=start+length;
  if(operation==='move')return {...clip,start:limit(at,0,capacity-length)};
  if(operation==='left'){
    const next=limit(at,Math.max(0,start-(kind==='picture'&&!clip.item.media?start:inFrame)),end-1);
    return {...clip,start:next,inFrame:Math.max(0,inFrame+next-start),length:end-next};
  }
  const sourceEnd=kind==='caption'?capacity-start:kind==='voice'?Math.max(length,ceiling(active(clip.item)?.duration??clip.item.plannedDuration??2.4)-inFrame):
    Math.min(capacity-start,(clip.item.media?.frames??timelineLimit*2)-inFrame);
  return {...clip,length:limit(at-start,1,Math.min(capacity-start,sourceEnd))};
}

export function freezePicture(project){
  const clips=pictureTrack(project);
  project.shots=project.shots.map(shot=>{
    const found=clips.find(clip=>clip.id===shot.id);
    return found?{...shot,edit:{length:found.length,inFrame:found.inFrame,sourceLength:found.sourceLength}}:shot;
  });
}

// A finished cut depends on the exact scene interval and the selected
// source frames. Resolve them before writing to the editable project.
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
function validRange(item,start,capacity,picture=false){
  return item&&integer(start,0,capacity-1)&&integer(item.length,1,capacity-start)
      &&integer(item.inFrame,0,timelineLimit*2-1)&&item.inFrame+item.length<=timelineLimit*2
      &&(!picture||integer(item.sourceLength,1,timelineLimit));
}
function requireMediaRange(item,range){
  if(item.media!==undefined&&(!range||!integer(item.media?.frames,1,timelineLimit*2)||
    range.inFrame+range.length>item.media.frames))
    throw new Error('The picture edit extends beyond its rendered source frames.');
}

export function prepareTimelineRange(project,clip,id=clip.id){
  const {kind,item,start,length,inFrame,sourceLength}=clip;
  if(!['picture','voice','music','caption'].includes(kind))throw new Error('Choose a supported timeline track.');
  if(typeof id!=='string'||!id||!validRange(clip,start,timelineCapacity(project),kind==='picture'))
    throw new Error('A timeline clip has an invalid edit range.');
  if(kind!=='music'&&(!item||typeof item!=='object'))throw new Error('Select a source for this timeline clip.');
  if(kind==='picture')requireMediaRange(item,clip);
  if(kind==='caption'&&(!integer(sourceLength,1,timelineLimit*2)||inFrame>timelineLimit))
    throw new Error('The caption has an invalid source range.');
  if(kind==='voice'&&!Array.isArray(item.takes))throw new Error('Select an editable dialogue source.');
  return {kind,item,start,length,inFrame,sourceLength,id};
}

export function writeRange(project,clip,id=clip.id){
  const {kind,item,start,length,inFrame,sourceLength}=prepareTimelineRange(project,clip,id);
  if(kind==='caption'){
    const next={...item,id,start,length,inFrame,sourceLength:Math.max(sourceLength,inFrame+length)};
    project.captions=[...(project.captions??[]).filter(cue=>cue.id!==id),next].sort((a,b)=>a.start-b.start);
    return;
  }
  if(kind==='music'){
    project.scoreClips=[...(project.scoreClips??scoreTrack(project)).filter(clip=>clip.id!==id),{id,start,length,inFrame}].sort((a,b)=>a.start-b.start);
    project.music=true;
    return;
  }
  const key=kind==='picture'?'shots':'lines';
  const range=kind==='picture'?{length,inFrame,sourceLength}:{length,inFrame};
  const next={...item,id,start:start/timelineFps,edit:range};
  delete next.renderPlaceholder;
  if(kind==='voice'&&id!==item.id)next.takes=item.takes.map(take=>({...take}));
  project[key]=[...project[key].filter(item=>item.id!==id&&!item.timelineHidden),next].sort((a,b)=>a.start-b.start);
}

export function removeTimelineClip(project,clip){
  if(clip.kind==='caption'){
    project.captions=project.captions.filter(cue=>cue.id!==clip.id);
    return;
  }
  if(clip.kind==='music'){
    project.scoreClips=scoreTrack(project).filter(item=>item.id!==clip.id);
    return;
  }
  const key=clip.kind==='picture'?'shots':'lines';
  project[key]=project[key].filter(item=>item.id!==clip.id);
  if(key==='shots'&&!project.shots.length){
    const {edit,media,renderPlaceholder,...fallback}=clip.item;
    project.shots=[{...fallback,id:'timeline-camera',start:0,timelineHidden:true}];
  }
}

export function validateTimeline(project){
  const capacity=timelineCapacity(project);
  const range=(item,at,picture=false)=>validRange(item,at,capacity,picture);
  const {timelineEdited,scoreClips}=project;
  validateCaptions(project,capacity);
  for(const shot of project.shots)requireMediaRange(shot,shot.edit);
  if((timelineEdited!==undefined&&typeof timelineEdited!=='boolean')
     ||project.shots.some(shot=>(shot.timelineHidden!==undefined&&
        (shot.timelineHidden!==true||!timelineEdited||project.shots.length!==1||shot.start!==0||shot.edit!==undefined))
        ||(shot.edit!==undefined&&!range(shot.edit,frame(shot.start),true)))
     ||project.lines.some(line=>line.edit!==undefined&&!range(line.edit,frame(line.start)))
     ||(scoreClips!==undefined&&(!Array.isArray(scoreClips)||scoreClips.length>48
        ||scoreClips.some(item=>!item||typeof item.id!=='string'||!item.id||item.id.length>100||!range(item,item.start))
        ||new Set(scoreClips.map(item=>item.id)).size!==scoreClips.length))){
    throw new Error('A timeline clip has an invalid edit range.');
  }
}
