// Seeded original voice profiles, not speaker embeddings or gender inference.
import {newVoiceSketch,voiceIdentitySnapshot} from './lmmi-voice.mjs';
const spaces=Object.freeze({
  male:{foundation:'lower',pitch:[43,55],resonance:[.83,1.03],breath:[.06,.24],brightness:[.22,.65],vibrato:[.04,.22]},
  female:{foundation:'higher',pitch:[55,68],resonance:[1.02,1.24],breath:[.07,.28],brightness:[.28,.73],vibrato:[.04,.25]}
});
export function designOriginalVoice({family,seed,name}={}){
  if(!Object.prototype.hasOwnProperty.call(spaces,family)||!Number.isInteger(seed)||seed<1||seed>0xffffffff||
     typeof name!=='string'||!name.trim()||name.length>80)throw new Error('Choose voice family, uint32 seed and name');
  const space=spaces[family];let state=seed;
  // Integer mixing, independent deterministic draws.
  const draw=()=>{state=(state+0x6D2B79F5)|0;let z=state;z=Math.imul(z^z>>>15,z|1);z^=z+Math.imul(z^z>>>7,z|61);return ((z^z>>>14)>>>0)/4294967296;};
  const profile=newVoiceSketch(space.foundation);
  for(const key of ['pitch','resonance','breath','brightness','vibrato']){
    const [lo,hi]=space[key],v=lo+(hi-lo)*draw();
    profile[key]=key==='pitch'?Math.round(v):Math.round(v*1000)/1000;
  }
  profile.identity={id:'original-'+family+'-'+seed,revision:1,name:name.trim()};
  return voiceIdentitySnapshot(profile);
}
