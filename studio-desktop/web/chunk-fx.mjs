export const renderFPS=24;
const effects={
  shake_light:.4,shake_heavy:.55,bloom_dramatic:null,particles_sparks:.7,particles_dust:1.4,
  dof_focus:null,flash_hit:.13,speed_lines:.48,grade_warm:null,grade_cool:null
};
const overlays=new Set(['flash_hit','speed_lines','grade_warm','grade_cool']);
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const toFrame=seconds=>Math.round(seconds*renderFPS);

export function compileEffects(text,total){
  const tags=[],seen=new Set();
  const pattern=/\[FX:\s*([a-z_]+)(?:\s*@\s*(\d+(?:\.\d+)?|\.\d+)s?)?(?:\s*\+\s*(\d+(?:\.\d+)?|\.\d+)s?)?\s*\]/gi;
  for(const match of text.matchAll(pattern)){
    const name=match[1].toLowerCase();
    if(!own(effects,name))continue;
    const at=toFrame(Number(match[2]??0));
    if(at>=total)continue;
    const frames=Math.min(total-at,Math.max(1,match[3]!==undefined?toFrame(Number(match[3])):
      effects[name]===null?total-at:toFrame(effects[name])));
    const key=name+':'+at+':'+frames;
    if(!seen.has(key)){
      seen.add(key);tags.push({name,at,frames,layer:overlays.has(name)?'overlay':'blender'});
    }
    if(tags.length===48)break;
  }
  return tags.sort((a,b)=>a.at-b.at);
}

export function clipOverlays(effects,start,end){
  return effects.filter(fx=>fx.layer==='overlay'&&fx.at<end&&fx.at+fx.frames>start)
    .map(({name,at,frames})=>({name,at:at-start,frames}));
}

export function validChunkOverlays(list){
  return Array.isArray(list)&&list.length<=48&&list.every(fx=>fx&&overlays.has(fx.name)
    &&Number.isInteger(fx.at)&&fx.at>=-1440&&fx.at<=1440
    &&Number.isInteger(fx.frames)&&fx.frames>=1&&fx.frames<=1440);
}

const limits={x:[0,1],depth:[.5,3],lift:[-1,2],scale:[.2,3],squash:[.45,1.8],rotate:[-90,90],
  zoom:[.4,2.5],pan:[-2,2],tilt:[-45,45]};
function sceneBeats(text,total){
  const pattern=/\[BEAT:\s*([^@\]\n]+?)\s*@\s*(\d+(?:\.\d+)?|\.\d+)s?([^\]\n]*)\]/gi;
  const beats=[];
  for(const match of text.matchAll(pattern)){
    const frame=toFrame(Number(match[2]));
    if(frame>=total)continue;
    const properties={};
    for(const option of match[3].matchAll(/([a-z]+)\s*=\s*(-?(?:\d+(?:\.\d+)?|\.\d+))/gi)){
      const key=option[1].toLowerCase();
      if(own(limits,key))properties[key]=clamp(Number(option[2]),...limits[key]);
    }
    beats.push({target:match[1].trim().toLowerCase(),frame,properties,
      interpolation:/\blinear\b/i.test(match[3])?'LINEAR':'BEZIER'});
    if(beats.length===72)break;
  }
  return beats;
}

export function compileMotion(project,cast,text,from,to){
  const total=to-from,beats=sceneBeats(text,total),motion=[];
  for(const entry of cast){
    const actor=project.actors.find(actor=>actor.id===entry.actor);
    const aliases=new Set([entry.id,entry.actor,entry.name].filter(Boolean).map(value=>value.toLowerCase()));
    const keys=(actor?.poses??[]).map(pose=>({frame:toFrame(pose.time)-from,
      properties:{x:pose.x,depth:pose.depth,rotate:pose.headAngle},interpolation:'BEZIER'}));
    keys.push(...beats.filter(beat=>aliases.has(beat.target)));
    // Project poses immediately outside this block can still bracket its opening and closing.
    const first=keys.filter(key=>key.frame<0).sort((a,b)=>b.frame-a.frame)[0];
    const last=keys.filter(key=>key.frame>=total).sort((a,b)=>a.frame-b.frame)[0];
    motion.push({actor:entry.actor,id:entry.id,keys:[
      ...(first?[first]:[]),...keys.filter(key=>key.frame>=0&&key.frame<total),...(last?[last]:[])
    ].sort((a,b)=>a.frame-b.frame)});
  }
  return {total,cast:motion,camera:beats.filter(beat=>beat.target==='camera')};
}

// Shared by the Stage overlay canvas and delivery compositor. Frames are media
// source frames, so timeline movement or trimming cannot shift the FX phase.
export function drawChunkOverlays(context,width,height,list,frame){
  for(const fx of list??[]){
    const age=frame-fx.at;
    if(age<0||age>=fx.frames)continue;
    const u=age/fx.frames;
    context.save();
    if(fx.name==='speed_lines'){
      context.strokeStyle='#e6f4ff';
      context.lineWidth=Math.max(1,width*.0025);
      context.globalAlpha=.68*Math.sin(Math.PI*(u*.85+.06));
      for(let i=0;i<16;i++){
        const angle=i*Math.PI/8+.12;
        const radius=.52+((i*37+Math.floor(age)*13)%21)/80;
        const x=Math.cos(angle)*width/2,y=Math.sin(angle)*height/2;
        context.beginPath();
        context.moveTo(width/2+x*radius,height/2+y*radius);
        context.lineTo(width/2+x*(radius+.3),height/2+y*(radius+.3));
        context.stroke();
      }
    }else{
      context.fillStyle=fx.name==='flash_hit'?'#fff4d1':fx.name==='grade_warm'?'#f8843e':'#3d86d5';
      context.globalAlpha=fx.name==='flash_hit'?.83*(1-u)**2:.16*Math.min(1,(age+1)/3,(fx.frames-age)/3);
      context.fillRect(0,0,width,height);
    }
    context.restore();
  }
}
