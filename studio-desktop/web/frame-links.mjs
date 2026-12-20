import {curveAt,interpolate} from './stage3d-assets.mjs';
import {blockingPosition,blockingRotation} from './stage3d-motion.mjs';

function read(o,{channel,key,slot},t){
  if(channel.startsWith('clip')){
    const tracks=o.rig.clips[o.clip].channels;
    const end=tracks.reduce((m,c)=>Math.max(m,c.times[c.times.length-1]),0);
    const time=Math.max(0,t-(o.clipStart??0))*(o.clipRate??1);
    const track=tracks.find(c=>c.node===slot&&c.path===channel.slice(4,-1).toLowerCase());
    return interpolate(track,end&&time>end?time%end:time)['XYZW'.indexOf(channel.slice(-1))];
  }
  switch(channel){
    case 'ik':return o.ik[slot].influence;
    case 'placement':return key==='rotation'?blockingRotation(o,t):blockingPosition(o,t)['xyz'.indexOf(key)];
    case 'blend':return curveAt(o.filmBlend.keys,t);
    case 'expression':return o.filmExpressions?.[key]?curveAt(o.filmExpressions[key],t):o.morphWeights?.[key]??0;
    case 'jointYaws':case 'jointRolls':
      return o[channel]?.[slot]??(channel==='jointRolls'&&o.pose?.joint===slot?o.pose.turn:0);
    default:throw Error('Unknown frame channel');
  }
}

// LOM stores links in dependency order. Each seek starts from authored data.
export function frameStage(stage,t,onSample){
  if(!stage.frameLinks?.length)return stage;
  const objects=new Map(stage.objects.map(o=>[o.id,o]));
  for(const {source,target,scale=1,offset=0,limits} of stage.frameLinks){
    const {channel,key,slot,bind}=target;
    const value=read(objects.get(source.bind),source,t)*scale+offset;
    const [lo,hi]=limits??(['blend','expression','ik'].includes(channel)?[0,1]:
      channel==='placement'&&key!=='rotation'?[key==='y'?-6:-12,12]:[-180,180]);
    if(!Number.isFinite(value)||value<lo||value>hi)throw Error(key+' out of range at '+t+'s');
    const o={...objects.get(bind)};
    if(channel==='placement'){
      [o.x,o.y,o.z]=blockingPosition(o,t);
      o.rotation=blockingRotation(o,t);
      delete o.blocking;
      o[key]=value;
    }else if(channel==='expression'){
      o.filmExpressions={...o.filmExpressions,[key]:[{time:0,value}]};
    }else if(channel==='ik'){
      o.ik=o.ik.slice();o.ik[slot]={...o.ik[slot],influence:value};
    }else if(channel==='blend'){
      o.filmBlend={...o.filmBlend,keys:[{time:0,value}]};
    }else if(channel==='jointRolls'||channel==='jointYaws'){
      o[channel]={...o[channel],[slot]:value};
    }else throw Error('Unknown frame target');
    onSample?.(source,target,value);
    objects.set(bind,o);
  }
  return {...stage,objects:stage.objects.map(o=>objects.get(o.id))};
}
