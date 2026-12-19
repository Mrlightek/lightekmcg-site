// Reviewed conversational overlays. No waveform retrieval, no inferred language.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const count=t=>t&&Number.isInteger(t.train_speakers)&&t.train_speakers>=3&&Number.isInteger(t.heldout_speakers)&&t.heldout_speakers>=2&&Number.isFinite(t.heldout_mae)&&t.heldout_mae>=0&&Number.isFinite(t.baseline_mae)&&t.baseline_mae>t.heldout_mae;
export function immersionPack(model){
  const p=model.immersion;
  if(p!==undefined&&(!p||p.kind!=='lmmi-conversation-immersion'||p.version!==1||p.evidence!==model.evidence||p.corpus_sha256!==model.corpus_sha256||p.acceptance!=='research_only'||!p.languages||!p.switch_pauses||!/^([a-f0-9]{64})$/.test(p.source_snapshot)))throw Error('Invalid conversation immersion model');
  return p;
}
export function applyImmersion(plan,model,lang,{requireLearnedImmersion=false,useImmersion=true}={}){
  const pack=useImmersion?immersionPack(model):null;
  const targets=pack&&own(pack.languages,lang)?pack.languages[lang]:{timing:{},boundaries:{}};
  let time=0,matched=0,total=0;
  const seg=plan.segments;
  const segments=seg.map((s,i)=>{
    let ms=s.ms;
    if(s.phone!=='REST'){
      total++;
      const key=[seg[i-1]?.phone??'#',s.phone,s.stress,seg[i+1]?.phone??'#'].join('|');
      const t=own(targets.timing,key)?targets.timing[key]:null;
      if(t){
        if(!count(t)||!Number.isFinite(t.log_scale)||Math.abs(t.log_scale)>.5)throw Error('Invalid contextual duration');
        ms=Math.max(15,Math.min(1000,Math.round(ms*Math.exp(t.log_scale))));matched++;
      }
    }
    const out={...s,ms,startMs:time};time+=ms;return out;
  });
  if(time>16000)throw Error('Immersion exceeds research duration limit');
  const original=model.transitions?.languages?.[lang]??{},pairs={...original};let learned=0;
  for(let i=0;i+1<segments.length;i++){
    const l=segments[i],r=segments[i+1];if(l.phone==='REST'||r.phone==='REST')continue;
    const key=l.phone+'>'+r.phone;
    if(!own(targets.boundaries,key))continue;
    const t=targets.boundaries[key];if(!count(t))throw Error('Invalid conversational boundary');
    pairs[key]=t;learned++;
  }
  if(requireLearnedImmersion&&!matched&&!learned)throw Error('No learned conversational context for this line');
  const adjusted=model.transitions?{...model,transitions:{...model.transitions,languages:{...model.transitions.languages,[lang]:pairs}}}:model;
  return {plan:{...plan,segments,durationMs:time},model:adjusted,coverage:{matchedTiming:matched,totalPhones:total,learnedBoundaries:learned,evidence:pack?.evidence??'no_immersion_model'}};
}
export function switchPause(model,from,to,rate){
  const p=immersionPack(model),t=p?.switch_pauses[from+'>'+to];
  if(!count(t)||!Number.isFinite(t.ms)||t.ms<20||t.ms>1000)throw Error('Missing calibrated code-switch pause: '+from+'>'+to);
  return Math.round(t.ms/rate);
}
