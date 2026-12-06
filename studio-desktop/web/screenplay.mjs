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
      scene={heading:line.slice(forced?1:0).trim(),offset:lineStart,line:index+1,shots:[],dialogue:[]};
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
  }
  for(const scene of scenes)scene.dialogue=scene.dialogue.filter(line=>line.text);
  return {title,scenes};
}

const cueFrames={
  WIDE:['Wide Two-Shot',35,'both'], A:['Actor A Close-Up',65,0], B:['Actor B Close-Up',65,1],
  ESTABLISH:['Establishing Wide',24,'both'], FULL_A:['Actor A Full Shot',35,0], FULL_B:['Actor B Full Shot',35,1],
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
    const target=subject==='both'?subject:project.actors[subject]?.id;
    if(!target)throw new Error('Camera cue '+cue.view+' needs two cast positions.');
    cuts.set(frame,{id:'script-shot-'+frame,name,start,focal,target,...(move?{move}:{})});
    end=Math.max(end,start+1);
  }
  const shots=[...cuts.values()].sort((a,b)=>a.start-b.start);
  if(shots.length>48)throw new Error('A blocked scene supports up to 48 cuts.');
  const duration=Math.max(project.duration,Math.ceil(end*fps)/fps);
  if(duration>60)throw new Error('This scene exceeds 60 seconds. Split it into shorter screenplay scenes.');
  return {...project,title:scene.heading.slice(0,100),show:(title||project.show).slice(0,100),
    scene:scene.heading.slice(0,100),duration,shots,lines};
}
