import {artworkRoles,cutoutPivot,validateCutoutJoint} from './artwork.mjs';

const point=(row,key,aspect)=>{
  const p=row.joints?.[key];
  return Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&p[2]>=.35?[p[0]*aspect,p[1]]:null;
};
const middle=(a,b)=>a&&b?[(a[0]+b[0])*.5,(a[1]+b[1])*.5]:null;
const turn=(a,b)=>a&&b?Math.atan2(b[1]-a[1],b[0]-a[0]):null;
const fold=n=>(n+Math.PI*3)%(Math.PI*2)-Math.PI;

export function captureCutout(payload){
  const {frames,aspect}=payload??{};
  if(!Number.isFinite(aspect)||aspect<.1||aspect>10||!Array.isArray(frames)||frames.length<3||frames.length>100||
    frames.some((row,i)=>!row||!Number.isFinite(row.time)||row.time<0||row.time>60||(i&&row.time<=frames[i-1].time)))
    throw new Error('Choose 3–100 ordered body pose samples from one clip.');
  const clock=frames.map(row=>row.time-frames[0].time),length=clock[clock.length-1], tracks={};
  const shoulders=frames.map(row=>middle(point(row,'leftShoulder',aspect),point(row,'rightShoulder',aspect)));
  const hips=frames.map(row=>middle(point(row,'leftHip',aspect),point(row,'rightHip',aspect)));
  const neutral=frames.map(()=>0);
  function filtered(values){
    const good=[];
    for(const [i,a] of values.entries())if(a!==null){
      const last=good[good.length-1]?.[1];
      good.push([i,last===undefined?a:last+fold(a-last)]);
    }
    if(good.length<Math.max(3,Math.ceil(frames.length*.65))||good[0][0]>2)return null;
    let right=0;
    const filled=clock.map((time,i)=>{
      while(right<good.length-1&&good[right][0]<i)right++;
      const [b,y]=good[right];
      if(!right||i>=b)return y;
      const [a,x]=good[right-1];
      return x+(y-x)*(time-clock[a])/(clock[b]-clock[a]);
    });
    const smooth=filled.map((value,i)=>i>0&&i<filled.length-1?.18*filled[i-1]+.64*value+.18*filled[i+1]:value);
    return smooth.map(value=>value-smooth[0]);
  }
  function track(role,values,parent=neutral,max=Math.PI){
    const angles=filtered(values);
    if(!angles)return parent;
    const local=angles.map((angle,i)=>Math.min(max,Math.max(-max,angle-parent[i])));
    if(local.some(angle=>Math.abs(angle)>.008))tracks[role]=clock.map((t,i)=>[t/length,[[0,0,0],[0,0,local[i]],[1,1,1]]]);
    return local.map((value,i)=>parent[i]+value);
  }
  const torso=track('torso',hips.map((hip,i)=>turn(hip,shoulders[i])),neutral,.6);
  track('head',frames.map((row,i)=>turn(shoulders[i],point(row,'nose',aspect))),torso,.65);
  for(const [side,role] of [['left','R'],['right','L']]){
    const signal=(start,end)=>frames.map(row=>turn(point(row,side+start,aspect),point(row,side+end,aspect)));
    const arm=track('upper_arm_'+role,signal('Shoulder','Elbow'),torso);
    track('forearm_'+role,signal('Elbow','Wrist'),arm);
    const hip=track('thigh_'+role,signal('Hip','Knee'));
    track('shin_'+role,signal('Knee','Ankle'),hip);
  }
  if(!Object.keys(tracks).length)throw new Error('No usable body motion was detected.');
  return {schema:'lightek.character-motion/2',name:'Local performance',seconds:length,bones:tracks,loop:false,root_motion:false};
}

// Resolve every actively animated role and the timeline interval before
// creating any replacement keys. A missing layer is an authoring prerequisite.
export function prepareCutoutMotion(layers,document,start,end){
  if(document?.schema!=='lightek.character-motion/2'||!Number.isFinite(document.seconds)||
    document.seconds<=0||document.seconds>60||!document.bones||typeof document.bones!=='object'||Array.isArray(document.bones))
    throw new Error('Choose a Lightek cutout motion.');
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start)
    throw new Error('Choose a valid scene time range.');
  if(start+document.seconds>Math.min(end,60)+1e-6)throw new Error('The performance extends past the end of the supported cutout timeline.');
  const required=[],missing=[],unsupported=[];
  const result={};
  for(const [role,values] of Object.entries(document.bones)){
    if(!Array.isArray(values)||values.length>180||values.some((row,i)=>!Array.isArray(row)||row.length!==2||
      !Number.isFinite(row[0])||row[0]<0||row[0]>1||(i&&row[0]<=values[i-1][0])||
      !Array.isArray(row[1]?.[1])||!Number.isFinite(row[1][1][2])))throw new Error('Invalid cutout rotation keys for '+role+'.');
    if(!values.length)continue;
    if(!Object.prototype.hasOwnProperty.call(artworkRoles,role)){unsupported.push(role);continue;}
    required.push(role);
    const layer=Object.prototype.hasOwnProperty.call(layers??{},role)?layers[role]:null;
    if(!layer||typeof layer.art!=='string'||!layer.art){missing.push(role);continue;}
    const joint=layer.joint??{pivot:cutoutPivot(role).slice(),rotation:0};
    if(!validateCutoutJoint(joint))throw new Error('Repair the joint on '+role+' before applying motion.');
    const keys=values.map(([t,transform])=>({time:Math.min(60,start+t*document.seconds),
      rotation:Math.min(180,Math.max(-180,-transform[1][2]*180/Math.PI))}));
    const combined=[...(joint.keys??[]).filter(key=>key.time<start||key.time>start+document.seconds),...keys].sort((a,b)=>a.time-b.time);
    if(combined.length>180)throw new Error('The cutout has more than 180 keys on '+role+'.');
    const next={...joint,keys:combined};
    if(!validateCutoutJoint(next))throw new Error('Invalid resulting cutout keyframes for '+role+'.');
    result[role]=next;
  }
  if(unsupported.length)throw new Error('This cutout motion has unsupported roles: '+unsupported.join(', ')+'. Author motion for the independently editable cutout layers.');
  if(missing.length)throw new Error('Create or import the required artwork layers before applying this motion: '+missing.join(', ')+'.');
  if(!required.length)throw new Error('The performance has no animated cutout layers.');
  return {requiredLayers:required,joints:result};
}

export function applyCutoutMotion(layers,document,start,end){
  const plan=prepareCutoutMotion(layers,document,start,end);
  const result={...layers};
  for(const [role,joint] of Object.entries(plan.joints))result[role]={...layers[role],joint};
  return result;
}
