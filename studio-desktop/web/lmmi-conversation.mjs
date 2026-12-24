// Pooled phrase-level speech contours. Original voice pitch remains the anchor.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const KNOTS=7,PAUSE=120;
const validCount=x=>Number.isInteger(x.train_speakers)&&x.train_speakers>=3&&Number.isInteger(x.heldout_speakers)&&x.heldout_speakers>=1;
const validCurve=(a,lo,hi)=>Array.isArray(a)&&a.length===KNOTS&&a.every(x=>Number.isFinite(x)&&x>=lo&&x<=hi);
export function createConversationPlan(plan,model,lang,rate,{requireLearnedConversation=false,expressionScale=1}={}){
  if(!Number.isFinite(expressionScale)||expressionScale<.65||expressionScale>1.6)throw new Error('Invalid expression duration scale');
  const pack=model.conversation;
  if(pack!==undefined&&(!pack||pack.kind!=='lmmi-pooled-conversation'||pack.version!==1||
    pack.corpus_sha256!==model.corpus_sha256||pack.evidence!==model.evidence||
    pack.acceptance!=='research_only'||pack.knots!==KNOTS||pack.pause_threshold_ms!==PAUSE||!pack.languages))
    throw new Error('Invalid conversational model');
  const target=pack&&own(pack.languages,lang)?pack.languages[lang]:null;
  if(target&&(!validCount(target)||!validCurve(target.pitch_st,-12,12)||!validCurve(target.energy_db,-18,12)||
    (target.pause!==undefined&&(!target.pause||!validCount(target.pause)||!Number.isFinite(target.pause.ms)||target.pause.ms<PAUSE||target.pause.ms>1500))))
    throw new Error('Invalid conversational targets');
  if(!target&&requireLearnedConversation)throw new Error('Missing learned conversational language');
  const phrases=[],mapping=[],segments=plan.segments.map(s=>({...s}));let phrase=null,time=0,pauseTotal=0,pauseLearned=0;
  for(let i=0;i<segments.length;i++){
    const s=segments[i];s.startMs=time;
    if(s.phone==='REST'&&s.ms*rate>=PAUSE){
      // Never replace trailing punctuation or claim a breath from silence.
      if(phrase&&segments.slice(i+1).some(x=>x.phone!=='REST')){
        pauseTotal++;
        if(target?.pause){s.ms=Math.round(target.pause.ms/rate);pauseLearned++;}
      }
      s.ms=Math.max(1,Math.round(s.ms*expressionScale));
      phrase=null;
    }else if(s.phone!=='REST'){
      s.ms=Math.max(1,Math.round(s.ms*expressionScale));
      if(!phrase){phrase={start:time,end:time};phrases.push(phrase);}
      phrase.end=time+s.ms;mapping[i]=phrase;
    }else s.ms=Math.max(1,Math.round(s.ms*expressionScale));
    time+=s.ms;
  }
  if(time>16000)throw new Error('Conversational speech exceeds research duration limit');
  const eligible=phrases.filter(p=>(p.end-p.start)*rate/expressionScale>=350);
  for(const p of phrases)p.learned=!!target&&eligible.includes(p);
  if(requireLearnedConversation&&eligible.length!==phrases.length)throw new Error('Missing learned conversational short-phrase coverage');
  if(requireLearnedConversation&&pauseLearned!==pauseTotal)throw new Error('Missing learned conversational pauses');
  const coverage={phrases:phrases.length,learnedPhrases:target?eligible.length:0,pauses:pauseTotal,learnedPauses:pauseLearned,
    evidence:target?pack.evidence:'no_conversation_model',acceptance:'research_only'};
  return {plan:{...plan,segments,durationMs:time},mapping,target,coverage};
}
function valueAt(a,p){
  // Training bins represent centers. Clamp outside centers, consistent with extraction.
  const k=clamp(p*KNOTS-.5,0,KNOTS-1),i=Math.min(KNOTS-2,Math.floor(k));
  return lerp(a[i],a[i+1],k-i);
}
export function conversationalAt(time,index,conversation,basePitch,localPitch){
  const phrase=conversation.mapping[index],t=conversation.target;
  if(!phrase?.learned||!t)return {pitch:localPitch,gain:1};
  const p=clamp((time-phrase.start)/Math.max(1,phrase.end-phrase.start),0,1);
  // Blend phrase contour with local phone prosody rather than stacking pitch shifts.
  const pitch=clamp(lerp(localPitch,basePitch+valueAt(t.pitch_st,p),.65),36,76);
  // Bounded low-strength gain layer; local phonetic emphasis is retained.
  return {pitch,gain:Math.pow(10,clamp(valueAt(t.energy_db,p)*.25,-4,3)/20)};
}
