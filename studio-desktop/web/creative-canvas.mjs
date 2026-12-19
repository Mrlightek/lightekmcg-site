import {dialogueWindow,pictureTrack,timelineCapacity,timelineFps as fps} from './timeline-edit.mjs';

const legacyScene='legacy-scene';
const maximum=48;
const validText=(value,max=100)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const hadStory=(project)=>project.storyboard?.blocks?.length>0;
const unique=values=>new Set(values).size===values.length;

export function validateCreativeCanvas(project){
  const canvas=project.creativeCanvas;
  const ids=new Set(project.actors.filter(actor=>!actor.voiceOnly).map(actor=>actor.id));
  const shots=new Set(project.shots.map(shot=>shot.id));
  const scenes=canvas?.scenes;
  if(canvas!==undefined&&(!canvas||canvas.version!==1||!Array.isArray(scenes)||!scenes.length||scenes.length>maximum||
      !scenes.every(scene=>scene&&validText(scene.id)&&validText(scene.name))||!unique(scenes.map(scene=>scene.id))||
      (canvas.zoom!==undefined&&(!Number.isFinite(canvas.zoom)||canvas.zoom<.7||canvas.zoom>1.5)))){
    throw new Error('This storyboard has invalid scene information.');
  }
  const sceneIds=new Set(scenes?.map(scene=>scene.id));
  if(canvas&&!unique(project.shots.map(shot=>shot.id)))throw new Error('This storyboard has duplicate shots.');
  for(const shot of project.shots){
    const links=shot.canvasLinks;
    if(links===undefined)continue;
    if(!links||!sceneIds.has(links.scene)||
      (links.place!==undefined&&!['shared','empty'].includes(links.place))||
      (links.lantern!==undefined&&!ids.has(links.lantern))||
      (links.promo!==undefined&&links.promo!=='restricted')||
      (links.beat!==undefined&&(typeof links.beat!=='string'||links.beat.length>420))||
      (links.cast!==undefined&&(!Array.isArray(links.cast)||!unique(links.cast)||!links.cast.every(id=>ids.has(id))))) {
      throw new Error('A shot has an invalid scene, place or cast connection.');
    }
  }
  for(const line of [...project.lines,...(project.titles??[])]){
    if(line.canvasShot!==undefined&&!shots.has(line.canvasShot)){
      throw new Error('Dialogue or a title is connected to a missing shot.');
    }
  }
}

// Story flow is calculated from the real picture track. Editable links only
// point down to existing assets; they never participate in timing or cycles.
export function creativeBoard(project){
  const scenes=project.creativeCanvas?.scenes??[{id:legacyScene,name:project.scene}];
  const first=scenes[0].id;
  const shots=pictureTrack(project).map(clip=>({...clip,scene:clip.item.canvasLinks?.scene??first}));
  const isEmpty=!project.creativeCanvas&&!project.planning?.script&&project.shots.length===1&&
    project.shots[0].id==='master'&&!project.timelineEdited&&!project.lines.length&&!project.titles?.length&&!project.stage3d;
  return {scenes:isEmpty?[]:scenes,shots:isEmpty?[]:shots,zoom:project.creativeCanvas?.zoom??1};
}

export function shotPlace(project,shot){
  if(project.use3D!==false&&project.stage3d)return project;
  return shot.canvasLinks?.place==='empty'
    ?{...project,measuredSet:undefined,ground:undefined,emptyStage:true,showChair:false}:project;
}

export function shotCast(project,shot){
  const cast=shot.canvasLinks?.cast;
  return cast===undefined?project.actors:project.actors.filter(actor=>cast.includes(actor.id));
}

function sceneEnd(clips,scenes,id){
  const index=scenes.findIndex(scene=>scene.id===id);
  const later=new Set(scenes.slice(index+1).map(scene=>scene.id));
  const boundary=clips.findIndex(clip=>later.has(clip.scene));
  return boundary===-1?clips.length:boundary;
}

const lineEnd=line=>Math.round(line.start*fps)+Math.ceil(dialogueWindow(line).length*fps-1e-7);

function requireLocalCut(project,clips){
  let last=0;
  if(hadStory(project)||project.videoRender||
      (clips.length&&clips.length!==project.shots.length)||clips.some(clip=>{
    const gap=clip.start!==last;
    last=clip.start+clip.length;
    return gap||clip.item.media||clip.item.renderPlaceholder;
  }))throw new Error('This cut has linked or advanced timing. Edit its picture order in Studio tools.');
}

function replaceCut(project,canvas,entries,selected){
  const prior=new Map(pictureTrack(project).map(item=>[item.id,item.start]));
  let end=0;
  const starts=new Map();
  const shots=entries.map(entry=>{
    starts.set(entry.id,end);
    const shot={...entry.item,start:end/fps,edit:{length:entry.length,inFrame:entry.inFrame,sourceLength:entry.sourceLength}};
    end+=entry.length;
    return shot;
  });
  if(end>60*fps)throw new Error('This scene cut has a 60-second limit.');
  if(!shots.length)throw new Error('Leave one shot on the canvas.');
  const preserve=project.lines.some(line=>!line.canvasShot)||project.captions?.length||
    project.titles?.length||project.scoreClips?.length||project.actors.some(actor=>actor.poses?.length)||
    (project.stage3d&&project.use3D!==false);
  const duration=Math.max(fps,preserve?timelineCapacity(project):0,end)/fps;
  const retime=item=>!item.canvasShot?item:{...item,start:item.start+(starts.get(item.canvasShot)-prior.get(item.canvasShot))/fps};
  const lines=project.lines.map(retime);
  const titles=project.titles?.map(retime);
  return {scene:{...project,creativeCanvas:canvas,duration,shots,lines,...(titles?{titles}:{}),timelineEdited:true},
    at:starts.get(selected)??0,selected};
}

function newShot(id,name,scene){
  return {id,name,focal:35,target:'both',start:0,canvasLinks:{scene}};
}

export function canvasChange(project,command,id){
  const board=creativeBoard(project);
  const canvas={version:1,scenes:board.scenes,...(board.zoom!==1?{zoom:board.zoom}:{})};
  const clips=board.shots;
  const current=clips.find(clip=>clip.id===command.shot);
  const change=(next,label,selection=current?.id,at=current?.start??0)=>({scene:next,label,selected:selection,at});
  const addScene=command.kind==='canvas-scene';
  const addShot=command.kind==='canvas-shot';
  if(addScene||addShot){
    requireLocalCut(project,clips);
    const group=addScene||!canvas.scenes.length?{id:id(),name:'Scene '+(canvas.scenes.length+1)}:
      canvas.scenes.find(scene=>scene.id===command.scene)??canvas.scenes[0];
    if(addScene||!canvas.scenes.length){
      if(canvas.scenes.length>=maximum)throw new Error('This canvas has reached its scene limit.');
      canvas.scenes=[...canvas.scenes,group];
    }
    if(clips.length>=maximum)throw new Error('This canvas has reached its shot limit.');
    const shot=newShot(id(),'Shot '+(clips.length+1),group.id);
    const index=sceneEnd(clips,canvas.scenes,group.id);
    const placed=clips.slice();
    placed.splice(index,0,{id:shot.id,item:shot,length:4*fps,inFrame:0,sourceLength:4*fps});
    return {...replaceCut(project,canvas,placed,shot.id),label:addScene?'Add scene and its first shot':'Add shot to '+group.name};
  }
  if(command.kind==='canvas-fit-runtime'){
    requireLocalCut(project,clips);
    const starter=project.productionStarter;
    const target=starter?.plannedSeconds*fps;
    const current=clips.at(-1);
    if(!Number.isInteger(target)||!current||current.start+current.length!==timelineCapacity(project))
      throw new Error('Set a runtime target for a complete picture cut.');
    const delta=target-timelineCapacity(project);
    if(!delta)throw new Error('The cut already matches its runtime target.');
    const storyScenes=new Set(starter.sections.filter(section=>section.role==='story').map(section=>section.scene));
    const closingScenes=new Set(starter.sections.filter(section=>section.role==='closing').map(section=>section.scene));
    const shot=clips.slice().reverse().find(item=>storyScenes.has(item.scene));
    if(!shot||clips.some(item=>item.start>shot.start&&!closingScenes.has(item.scene)))
      throw new Error('Place the closing credits after the final story shot before fitting the runtime.');
    const boundary=shot.start+shot.length+Math.min(0,delta);
    // Shot-owned dialogue and graphics follow the existing picture edit. The
    // runtime operation leaves independently timed media in place.
    if(project.captions?.length||project.scoreClips?.length||project.stage3d&&project.use3D!==false||
      project.lines.some(line=>!line.canvasShot&&lineEnd(line)>boundary)||
      project.titles?.some(title=>!title.canvasShot&&(title.start+title.duration)*fps>boundary))
      throw new Error('Fit this cut in the timeline to preserve its independently timed media.');
    const resized=canvasChange(project,{kind:'canvas-length',shot:shot.id,seconds:(shot.length+delta)/fps},id);
    return {...resized,scene:{...resized.scene,duration:target/fps},
      label:'Match '+target/fps+' seconds by '+(delta>0?'extending ':'trimming ')+shot.item.name};
  }
  if(command.kind==='canvas-group-move'){
    requireLocalCut(project,clips);
    const groups=canvas.scenes.slice();
    const from=groups.findIndex(group=>group.id===command.scene);
    const to=command.before?groups.findIndex(group=>group.id===command.before):
      from+({earlier:-1,later:1}[command.direction]??0);
    if(from<0||to<0||to>=groups.length||from===to)throw new Error('Choose a different scene position.');
    const [group]=groups.splice(from,1);
    groups.splice(command.before&&from<to?to-1:to,0,group);
    const ordered=groups.flatMap(group=>clips.filter(clip=>clip.scene===group.id));
    return {...replaceCut(project,{...canvas,scenes:groups},ordered,current?.id??ordered[0]?.id),
      label:'Move '+group.name+' with its picture, titles and dialogue'};
  }
  if(command.kind==='canvas-scene-name'){
    if(!validText(command.name)||!canvas.scenes.some(scene=>scene.id===command.scene))
      throw new Error('Choose a scene and enter its name.');
    return change({...project,creativeCanvas:{...canvas,scenes:canvas.scenes.map(scene=>scene.id===command.scene?
      {...scene,name:command.name.trim()}:scene)}},'Rename scene');
  }
  if(command.kind==='canvas-zoom'){
    if(!canvas.scenes.length||!Number.isFinite(command.zoom)||command.zoom<.7||command.zoom>1.5)
      throw new Error('Choose a storyboard scale between 70% and 150%.');
    return change({...project,creativeCanvas:{...canvas,zoom:command.zoom}},'Change canvas scale');
  }
  if(!current)throw new Error('Choose a shot on the canvas first.');
  const ownedDialogue=project.lines.filter(line=>line.canvasShot===current.id);
  const ownedTitles=(project.titles??[]).filter(title=>title.canvasShot===current.id);
  const group=canvas.scenes.find(scene=>scene.id===current.scene);
  const linked={scene:group.id,...current.item.canvasLinks};
  const revise=(item,label)=>change({...project,creativeCanvas:canvas,
    shots:project.shots.map(shot=>shot.id===current.id?item:shot)},label);
  switch(command.kind){
    case 'canvas-link': {
      if(current.item.media||project.stage3d&&project.use3D!==false)
        throw new Error('Use Studio tools to change cast or place in this 3D or rendered shot.');
      const cast=command.cast;
      const ids=project.actors.filter(actor=>!actor.voiceOnly).map(actor=>actor.id);
      if(!['shared','empty'].includes(command.place)||
        (cast!==undefined&&(!Array.isArray(cast)||!unique(cast)||!cast.every(actor=>ids.includes(actor))))) {
        throw new Error('Connect a place or select people already in this project.');
      }
      return revise({...current.item,canvasLinks:{...linked,place:command.place,cast}},'Connect this shot to cast and place');
    }
    case 'canvas-lantern': {
      if(project.procedural?.recipe!=='quay'||linked.place==='empty'||current.item.media||
        (command.actor&&!shotCast(project,current.item).some(actor=>!actor.voiceOnly&&actor.id===command.actor)))
        throw new Error('Choose a visible performer in a quay shot.');
      return revise({...current.item,canvasLinks:{...linked,lantern:command.actor||undefined}},
        command.actor?'Connect the performer to the lantern':'Remove the lantern action');
    }
    case 'canvas-direction': {
      if(current.item.media||current.item.renderPlaceholder)
        throw new Error('Choose an editable shot to direct its camera.');
      if(!['locked','push','pull','left','right','tilt'].includes(command.move)||
        !Number.isFinite(command.amount)||command.amount<1||command.amount>25)
        throw new Error('Choose a camera move and an amount between 1 and 25.');
      return revise({...current.item,move:command.move,moveAmount:command.amount},'Direct camera movement for '+current.item.name);
    }
    case 'canvas-promo': {
      if(!['restricted','unreviewed'].includes(command.promo))throw new Error('Choose a promotional review status.');
      return revise({...current.item,canvasLinks:{...linked,promo:command.promo==='unreviewed'?undefined:command.promo}},
        'Set promotional review for '+current.item.name);
    }
    case 'canvas-fade': {
      if(![command.fadeIn,command.fadeOut].every(value=>Number.isFinite(value)&&value>=0&&value<=2)||
        command.fadeIn+command.fadeOut>current.length/fps)
        throw new Error('Use fades of up to two seconds that fit within the shot.');
      return revise({...current.item,fadeIn:command.fadeIn,fadeOut:command.fadeOut},'Set fades for '+current.item.name);
    }
    case 'canvas-camera': {
      if(!validText(command.name)||!['wide','medium','close'].includes(command.framing))throw new Error('Give this shot a name and framing.');
      if(current.item.media)throw new Error('This shot is already rendered. Edit the source scene to change its camera.');
      if(command.beat!==undefined&&(typeof command.beat!=='string'||command.beat.length>420))
        throw new Error('Use up to 420 characters for this shot’s story beat.');
      const focal={wide:28,medium:45,close:63}[command.framing];
      return revise({...current.item,name:command.name.trim(),focal,
        canvasLinks:{...linked,beat:command.beat?.trim()??linked.beat}}, 'Change framing for '+current.item.name);
    }
    case 'canvas-title': {
      if(!validText(command.text,64)||typeof command.detail!=='string'||command.detail.length>80)
        throw new Error('Enter title text and an optional second line.');
      if(command.title===undefined&&ownedTitles.length)
        throw new Error('Choose an existing title from this shot to edit.');
      const existing=ownedTitles.find(title=>title.id===command.title);
      if(command.title!==undefined&&!existing)throw new Error('Choose a title from this shot.');
      const start=existing?.start??current.start/fps;
      const duration=existing?.duration??Math.min(3,current.length/fps);
      const title={...existing,id:existing?.id??id(),text:command.text.trim(),detail:command.detail.trim(),
        canvasShot:current.id,start,duration};
      const titles=existing?project.titles.map(item=>item===existing?title:item):[...(project.titles??[]),title];
      return change({...project,titles},existing?'Update on-screen title':'Add on-screen title',current.id,
        Math.floor((start+duration/2)*fps));
    }
    case 'canvas-dialogue': {
      const actor=project.actors.find(actor=>actor.id===command.actor);
      if(!actor||!validText(command.text,450))throw new Error('Choose a speaker and write what they say.');
      if(current.item.media)throw new Error('Use Studio tools to edit dialogue for rendered footage.');
      const existing=command.line===undefined?null:ownedDialogue.find(line=>line.id===command.line);
      if(command.line!==undefined&&!existing)throw new Error('Choose a line from this shot.');
      if(existing?.actor===actor.id&&existing.text===command.text.trim())return change(project,'Keep dialogue');
      if(existing?.takes.length)throw new Error('Open voice tools to revise a recorded line without losing its takes.');
      const offset=existing?Math.round(existing.start*fps)-current.start:ownedDialogue.reduce((end,line)=>
        Math.max(end,lineEnd(line)-current.start),0);
      const frames=Math.max(fps,Math.ceil((.45+.37*command.text.trim().split(/\s+/).length)*fps));
      const remaining=current.length-offset;
      const next=ownedDialogue.filter(line=>line!==existing&&Math.round(line.start*fps)>current.start+offset)
        .reduce((end,line)=>Math.min(end,Math.round(line.start*fps)-current.start-offset),remaining);
      if(frames>next)throw new Error('This line needs more time. Extend the shot in Studio tools or shorten the line.');
      const line={id:existing?.id??id(),actor:actor.id,text:command.text.trim(),start:(current.start+offset)/fps,
        canvasShot:current.id,plannedDuration:frames/fps,takes:[],active:null};
      return change({...project,lines:[...project.lines.filter(item=>item!==existing),line].sort((a,b)=>a.start-b.start)},
        existing?'Update spoken line':'Add spoken line');
    }
    case 'canvas-line-remove': {
      const line=ownedDialogue.find(item=>item.id===command.line);
      if(!line)throw new Error('Choose a line from this shot.');
      if(line.takes.length)throw new Error('Use voice tools to remove a recorded line.');
      return change({...project,lines:project.lines.filter(item=>item!==line)},'Remove spoken line');
    }
  }
  requireLocalCut(project,clips);
  const index=clips.indexOf(current);
  const ordered=clips.slice();
  let selected=current.id,label;
  if(command.kind==='canvas-move'){
    const target=command.before!==undefined?clips.find(clip=>clip.id===command.before):
      ['earlier','later'].includes(command.direction)?clips[index+(command.direction==='earlier'?-1:1)]:null;
    if(!target||target===current)throw new Error('Choose another position for this shot.');
    const targetIndex=clips.indexOf(target);
    ordered.splice(index,1);
    const destination=command.before!==undefined?ordered.indexOf(target):targetIndex;
    ordered.splice(destination,0,{...current,scene:target.scene,item:{...current.item,canvasLinks:{...linked,scene:target.scene}}});
    label='Move shot. Attached dialogue follows it.';
  }else if(command.kind==='canvas-connect'){
    if(!canvas.scenes.some(scene=>scene.id===command.scene))throw new Error('Choose another scene on the canvas.');
    if(command.scene===current.scene)return change(project,'Keep shot in the current scene');
    ordered.splice(index,1);
    ordered.splice(sceneEnd(ordered,canvas.scenes,command.scene),0,
      {...current,scene:command.scene,item:{...current.item,canvasLinks:{...linked,scene:command.scene}}});
    label='Connect shot to the selected scene';
  }else if(command.kind==='canvas-duplicate'){
    if(clips.length>=maximum)throw new Error('This canvas has reached its shot limit.');
    selected=id();
    ordered.splice(index+1,0,{...current,id:selected,item:{...current.item,id:selected,
      name:current.item.name.slice(0,94)+' copy',canvasLinks:linked}});
    label='Duplicate picture and asset connections';
  }else if(command.kind==='canvas-remove'){
    if(ownedTitles.length)throw new Error('Remove or move this shot’s title in the title editor before removing the picture.');
    if(ownedDialogue.length)throw new Error('Move or remove this shot’s dialogue before removing its picture.');
    ordered.splice(index,1);
    selected=ordered[Math.min(index,ordered.length-1)]?.id;
    label='Remove '+current.item.name;
  }else if(command.kind==='canvas-length'){
    if(!Number.isFinite(command.seconds)||command.seconds<1||command.seconds>60)
      throw new Error('Choose a shot length from 1 to 60 seconds.');
    const length=Math.round(command.seconds*fps);
    if(ownedTitles.some(title=>(title.start+title.duration)*fps>current.start+length+1e-7))
      throw new Error('Keep enough time for the titles attached to this shot.');
    if(ownedDialogue.some(line=>lineEnd(line)>current.start+length))
      throw new Error('Keep enough time for the dialogue attached to this shot.');
    ordered[index]={...current,length,sourceLength:Math.max(current.sourceLength,current.inFrame+length)};
    label='Change shot length';
  }else throw new Error('Choose an available storyboard action.');
  return {...replaceCut(project,canvas,ordered,selected),label};
}
