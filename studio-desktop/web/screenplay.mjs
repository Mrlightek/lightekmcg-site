import {blankStage3D,defaultCamera3D,newObject3D,validateStage3D} from './stage3d-project.mjs';
import {gripNames} from './stage3d-cinema.mjs';
import {powerNames,workshopLayout,worldNames} from './stage3d-motion.mjs';

export const screenplayLimit=256_000;
export const notesLimit=64_000;
export const emptyPlanning=()=>({script:'',notes:'',casting:{}});

const slug=/^(?:INT\.?[ /]+EXT\.?|EXT\.?[ /]+INT\.?|INT\.|EXT\.|I\/E\.)(?:\s|$)/i;
const shotNote=/^\[\[SHOT\s+(\d+(?:\.\d+)?)\s+([A-Z_]+)\s*\]\]$/i;

export const speakerKey=name=>name.trim().replace(/^@/,'').replace(/\^$/,'')
  .replace(/\s*\([^)]*\)\s*$/,'').trim().replace(/\s+/g,' ').toUpperCase();

export function parseScreenplay(source) {
  // Preserve source positions for Open Script at Selected Scene.
  const clean=source.replace(/\/\*[\s\S]*?(?:\*\/|$)/g,comment=>comment.replace(/[^\r\n]/g,' '));
  const rows=clean.split('\n'), scenes=[];
  let offset=0, scene=null, speech=null, title='';
  for(let index=0;index<rows.length;index++){
    const raw=rows[index], line=raw.trim(), lineStart=offset;
    offset+=raw.length+1;
    if(!line){speech=null;continue;}
    const forced=/^\.[^.\s]/.test(line);
    if(slug.test(line)||forced) {
      scene={heading:line.slice(forced?1:0).trim(),offset:lineStart,line:index+1,shots:[],dialogue:[],directions:[],actions:[],actionLines:[]};
      scenes.push(scene);speech=null;continue;
    }
    if(!scene){
      const match=/^Title:\s*(.+)$/i.exec(line);
      if(match&&!title)title=match[1];
      continue;
    }
    const note=shotNote.exec(line);
    if(note){scene.shots.push({time:Number(note[1]),view:note[2].toUpperCase(),line:index+1});speech=null;continue;}
    if(/^\[\[\s*SHOT\b/i.test(line)){
      scene.shots.push({time:NaN,view:'',line:index+1});speech=null;continue;
    }
    const direction=/^\[\[(WORLD|BLOCK|POWER|GRIP|FOCUS|STORM)\s+(.+)\]\]$/i.exec(line);
    if(direction){scene.directions.push({kind:direction[1].toUpperCase(),value:direction[2].trim(),line:index+1});speech=null;continue;}
    if(/^\[\[.*\]\]$/.test(line))continue;
    const following=rows[index+1]?.trim();
    const key=speakerKey(line);
    const isCue=line.startsWith('@')||(
      !rows[index-1]?.trim()&&key===line.replace(/\s*\([^)]*\)\s*\^?$/,'').replace(/\^$/,'').trim()
      &&/\p{Lu}/u.test(key)&&key.length<=80&&!/^[!#=]|[.!?:]$| TO:$/.test(key)
    );
    if(isCue&&key.length>0&&key.length<=160&&following&&!following.startsWith('[[')&&!slug.test(following)){
      speech={speaker:key,line:index+1,text:''};
      scene.dialogue.push(speech);continue;
    }
    if(speech&&!/^\([^)]*\)$/.test(line))speech.text+=(speech.text?' ':'')+line;
    else if(!speech){scene.actions.push(line);scene.actionLines.push(index+1);}
  }
  for(const scene of scenes)scene.dialogue=scene.dialogue.filter(line=>line.text);
  return {title,scenes};
}

const cueFrames={
  WIDE:['Wide Two-Shot',35,'both'], A:['Actor A Close-Up',65,0], B:['Actor B Close-Up',65,1],
  ESTABLISH:['Establishing Wide',24,'both'], FULL_A:['Actor A Full Shot',35,0], FULL_B:['Actor B Full Shot',35,1],
  INSERT:['Detail insert',85,'both'], TOP:['High angle',35,'both'], REVERSE:['Reverse angle',50,'both'],
  MED_A:['Actor A Medium Shot',50,0], MED_B:['Actor B Medium Shot',50,1],
  PUSH_A:['Push In on Actor A',65,0,'push'], PUSH_B:['Push In on Actor B',65,1,'push']
};

export function assignedActor(project,speaker) {
  const casting=project.planning?.casting ?? {};
  if(Object.prototype.hasOwnProperty.call(casting,speaker)) {
    return project.actors.find(actor=>actor.id===casting[speaker]);
  }
  return project.actors.find(actor=>speakerKey(actor.name)===speaker);
}

export function blockScreenplayScene(project,scene,title,fps) {
  if(!scene)throw new Error('Select a screenplay scene first.');
  if(scene.dialogue.length>80||scene.shots.length>48)throw new Error('A blocked scene supports up to 80 lines and 48 cuts.');
  let end=0;
  const lines=scene.dialogue.map((cue,i)=>{
    const actor=assignedActor(project,cue.speaker);
    if(!actor)throw new Error('Assign '+cue.speaker+' to a cast member before blocking.');
    if(cue.text.length>450)throw new Error('Break up the dialogue on screenplay line '+cue.line+'. It exceeds 450 characters.');
    const start=end;
    const plannedDuration=Math.max(1,Math.ceil(cue.text.trim().split(/\s+/).length*.42*fps)/fps);
    end=Math.ceil((start+plannedDuration+.44)*fps)/fps;
    return {id:'script-line-'+(i+1),actor:actor.id,start,text:cue.text,plannedDuration,takes:[],active:null};
  });
  const cuts=new Map([[0,{id:'script-shot-0',name:'Master shot',start:0,focal:35,target:'both'}]]);
  for(const cue of scene.shots) {
    if(!Number.isFinite(cue.time))throw new Error('Use [[SHOT seconds VIEW]] on screenplay line '+cue.line+'.');
    const frame=Math.round(cue.time*fps), start=frame/fps;
    if(start>=60)throw new Error('Camera cue on screenplay line '+cue.line+' falls outside the 60-second scene limit.');
    const preset=Object.prototype.hasOwnProperty.call(cueFrames,cue.view)&&cueFrames[cue.view];
    if(!preset)throw new Error('Camera cue '+cue.view+' on screenplay line '+cue.line+' is unavailable in the standalone scene.');
    const [name,focal,subject,move]=preset;
    const target=subject==='both'?subject:project.actors.filter(actor=>!actor.voiceOnly)[subject]?.id;
    if(!target)throw new Error('Camera cue '+cue.view+' needs two cast positions.');
    const angle={TOP:{elevation:55},REVERSE:{azimuth:160},INSERT:{distance:3}}[cue.view];
    cuts.set(frame,{id:'script-shot-'+frame,name,start,focal,target,...(move?{move}:{}),
      ...(angle?{camera3d:{...defaultCamera3D,...angle}}:{})});
    end=Math.max(end,start+1);
  }
  const shots=[...cuts.values()].sort((a,b)=>a.start-b.start);
  if(shots.length>48)throw new Error('A blocked scene supports up to 48 cuts.');
  const compiled=scene.directions?.length?compileStageDirections(project,scene.directions,shots,fps):null;
  const duration=Math.max(project.duration,Math.ceil(end*fps)/fps,compiled?.end??0);
  if(duration>60)throw new Error('This scene exceeds 60 seconds. Split it into shorter screenplay scenes.');
  return {...project,title:scene.heading.slice(0,100),show:(title||project.show).slice(0,100),
    scene:scene.heading.slice(0,100),duration,shots,lines,storyboard:undefined,
    ...(project.captions?{captions:project.captions.filter(cue=>!cue.link)}:{}),
    ...(compiled?{stage3d:validateStage3D(compiled.stage,duration),use3D:true}:{}),
    ...(scene.actions?.length?{planning:{...(project.planning??emptyPlanning()),
      notes:[project.planning?.notes,scene.actions.join('\n')].filter(Boolean).join('\n\n').slice(0,notesLimit)}}:{})};
}

export function inferBlocking(project,scene,fps) {
  if(!scene?.actions.length)throw new Error('Select a scene with screenplay action.');
  const cast=[...project.actors,...(project.stage3d?.objects.filter(object=>object.performer)||[])].map(actor=>actor.name)
    .filter((name,index,all)=>all.indexOf(name)===index).sort((a,b)=>b.length-a.length);
  const existing=project.stage3d?.objects??[], marks=new Map(), cues=[];
  const mentions=(text,name)=>(' '+speakerKey(text).replace(/[^\p{L}\p{N} ]/gu,' ')+' ').includes(' '+speakerKey(name)+' ');
  const point=(value)=>parseFloat(value.toFixed(3));
  const cue=(time,actor,location,line)=>({kind:'BLOCK',value:(Math.round(time*fps)/fps)+' '+JSON.stringify(actor)+' '+location.map(point).join(' '),line});
  let clock=0;
  scene.actions.forEach((action,i)=>{
    const actor=cast.find(name=>mentions(action,name)), line=scene.actionLines?.[i]??scene.line;
    const verb=/\b(enters?|cross(?:es)?|walks?|moves?|steps?|approaches?|exits?|leaves?)\b/i.exec(action);
    if(!actor||!verb||clock>=57)return;
    const lower=action.toLowerCase(), previous=marks.get(actor)??[0,0,0];
    const toward=existing.find(object=>object.name!==actor&&mentions(action.slice(verb.index+verb[0].length),object.name));
    let x=previous[0],z=previous[2];
    if(toward){x=toward.x;z=toward.z+Math.max(.7,toward.depth*.5+.3);}
    if(/\bright\b/i.test(lower))x=2.4;
    if(/\bleft\b/i.test(lower))x=-2.4;
    if(/\bcenter\b/i.test(lower))x=0;
    if(/\bupstage\b/i.test(lower))z=-2;
    if(/\bdownstage\b/i.test(lower))z=2;
    if(/^cross/i.test(verb[0])&&x===previous[0])x=previous[0]>0?-2.4:2.4;
    if(/^enters?/i.test(verb[0])){
      const entry=/\bright\b/i.test(lower)?5:-5;
      cues.push(cue(clock,actor,[entry,0,z],line));
      x=/\bto\b/i.test(lower)?x:entry*.36;
      clock+=1.2;
    }else{
      if(!marks.has(actor))cues.push(cue(clock,actor,previous,line));
      if(/^(exits?|leaves?)/i.test(verb[0]))x=x>0?5:-5;
      clock+=1.25;
    }
    const next=[Math.max(-12,Math.min(12,x)),0,Math.max(-12,Math.min(12,z))];
    cues.push(cue(clock,actor,next,line));marks.set(actor,next);
    clock+=.45;
  });
  if(!cues.length)throw new Error('No named performer entrances, exits, or moves to stage marks were recognized.');
  return cues;
}

function compileStageDirections(project,directions,shots,fps) {
  const stage=JSON.parse(JSON.stringify(project.stage3d??blankStage3D()));
  let end=0,index=0;
  const token=()=> 'script-stage-'+(++index);
  const actor=name=>stage.objects.find(o=>speakerKey(o.name)===speakerKey(name));
  const time=value=>{
    const n=Number(value),t=Math.round(n*fps)/fps;
    if(!Number.isFinite(t)||t<0||t>=60)throw new Error('Cue time must be within the first 60 seconds.');
    end=Math.max(end,t+1/fps);return t;
  };
  const take=(value,min,max)=>{
    const n=Number(value);
    if(!Number.isFinite(n)||n<min||n>max)throw new Error('Cue value must be between '+min+' and '+max+'.');
    return n;
  };
  for(const cue of directions){
    try{
      const values=(cue.value.match(/"[^"]+"|[^\s"]+/g)??[]).map(v=>v.replace(/^"|"$/g,''));
      const [first,second,third,fourth,fifth]=values;
      if(cue.kind==='WORLD'){
        if(!Object.prototype.hasOwnProperty.call(worldNames,first))throw new Error('Use courtyard, rooftop, or arena.');
        stage.objects.push(...workshopLayout(first,(kind,name)=>newObject3D(kind,token(),name)));
        stage.shadows=true;
      }else if(cue.kind==='BLOCK'){
        const at=time(first);
        if(!second)throw new Error('Give the performer name and X, Y, Z coordinates.');
        const location=[take(third,-12,12),take(fourth,0,12),take(fifth,-12,12)];
        let object=actor(second);
        if(!object){
          object={...newObject3D('box',token(),second.slice(0,100)),performer:true,width:.46,height:1.7,depth:.38};
          [object.x,object.y,object.z]=location;
          stage.objects.push(object);
        }
        const keys=(object.blocking??[]).filter(key=>key.time!==at);
        object.blocking=[...keys,{time:at,location}].sort((a,b)=>a.time-b.time);
      }else if(cue.kind==='POWER'){
        const start=time(first),object=actor(second??'');
        if(!object||!Object.prototype.hasOwnProperty.call(powerNames,third))throw new Error('Use an existing performer and aura, impact, orbit, or none.');
        object.power={kind:third,start,duration:fourth===undefined?1.5:take(fourth,.1,15),color:'#7ddcff'};
      }else if(cue.kind==='STORM'){
        stage.storm={start:time(first),strength:take(second,0,100),interval:third===undefined?7:take(third,2,30)};
      }else{
        const at=time(first),shot=shots.filter(s=>s.start<=at).pop();
        const camera=shot.camera3d??={...defaultCamera3D};
        if(cue.kind==='GRIP'){
          if(!Object.prototype.hasOwnProperty.call(gripNames,second))throw new Error('Use orbit, rail, crane, or steadicam.');
          Object.assign(camera,{grip:second,travelX:take(third,-12,12),travelY:take(fourth,-12,12),travelZ:take(fifth,-12,12)});
        }else{
          Object.assign(camera,{aperture:take(second,1.4,32),focusNear:take(third,.2,55),focusFar:take(fourth,.2,55)});
        }
      }
    }catch(error){throw new Error('Screenplay line '+cue.line+' — '+error.message);}
  }
  return {stage,end};
}
