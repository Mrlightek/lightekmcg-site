// Pooled spectral-envelope vocoder. Generates fresh oscillators + filtered noise.
// No stored waveform, concatenation, external inference or fallback.
import {planSpeech} from './lmmi-speech.mjs';
import {applyLearnedProsody} from './lmmi-learned-prosody.mjs';
import {createTransitionPlan,transitionAt,transitionPitchAt} from './lmmi-coarticulation.mjs';
import {createConversationPlan,conversationalAt} from './lmmi-conversation.mjs';
import {resolveExpression,expressVoice} from './lmmi-expression.mjs';
const RATE=24000,N=1024,HOP=240,BANDS=64,TAU=2*Math.PI;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const lerp=(a,b,t)=>a+(b-a)*t;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const midi=x=>440*Math.pow(2,(x-69)/12);
function languageFor(s){return s.language==='en'?({trinidad:'en-TT',jamaica:'en-JM',dominica:'en-DM'}[s.region]??'en'):s.language==='en-tt'?'en-TT':s.language;}
function validateTarget(t){
  if(!t||!Array.isArray(t.spectrum_db)||t.spectrum_db.length!==BANDS||
     t.spectrum_db.some(v=>!Number.isFinite(v)||v < -70.001||v > .001)||
     !Number.isFinite(t.voicing)||t.voicing<0||t.voicing>1||
     !Number.isFinite(t.energy_db)||t.energy_db<-55.01||t.energy_db>18.01||
     !Number.isInteger(t.train_speakers)||t.train_speakers<3||
     !Number.isInteger(t.heldout_speakers)||t.heldout_speakers<1)
    throw new Error('Invalid pooled acoustic target');
}
function ifft(re,im){
  for(let i=1,j=0;i<N;i++){
    let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
    if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}
  }
  for(let len=2;len<=N;len*=2){
    for(let start=0;start<N;start+=len){
      for(let j=0;j<len/2;j++){
        const a=TAU*j/len,c=Math.cos(a),s=Math.sin(a),i=start+j,k=i+len/2;
        const x=re[k]*c-im[k]*s,y=re[k]*s+im[k]*c;
        re[k]=re[i]-x;im[k]=im[i]-y;re[i]+=x;im[i]+=y;
      }
    }
  }
  for(let i=0;i<N;i++)re[i]/=N;
}
function targetAt(targets,progress){
  const u=clamp(progress*3-.5,0,2),i=Math.min(1,Math.floor(u)),f=u-i;
  const a=targets[i],b=targets[i+1];
  return {spectrum_db:a.spectrum_db.map((v,j)=>lerp(v,b.spectrum_db[j],f)),
    voicing:lerp(a.voicing,b.voicing,f),energy_db:lerp(a.energy_db,b.energy_db,f)};
}
function envelope(t,f,profile){
  const k=clamp(f/profile.resonance/(RATE/2)*(BANDS-1),0,BANDS-1),i=Math.min(BANDS-2,Math.floor(k));
  const db=lerp(t.spectrum_db[i],t.spectrum_db[i+1],k-i)+(profile.brightness-.5)*8*f/(RATE/2);
  return Math.pow(10,db/20);
}
function rms(x){let s=0;for(const v of x)s+=v*v;return Math.sqrt(s/x.length);}
export function renderAcousticSpeech(speech,profile,model,{allowFixture=false,seed=58169,requireLearnedTransitions=false,requireLearnedConversation=false,requireLearnedExpression=false}={}){
  if(model?.kind!=='lmmi-pooled-acoustic'||model.version!==1||model.sample_rate!==RATE||model.bands!==BANDS||
    model.acceptance!=='research_only'||!(model.evidence==='reviewed_speech'||allowFixture&&model.evidence==='synthetic_fixture')||
    model.prosody?.corpus_sha256!==model.corpus_sha256||model.prosody?.evidence!==model.evidence)
    throw new Error('Reviewed pooled acoustic research model required');
  for(const [key,lo,hi] of [['pitch',36,76],['resonance',.75,1.3],['breath',0,.5],['brightness',0,1],['vibrato',0,1]])
    if(!Number.isFinite(profile?.[key])||profile[key]<lo||profile[key]>hi)throw new Error('Invalid acoustic profile');
  if(!Number.isSafeInteger(seed)||seed===0)throw new Error('Invalid excitation seed');
  let plan=planSpeech(speech,profile.pitch),lang=languageFor(plan.speakingStyle);
  const expression=resolveExpression(model,lang,speech.delivery,{requireLearnedExpression});
  if(expression.learned)plan=planSpeech({...speech,delivery:'neutral'},profile.pitch);
  if(!model.languages||!own(model.languages,lang))throw new Error('Acoustic model language missing');
  const phones=model.languages[lang];
  const missing=[...new Set(plan.segments.filter(s=>s.phone!=='REST'&&!own(phones,s.phone)).map(s=>s.phone))];
  if(missing.length)throw new Error('Acoustic model missing phones: '+missing.join(', '));
  for(const s of plan.segments){
    if(s.phone==='REST')continue;
    const t=phones[s.phone];
    if(!Array.isArray(t)||t.length!==3)throw new Error('Invalid phase targets');
    t.forEach(validateTarget);
  }
  plan=applyLearnedProsody(plan,model.prosody,lang,profile.pitch,{allowFixture,rate:speech.rate});
  if(plan.learnedProsody.matched!==plan.learnedProsody.total)throw new Error('Prosody coverage missing');
  const conversation=createConversationPlan(plan,model,lang,speech.rate,{requireLearnedConversation,expressionScale:expression.target.duration_scale});
  plan=conversation.plan;
  const transitionPlan=createTransitionPlan(plan,model,lang,{requireLearnedTransitions});
  const count=plan.durationMs*24,output=new Float64Array(count+N),weights=new Float64Array(count+N),phase=new Float64Array(count+N);
  let si=0;
  const segmentAt=sample=>{
    while(si<plan.segments.length-1&&sample>=24*(plan.segments[si].startMs+plan.segments[si].ms))si++;
    return plan.segments[si];
  };
  // Integrate phase at sample rate, so every overlap uses the same excitation phase.
  for(let i=0;i<phase.length;i++){
    const s=segmentAt(i),u=clamp((i/24-s.startMs)/s.ms,0,1);
    const localPitch=transitionPitchAt(i/24,si,transitionPlan,lerp(s.pitch,s.pitchEnd,u));
    const f=midi(expressVoice(conversationalAt(i/24,si,conversation,profile.pitch,localPitch),expression,profile.pitch).pitch+profile.vibrato*.3*Math.sin(TAU*i/RATE*5));
    phase[i]=(i?phase[i-1]:0)+TAU*f/RATE;
  }
  si=0;let state=seed|0;
  const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};
  const window=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(TAU*i/(N-1)));
  for(let center=0;center<count+N/2;center+=HOP){
    const s=segmentAt(Math.min(center,count-1)),u=clamp((center/24-s.startMs)/s.ms,0,1);
    const frameStart=center-N/2;
    if(s.phone==='REST'){
      for(let j=0;j<N;j++)if(frameStart+j>=0&&frameStart+j<count)weights[frameStart+j]+=window[j];
      continue;
    }
    const base=targetAt(phones[s.phone],u),tx=transitionAt(center/24,si,transitionPlan,base,phones);
    const t=tx?.target??base,voice=expressVoice(conversationalAt(center/24,si,conversation,profile.pitch,transitionPitchAt(center/24,si,transitionPlan,lerp(s.pitch,s.pitchEnd,u))),expression,profile.pitch),f=midi(voice.pitch);
    const harmonic=new Float64Array(N),noise=new Float64Array(N),imag=new Float64Array(N);
    const amplitudes=Array.from({length:Math.min(140,Math.floor(10500/f))},(_,i)=>envelope(t,(i+1)*f,profile));
    for(let j=0;j<N;j++){
      const idx=clamp(frameStart+j,0,phase.length-1),p=phase[idx];
      for(let h=0;h<amplitudes.length;h++)harmonic[j]+=amplitudes[h]*Math.sin((h+1)*p+Math.PI*.07*h);
    }
    for(let k=1;k<N/2;k++){
      const a=random()*TAU,g=envelope(t,k*RATE/N,profile);
      noise[k]=noise[N-k]=g*Math.cos(a);imag[k]=g*Math.sin(a);imag[N-k]=-imag[k];
    }
    ifft(noise,imag);
    const hr=Math.max(1e-9,rms(harmonic)),nr=Math.max(1e-9,rms(noise));
    const v=clamp(t.voicing*(1-profile.breath*.5),0,1);
    const gain=voice.gain*.09*Math.pow(10,t.energy_db/20)*(tx?lerp(s.gain,tx.boundaryGain,tx.weight):s.gain);
    for(let j=0;j<N;j++){
      const i=frameStart+j;if(i<0||i>=count)continue;
      output[i]+=window[j]*gain*(Math.sqrt(v)*harmonic[j]/hr+Math.sqrt(1-v)*noise[j]/nr);weights[i]+=window[j];
    }
  }
  si=0;
  const pcm=Float32Array.from({length:count},(_,i)=>{
    const s=segmentAt(i);if(s.phone==='REST')return 0;
    const fade= Math.min(1,i/120,(count-1-i)/120);
    return Math.tanh(output[i]/Math.max(weights[i],1e-9))*fade;
  });
  return {plan:{...plan,acousticGenerator:{revision:model.expression?4:model.conversation?3:model.transitions?2:1,evidence:model.evidence,language:lang,acceptance:'research_only',seed,transitionCoverage:transitionPlan.coverage,conversationCoverage:conversation.coverage,expression:{delivery:expression.delivery,learned:expression.learned,evidence:expression.evidence}}},pcm};
}
