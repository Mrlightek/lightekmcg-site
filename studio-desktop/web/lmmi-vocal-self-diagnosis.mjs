// Native signal diagnostics for the pooled acoustic renderer.
// Measurements are engineering evidence, never dialect or naturalness ratings.
const RATE=24000, SAMPLES_MS=24, MAX_SAMPLES=RATE*16, FADE=96;
const rms=(x,a=0,b=x.length)=>{
  let sum=0;for(let i=a;i<b;i++)sum+=x[i]*x[i];return Math.sqrt(sum/Math.max(1,b-a));
};
const round=x=>Math.round(x*1e6)/1e6;
const maxDiff=(x,a,b)=>{
  let max=0;for(let i=Math.max(1,a);i<Math.min(x.length,b);i++)max=Math.max(max,Math.abs(x[i]-x[i-1]));return max;
};
function ranges(pcm,plan){
  if(!(pcm instanceof Float32Array)||pcm.length===0||pcm.length>MAX_SAMPLES||
    pcm.length!==plan?.durationMs*SAMPLES_MS||!Array.isArray(plan.segments)||!plan.segments.length)
    throw Error('Invalid bounded native PCM or plan length');
  for(const x of pcm)if(!Number.isFinite(x)||Math.abs(x)>1)throw Error('Invalid PCM amplitude');
  let at=0;
  const out=plan.segments.map((s,i)=>{
    if(!s||typeof s.phone!=='string'||!s.phone||!Number.isInteger(s.ms)||s.ms<=0||
       !Number.isInteger(s.startMs)||s.startMs*SAMPLES_MS!==at)
      throw Error('Invalid or discontinuous speech segment plan');
    const a=at;at+=s.ms*SAMPLES_MS;
    return {i,phone:s.phone,a,b:at,ms:s.ms};
  });
  if(at!==pcm.length)throw Error('Speech segments do not cover PCM');
  return out;
}
// Estimate periodicity only in phone interiors; an unvoiced frame is not an error.
// Decimate for bounded CPU cost, averaging three samples as a simple low-pass.
function periodicity(pcm,at){
  const n=320,step=3, start=at-n*step/2, x=new Float64Array(n);
  let m=0;for(let i=0;i<n;i++){const k=start+i*step;x[i]=(pcm[k]+pcm[k+1]+pcm[k+2])/3;m+=x[i];}
  m/=n;let e=0;for(let i=0;i<n;i++){x[i]-=m;e+=x[i]*x[i];}
  if(e/n<.000025)return null;
  const lo=18,hi=133, corr=new Float64Array(hi+2);
  let best=0;
  for(let lag=lo-1;lag<=hi+1;lag++){
    let xy=0,aa=0,bb=0;
    for(let i=0;i<n-lag;i++){const a=x[i],b=x[i+lag];xy+=a*b;aa+=a*a;bb+=b*b;}
    corr[lag]=xy/Math.max(1e-12,Math.sqrt(aa*bb));if(lag>=lo&&lag<=hi)best=Math.max(best,corr[lag]);
  }
  for(let lag=lo;lag<=hi;lag++)if(corr[lag]>=Math.max(.8,best*.95)&&corr[lag]>=corr[lag-1]&&corr[lag]>=corr[lag+1])
    return {hz:round(8000/lag),correlation:round(corr[lag])};
  return null;
}
function inspect(pcm,plan,seg){
  let peak=0,sum=0,clipped=0;
  for(const x of pcm){peak=Math.max(peak,Math.abs(x));sum+=x;if(Math.abs(x)>=.999)clipped++;}
  const pauses=[],edges=[],quiet=[],pitch=[];
  let frames=0;
  for(const s of seg){
    if(s.phone==='REST'){
      // Do not trim planned silence or assume that any pause length is wrong.
      pauses.push({segment:s.i,ms:s.ms,rms:round(rms(pcm,s.a,s.b))});
      continue;
    }
    if(rms(pcm,s.a,s.b)<.003)quiet.push(s.i);
    for(let at=s.a+480;at<=s.b-480;at+=1920){
      frames++;const result=periodicity(pcm,at);
      if(result)pitch.push({ms:at/SAMPLES_MS,segment:s.i,...result});
    }
  }
  for(let i=1;i<seg.length;i++){
    const l=seg[i-1],r=seg[i];
    if((l.phone==='REST')===(r.phone==='REST'))continue;
    const at=r.a, speech=l.phone==='REST'?r:l, rest=l.phone==='REST'?l:r;
    const dir=l.phone==='REST'?'onset':'offset';
    const jump=Math.abs(pcm[at]-pcm[at-1]);
    const start=dir==='onset'?at:Math.max(speech.a,at-240);
    const end=dir==='onset'?Math.min(speech.b,at+240):at;
    const local=rms(pcm,start,end);
    // Flag only an actual sample discontinuity adjacent to an effectively silent
    // planned pause, not consonant-to-consonant or pitch variations.
    const silent=rms(pcm,rest.a,rest.b)<.0001;
    const abrupt=silent&&jump>=Math.max(.035,.65*local);
    edges.push({at,ms:at/SAMPLES_MS,direction:dir,phone:speech.phone,segment:speech.i,
      jump:round(jump),localRms:round(local),abrupt,repairable:abrupt&&speech.ms>=30});
  }
  return {peak:round(peak),rms:round(rms(pcm)),dc:round(sum/pcm.length),nearClipSamples:clipped,
    quietSpeechSegments:quiet,pauses,edges,periodicity:{frames,detectedFrames:pitch.length,observations:pitch},
    durationMs:plan.durationMs};
}
export function diagnoseVocalPCM(pcm,plan,{pcm16=false}={}){
  const seg=ranges(pcm,plan);
  const before=inspect(pcm,plan,seg);
  const changes=before.edges.filter(e=>e.repairable);
  const report={version:1,evidence:'signal_measurement_only',status:'no_supported_repair',before,
    after:null,changes:[],founderAcceptance:false,releaseAuthorized:false};
  if(!changes.length||before.nearClipSamples||before.rms<.003)return {report,candidate:null};
  const candidate=pcm.slice();
  for(const edge of changes){
    const {at,direction}=edge;
    for(let j=0;j<FADE;j++){
      const index=direction==='onset'?at+j:at-1-j;
      candidate[index]*=.5-.5*Math.cos(Math.PI*j/(FADE-1));
      if(pcm16)candidate[index]=Math.round(candidate[index]*32767)/32767;
    }
  }
  const after=inspect(candidate,plan,seg);
  const passed=changes.every(e=>{
    const z=after.edges.find(x=>x.at===e.at);
    // Require actual discontinuity reduction and no larger adjacent derivative
    // introduced by the taper, including at its join to unmodified speech.
    const a=e.direction==='onset'?e.at:e.at-FADE;
    const b=e.direction==='onset'?e.at+FADE:e.at;
    return z&&z.jump<=e.jump*.1&&maxDiff(candidate,a,b+1)<=maxDiff(pcm,a,b+1)+1e-6;
  })&&after.nearClipSamples===before.nearClipSamples&&after.rms>=before.rms*.95&&
      after.edges.every(e=>!e.abrupt||before.edges.find(x=>x.at===e.at)?.abrupt);
  report.after=after;
  report.changes=changes.map(e=>({atMs:e.ms,segment:e.segment,direction:e.direction,taperMs:FADE/SAMPLES_MS}));
  report.status=passed?'signal_repair_candidate':'retain_original';
  return {report,candidate:passed?candidate:null};
}
