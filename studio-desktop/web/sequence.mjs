import {fps,readProject} from './project.mjs';

export const documentBytes = 96_000_000;
export const sequenceLimit = 240*fps;
export const clipLimit = 24;
export const episodeLimits={frames:3600*fps,clips:360};
export const editLimits=cut=>cut?.episode===true?episodeLimits:{frames:sequenceLimit,clips:clipLimit};
const text = (value,limit) => typeof value==='string' && value.trim().length>0 && value.length<=limit;

export const blankSequence = () => ({format:'lightek.sequence',version:1,title:'Untitled sequence',clips:[]});
export const sceneFrames = scene => Math.round(scene.duration*fps);
export const clipFrames = clip => clip.outFrame-clip.inFrame;
export const sequenceFrames = clips => clips.reduce((sum,clip)=>sum+clipFrames(clip),0);

export function clipPositions(clips) {
  let start=0;
  return clips.map(clip=>{
    const end=start+clipFrames(clip);
    const entry={clip,start,end};
    start=end;
    return entry;
  });
}

export function sourceAt(positions,frame) {
  const entry=positions.find(({end})=>frame<end);
  if(!entry)return null;
  return {clip:entry.clip,frame:entry.clip.inFrame+frame-entry.start};
}

export function sequenceAudioPositions(cut) {
  if(!cut.editorial)return clipPositions(cut.clips);
  return cut.editorial.tracks.filter(track=>track.kind==='Audio').flatMap(track=>track.clips.map(item=>({
    start:item.start,end:item.end,clip:{scene:cut.editorial.sources[item.source].scene,
      inFrame:item.inFrame,outFrame:item.inFrame+item.end-item.start}
  }))).sort((a,b)=>a.start-b.start);
}

function validateEditorial(edit,limits) {
  if(!Array.isArray(edit.sources)||!Array.isArray(edit.tracks)||edit.tracks.length>16||edit.sources.length>limits.clips*4)
    throw new Error('The sequence has invalid editorial tracks.');
  for(const source of edit.sources){
    if(!source||!text(source.mediaName,350)||/[\x00-\x1f]/.test(source.mediaName)||
        (/^[a-z][a-z0-9+.-]*:/i.test(source.mediaName)&&!/^file:\/\/|^[a-z]:[\\/]/i.test(source.mediaName)))
      throw new Error('An editorial source has an invalid media reference.');
    readProject(source.scene);
  }
  let count=0;
  for(const track of edit.tracks){
    if(!track||!text(track.name,100)||!['Video','Audio'].includes(track.kind)||!Array.isArray(track.clips))
      throw new Error('An editorial track is malformed.');
    count+=track.clips.length;
    if(count>limits.clips*4)throw new Error('This edit has too many editorial clips.');
    let prior=0;
    for(const item of track.clips){
      const source=edit.sources[item?.source];
      if(!item||!Number.isInteger(item.source)||!source||!text(item.name,100)||
         ![item.inFrame,item.start,item.end].every(Number.isInteger)||item.inFrame<0||
         item.start<prior||item.end<=item.start||item.end>limits.frames||
         item.inFrame+item.end-item.start>sceneFrames(source.scene))
        throw new Error('An editorial track has an invalid or overlapping source range.');
      prior=item.end;
    }
  }
}

export function readSequence(document) {
  const limits=editLimits(document);
  if(document?.format!=='lightek.sequence'||document.version!==1||!text(document.title,100)
      ||(document.episode!==undefined&&typeof document.episode!=='boolean')||
      !Array.isArray(document.clips)||document.clips.length>limits.clips) {
    throw new Error('Choose a valid .ltkcut edit within its scene limit.');
  }
  const ids=new Set();
  for(const clip of document.clips){
    if(!clip||!text(clip.id,100)||ids.has(clip.id)||!text(clip.name,100)||
      (clip.mediaName!==undefined&&(!text(clip.mediaName,350)||/[\x00-\x1f]/.test(clip.mediaName)||
        (/^[a-z][a-z0-9+.-]*:/i.test(clip.mediaName)&&!/^file:\/\/|^[a-z]:[\\/]/i.test(clip.mediaName))))){
      throw new Error('The sequence has an invalid or duplicate clip.');
    }
    readProject(clip.scene);
    if(!Number.isInteger(clip.inFrame)||!Number.isInteger(clip.outFrame)
        ||clip.inFrame<0||clip.outFrame<=clip.inFrame||clip.outFrame>sceneFrames(clip.scene)) {
      throw new Error('A sequence clip has an invalid source range.');
    }
    ids.add(clip.id);
  }
  if(document.component&&(!document.clips.length||document.clips.length>4||sequenceFrames(document.clips)>60*fps))
    throw new Error('A reusable recap must contain between one and four short excerpts.');
  if(sequenceFrames(document.clips)>limits.frames)throw new Error('This edit exceeds its duration limit. Trim a clip or start another sequence.');
  if(document.editorial!==undefined){
    if(!document.editorial)throw new Error('The sequence has invalid editorial tracks.');
    validateEditorial(document.editorial,limits);
  }
  return document;
}
