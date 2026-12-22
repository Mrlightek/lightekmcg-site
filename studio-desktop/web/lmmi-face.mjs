import {curveAt} from './stage3d-assets.mjs';
// Mouth aperture, rounding, spread and lip contact. Boundaries are PCM samples.
const shapes={
  pau:[0,0,0,0],m:[0,0,0,1],f:[.09,0,.16,.5],
  aa:[.96,.08,.08,0],ae:[.82,0,.61,0],ah:[.64,0,.14,0],ay:[.76,0,.42,0],
  iy:[.23,0,.95,0],ih:[.34,0,.55,0],eh:[.55,0,.57,0],
  ow:[.62,.88,0,0],uw:[.27,1,0,0],w:[.14,.95,0,0],
  ch:[.19,.6,0,0],s:[.12,0,.49,0],l:[.38,0,.24,0],n:[.18,0,.19,0],
  t:[.16,0,.16,0],k:[.34,0,.09,0]
};
for(const [set,target] of [['p b','m'],['v','f'],['zh sh jh','ch'],['oy ao aw','ow'],
  ['uh er r','uw'],['z','s'],['d th dh','t'],['ng','n'],['ey','eh'],['g','k']]){
  for(const key of set.split(' '))shapes[key]=shapes[target];
}
const clamp=x=>Math.max(0,Math.min(1,x));
export function mouthAt(cue,take,time){
  const tick=(time-cue.start+cue.anticipationMs/1000)*take.rate;
  const marks=take.phones;
  if(tick<0||tick>marks[marks.length-1][1])return null;
  const index=marks.findIndex(([,end])=>end>=tick);
  const [phone,end]=marks[index],start=marks[index-1]?.[1]??0;
  const left=tick-start<end-tick,near=index+(left?-1:1);
  const adjacent=marks[near]?.[0]??'pau';
  const width=Math.min(.044*take.rate,(end-start)*.48,
    ((marks[near]?.[1]??Infinity)-(marks[near-1]?.[1]??0))*.48);
  const t=clamp(1-Math.min(end-tick,tick-start)/width);
  const u=.5*t*t*(3-2*t);
  const priority=s=>1+3*s[3]+s[1];
  const a=shapes[phone]??shapes.ah,b=shapes[adjacent]??shapes.ah;
  const blend=u*priority(b)/((1-u)*priority(a)+u*priority(b));
  if(cue.articulation>=1&&a[3]===1)return {jaw:0,round:0,spread:0,seal:1};
  const [jaw,round,spread,seal]=a.map((v,i)=>clamp((v+(b[i]-v)*blend)*cue.articulation));
  return {jaw:jaw*(1-seal),round,spread,seal};
}

export function dialoguePose(o,cues,takes,time){
  for(const cue of cues){
    const take=takes?.[cue.id];
    if(o.id!==cue.actorId||!take?.phones)continue;
    const mouth=mouthAt(cue,take,time);
    if(!mouth)continue;
    const expressions={...o.filmExpressions,'Jaw open':[{time:0,value:mouth.jaw}]};
    for(const [key,value] of [['Lip round',mouth.round],['Lip spread',mouth.spread],['Lip seal',mouth.seal]]){
      if(o.rig?.parts.some(p=>p.morphs?.some(m=>m.name===key)))expressions[key]=[{time:0,value}];
    }
    if(cue.emotion==='warm'){
      const t=time-cue.start;
      const recognition=Math.exp(-(((t-.87)/.42)**2));
      const welcome=clamp((t-2.2)/1.5)*clamp((4.74-t)/.28);
      for(const key of ['Brow L','Brow R','Cheek lift','Smile lift']){
        const base=expressions[key]?.length?curveAt(expressions[key],time):0;
        const lift=key.startsWith('Brow')?.27*recognition:key==='Cheek lift'?.42*welcome:.24*welcome;
        expressions[key]=[{time:0,value:clamp(base+lift)}];
      }
    }
    return {...o,filmExpressions:expressions,mouth};
  }
  return o;
}
