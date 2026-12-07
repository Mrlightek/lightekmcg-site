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
  if(sequenceFrames(document.clips)>limits.frames)throw new Error('This edit exceeds its duration limit. Trim a clip or start another sequence.');
  return document;
}
