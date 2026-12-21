import {spectralLayer} from './music-extraction.mjs';
import {curveAt} from './stage3d-assets.mjs';

const vowel=/^(aa|ae|ah|ao|aw|ay|eh|er|ey|ih|iy|ow|oy|uh|uw)$/;
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));

// Align the response to actual vowel onsets after the sustain operation.
export function response(doc,g,emit){
  const strength=g.MusicalIntelligence?.at(-1)?.doubleVocal;
  const notes=g.VocalIntelligence?.at(-1)?.melody;
  if(!strength||!notes?.length)return;
  for(const cue of g.GlottalPhonationModel??[]){
    const take=doc.lmmiTakes?.[cue.id];
    if(cue.delivery!=='singing'||!take?.phones)continue;
    let onset=0,index=0;
    for(const [phone,end] of take.phones){
      if(vowel.test(phone)&&index<notes.length){
        const pitch=notes[index++]+12;
        const start=cue.start+onset/take.rate+.035;
        if(start<doc.duration)emit({pitch,start,duration:Math.min(.55,(end-onset)/take.rate+.09),
          instrument:g.Instrument?.at(-1),velocity:strength,articulation:'legato'});
      }
      onset=end;
    }
  }
}

// Independent windows share four STFT context frames plus the window support.
export function textureSplit(input){
  const tonal=new Float32Array(input.length),chunk=65536,pad=2048;
  for(let i=0;i<input.length;i+=chunk){
    const lo=Math.max(0,i-pad),hi=Math.min(input.length,i+chunk+pad);
    const block=spectralLayer(input.subarray(lo,hi),true);
    tonal.set(block.subarray(i-lo,i-lo+chunk),i);
  }
  return {tonal,percussive:input.map((x,i)=>x-tonal[i])};
}

export function clearVocalSpace(doc,g,bed,rate){
  const strength=g.AcousticIntelligence?.at(-1)?.transientTrim;
  if(!strength||!g.GlottalPhonationModel?.length)return;
  const {percussive}=textureSplit(bed);
  const envelope=new Float32Array(bed.length);
  for(const cue of g.GlottalPhonationModel){
    const take=doc.lmmiTakes?.[cue.id];
    if(!take?.phones)continue;
    let start=cue.start;
    for(const [phone,end] of take.phones){
      const stop=cue.start+end/take.rate;
      if(phone!=='pau'){
        for(let i=Math.max(0,Math.floor((start-.026)*rate));i<Math.min(bed.length,(stop+.095)*rate);i++){
          const weight=ease(1+(i/rate-start)/.026)*ease(1+(stop-i/rate)/.095);
          envelope[i]=Math.max(envelope[i],weight);
        }
      }
      start=stop;
    }
  }
  for(let i=0;i<bed.length;i++)bed[i]-=strength*envelope[i]*percussive[i];
}

export function expression(actor,doc,g,time){
  const amount=g.VisualIntelligence?.at(-1)?.eyeLead;
  if(!amount||!actor.rig)return actor;
  const curves={...actor.filmExpressions};
  function add(key,delta){
    const value=curves[key]?.length?curveAt(curves[key],time):0;
    curves[key]=[{time:0,value:clamp(value+amount*delta)}];
  }
  for(const cue of g.GlottalPhonationModel??[]){
    const take=doc.lmmiTakes?.[cue.id];
    if(cue.actorId!==actor.id||!take?.phones)continue;
    const t=time-cue.start,duration=take.phones.at(-1)[1]/take.rate;
    if(t<-.26||t>duration+.2)continue;
    const glance=ease((t+.26)/.065)*(1-ease((t+.11)/.11));
    add('Look out L',.38*glance);add('Look in R',.38*glance);
    const sing=cue.delivery==='singing';
    const phrase=ease(t/.29)*ease((duration-t)/.25);
    for(const side of ['L','R']){
      add('Lid '+side,sing?.15*phrase:0);
      add('Brow '+side,sing?0:.24*phrase*ease((t-duration+.74)/.26));
    }
    if(sing){
      add('Smile lift',.46*phrase);add('Cheek lift',.42*phrase);
    }
  }
  return {...actor,filmExpressions:curves};
}
