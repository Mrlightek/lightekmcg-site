import {timbreFilter} from './lmmi-timbre.mjs';
import {vowelMelody} from './lmmi-performance.mjs';
import {vocal,acoustic} from './lmmi-intelligence.mjs';
// Dry dialogue is revision-owned. All DSP runs locally at the mixer clock.
import {fft} from './music-extraction.mjs';
const tau=2*Math.PI, amp=db=>10**(db/20), db=x=>20*Math.log10(Math.max(1e-9,x));
const last=rows=>rows?.[rows.length-1];
const lerp=(a,b,t)=>a+(b-a)*t;
function curve(points,f,nyquist){
  if(!points?.length)return 0;
  if(Array.isArray(points[0])){
    if(f<=points[0][0])return points[0][1];
    for(let i=1;i<points.length;i++){
      const [a,x]=points[i-1], [b,y]=points[i];
      if(f<=b)return lerp(x,y,(f-a)/(b-a));
    }
    return last(points)[1];
  }
  const p=f/nyquist*(points.length-1),i=Math.floor(p);
  return lerp(points[i],points[i+1]??points[i],p-i);
}

// Square-root Hann, 50% overlap. Gain is real and mirrored to retain phase.
export function spectral(input,rate,room,tract,sep,voice,take,settings){
  const n=1024,hop=n/2,window=Float64Array.from({length:n},(_,i)=>Math.sin(Math.PI*i/n));
  const output=new Float32Array(input.length),re=new Float64Array(n),im=new Float64Array(n);
  let centroid=0,total=0;
  const gain=Float64Array.from({length:n},(_,k)=>{
    const f=Math.min(k,n-k)*rate/n;
    let response=-curve(room?.freqResponseCurve,f,rate/2);
    response+=(voice.spectralTiltDbOct+12)*.22*Math.log2(Math.max(100,f)/1000);
    response+=(voice.vocalWeightNorm-.5)*7/(1+(f/550)**2);
    response+=(voice.clarityDb??0)*Math.exp(-.5*(Math.log2(Math.max(1,f)/2200)/.9)**2);
    if(!settings?.legato)tract?.formantsHz.forEach((center,i)=>{
      response+=2.4/(1+(2*(f-center)/tract.formantBandwidthsHz[i])**2);
    });
    return amp(Math.max(-20,Math.min(12,response)));
  });
  const timbre=timbreFilter(settings,take,n,rate,hop);
  const reduction=voice.noiseReduction??0;
  const floor=new Float64Array(n),maskGain=new Float64Array(n).fill(1);
  if(reduction){
    // Estimate persistent noise from quiet, non-silent source windows.
    const levels=[];
    for(let i=0;i+n<=input.length;i+=hop){
      let energy=0;
      for(let j=0;j<n;j++)energy+=input[i+j]**2;
      if(energy>1e-8)levels.push({i,energy});
    }
    levels.sort((a,b)=>a.energy-b.energy);
    const quiet=levels.slice(0,Math.min(64,Math.ceil(levels.length*.12)));
    for(const {i} of quiet){
      im.fill(0);
      for(let j=0;j<n;j++)re[j]=input[i+j]*window[j];
      fft(re,im);
      for(let j=0;j<n;j++)floor[j]+=(re[j]**2+im[j]**2)/quiet.length;
    }
  }
  for(let start=-hop;start<input.length;start+=hop){
    im.fill(0);
    for(let i=0;i<n;i++)re[i]=(input[start+i]??0)*window[i];
    fft(re,im);
    const identityGain=timbre?.(start+hop);
    let mask=sep?.timeFreqMask;
    if(Array.isArray(mask?.[0]))mask=mask[Math.floor(Math.max(0,start)/input.length*mask.length)];
    for(let i=0;i<n;i++){
      const f=Math.min(i,n-i)*rate/n;
      const g=(identityGain?.[Math.min(i,n-i)]??1)*gain[i]*(mask?.length?curve(mask,f,rate/2):1);
      const magnitude=Math.hypot(re[i],im[i]);
      centroid+=f*magnitude;total+=magnitude;

      if(reduction){
        const target=1-reduction*floor[i]/(floor[i]+magnitude*magnitude+1e-12);
        maskGain[i]+=(target-maskGain[i])*(target>maskGain[i]?.8:.22);
      }
      re[i]*=g*maskGain[i];im[i]*=g*maskGain[i];
    }
    fft(re,im,true);
    for(let i=Math.max(0,-start);i<n&&start+i<input.length;i++)output[start+i]+=re[i]*window[i];
  }
  return {output,centroidHz:centroid/(total||1),phaseCoherence:coherence(input,output)};
}

// Magnitude-weighted circular agreement after overlap-add, not mask coverage.
function coherence(a,b){
  const n=1024,win=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(tau*i/n));
  const [ar,ai,br,bi]=Array.from({length:4},()=>new Float64Array(n));
  let cross=0,total=0;
  for(let start=0;start<a.length;start+=n/2){
    ai.fill(0);bi.fill(0);
    for(let j=0;j<n;j++){
      ar[j]=(a[start+j]??0)*win[j];br[j]=(b[start+j]??0)*win[j];
    }
    fft(ar,ai);fft(br,bi);
    for(let j=1;j<n/2;j++){
      cross+=ar[j]*br[j]+ai[j]*bi[j];
      total+=Math.hypot(ar[j],ai[j])*Math.hypot(br[j],bi[j]);
    }
  }
  return Math.min(1,Math.max(0,cross/(total||1)));
}

// Estimate periodicity from the most energetic 60 ms window.
function periodicity(x,rate){
  const length=Math.round(.06*rate);
  let peak=0,start=0;
  for(let i=0;i+length<x.length;i+=length){
    let energy=0;
    for(let j=i;j<i+length;j++)energy+=x[j]**2;
    if(energy>peak){peak=energy;start=i;}
  }
  if(!peak)return {pitchHz:null,hnrDb:null};
  let best=0,lag=0;
  for(let k=Math.round(rate/450);k<=rate/65;k++){
    let ab=0,aa=0,bb=0;
    for(let j=start;j<start+length-k;j+=3){
      const a=x[j],b=x[j+k];
      ab+=a*b;aa+=a*a;bb+=b*b;
    }
    const r=ab/(Math.sqrt(aa*bb)||1);
    if(r>best){best=r;lag=k;}
  }
  return {pitchHz:best>.35?rate/lag:null,hnrDb:10*Math.log10(Math.max(1e-9,best)/Math.max(1e-9,1-best))};
}

function biquad(b0,b1,b2,a1,a2){
  let z1=0,z2=0;
  return x=>{const y=b0*x+z1;z1=b1*x-a1*y+z2;z2=b2*x-a2*y;return y;};
}
export function measure(samples,reference,rate){
  const shelf=biquad(1.53512486,-2.69169619,1.19839281,-1.69065929,.73248077);
  const high=biquad(1,-2,1,-1.99004745,.99007225);
  const hop=Math.round(rate*.1),bins=[];
  let xx=0,xy=0,yy=0,peak=0;
  for(let i=0;i<samples.length;i++){
    const x=samples[i],y=reference[i]??0;
    xx+=x*x;xy+=x*y;yy+=y*y;
    const k=Math.floor(i/hop);
    bins[k]=(bins[k]??0)+high(shelf(x))**2;
    const a=samples[i-1]??0,b=samples[i+1]??0,c=samples[i+2]??0;
    for(let t=0;t<1;t+=.25){
      const v=x+.5*t*(b-a+t*(2*a-5*x+4*b-c+t*(3*(x-b)+c-a)));
      peak=Math.max(peak,Math.abs(v));
    }
  }
  const blocks=[];
  for(let i=0;i<=Math.max(0,Math.floor(samples.length/hop)-4);i++){
    const e=bins.slice(i,i+4).reduce((a,b)=>a+b,0)/Math.min(samples.length,4*hop);
    if(e>10**(-69.309/10))blocks.push(e);
  }
  const mean=a=>a.reduce((x,y)=>x+y,0)/(a.length||1);
  const gate=mean(blocks)/10,projection=xy*xy/(yy||1);
  return {rmsDbfs:db(Math.sqrt(xx/(samples.length||1))),truePeakDbtp:db(peak),
    loudnessLufs:rate===48000?-.691+10*Math.log10(Math.max(1e-12,mean(blocks.filter(x=>x>=gate)))):null,
    siSdrDb:yy&&xx?10*Math.log10(Math.max(1e-12,projection/Math.max(1e-12,xx-projection))):null};
}

export function repair(x,threshold){
  let count=0;
  for(let i=1;i<x.length;i++){
    if(Math.abs(x[i])<threshold)continue;
    const start=i;
    while(i<x.length&&Math.abs(x[i])>=threshold)i++;
    if(i===x.length||i-start>128)continue;
    for(let j=start;j<i;j++){
      const t=(j-start+1)/(i-start+1);
      x[j]=lerp(x[start-1],x[i],t)+Math.sign(x[j])*.04*Math.sin(Math.PI*t);
      count++;
    }
  }
  return count;
}

export function renderVoice(take,cue,g,rate=48000){
  if(!take||take.phones&&['accent','emotion','f0Hz'].some(key=>take[key]!==cue[key])||take.text!==cue.text||take.pace!==cue.pace)throw Error('Reapply the dialogue cue to update its local recording.');
  if(!(take.rate>=8000&&take.rate<=192000)||take.pcm.length>31000000)throw Error('Invalid dialogue take');
  const bytes=atob(take.pcm);
  if(bytes.length%2||bytes.length>take.rate*120)throw Error('Invalid dialogue duration');
  let raw=Float32Array.from({length:bytes.length/2},(_,i)=>
    ((bytes.charCodeAt(i*2)|bytes.charCodeAt(i*2+1)<<8)<<16>>16)/32768);
  const song=cue.delivery==='singing'?last(g.SingingPerformance):null;
  const voice={...cue,...song,clarityDb:last(g.AcousticIntelligence)?.clarityDb,noiseReduction:last(g.AcousticIntelligence)?.noiseReduction},room=last(g.RoomEnvironment),restore=last(g.AudioRestoration);
  const analysis=last(g.SignalAnalysis),qa=last(g.AudioQualityReport);
  const repaired=restore?repair(raw,restore.declipThreshold):0;
  // Relative register around the stock higher voice. Preserve the provider's intonation.
  const notes=last(g.VocalIntelligence)?.melody;
  const melodic=song&&notes?.length;
  if(melodic)raw=vowelMelody(raw,take,notes,{...song,legato:last(g.VocalIntelligence)?.legato,onsetGlide:last(g.VocalIntelligence)?.onsetGlide});
  const directed=Boolean(take.phones)&&(!song||melodic);
  const step=directed?take.rate/rate:take.rate/rate*Math.max(.65,Math.min(1.6,(voice.f0Hz/185)**.55));
  const source=new Float32Array(Math.ceil(raw.length/step)+Math.round(.35*rate));
  let seed=101,position=0;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;};
  for(let i=0;i<source.length&&position<raw.length-1;i++){
    const t=i/rate,k=Math.floor(position);
    const x=lerp(raw[k],raw[k+1],position-k);
    if(directed){
      // Native segment timing and intonation are already in the take.
      position=(i+1)*step;
      source[i]=x;
      continue;
    }
    const cents=song?song.vibratoDepthCents*Math.sin(tau*song.vibratoRateHz*t)*Math.min(1,t*3):0;
    position+=step*2**(cents/1200)*(1+random()*voice.jitterPct/100);
    source[i]=x*(amp(voice.shimmerDb*Math.sin(tau*11*t))+voice.roughnessNorm*.18*Math.sin(tau*voice.f0Hz*.5*t)
      +random()*(voice.breathinessNorm*.13+amp(-voice.hnrDb)*.09));
  }
  const {output,centroidHz,phaseCoherence}=spectral(source,rate,room,last(g.VocalTractFilter),last(g.SeparationResult),voice,take,last(g.VocalIntelligence));
  if(room){
    const dry=output.slice();
    for(const delay of [.011,.021,.033]){
      const lag=Math.round(delay*rate),feedback=amp(-60*delay/room.rt60S),send=amp(-room.drrDb)/3;
      const buffer=new Float32Array(lag);
      for(let i=0;i<output.length;i++){
        const echo=buffer[i%lag];
        buffer[i%lag]=dry[i]+echo*feedback;
        output[i]+=send*echo;
      }
    }
  }
  acoustic(output,rate,last(g.AcousticIntelligence));
  vocal(output,rate,last(g.VocalIntelligence));
  const before=measure(output,source,rate);
  const ceiling=Math.min(analysis?.truePeakDbtp??-1,restore?.truePeakDbtp??0,qa?.truePeakDbtp??0,-.2);
  const gain=amp(Math.min(24,(analysis?.rmsDbfs??-19)-before.rmsDbfs,ceiling-before.truePeakDbtp));
  for(let i=0;i<output.length;i++)output[i]*=gain;
  const identity=last(g.AuthorizedIdentity);
  const report={...measure(output,source,rate),...periodicity(output,rate),centroidHz,phaseCoherence,repaired,rate,provider:take.provider,
    identity:identity?.consentVerified?'No active grant supplied':'Reference use disabled',warnings:[]};
  report.timbre=last(g.VocalIntelligence)?.timbre??"source";
  if(voice.jitterPct<.1&&voice.shimmerDb<.08)report.warnings.push('Robotic timing risk');
  if(voice.hnrDb>30)report.warnings.push('Overly smooth');
  if(room?.drrDb<4&&room.rt60S>.7)report.warnings.push('Distant');
  if(voice.breathinessNorm>.55&&voice.hnrDb<10)report.warnings.push('Breathy');
  if(phaseCoherence<.55||last(g.VocalTractFilter)?.formantBandwidthsHz.some(x=>x<35))report.warnings.push('Metallic');
  if(centroidHz<900&&voice.spectralTiltDbOct< -18)report.warnings.push('Muffled');
  if(analysis&&analysis.sampleRateHz!==rate)report.warnings.push('Studio mix clock '+rate+' Hz');
  if(qa){
    if(report.hnrDb!=null&&report.hnrDb<qa.hnrDb)report.warnings.push('Low harmonic ratio');
    if(report.siSdrDb<qa.siSdrDb)report.warnings.push('Signal difference');
    if(phaseCoherence<qa.phaseCoherence)report.warnings.push('Phase support');
    if(Math.abs(report.loudnessLufs-qa.loudnessLufs)>2)report.warnings.push('Loudness');
  }
  return {output,report};
}

export function mixVoices(doc,g,output,rate,bedTrack){
  const protect=last(g.ProductionIntelligence)?.vocalClearance??0;
  const smooth=last(g.AcousticIntelligence)?.releaseSmoothing??0;
  // Separate the backing sidechain from earlier lines so a new line cannot mute a duet.
  const voices=protect?new Float32Array(output.length):null;
  const gains=protect?new Float32Array(output.length).fill(1):null;
  for(const cue of g.GlottalPhonationModel??[]){
    if(cue.text==='…')continue;
    const start=Math.round(cue.start*rate);
    const {output:line}=renderVoice(doc.lmmiTakes?.[cue.id],cue,g,rate);
    // Short deterministic inhalation before a sung entrance in a clear rest.
    const legato=last(g.VocalIntelligence)?.legato;
    if(legato&&cue.delivery==='singing'&&voices&&start>rate*.24){
      const count=Math.round(rate*.215);
      let seed=74,air=0,body=0;
      for(let i=0;i<count;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        air+=.39*(seed/2147483648-1-air);
        body+=.13*(air-body);
        const pos=start-count+i;
        if(pos<voices.length)voices[pos]+=legato*.044*(air-body)*Math.sin(Math.PI*i/count)**2;
      }
    }
    const sidechain=last(g.AcousticIntelligence);
    let envelope=0;
    const attack=1-Math.exp(-1/(rate*.009)),release=1-Math.exp(-1/(rate*(.14+.18*smooth)));
    for(let i=0;i<line.length&&i+start<output.length;i++){
      const duck=Math.min(1,i/(rate*.1),(line.length-i)/(rate*.2));
      let bed=1-.77*duck;
      if(sidechain){
        const level=Math.min(1,Math.abs(line[i])*8);
        envelope+=(level-envelope)*(level>envelope?attack:release);
        bed=amp(-sidechain.duckDb*envelope*duck);
      }
      if(voices){
        const k=start+i;
        voices[k]=voices[k]*(bed+(1-bed)*protect)+line[i];
        gains[k]=Math.min(gains[k],bed);
        continue;
      }
      if(bedTrack)bedTrack[start+i]*=bed;
      const mix=line[i]+output[start+i]*bed;
      output[start+i]=g.ProductionIntelligence?mix:Math.max(-1,Math.min(1,mix));
    }
  }
  if(voices)for(let i=0;i<output.length;i++){
    if(bedTrack)bedTrack[i]*=gains[i];
    output[i]=output[i]*gains[i]+voices[i];
  }
}
