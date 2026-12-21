import {amber} from './lmmi-amber.mjs';

// Map learned log-band profiles to the mixer's real symmetric FFT bins once per take.
// Interpolate corrections over time, never crossfade unrelated source waveforms.
export function timbreFilter(settings,take,n,rate,hop){
  if(!settings?.timbre||settings.timbre==='source'||settings.matchAmount===0)return null;
  if(settings.timbre!=='grannyAmber')throw Error('Unknown LMMI timbre');
  const strength=settings.matchAmount??1;
  if(!(strength>=0&&strength<=1))throw Error('Invalid matching depth');
  const curves=new Map();
  const half=n/2;
  for(const [phone,db] of Object.entries(amber.curves)){
    const gains=new Float64Array(half+1);
    let j=1;
    for(let i=0;i<=half;i++){
      const hz=i*rate/n;
      while(j<db.length-1&&hz>amber.bands[j])j++;
      const u=Math.min(1,Math.max(0,(hz-amber.bands[j-1])/(amber.bands[j]-amber.bands[j-1])));
      const taper=Math.min(1,hz/80,Math.max(0,(8400-hz)/1400));
      gains[i]=10**((db[j-1]*(1-u)+db[j]*u)*strength*taper/20);
    }
    curves.set(phone,gains);
  }
  const state=new Float64Array(half+1).fill(1);
  const smooth=1-Math.exp(-hop/(rate*.016));
  let index=0;
  return sample=>{
    const marks=take.phones;
    const tick=sample*take.rate/rate;
    while(index<marks?.length&&tick>=marks[index][1])index++;
    const phone=marks?marks[index]?.[0]??'pau':'other';
    // Interpolate learned vowel colours across phone transitions in source time.
    const gains=curves.get(phone)??curves.get('other');
    const mix=phone==='pau'?0:/^(s|t|sh|f|ch|k|th)$/.test(phone)?.22:1;
    const next=marks?.[index+1]?.[0];
    const following=curves.get(next);
    const u=following && next!=='pau' && phone!=='pau'
      ? Math.max(0,1-(marks[index][1]-tick)/(.024*take.rate)) : 0;
    const vowel=/^(aa|ae|ah|ao|aw|ay|eh|er|ey|ih|iy|ow|oy|uh|uw)$/.test(phone);
    for(let i=0;i<=half;i++){
      const hz=i*rate/n;
      const target=u?gains[i]*(1-u)+following[i]*u:gains[i];
      // Keep the upper consonant band dry and constrain narrow overcorrections.
      const blend=mix*(vowel?1:Math.max(.16,1-hz/4600));
      state[i]+=smooth* (1+blend*(Math.max(.4,Math.min(2.5,target))-1)-state[i]);
    }
    return state;
  };
}
