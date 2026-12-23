import {episodePlan} from './output-inputs.mjs';
// Use the same actors, takes, shots and cuts that the Studio editors consume.
import {blankProject,fps,readProject} from './project.mjs';
import {assignedActor,blockScreenplayScene} from './screenplay.mjs';
import {createAuthoredRig} from './chibi-author.mjs';
import {createCharacter} from './characters.mjs';
import {generateSet} from './procedural-set.mjs';
import {amplitudeCues,decode,toData} from './sound.mjs';
import {titleSequence} from './creative-sequences.mjs';
import {documentBytes,readSequence,sceneFrames,sequenceFrames} from './sequence.mjs';

const seed=s=>Array.from(s).reduce((n,c)=>(n*31+c.codePointAt(0))%100000,7);
const clone=v=>JSON.parse(JSON.stringify(v));
const movement=/\b(walks?|enters?|crosses|exits?|runs?|waves?|nods?|dances?|startled)\b/i;

async function castRole(source,name,index){
  const existing=assignedActor(source,name);
  if(existing)return clone(existing);
  const n=seed(name),style={
    skin:['#814735','#995940','#603727','#ba7957','#713c2c'][n%5],
    hairStyle:['curls','short','waves'][index%3],
    coat:['#19746f','#aa4539','#32558c','#8c5084','#c58226','#435f39'][index%6],
    outfit:index%2?'shirt':'jacket'
  };
  const {art,rig}=await createAuthoredRig(style);
  let id='role-'+index;
  while(source.actors.some(a=>a.id===id))id+='x';
  return {...createCharacter(id,name,art),chibiRig:rig,layerMode:'depth',voice:index%2?'deep':'warm'};
}

function stageCast(scene,cast,origin,duration){
  const actors=[];
  for(const name of cast.keys()){
    if(!scene.cast.includes(name))continue;
    const actor=clone(cast.get(name));
    if(actors.some(a=>a.id===actor.id))continue;
    actors.push(actor);
  }
  const visible=actors.filter(a=>!a.voiceOnly);
  for(const [i,a] of visible.entries()){
    a.x=.5+(i-(visible.length-1)/2)*Math.min(.32,.82/Math.max(1,visible.length-1));
    a.depth=Math.min(1.6,1.03+Math.max(0,visible.length-3)*.13);
    delete a.poses;
    if(!origin)continue;
    const name=scene.cast.find(key=>cast.get(key).id===a.id);
    const actions=scene.actions.filter(x=>x.toUpperCase().startsWith(name+' '));
    let time=.1;
    for(const action of actions){
      const verb=action.match(movement)?.[0]?.toLowerCase();
      if(!verb||time>=duration-.1)continue;
      const motion=/^(enter|cross|exit|walk)/.test(verb)?'walk':verb.replace(/s$/,'');
      const span=Math.min(duration-time-.05,a.chibiRig?.animations[motion]?.duration??1.4);
      if(a.chibiRig?.animations[motion]&&a.chibiRig.clips.length<128)
        a.chibiRig.clips.push({name:motion,start:time,duration:span});
      if(['walk','run'].includes(motion)){
        const from=a.poses?.at(-1)?.x??a.x;
        let to=from>=.5 ? .3 : .7;
        if(/exit/.test(verb))to=from>.5?1:0;
        else if(/left/i.test(action))to=.24;
        else if(/right/i.test(action))to=.76;
        else if(/enter/.test(verb))to=a.x;
        const pose=x=>({x,depth:a.depth,headAngle:a.rig.headAngle});
        (a.poses??=[]).push({...pose(/enter/.test(verb)?(from>.5?1:0):from),time},{...pose(to),time:time+span});
      }
      time+=span+.15;
    }
  }
  return actors;
}

async function voiceLine(cue,actor,api,index){
  const voice=actor.voice??'warm';
  const response=await api('voice',JSON.stringify({text:cue.text,voice}));
  const audio=await toData(await response.blob()),buffer=await decode(audio);
  const cues=amplitudeCues(buffer);
  if(!cues.some(c=>c.value!=='X'))throw Error('Silent dialogue on line '+cue.line);
  const take={id:'take-'+index,label:'Local · '+voice,duration:buffer.duration,audio,cues};
  return {id:'line-'+index,actor:actor.id,text:cue.text,active:take.id,takes:[take],
    delivery:/\?$/.test(cue.text)?'doubtful':/!$/.test(cue.text)?'resolved':'neutral',
    reaction:/\?$/.test(cue.text)?'concerned':'neutral'};
}

function coverage(scene,base,lines){
  if(scene.shots.length){
    const ordered=scene.cast.map(name=>base.actors.find(a=>a.id===base.planning.casting[name]));
    const draft=blockScreenplayScene({...base,actors:ordered},{...scene,dialogue:[]},base.show,fps);
    return {shots:draft.shots,duration:draft.duration};
  }
  const shots=[{id:'wide',start:0,name:'Establishing',target:'both',focal:32,move:'push',moveAmount:6}];
  for(const line of lines){
    if(shots.length>=48)break;
    const actor=base.actors.find(a=>a.id===line.actor);
    if(actor.voiceOnly)continue;
    const start=line.start-2/fps;
    line.canvasShot='angle-'+shots.length;
    shots.push({id:'angle-'+shots.length,name:actor.name.slice(0,70)+' · coverage',target:actor.id,
      start,focal:line.delivery==='doubtful'?67:56,frameY:-9,
      canvasLinks:{scene:'scene',cast:[actor.id],beat:line.text.slice(0,420)},move:shots.length%2?'push':'locked',moveAmount:5});
  }
  if(shots.length===1)shots.push({id:'detail',name:'Closer view',target:base.actors.find(a=>!a.voiceOnly)?.id??'both',
    start:Math.floor(base.duration*fps/2)/fps,focal:48,move:'pull'});
  return {shots,duration:base.duration};
}

export async function buildEpisode({plan,run,source,api,progress}){
  const sets=episodePlan(plan,scene=>{
    const place=scene.heading.replace(/\s+-\s+.*$/,'').toUpperCase();
    const procedural={recipe:scene.recipe,seed:seed(place)};
    return {procedural,set:generateSet(scene.recipe,procedural.seed)};
  });
  let serial=0,bytes=0;
  const id=()=>'episode-'+(++serial);
  const cut={format:'lightek.sequence',version:1,title:plan.title,episode:true,productionRun:run,clips:[]};
  function append(scene){
    readProject(scene);
    bytes+=new Blob([JSON.stringify(scene)]).size;
    if(bytes>documentBytes)throw Error('Episode exceeds the 96 MB portable project limit.');
    cut.clips.push({id:id(),name:scene.title,scene,inFrame:0,outFrame:sceneFrames(scene)});
    if(cut.clips.length>360||sequenceFrames(cut.clips)>3600*fps)throw Error('Episode exceeds the Studio sequence limits.');
  }
  function card(role,name,detail){
    const scene=titleSequence({role,name:name.slice(0,64),detail:detail.slice(0,80),seconds:2},id);
    Object.assign(scene.titles[0].style,{y:60,size:72,tracking:2});
    append(scene);
  }
  card('opening',plan.title,source.show===plan.title?'':source.show);
  const cast=new Map();
  for(const [i,scene] of plan.scenes.entries()){
    progress('Preparing scene '+(i+1)+' of '+plan.scenes.length+' · '+scene.heading);
    for(const name of scene.cast)if(!cast.has(name))cast.set(name,await castRole(source,name,cast.size));
    const casting=Object.fromEntries(scene.cast.map(name=>[name,cast.get(name).id]));
    const {procedural,set}=sets[i];
    let lines=[],frames=18,part=0;
    function finish(){
      const duration=Math.max(lines.length?2:4,(frames+9)/fps);
      const title=scene.heading.slice(0,88)+(part?' · '+(part+1):'');
      const base={...blankProject({title,show:plan.title}),scene:title,emptyStage:false,procedural,...clone(set),
        duration,actors:stageCast(scene,cast,part===0,duration),lines,
        planning:{casting,script:scene.heading+'\n\n'+lines.map(l=>'@'+scene.cast.find(k=>casting[k]===l.actor)+'\n'+l.text).join('\n\n'),
          notes:scene.actions.join('\n').slice(0,64000)}};
      const directed=coverage(scene,base,lines);
      base.creativeCanvas={version:1,scenes:[{id:'scene',name:title}]};
      for(const shot of directed.shots)shot.canvasLinks??={scene:'scene'};
      append({...base,...directed});
      lines=[];frames=18;part++;
    }
    for(const [j,cue] of scene.dialogue.entries()){
      progress('Scene '+(i+1)+' · Voicing '+cue.speaker+' · '+(j+1)+' of '+scene.dialogue.length);
      const line=await voiceLine(cue,cast.get(cue.speaker),api,j);
      const length=Math.ceil(line.takes[0].duration*fps)+8;
      if(18+length+9>60*fps)throw Error('Split the long speech at screenplay line '+cue.line+'.');
      if(frames+length+9>60*fps||lines.length===47){
        if(scene.shots.length)throw Error('Split the scene with explicit camera cues at '+scene.heading+'.');
        finish();
      }
      line.start=frames/fps;frames+=length;lines.push(line);
    }
    finish();
  }
  card('closing',plan.title,'Cast · '+[...cast.keys()].join(' · '));
  readSequence(cut);
  if(new Blob([JSON.stringify(cut)]).size>documentBytes)throw Error('Episode exceeds the portable project limit.');
  return cut;
}
