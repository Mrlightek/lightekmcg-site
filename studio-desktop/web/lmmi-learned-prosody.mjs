// Numeric pooled prosody model only; never selects or reconstructs a recording.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const fields=['log_duration_ms','relative_pitch_start_st','relative_pitch_end_st','relative_energy_db'];
const featureNames=['bias','position','position_squared','stress','initial','final'];
export function applyLearnedProsody(plan,model,language,basePitch,{allowFixture=false,allowMachineAligned=false,rate=1}={}){
  if(!Number.isFinite(rate)||rate<.75||rate>1.3)throw new Error('Invalid learned speech rate');
  if(model?.kind!=='lmmi-pooled-prosody'||model.version!==1||
    model.acceptance!=='research_only'||JSON.stringify(model.features)!==JSON.stringify(featureNames)||
    !(model.evidence==='reviewed_speech'||(allowFixture&&model.evidence==='synthetic_fixture')||(allowMachineAligned&&model.evidence==='machine_aligned_speech'))||
    !model.models||!own(model.models,language)||!Number.isFinite(basePitch)||basePitch<36||basePitch>76)
    throw new Error('Valid local pooled prosody research model required');
  const phones=model.models[language];
  let time=0,matched=0;
  const segments=plan.segments.map((s,i)=>{
    const result={...s,startMs:time};
    if(s.phone!=='REST'&&own(phones,s.phone)){
      const coefficients=phones[s.phone].coefficients;
      const position=i/Math.max(1,plan.segments.length-1);
      const x=[1,position,position*position,s.stress/2,Number(i===0),Number(i===plan.segments.length-1)];
      const predict=k=>{
        if(!own(coefficients,k))return null;
        const b=coefficients[k];
        if(!Array.isArray(b)||b.length!==x.length||b.some(v=>!Number.isFinite(v)))throw new Error('Invalid model coefficient');
        return b.reduce((a,v,j)=>a+v*x[j],0);
      };
      const [d,p,q,e]=fields.map(predict);
      if(d!==null)result.ms=Math.round(clamp(Math.exp(d)/rate,15,1000));
      if(p!==null)result.pitch=clamp(basePitch+clamp(p,-12,12),36,76);
      if(q!==null)result.pitchEnd=clamp(basePitch+clamp(q,-12,12),36,76);
      if(e!==null)result.gain=clamp(s.gain*Math.pow(10,clamp(e,-20,6)/20),0,1.25);
      matched++;
    }
    time+=result.ms;
    if(time>16000)throw new Error('Learned speech exceeds research duration limit');
    return result;
  });
  if(!matched)throw new Error('No model phoneme coverage');
  return {...plan,segments,durationMs:time,learnedProsody:{language,matched,
    total:segments.filter(s=>s.phone!=='REST').length,evidence:model.evidence,acceptance:'research_only'}};
}
