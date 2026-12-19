import {blankProject,readProject} from './project.mjs';
import {readSequence,sceneFrames,sequenceFrames} from './sequence.mjs';
import {branchStory} from './story-dna.mjs';
import {creativeBoard} from './creative-canvas.mjs';
import {captionTrack,dialogueTrack,timelineFps as fps} from './timeline-edit.mjs';

export const sequenceRoles={opening:'Opening',closing:'Closing credits',recap:'Recap'};
export const productionFormats={series:'Series episode',film:'Film or short',documentary:'Documentary',
  commercial:'Commercial',music:'Music video',custom:'Custom production'};
const titleStyle={font:'sans-serif',align:'center',ink:'#e6f4ff',background:'#11263a',accent:'#65d9f3',
  size:55,detailSize:27,weight:700,tracking:0,leading:8,x:50,y:39,opacity:100,italic:false};
const includes=(map,key)=>Object.prototype.hasOwnProperty.call(map,key);

export function titleSequence({role,name,detail,seconds},id){
  if(!includes(sequenceRoles,role)||typeof name!=='string'||!name.trim()||name.length>64||
    typeof detail!=='string'||detail.length>80||!Number.isFinite(seconds)||seconds<1||seconds>60)
    throw new Error('Choose a sequence role, title and length of 1 to 60 seconds.');
  const duration=Math.round(seconds*fps)/fps;
  return readProject({...blankProject({title:name.trim()+' · '+sequenceRoles[role]}),creator:{objective:'animation',intent:''},duration,
    sequenceRole:{role,revision:id()},titles:[{id:id(),text:name.trim(),detail,start:0,duration,style:{...titleStyle}}]});
}

const checkRole=(scene,role)=>{
  if(!scene)throw new Error('Choose an editable '+sequenceRoles[role].toLowerCase()+' project.');
  readProject(scene);
  if(scene.sequenceRole?.role!==role)throw new Error('Choose a project saved with the '+sequenceRoles[role]+' role.');
  return scene;
};

const snapshot=scene=>JSON.parse(JSON.stringify(scene));
const source=(id,name,scene,inFrame=0,outFrame=sceneFrames(scene))=>({id:id(),scene,name,inFrame,outFrame});

export function assembleProduction(scene,{format,episode,target,opening,closing,recap,useRecap},id){
  if(!includes(productionFormats,format)||!Number.isFinite(target)||target<1||target>3600||
    !Number.isInteger(episode)||episode<1||episode>999)throw new Error('Choose a format, episode number and runtime.');
  readProject(scene);
  if(!creativeBoard(scene).shots.length||scene.sequenceRole)throw new Error('Add story shots before assembling this production.');
  const series=format==='series';
  const includeRecap=useRecap??(series&&episode>1);
  if(includeRecap&&!series)throw new Error('Choose the series format to insert a recap.');
  if(series&&episode===1&&includeRecap)throw new Error('A premiere cannot recap an earlier episode.');
  if(opening&&closing&&opening.sequenceRole?.revision===closing.sequenceRole?.revision)
    throw new Error('Choose independent opening and closing projects.');
  const clips=[];
  if(includeRecap){
    if(recap?.format==='lightek.sequence'){
      const reusable=readSequence(recap);
      if(reusable.component?.role!=='recap'||reusable.component.show!==scene.show||reusable.component.episode>=episode)
        throw new Error('Choose a reviewed recap from an earlier episode in this series.');
      clips.push(...reusable.clips.map(clip=>({...snapshot(clip),id:id(),name:('Recap · '+clip.name).slice(0,100)})));
    }else clips.push(source(id,'Recap',snapshot(checkRole(recap,'recap'))));
  }
  const shots=creativeBoard(scene).shots;
  const sections=scene.productionStarter?.sections??[];
  const end=sceneFrames(scene);
  const inline=(role,replacement)=>{
    const group=sections.find(section=>section.role===role);
    const attached=group?shots.filter(shot=>shot.scene===group.scene):[];
    if(!attached.length)return null;
    const start=attached[0].start;
    const finish=attached.at(-1).start+attached.at(-1).length;
    if(replacement&&((role==='opening'?start!==0:finish!==end)||
      shots.some(shot=>shot.scene!==group.scene&&shot.start<finish&&shot.start+shot.length>start)||
      attached.some((shot,index)=>index>0&&shot.start!==attached[index-1].start+attached[index-1].length)))
      throw new Error(role==='opening'?'Move the built-in opening to the start before replacing it.':
        'Move the built-in closing credits to the end before replacing them.');
    return {start,finish};
  };
  const inlineOpening=inline('opening',opening);
  const inlineClosing=inline('closing',closing);
  const from=opening&&inlineOpening?inlineOpening.finish:0;
  const to=closing&&inlineClosing?inlineClosing.start:end;
  if(to<=from)throw new Error('Leave some story picture between the opening and closing credits.');
  if(opening||(series&&!inlineOpening))clips.push(source(id,'Opening',snapshot(checkRole(opening,'opening'))));
  clips.push(source(id,scene.title,snapshot(scene),from,to));
  if(closing||(series&&!inlineClosing))clips.push(source(id,'Closing credits',snapshot(checkRole(closing,'closing'))));
  const cut=readSequence({format:'lightek.sequence',version:1,title:(scene.title+' · '+productionFormats[format]).slice(0,100),
    episode:series,clips});
  return {cut,actual:sequenceFrames(clips)/fps,target};
}

export function continuityCut(project,id){
  const dna=project.storyDNA, story=dna&&branchStory(dna);
  if(!story?.events.length)throw new Error('Write events and reference shots before making a continuity cut.');
  const shots=new Map(creativeBoard(project).shots.map(shot=>[shot.id,shot]));
  const branch=dna.branches.find(item=>item.id===dna.active);
  const frozen=snapshot(project);
  const clips=story.order.narrative.map(eventId=>{
    const event=story.events.find(item=>item.id===eventId), shot=shots.get(event.shot);
    if(!shot)throw new Error('Link “'+event.name+'” to an available shot before making this cut.');
    return source(id,event.name,frozen,shot.start,shot.start+shot.length);
  });
  return readSequence({format:'lightek.sequence',version:1,title:(project.title+' · '+branch.name).slice(0,100),clips});
}

function trailerSource(project,shot){
  if(project.videoRender||shot.item.media||shot.item.renderPlaceholder)
    throw new Error('Rendered or linked sources need a separately reviewed excerpt.');
  const start=shot.start,end=start+shot.length;
  const intersects=(from,length)=>from<end&&from+length>start;
  const inside=(from,length)=>from>=start&&from+length<=end;
  const voice=dialogueTrack(project).filter(clip=>intersects(clip.start,clip.length));
  const captions=captionTrack(project).filter(cue=>cue&&intersects(cue.start,cue.length));
  const titles=(project.titles??[]).filter(title=>intersects(title.start*fps,title.duration*fps));
  if(voice.some(clip=>!inside(clip.start,clip.length)||clip.inFrame||
     (clip.item.takes.find(take=>take.id===clip.item.active)?.duration??0)*fps>clip.length+1e-6)||
     captions.some(cue=>!inside(cue.start,cue.length))||
     titles.some(title=>!inside(title.start*fps,title.duration*fps)))
    throw new Error('Dialogue or titles extend beyond the reviewed shot. Review a self-contained excerpt.');
  const {storyDNA,planning,storyboard,showBible,seriesBibles,productionPack,sequenceRole,...sourceProject}=project;
  const {beat,promo,...canvasLinks}=shot.item.canvasLinks??{};
  return readProject({...sourceProject,timelineEdited:true,shots:[{...shot.item,
    canvasLinks:shot.item.canvasLinks?canvasLinks:undefined,
    edit:{length:shot.length,inFrame:shot.inFrame,sourceLength:shot.sourceLength}}],
    lines:voice.map(clip=>{
      const {utterance,...line}=clip.item;
      return {...line,canvasShot:undefined,takes:line.takes.filter(take=>take.id===line.active)};
    }),
    captions:captions.map(({link,...cue})=>cue),titles:titles.map(({canvasShot,...title})=>title)});
}

export function recapExcerpt(project,{shotId,reviewed},id){
  const episode=project.productionStarter?.episode;
  const shot=creativeBoard(project).shots.find(item=>item.id===shotId);
  const role=project.productionStarter?.sections.find(group=>group.scene===shot?.scene)?.role;
  if(!reviewed||!episode||role!=='story'||!shot||shot.item.canvasLinks?.promo==='restricted')
    throw new Error('Review and authorize an eligible story shot from this episode.');
  const scene=trailerSource(project,shot);
  return readSequence({format:'lightek.sequence',version:1,title:(project.title+' · Recap').slice(0,100),
    component:{role:'recap',revision:id(),episode,show:project.show},
    clips:[source(id,shot.item.name,scene,shot.start,shot.start+shot.length)]});
}

export function trailerDraft(project,{target,reviewed},id){
  if(!Number.isFinite(target)||target<1||target>120)throw new Error('Choose a trailer budget of 1 to 120 seconds.');
  if(!Array.isArray(reviewed)||!reviewed.length)throw new Error('Review and select the shots you authorize for promotion.');
  const budget=Math.round(target*fps),clips=[],review=[];
  let frames=0;
  // Selection is supplied by the current review; it does not carry over to later edits.
  for(const shot of creativeBoard(project).shots){
    const note=shot.item.canvasLinks?.promo;
    if(note==='restricted'||!reviewed.includes(shot.id)){
      review.push({name:shot.item.name,reason:note==='restricted'?'Marked as a reveal':'Awaiting creator review'});
      continue;
    }
    if(frames+shot.length>budget||clips.length>=24){
      review.push({name:shot.item.name,reason:'Exceeds the remaining cut budget'});
      continue;
    }
    let cleaned;
    try{cleaned=trailerSource(project,shot);}
    catch(error){review.push({name:shot.item.name,reason:error.message});continue;}
    clips.push(source(id,shot.item.name,snapshot(cleaned),shot.start,shot.start+shot.length));
    frames+=shot.length;
  }
  if(!clips.length)throw new Error('Mark complete shots reviewed for promotion and allow enough time for at least one.');
  return {cut:readSequence({format:'lightek.sequence',version:1,title:(project.title+' · Trailer draft').slice(0,100),clips}),
    actual:frames/fps,target,review};
}
