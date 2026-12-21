import {cueDuration,directedLook} from './performance.mjs';
import {activeTake,clamp,expressions} from './project.mjs';

const smooth=value=>{
  const t=clamp(value,0,1);
  return t*t*(3-2*t);
};

export function dialogueReaction(project,actor,time) {
  let strength=0, selected=expressions.neutral;
  for(const line of project.lines) {
    const take=activeTake(line);
    if(!take&&!line.direction)continue;
    const own=line.actor===actor.id;
    const name=own?line.delivery:line.reaction;
    if(!own&&line.direction&&line.direction.listener!==actor.id)continue;
    if(!name||name==='neutral'||!Object.prototype.hasOwnProperty.call(expressions,name))continue;
    const start=line.start+(own?-.14:.18), end=line.start+cueDuration(line);
    const weight=smooth((time-start)/.25)*(1-smooth((time-end)/.52));
    if(weight>strength) {strength=weight;selected=expressions[name];}
  }
  const {brow,inner,smile,lookDown,tilt}=selected;
  const directed=directedLook(project,actor,time).strength;
  return {brow:brow*strength,inner:inner*strength,smile:smile*strength,
    lookDown:Math.max(lookDown*strength,directed),tilt:tilt*strength+directed*2.2};
}

// Keep the rendered corners inside a portrait's inner cheek line. Keep a
// proportional safety margin for user-supplied art without marked cheekbones.
const cheekbones={
  'assets/nia.webp': [126,261],
  'assets/carter.webp': [121,255]
};

export function mouthRadius(art,cx,spread,width) {
  const [left,right]=cheekbones[art]??[cx-spread*1.52,cx+spread*1.52];
  const margin=spread*.58;
  const maximum=Math.max(spread*.82,Math.min(cx-left,right-cx)-margin);
  return Math.min(spread*width,maximum);
}

export function applyMouthReaction(pose,reaction) {
  if(!reaction.smile)return pose;
  const [opening,width,teeth,rounding,bite,tongue,cornerLift]=pose;
  const tension=reaction.smile*(1-.78*rounding);
  return [opening,clamp(width+.10*tension,.52,1.17),teeth,rounding,bite,tongue,
    clamp(cornerLift+.19*tension,-.23,.23)];
}
