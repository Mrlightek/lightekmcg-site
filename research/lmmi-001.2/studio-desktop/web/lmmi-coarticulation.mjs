// Context-specific learned boundary targets, no stored recordings.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
export const transitionSpan=45;
const KNOTS=9;
function validTarget(t){
  return t&&Array.isArray(t.spectrum_db)&&t.spectrum_db.length===64&&
    t.spectrum_db.every(v=>Number.isFinite(v)&&v>=-70.001&&v<=.001)&&
    Number.isFinite(t.voicing)&&t.voicing>=0&&t.voicing<=1&&
    Number.isFinite(t.energy_db)&&t.energy_db>=-55.01&&t.energy_db<=18.01;
}
export function mixTarget(a,b,t){
  return {spectrum_db:a.spectrum_db.map((v,i)=>lerp(v,b.spectrum_db[i],t)),
    voicing:lerp(a.voicing,b.voicing,t),energy_db:lerp(a.energy_db,b.energy_db,t)};
}
export function createTransitionPlan(plan,model,lang,{requireLearnedTransitions=false}={}){
  const pack=model.transitions;
  if(pack!==undefined&&(!pack||pack.kind!=='lmmi-pooled-coarticulation'||pack.version!==1||
    pack.corpus_sha256!==model.corpus_sha256||pack.evidence!==model.evidence||pack.span_ms!==transitionSpan||
    pack.knots!==KNOTS||!pack.languages||typeof pack.languages!=='object'))
    throw new Error('Invalid coarticulation model');
  const pairs=pack&&own(pack.languages,lang)?pack.languages[lang]:{};
  const boundaries=new Map();let learned=0,total=0;
  for(let i=0;i+1<plan.segments.length;i++){
    const l=plan.segments[i],r=plan.segments[i+1];
    if(l.phone==='REST'||r.phone==='REST'||l.startMs+l.ms!==r.startMs)continue;
    total++;
    const key=l.phone+'>'+r.phone;const t=own(pairs,key)?pairs[key]:null;
    if(t){
      if(!Array.isArray(t.knots)||t.knots.length!==KNOTS||!t.knots.every(validTarget)||
         !Number.isInteger(t.train_speakers)||t.train_speakers<3||!Number.isInteger(t.heldout_speakers)||t.heldout_speakers<1)
        throw new Error('Invalid learned transition: '+key);
      learned++;
    }else if(requireLearnedTransitions)throw new Error('Missing learned transition: '+key);
    if(pack)boundaries.set(i,{learned:!!t,curve:t?.knots??null,time:r.startMs,
      leftSpan:Math.min(transitionSpan,l.ms*.4),rightSpan:Math.min(transitionSpan,r.ms*.4),left:l,right:r});
  }
  return {boundaries,coverage:{learned,total,unlearned:total-learned,method:'pool_v1',evidence:pack?.evidence??'no_transition_model'}};
}
function geometry(time,index,transitionPlan){
  const previous=transitionPlan.boundaries.get(index-1),next=transitionPlan.boundaries.get(index);
  const b=previous&&time>=previous.time&&time<=previous.time+previous.rightSpan?previous:
    next&&time<=next.time&&time>=next.time-next.leftSpan?next:null;
  if(!b)return null;
  const signed=clamp((time-b.time)/(time<b.time?b.leftSpan:b.rightSpan),-1,1);
  // Blend toward the shared boundary model smoothly; both sides evaluate same curve at t=0.
  const weight=1-Math.pow(Math.abs(signed),2);
  const u=(signed+1)/2;
  return {b,weight,u};
}
export function transitionPitchAt(time,index,transitionPlan,basePitch){
  const g=geometry(time,index,transitionPlan);
  return g?lerp(basePitch,lerp(g.b.left.pitchEnd,g.b.right.pitch,g.u),g.weight):basePitch;
}
export function transitionAt(time,index,transitionPlan,baseTarget,phones){
  const g=geometry(time,index,transitionPlan);if(!g)return null;
  const {b,weight,u}=g;
  let target;
  if(b.curve){
    const k=u*(KNOTS-1),i=Math.min(KNOTS-2,Math.floor(k));
    target=mixTarget(b.curve[i],b.curve[i+1],k-i);
  }else{
    // Explicitly reported unlearned bridge, never a claim of learned context.
    target=mixTarget(phones[b.left.phone][2],phones[b.right.phone][0],u);
  }
  const boundaryGain=lerp(b.left.gain,b.right.gain,u);
  const boundaryPitch=lerp(b.left.pitchEnd,b.right.pitch,u);
  return {target:mixTarget(baseTarget,target,weight),weight,boundaryGain,boundaryPitch,learned:b.learned};
}
