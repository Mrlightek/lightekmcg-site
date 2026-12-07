import {timelineFps} from './timeline-edit.mjs';
import {activeTake,clamp,expressions,fps} from './project.mjs';

export const cueDuration = line => line.edit?line.edit.length/timelineFps:activeTake(line)?.duration ?? line.plannedDuration ??
  Math.max(1,line.text.trim().split(/\s+/).length*.42);

export function validPerformance(direction,lines,actors) {
  return direction&&Number.isInteger(direction.line)&&lines[direction.line-1]&&
    actors.has(direction.listener)&&lines[direction.line-1].actor!==direction.listener&&
    Object.prototype.hasOwnProperty.call(expressions,direction.delivery)&&
    ['natural','notice'].includes(direction.look)&&
    Number.isFinite(direction.hold)&&direction.hold>=0&&direction.hold<=4;
}

export function applyPerformance(scene,direction,original) {
  const byId=new Map(scene.lines.map(line=>[line.id,line]));
  const lines=original.map(({id})=>byId.get(id));
  const index=direction.line-1;
  const cue=lines[index];
  const linger=Math.round(direction.hold*fps)/fps;
  const nextStarts=original.map(({start})=>start);
  if(index+1<lines.length){
    const release=Math.ceil((cue.start+cueDuration(cue)+linger)*fps-1e-8)/fps;
    const shift=linger?Math.max(0,release-nextStarts[index+1]):0;
    for(let i=index+1;i<lines.length;i++)nextStarts[i]+=shift;
  }
  const extent=linger?Math.max(scene.duration,cue.start+cueDuration(cue)+linger,
    ...nextStarts.slice(index+1).map(start=>start+1/fps)):scene.duration;
  if(extent>60+1e-8)throw new Error('That hold extends the scene beyond 60 seconds.');
  scene.duration=Math.min(60,Math.ceil(extent*fps-1e-8)/fps);
  lines.forEach((line,i)=>{line.start=nextStarts[i];});
  cue.delivery=direction.delivery;
  cue.level=direction.delivery==='quiet'?.64:original[index].level ?? 1;
  cue.direction={listener:direction.listener,look:direction.look,hold:linger};
  return cue.id;
}

const smooth=value=>{
  const t=clamp(value,0,1);
  return t*t*(3-2*t);
};

export function directedLook(project,actor,time) {
  let strength=0, speaker=null;
  for(const line of project.lines){
    if(line.direction?.listener!==actor.id||line.direction.look!=='notice')continue;
    const end=line.start+cueDuration(line)+line.direction.hold;
    const weight=smooth((time-line.start)/.22)*(1-smooth((time-end)/.26));
    if(weight>strength){
      strength=weight;
      speaker=project.actors.find(other=>other.id===line.actor);
    }
  }
  return {strength,speaker};
}
