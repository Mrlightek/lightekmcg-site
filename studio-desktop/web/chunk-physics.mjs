import {renderFPS} from './chunk-fx.mjs';

const presets=new Set(['none','rigid_drop','bounce','collide','cloth_sway','pendulum_swing']);
const number=/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
const params=/\s*([a-z]+)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/iy;
const limits={mass:[.1,100],restitution:[0,1],preroll:[0,120]};
const vectors={gravity:30,wind:20};

export function compilePhysics(prompt,cast,total,lead){
  const events=[],seen=new Set();
  const actorIndex=name=>cast.findIndex(actor=>[actor.name,actor.id,actor.actor]
    .some(alias=>alias?.toLowerCase()===name.toLowerCase()));
  const target=actorIndex(lead??'');
  for(const [tag,raw] of prompt.matchAll(/\[PHYS:\s*([^\]\r\n]*)\]/gi)){
    const error=reason=>new Error(tag+' — '+reason);
    const head=/^([a-z_]+)(?:\s*@\s*(\d+(?:\.\d+)?|\.\d+)s?)?/i.exec(raw);
    const name=head?.[1].toLowerCase();
    if(!presets.has(name))throw error('Unknown physics preset.');
    const at=Math.round(Number(head[2]??0)*renderFPS);
    if(at>=total)throw error('The physics cue is outside this storyboard block.');
    const event={name,at,actor:name==='none'?-1:Math.max(0,target),partner:-1,
      mass:1,restitution:name==='bounce'?.72:name==='collide'?.35:.06,
      gravity:[0,0,-9.81],wind:[0,0,0],preroll:0};
    const options=raw.slice(head[0].length).trim();
    const supplied=new Set();
    params.lastIndex=0;
    while(params.lastIndex<options.length){
      const match=params.exec(options);
      if(!match)throw error('Use name=value options after the preset and optional time.');
      const key=match[1].toLowerCase(),value=match[2]??match[3]??match[4];
      if(supplied.has(key))throw error('Duplicate option '+key+'.');
      supplied.add(key);
      if(key==='actor'||key==='with'){
        const index=actorIndex(value);
        if(index===-1)throw error('Character '+value+' is missing from this shot.');
        event[key==='actor'?'actor':'partner']=index;
      }else if(Object.prototype.hasOwnProperty.call(limits,key)){
        const [min,max]=limits[key];
        if(!number.test(value)||Number(value)<min||Number(value)>max||
          key==='preroll'&&!Number.isInteger(Number(value)))throw error(key+' must be in '+min+'–'+max+'.');
        event[key]=Number(value);
      }else if(Object.prototype.hasOwnProperty.call(vectors,key)){
        const values=value.split(',');
        if(values.length!==3||values.some(v=>!number.test(v)||Math.abs(Number(v))>vectors[key])){
          throw error(key+' needs an x,y,z vector within ±'+vectors[key]+'.');
        }
        event[key]=values.map(Number);
      }else throw error('Unknown physics option '+key+'.');
    }
    if(name==='none'&&[...supplied].some(key=>key!=='actor'))throw error('Use only actor with none.');
    if(name!=='collide'&&supplied.has('with'))throw error('Use with only on collide.');
    if(event.actor>=cast.length)throw error('Add a character to the shot first.');
    if(event.partner>=0&&event.actor===event.partner)throw error('Choose two different collision proxies.');
    const stamp=JSON.stringify(event);
    if(!seen.has(stamp)){
      seen.add(stamp);
      events.push(event);
    }
    if(events.length>48)throw error('Use at most 48 physics cues per block.');
  }
  if(!events.some(event=>event.name!=='none'))return undefined;
  return events.sort((a,b)=>a.at-b.at);
}
