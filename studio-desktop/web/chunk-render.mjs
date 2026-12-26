import {clipOverlays,compileEffects,compileMotion,validChunkOverlays} from './chunk-fx.mjs';
import {isChunkQuality} from './chunk-quality.mjs';
import {boardCamera,directorPrompt} from './storyboard-camera.mjs';
import {compilePhysics} from './chunk-physics.mjs';
import {activeBible,compileBibleScene} from './series-bible.mjs';
import {boardShotId,boardSpans,boundBlock} from './storyboard.mjs';
import {dialogueWindow,freezePicture,pictureAt,pictureTrack,timelineCapacity} from './timeline-edit.mjs';

export const videoBackends=[
  ['headless_blender','Archived legacy chunk (read only)'],['pluggable_ai_video','Pluggable AI video']
];
export const isVideoBackend=key=>videoBackends.some(([value])=>value===key);
const safeId=value=>typeof value==='string'&&/^[A-Za-z0-9-]{1,64}$/.test(value);
export const validVideoRender=value=>value&&safeId(value.episodeId)&&isVideoBackend(value.backend)&&
  (value.quality===undefined||isChunkQuality(value.quality))&&Number.isInteger(value.chunkSeconds)&&value.chunkSeconds>=1&&value.chunkSeconds<=6&&Array.isArray(value.placed)&&
  value.placed.length<=2000&&value.placed.every(safeId)&&new Set(value.placed).size===value.placed.length;
export const validRenderedMedia=value=>value&&safeId(value.episodeId)&&safeId(value.id)&&typeof value.generatedAudio==='boolean'&&
  (value.quality===undefined||isChunkQuality(value.quality))&&Number.isInteger(value.frames)&&value.frames>=1&&value.frames<=144&&
  (value.overlays===undefined||validChunkOverlays(value.overlays))&&
  (value.overlaysEnabled===undefined||typeof value.overlaysEnabled==='boolean');

/**
 * Backends share the queue protocol. Implementations can run a local process or
 * an HTTP worker without exposing credentials to the project or WKWebView.
 */
export class VideoRenderBackend {
  constructor(key,request){this.key=key;this.request=request;}
  renderChunk(job,onProgress){
    const {episodeId,id,status}=job,action=status==='queued'?'start':'retry';
    return this.request(action,{episodeId,id,backend:this.key}).then(async accepted=>{
      if(!onProgress)return accepted;
      while(true){
        const list=await this.request('list',{episodeId});
        const current=list.jobs.find(item=>item.id===id);
        if(!current)throw new Error('The chunk job is unavailable.');
        onProgress(current.progress);
        if(['completed','failed','cancelled'].includes(current.status))return current;
        await new Promise(resolve=>setTimeout(resolve,800));
      }
    });
  }
  cancelChunk(jobId,episodeId){return this.request('cancel',{episodeId,id:jobId});}
}

export function effectiveVideoBackend(project,block){
  return block?.videoBackend??activeBible(project)?.videoBackend??project.videoRender?.backend??videoBackends[0][0];
}

function sizeFor(aspect){
  const [w,h]=aspect.split(':').map(Number), max=960, even=n=>2*Math.round(n/2);
  return w>h?{width:max,height:even(max*h/w)}:{width:even(max*w/h),height:max};
}

const blockStamp=block=>JSON.stringify([block.id,block.frames,block.text,block.action??'',block.actor,block.shot,block.castTags??{},...(block.director?[block.director]:[])]);

export function effectiveVideoQuality(project,override){
  return override||activeBible(project)?.videoQuality||project.videoRender?.quality||'final';
}

export async function planChunks(project,blockIds,{id,makeAudio,toData,quality:override}){
  if(override&&!isChunkQuality(override))throw new Error('Choose Draft Preview or Final Render.');
  const quality=effectiveVideoQuality(project,override);
  const profile=activeBible(project),episode=project.videoRender;
  const aspect=profile?.style.aspect??'16:9', size=sizeFor(aspect);
  const assets={},jobs=[],batchId=id(),board=project.storyboard;
  if(!board?.blocks.length)throw new Error('Add a storyboard block before queuing video.');
  async function asset(path,data){
    if(!assets[path]){
      const encoded=data.startsWith('data:')?data:await toData(await fetch(data).then(response=>{
        if(!response.ok)throw new Error('A Stage reference image could not be loaded.');
        return response.blob();
      }));
      assets[path]=encoded.split(',')[1];
    }
    return path;
  }
  const extension=data=>data.startsWith('data:image/png')||data.endsWith('.png')?'png':
    data.startsWith('data:image/jpeg')||/\.jpe?g$/i.test(data)?'jpg':'webp';
  for(const span of boardSpans(board)){
    const {block,from,to}=span;
    if(blockIds&&!blockIds.has(block.id))continue;
    if(to>timelineCapacity(project))throw new Error('Extend the scene to contain the storyboard block before rendering it.');
    const shot=boardCamera(block);
    const recorded=project.shots.find(shot=>shot.id===boardShotId(block.id));
    const stage=recorded??pictureAt(project,from/24)?.item;
    const compiled=profile?compileBibleScene(project,block,shot,(to-from)/24):{
      prompt:[`SERIES: ${project.show}`,`Camera: ${shot.name} (${shot.focal} mm)`,...directorPrompt(block),block.action,block.text].filter(Boolean).join('\n'),
      characters:[]
    };
    const referencePaths=new Set(),cast=[];
    const addReference=async(path,data)=>{
      const filename=path+'.'+extension(data);
      referencePaths.add(await asset(filename,data));
      return filename;
    };
    for(const [index,entry] of compiled.characters.entries()){
      const rig=project.actors.find(actor=>actor.id===entry.actor), views={};
      for(const [kind,path] of Object.entries(entry.views)){
        const data=project.seriesBibles.assets[path]?.data;
        if(data)views[kind]=await addReference(path,data);
      }
      cast.push({id:entry.id,actor:entry.actor,name:entry.identity.name,identity:entry.identity,acting:entry.acting,views,
        image:views.close??views.front??views.side??views.sheet??(rig?await addReference('cast/'+entry.id,rig.art):null),
        sheetLayout:entry.sheetLayout,uvRegions:entry.uvRegions,visemeRegions:entry.visemeRegions,visemeView:entry.visemeView,
        x:rig?.x??(index+1)/(compiled.characters.length+1),depth:rig?.depth??1,height:rig?.rig?.height,voicePreset:entry.voice.preset});
    }
    if(!cast.length){
      const rigs=project.actors.filter(actor=>shot.target==='both'||actor.id===shot.target||
        actor.id===shot.directorShoulder||actor.id===block.actor);
      for(const [index,rig] of rigs.entries()){
        const image=await addReference('cast/'+block.id+'-'+index,rig.art);
        cast.push({actor:rig.id,name:rig.name,x:rig.x,depth:rig.depth,height:rig.rig?.height,image,views:{close:image}});
      }
    }
    const line=boundBlock(project,span,24);
    const take=line?.takes.find(take=>take.id===line.active);
    const window=take?dialogueWindow(line,take):null;
    const backend=effectiveVideoBackend(project,block);
    const effects=compileEffects(compiled.prompt,to-from);
    const physics=compilePhysics(compiled.prompt,cast,to-from,block.actor);
    const motion=compileMotion(project,cast,block.action??'',from,to);
    for(let first=from,index=0;first<to;first+=episode.chunkSeconds*24,index++){
      const last=Math.min(to,first+episode.chunkSeconds*24), duration=(last-first)/24,jobId=id();
      const offset=(first-from)/24;
      const audioActive=take&&offset<Math.min(window.length,take.duration-window.start);
      const audio=audioActive?await asset('audio/'+jobId+'.wav',
        await toData(await makeAudio({...project,duration:last/24,lines:[line],music:false,use3D:false},first,last))):undefined;
      const sourceStart=window?offset+window.start-(take.lipOffset??0)/1000:0;
      const cues=window?take.cues.flatMap(cue=>{
        const start=Math.max(0,cue.start-sourceStart);
        const end=Math.min(duration,window.length-offset,cue.end-sourceStart);
        return end>start?[{start,end,value:cue.value}]:[];
      }):[];
      jobs.push({id:jobId,episodeId:episode.episodeId,projectTitle:project.title,sceneTitle:project.scene,blockId:block.id,chunkIndex:index,
        blockStamp:blockStamp(block),profileId:profile?.id??null,profileStamp:JSON.stringify(profile?.style??{}),startFrame:first,endFrame:last,startOffset:offset,endOffset:offset+duration,duration,
        ...size,aspect,backend,quality,prompt:compiled.prompt+'\nRender window: '+offset.toFixed(3)+'–'+(offset+duration).toFixed(3)+' s of the block. Deliver '+duration.toFixed(3)+' s.',style:profile?.style??{},stylePreset:profile?.preset??'custom',
        effects,motion,physics,overlays:clipOverlays(effects,first-from,last-from),
        referencePaths:[...referencePaths],cast,audio,voice:{actor:block.actor,takeId:take?.id??null,alignment:take?.alignment??null,cues},
        camera:{name:recorded?.name??shot.name,focal:recorded?.focal??shot.focal,target:recorded?.target??shot.target,
          move:recorded?.move??shot.move??stage?.move??'locked',rig:block.director?recorded?.camera3d??null:stage?.camera3d??null,
          ...(block.director?{directed:true,frameX:recorded?.frameX??shot.frameX,moveAmount:recorded?.moveAmount??shot.moveAmount,
            ...(shot.directorShoulder?{shoulder:shot.directorShoulder}:{})}:{})},
        lighting:stage?.lighting??null,stage:project.use3D!==false&&project.stage3d?{floor:project.stage3d.floor,
          sky:project.stage3d.sky,light:project.stage3d.light}:null});
    }
  }
  if(!jobs.length)throw new Error('Select at least one storyboard block.');
  return {episodeId:episode.episodeId,batchId,jobs,assets};
}

function preexistingAnchor(shot,job,span) {
  if(shot.media)return false;
  if(shot.renderPlaceholder)return true;
  if(shot.id===boardShotId(job.blockId)){
    if(!shot.edit)return true;
    if(!span?.block.director||!shot.directorBaseline)return false;
    const {block,from,to}=span, camera=boardCamera(block);
    return shot.start===from/24&&shot.edit.length===to-from&&shot.edit.inFrame===0&&shot.edit.sourceLength===to-from&&
      Object.entries(camera).every(([key,value])=>shot[key]===value&&shot.directorBaseline[key]===value)&&
      Object.keys(shot).every(key=>['id','start','edit','directorBaseline'].includes(key)||Object.prototype.hasOwnProperty.call(camera,key));
  }
  if(shot.edit)return false;
  return shot.id==='master'&&shot.name==='Master shot'&&shot.focal===35&&shot.start===0&&shot.target==='both'&&
    Object.keys(shot).length===5;
}

function draftClip(project,job){
  return job.promotionOf&&project.shots.find(shot=>shot.id==='render-'+job.promotionOf&&
    shot.media?.id===job.promotionOf&&shot.media?.episodeId===job.episodeId);
}

function intactDraft(shot,job){
  const length=job.endFrame-job.startFrame;
  return shot?.media?.quality==='draft'&&shot.media.frames===length&&shot.start===job.startFrame/24&&
    shot.edit?.length===length&&shot.edit?.sourceLength===length&&shot.edit?.inFrame===0&&!shot.timelineHidden;
}

export function placementProblem(project,job){
  if(job.endFrame>timelineCapacity(project))return 'The chunk ends outside the current scene.';
  const current=(project.storyboard?boardSpans(project.storyboard):[]).find(span=>span.block.id===job.blockId);
  if(!current||current.block.detached||blockStamp(current.block)!==job.blockStamp||current.from+Math.round(job.startOffset*24)!==job.startFrame||
    job.profileId!==(activeBible(project)?.id??null)||
    job.profileStamp!==JSON.stringify(activeBible(project)?.style??{}))return 'Storyboard, show profile, or timing changed.';
  const draft=draftClip(project,job);
  if(job.promotionOf&&(draft||project.videoRender?.placed.includes(job.promotionOf))&&!intactDraft(draft,job)){
    return 'The original draft was edited or removed. Save this Final Render to use it separately.';
  }
  if(!draft&&project.shots.length>=288)return 'The Picture track has reached its clip limit.';
  if(pictureTrack(project).some(clip=>clip.item!==draft&&clip.start<job.endFrame&&clip.start+clip.length>job.startFrame&&!preexistingAnchor(clip.item,job,current))){
    return 'A Picture clip already occupies this range.';
  }
  return null;
}

export function placeRenderedClip(project,job){
  const next={...project,timelineEdited:true,videoRender:{...project.videoRender,placed:[...project.videoRender.placed,job.id]}};
  const draft=draftClip(project,job);
  const length=job.endFrame-job.startFrame;
  const media={episodeId:job.episodeId,id:job.id,frames:length,generatedAudio:job.generatedAudio===true,
    quality:job.quality??'final',...(validChunkOverlays(job.overlays)?{overlays:job.overlays}:{})};
  if(draft){
    next.shots=project.shots.map(shot=>shot===draft?{...shot,media:{...shot.media,...media}}:shot);
    return next;
  }
  const current=boardSpans(project.storyboard).find(span=>span.block.id===job.blockId);
  next.shots=project.shots.map(shot=>preexistingAnchor(shot,job,current)?{...shot,renderPlaceholder:true}:shot);
  freezePicture(next);
  next.shots=next.shots.filter(shot=>!shot.timelineHidden);
  next.shots.push({id:'render-'+job.id,start:job.startFrame/24,name:(job.camera.name+' · Chunk '+(job.chunkIndex+1)).slice(0,100),
    focal:job.camera.focal,target:'both',edit:{length,inFrame:0,sourceLength:length},
    media});
  return next;
}
