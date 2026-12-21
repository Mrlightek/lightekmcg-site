// Measurements on isolated, post-master Studio buses. They cannot certify acting.
export function audition(doc,g,tracks,rate=48000){
  const cue=g.GlottalPhonationModel?.find(c=>c.delivery==='singing');
  const notes=g.VocalIntelligence?.at(-1)?.melody;
  const take=doc.lmmiTakes?.[cue?.id];
  if(!notes?.length||!take?.phones||g.Edit?.length||g.BroadcastGraph?.length)return null;
  const voice=tracks.dialogue,bed=tracks.backing;
  const tones=[];
  let start=0,first,end;
  for(const [phone,stop] of take.phones){
    const a=cue.start+start/take.rate,b=cue.start+stop/take.rate;
    start=stop;
    if(!/^(aa|ae|ah|ao|aw|ay|eh|er|ey|ih|iy|ow|oy|uh|uw)$/.test(phone))continue;
    first??=a;end=b;
    const midi=notes[tones.length];
    if(midi==null||tones.length>=128)break;
    const target=440*2**((midi-69)/12),estimates=[];
    // Estimate the fundamental independently of the requested pitch.
    for(let t=a+.045;t<b-.03;t+=Math.max(.015,(b-a)/32)){
      const base=Math.round((t-.022)*rate),limit=Math.round((t+.022)*rate);
      let best=.45,hz;
      for(let lag=Math.floor(rate/420);lag<=rate/80;lag++){
        let xy=0,p=1e-8;
        for(let j=base;j+lag<limit;j+=6){
          const x=voice[j],y=voice[j+lag];
          xy+=x*y;p+=x*x+y*y;
        }
        const score=2*xy/p-lag*3/rate;
        if(score>best){best=score;hz=rate/lag;}
      }
      if(hz)estimates.push(hz);
    }
    estimates.sort((a,b)=>a-b);
    const median=estimates[Math.floor(estimates.length/2)];
    tones.push({phone,midi,cents:median?Math.round(1200*Math.log2(median/target)):null});
  }
  let v=0,m=0;
  for(let i=Math.floor(first*rate);i<Math.min(voice.length,end*rate);i++){
    v+=voice[i]**2;m+=bed[i]**2;
  }
  const leadDb=v&&m?Math.round(100*Math.log10(v/m))/10:null;
  return {tones,leadDb,voiceBedBalance:leadDb==null?'unverified':leadDb>=11&&leadDb<=15?'pass':'review',
    sungPitch:tones.length!==notes.length||tones.some(n=>n.cents==null)?'unverified':
      tones.every(n=>Math.abs(n.cents)<20)?'pass':'review'};
}

export async function printPerformance(doc){
  if(!doc.lmmi?.specifications.some(r=>r.kind==='LMMI.VocalIntelligence'&&r.values.legato))return null;
  const {performanceStems,wav}=await import('./sound.mjs');
  const {catalog}=await import('./lmmi-engine.mjs');
  const tracks=await performanceStems(doc);
  return {wave:wav(tracks.mix),audit:audition(doc,catalog(doc),tracks)};
}
