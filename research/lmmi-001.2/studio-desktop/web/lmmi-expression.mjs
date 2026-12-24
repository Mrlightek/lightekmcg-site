// Explicit expressive performance, independent of original voice identity.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const neutral=Object.freeze({pitch_offset_st:0,pitch_range_scale:1,duration_scale:1,energy_offset_db:0});
const ranges={pitch_offset_st:[-8,8],pitch_range_scale:[.5,2],duration_scale:[.65,1.6],energy_offset_db:[-12,9]};
export function resolveExpression(model,lang,delivery,{requireLearnedExpression=false}={}){
  const pack=model.expression;
  if(pack!==undefined&&(!pack||pack.kind!=='lmmi-pooled-expression'||pack.version!==1||
    pack.corpus_sha256!==model.corpus_sha256||pack.evidence!==model.evidence||pack.acceptance!=='research_only'||!pack.languages))
    throw new Error('Invalid expression model');
  const styles=pack&&own(pack.languages,lang)?pack.languages[lang]:null;
  const t=styles&&own(styles,delivery)?styles[delivery]:null;
  if(t&&(!Number.isInteger(t.train_speakers)||t.train_speakers<3||!Number.isInteger(t.heldout_speakers)||t.heldout_speakers<1||
    Object.entries(ranges).some(([k,[min,max]])=>!Number.isFinite(t[k])||t[k]<min||t[k]>max)))
    throw new Error('Invalid expression targets');
  if(!t&&delivery!=='neutral'&&requireLearnedExpression)throw new Error('Missing learned delivery: '+delivery);
  return {target:t??neutral,learned:!!t,delivery,evidence:t?pack.evidence:delivery==='neutral'?'neutral_reference':'unlearned_delivery'};
}
export function expressVoice(voice,expression,basePitch){
  const t=expression.target;
  return {pitch:clamp(basePitch+(voice.pitch-basePitch)*t.pitch_range_scale+t.pitch_offset_st,36,76),
    gain:voice.gain*Math.pow(10,t.energy_offset_db/20)};
}
