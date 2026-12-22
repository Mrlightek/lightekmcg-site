import {applyLearnedProsody} from './lmmi-learned-prosody.mjs';
import {extendedVowel} from './lmmi-caribbean-phones.mjs';
import {ruleLanguages,caribbeanPronunciation,trinidadVowelStudy} from './lmmi-caribbean-language.mjs';
import {speakingStyle,speechCadences,phoneticStudyTokens,isSpeechWord} from './lmmi-speaking-style.mjs';
import {anatomyRevision,articulatorTarget,blendArticulators,tractAreas,tractSectionCount,createTractGuide,advanceAirPressure} from './lmmi-vocal-anatomy.mjs';
import {bundledVocabularyCount,normalizeOverrides,speechTokens,resolvePronunciation,validatePronunciation} from './lmmi-pronunciation.mjs';
// Original, bounded English source/filter speech research. No samples, models, OS voice,
// network, or borrowed speaker identity. Local pronunciation data is licensed separately.
const vowels={
  AA:[730,1090,2440],AE:[660,1720,2410],AH:[520,1190,2390],AO:[570,840,2410],
  EH:[530,1840,2480],ER:[490,1350,1690],IH:[390,1990,2550],IY:[270,2290,3010],
  UH:[440,1020,2240],UW:[300,870,2240]
};
const internalGlides={AY:['AA','IY'],AW:['AA','UW'],EY:['EH','IY'],OW:['AO','UW'],OY:['AO','IY']};
const sonorants={M:[250,1050,2200],N:[300,1550,2500],NG:[300,1900,2600],L:[400,1300,2600],
  R:[360,1250,1700],W:[300,750,2200],Y:[300,2200,3000]};
const frics={F:[1400,.28,0],V:[1400,.22,.50],TH:[2200,.24,0],DH:[2200,.20,.52],
  S:[5800,.42,0],Z:[5200,.35,.45],SH:[3200,.38,0],ZH:[3200,.32,.48],HH:[1000,.20,0],UVR:[1100,.18,.62]};
const stops={P:[1300,0],B:[1300,.3],T:[4300,0],D:[4300,.3],K:[2600,0],G:[2600,.3],CH:[3300,0],JH:[3300,.25]};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// Author-reviewed phonetic spellings; stress 1 = primary, 0 = unstressed.
// Lightek-specific pronunciations take priority over the bundled dictionary.
const dictionary=Object.freeze({
  a:'AH0',about:'AH0 B AW1 T',again:'AH0 G EH1 N',all:'AO1 L',am:'AE1 M',an:'AE0 N',
  and:'AE0 N D',are:'AA1 R',as:'AE0 Z',at:'AE1 T',away:'AH0 W EY1',back:'B AE1 K',
  be:'B IY1',beautiful:'B Y UW1 T AH0 F AH0 L',because:'B IH0 K AO1 Z',believe:'B IH0 L IY1 V',
  big:'B IH1 G',blue:'B L UW1',bring:'B R IH1 NG',build:'B IH1 L D',can:'K AE1 N',
  change:'CH EY1 N JH',choose:'CH UW1 Z',clear:'K L IH1 R',come:'K AH1 M',create:'K R IY0 EY1 T',
  day:'D EY1',deep:'D IY1 P',do:'D UW1',dream:'D R IY1 M',dreams:'D R IY1 M Z',
  every:'EH1 V R IY0',feel:'F IY1 L',find:'F AY1 N D',first:'F ER1 S T',for:'F AO1 R',
  free:'F R IY1',friend:'F R EH1 N D',from:'F R AH0 M',get:'G EH1 T',give:'G IH1 V',
  go:'G OW1',good:'G UH1 D',great:'G R EY1 T',grow:'G R OW1',happy:'HH AE1 P IY0',
  have:'HH AE1 V',hear:'HH IH1 R',hello:'HH AH0 L OW1',help:'HH EH1 L P',here:'HH IH1 R',
  home:'HH OW1 M',hope:'HH OW1 P',how:'HH AW1',i:'AY1',in:'IH0 N',is:'IH0 Z',
  it:'IH0 T',its:'IH0 T S',"it's":'IH0 T S',just:'JH AH1 S T',keep:'K IY1 P',
  know:'N OW1',let:'L EH1 T',"let's":'L EH1 T S',life:'L AY1 F',light:'L AY1 T',
  lightek:'L AY1 T EH0 K',like:'L AY1 K',listen:'L IH1 S AH0 N',live:'L IH1 V',
  long:'L AO1 NG',look:'L UH1 K',love:'L AH1 V',make:'M EY1 K',me:'M IY1',
  more:'M AO1 R',morning:'M AO1 R N IH0 NG',music:'M Y UW1 Z IH0 K',my:'M AY1',
  name:'N EY1 M',new:'N UW1',night:'N AY1 T',no:'N OW1',not:'N AA1 T',
  now:'N AW1',of:'AH0 V',on:'AA1 N',one:'W AH1 N',only:'OW1 N L IY0',
  original:'AH0 R IH1 JH AH0 N AH0 L',our:'AW1 R',out:'AW1 T',own:'OW1 N',
  people:'P IY1 P AH0 L',play:'P L EY1',please:'P L IY1 Z',power:'P AW1 ER0',
  ready:'R EH1 D IY0',real:'R IY1 L',rise:'R AY1 Z',say:'S EY1',see:'S IY1',
  share:'SH EH1 R',she:'SH IY1',show:'SH OW1',sing:'S IH1 NG',so:'S OW1',
  song:'S AO1 NG',sound:'S AW1 N D',speak:'S P IY1 K',start:'S T AA1 R T',
  story:'S T AO1 R IY0',studio:'S T UW1 D IY0 OW0',take:'T EY1 K',tell:'T EH1 L',
  thank:'TH AE1 NG K',that:'DH AE1 T',the:'DH AH0',their:'DH EH1 R',them:'DH EH1 M',
  there:'DH EH1 R',they:'DH EY1',this:'DH IH1 S',time:'T AY1 M',to:'T UW0',
  today:'T AH0 D EY1',together:'T AH0 G EH1 DH ER0',tomorrow:'T AH0 M AA1 R OW0',
  true:'T R UW1',up:'AH1 P',us:'AH1 S',use:'Y UW1 Z',very:'V EH1 R IY0',
  voice:'V OY1 S',voices:'V OY1 S IH0 Z',want:'W AA1 N T',was:'W AH0 Z',
  way:'W EY1',we:'W IY1',welcome:'W EH1 L K AH0 M',well:'W EH1 L',
  what:'W AH1 T',when:'W EH1 N',where:'W EH1 R',who:'HH UW1',why:'W AY1',
  will:'W IH1 L',with:'W IH1 TH',word:'W ER1 D',work:'W ER1 K',world:'W ER1 L D',
  yes:'Y EH1 S',you:'Y UW1',your:'Y AO1 R'
});
export const speechVocabulary=Object.freeze(Object.keys(dictionary).sort());
export const speechDictionarySize=bundledVocabularyCount;
export const speechDeliveries=Object.freeze(['neutral','warm','energetic','calm','joyful','concerned','firm']);
export const defaultSpeechText='Hello. Welcome to Lightek Studio.';
export function planSpeech(speech,basePitch=54){
  if(!speech||typeof speech!=='object'||Array.isArray(speech)||Object.keys(speech).some(k=>!['text','rate','delivery','pronunciations','region','language','cadence'].includes(k))||
    !['text','rate','delivery'].every(k=>own(speech,k))||typeof speech.text!=='string'||
    !speech.text.trim()||speech.text.length>240||!Number.isFinite(speech.rate)||speech.rate<.75||speech.rate>1.3||
    !speechDeliveries.includes(speech.delivery)||!Number.isFinite(basePitch)||basePitch<36||basePitch>76)
    throw new Error('Choose up to 240 characters of speech, a supported delivery and a rate from 0.75–1.3.');
  const style=speakingStyle(speech), cadence=speechCadences[style.cadence],english=style.language==='en'||style.language==='en-tt',native=ruleLanguages.includes(style.language);
  const tokens=english?speechTokens(speech.text):phoneticStudyTokens(speech.text),overrides=normalizeOverrides(speech.pronunciations);
  const words=tokens.filter(isSpeechWord);
  if(!words.length||words.length>32)throw new Error('Use 1–32 words per speech study after number expansion.');
  const missing=english||native?[]:[...new Set(words.filter(word=>!own(overrides,word)))];
  if(missing.length)throw new Error('Add an explicit phonetic approximation for: '+missing.join(', '));
  const pronunciation=words.map(word=>{
    if(english){
      const entry=resolvePronunciation(word,dictionary,overrides);
      return style.language==='en-tt'?trinidadVowelStudy(entry):entry;
    }
    if(own(overrides,word))return {word,source:'authored_phonetic_study',phones:overrides[word]};
    return caribbeanPronunciation(word,style.language);
  });
  const estimates=[...new Set(pronunciation.filter(p=>['estimated','caribbean_rule_estimate','caribbean_vowel_study'].includes(p.source)).map(p=>p.word))];
  // [intonation depth, pitch offset, energy, duration, pause duration].
  const contour={neutral:[1,0,1,1,1],warm:[.85,-.4,.97,1.02,1],energetic:[1.5,1,1.12,.94,.85],calm:[.65,-.7,.9,1.1,1.25],
    joyful:[1.8,1.7,1.13,.95,.87],concerned:[1.25,-.45,.85,1.12,1.3],firm:[.85,-.8,1.16,1.03,.95]}[speech.delivery];
  const weakWords=new Set(['a','an','the','to','of','and','in','for','is','it','as','at','on','or','that']);
  const reductions={a:'AH0',an:'AH0 N',the:'DH AH0',to:'T AH0',of:'AH0 V',and:'AH0 N D',for:'F ER0',can:'K AH0 N',as:'AH0 Z',at:'AH0 T',that:'DH AH0 T'};
  const segments=[];let time=0,wordIndex=0,phraseWord=0;
  const push=(phone,ms,pitch,pitchEnd,stress,word,gain,wordIndex=null)=>{
    ms=Math.max(1,Math.round(ms/speech.rate));
    segments.push({phone,startMs:time,ms,pitch:clamp(pitch,36,76),pitchEnd:clamp(pitchEnd,36,76),stress,word,gain,wordIndex});time+=ms;
  };
  for(let i=0;i<tokens.length;i++){
    const token=tokens[i];
    if(!isSpeechWord(token)){
      const pause=token==='-'?45:token===','?145:token===';'||token===':'?185:245;
      // Collapse consecutive punctuation to one pause rather than stack silence.
      if(segments.length&&segments.at(-1).phone!=='REST')push('REST',pause*contour[4]*cadence.pause,basePitch,basePitch,0,null,0);
      if(token!=='-')phraseWord=0;
      continue;
    }
    const entry=pronunciation[wordIndex];
    const next=tokens[i+1],terminal=!next||/[.?!]/.test(next),boundary=terminal||/[,;:]/.test(next??'');
    const question=next==='?',exclamation=next==='!',weak=style.language==='en'&&cadence.reduction&&(weakWords.has(token)||token==='can')&&!boundary&&entry.source!=='correction';
    const reduced=weak&&own(reductions,token)&&!(token==='the'&&/^[aeiou]/.test(next??''));
    entry.spokenPhones=reduced?reductions[token]:entry.phones;
    const phones=validatePronunciation(entry.spokenPhones).split(' ');
    let lastVowel=-1;
    for(let j=0;j<phones.length;j++)if(/[012]$/.test(phones[j]))lastVowel=j;
    phones.forEach((raw,j)=>{
      const phone=raw.replace(/[012]$/,''),stress=Number(raw.match(/[012]$/)?.[0]??0),extended=extendedVowel(phone),voiced=!!extended||own(vowels,phone)||own(internalGlides,phone);
      if(!voiced&&!own(sonorants,phone)&&!own(frics,phone)&&!own(stops,phone))throw new Error('Unimplemented pronunciation token: '+phone);
      const stressed=stress===1&&!weak;
      const duration=(voiced?(stressed?132:stress===2?110:weak?65:84):own(sonorants,phone)?68:own(frics,phone)?82:63)*
        (boundary&&j===lastVowel?1.3:1)*contour[3]*
        (voiced&&stress===0&&!boundary?.88:1)*(voiced?(stress===1?cadence.stress:cadence.unstressed):cadence.consonant)*(extended?.length??1);
      const decline=Math.min(2.3,phraseWord*.32),accent=stressed?2.25:stress===2?.85:0;
      const base=basePitch+contour[1]+contour[0]*cadence.contour*(accent-decline);
      const end=base+contour[0]*cadence.contour*(j===lastVowel&&terminal?(question?3.5:exclamation?-3.1:-2.4):stressed?-.65:0);
      push(phone,duration,base,end,stress,token,Math.min(1.25,contour[2]*(stressed?1:weak?.72:voiced?.86:.93)*(exclamation?1.08:1)),wordIndex);
    });
    phraseWord++;wordIndex++;
  }
  if(time>16000)throw new Error('Speech study exceeds 16 seconds; use a shorter line.');
  // Articulator endpoints are derived, not an independently editable timeline.
  for(const segment of segments){
    segment.articulation={start:articulatorTarget(segment.phone,0),end:articulatorTarget(segment.phone,1)};
  }
  return {version:7,anatomyRevision,speakingStyle:style,text:speech.text,durationMs:time,segments,pronunciation,estimatedWords:estimates};
}
const hz=24000;
const defaultFormants=[500,1500,2500];
const nasals=new Set(['M','N','NG']);
const sibilants=new Set(['S','Z','SH','ZH','CH','JH']);
const lerp=(a,b,t)=>a+(b-a)*t;
function target(phone,progress){
  const ext=extendedVowel(phone,progress);
  if(ext)return {formants:ext.formants,voice:1,noise:.009,band:1800,nasal:ext.nasal,oral:1-.38*ext.nasal};
  if(own(internalGlides,phone)){
    const [a,b]=internalGlides[phone].map(p=>vowels[p]);
    const t=clamp((progress-.18)/.82,0,1);
    return {formants:a.map((f,i)=>lerp(f,b[i],t)),voice:1,noise:.012,band:1800,nasal:0,oral:1};
  }
  if(own(vowels,phone))return {formants:vowels[phone],voice:1,noise:.009,band:1800,nasal:0,oral:1};
  if(own(sonorants,phone))return {formants:sonorants[phone],voice:.85,noise:.008,band:1800,nasal:nasals.has(phone)?.72:0,oral:nasals.has(phone)?.38:.82};
  if(own(frics,phone)){
    const [band,noise,voice]=frics[phone];
    return {formants:defaultFormants,voice,noise,band,nasal:0,oral:voice?.55:0};
  }
  if(own(stops,phone)){
    const [band,voice]=stops[phone],affricate=phone==='CH'||phone==='JH';
    const release=affricate?.45:.64;
    const attack=clamp((progress-release)*32,0,1);
    const burst=progress<release?0:attack*Math.exp(-(affricate?3.5:12)*(progress-release));
    return {formants:defaultFormants,voice:voice*(progress<release?.32:.65),noise:burst*(affricate?.54:.75),band,nasal:0,oral:progress<release?.035:.35};
  }
  return {formants:defaultFormants,voice:0,noise:0,band:1800,nasal:0,oral:0};
}
// Original deterministic source/filter approximation. Separate oral, nasal and
// turbulent paths; short stop closures are not voiced vowel crossfades.
export function renderSpeech(speech,profile,learnedModel=null){
  for(const [key,min,max] of [['pitch',36,76],['resonance',.75,1.3],['breath',0,.5],['brightness',0,1],['vibrato',0,1]])
    if(!Number.isFinite(profile?.[key])||profile[key]<min||profile[key]>max)throw new Error('Invalid speech profile: '+key);
  let plan=planSpeech(speech,profile.pitch);
  if(profile.contour?.length){
    const contour=profile.contour;
    const offset=t=>contour[Math.round(t/plan.durationMs*(contour.length-1))];
    for(const s of plan.segments){
      s.pitch+=offset(s.startMs);
      s.pitchEnd+=offset(s.startMs+s.ms);
    }
  }
  if(learnedModel!==null){
    const style=plan.speakingStyle, language=style.language==='en'?
      ({trinidad:'en-TT',jamaica:'en-JM',dominica:'en-DM'}[style.region]??'en'):
      style.language==='en-tt'?'en-TT':style.language;
    plan=applyLearnedProsody(plan,learnedModel,language,profile.pitch,{rate:speech.rate});
  }
  const pcm=new Float32Array(plan.durationMs*24);
  let phase=0,seed=0x5c51ac12,smoothPitch=profile.pitch,cursor=0,lastGlottal=0,dcIn=0,dcOut=0,smoothGain=0;
  let previous=[0,0,0],older=[0,0,0],a=[0,0,0],b=[0,0,0],gain=[0,0,0];
  let smoothed=[500,1500,2500],prevTarget=target('REST',0),nasal1=0,nasal2=0,noise1=0,noise2=0;
  const sections=tractSectionCount(profile.resonance),guide=createTractGuide(sections);
  let previousShape=articulatorTarget('REST'),pressure=0,lastFlow=0,openingArea=.5;
  // Clarity-first formant bank. The earlier smooth glottal pulse overpowered
  // the higher resonances, leaving most of the speech as low-frequency buzz.
  const harmonicCount=64, harmonicWeights=new Float64Array(harmonicCount), desired=new Float64Array(harmonicCount);
  const bw=[100,155,240],weights=[1,.85,.53];
  const radii=bw.map(w=>Math.exp(-Math.PI*w/hz));
  const nr=Math.exp(-Math.PI*105/hz),na=2*nr*Math.cos(2*Math.PI*260*profile.resonance/hz),nb=-nr*nr;
  const ng=(1-nr)*2*Math.sin(2*Math.PI*260*profile.resonance/hz);
  for(let index=0;index<plan.segments.length;index++){
    const segment=plan.segments[index],following=plan.segments[index+1],count=segment.ms*24;
    const next=following?target(following.phone,0):null;
    if(segment.phone==='REST'){
      // A true pause, with all filter memories reset at its boundary.
      previous.fill(0);older.fill(0);nasal1=nasal2=noise1=noise2=dcIn=dcOut=smoothGain=lastGlottal=0;
      prevTarget=target('REST',0);guide.reset();previousShape=articulatorTarget('REST');pressure=0;lastFlow=0;harmonicWeights.fill(0);cursor+=count;continue;
    }
    const closure=own(stops,segment.phone),afterPause=index===0||plan.segments[index-1].phone==='REST';
    let noiseA=0,noiseB=0,noiseG=0;
    let shape=segment.articulation.start;
    for(let j=0;j<count;j++){
      const pos=j/count,t=target(segment.phone,pos),blend=Math.min(1,j/(closure?48:216));
      if(next&&t.voice>.5&&next.voice>.5){
        const anticipation=Math.max(0,(pos-.65)/.35)*.35;
        t.formants=t.formants.map((f,k)=>lerp(f,next.formants[k],anticipation));
        t.nasal=lerp(t.nasal,next.nasal,anticipation*.6);
      }
      const voice=lerp(prevTarget.voice,t.voice,blend),noise=lerp(prevTarget.noise,t.noise,blend);
      const nasal=lerp(prevTarget.nasal,t.nasal,blend),oral=lerp(prevTarget.oral,t.oral,blend);
      const time=(cursor+j)/hz;
      const pitch=lerp(segment.pitch,segment.pitchEnd,pos)+profile.vibrato*.18*Math.sin(2*Math.PI*5*time)+.07*Math.sin(2*Math.PI*1.7*time);
      smoothPitch+=(pitch-smoothPitch)*.005;
      const f0=440*Math.pow(2,(smoothPitch-69)/12)*(1+.002*Math.sin(2*Math.PI*13.7*time));
      phase=(phase+f0/hz)%1;
      // Asymmetric smooth pulse: longer opening, quicker closing, soft spectral tilt.
      const opening=.60-profile.brightness*.19,peak=opening*.64;
      const glottal=phase<peak?.5-.5*Math.cos(Math.PI*phase/peak):phase<opening?.5+.5*Math.cos(Math.PI*(phase-peak)/(opening-peak)):0;
      seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
      const random=(seed>>>0)/2147483648-1;
      const derivative=(glottal-lastGlottal)*5;lastGlottal=glottal;
      const excitation=((glottal-.5*opening)*.72+derivative*(.22+profile.brightness*.19))*voice;
      if(j%12===0){
        shape=blendArticulators(previousShape,articulatorTarget(segment.phone,pos),Math.min(1,j/(closure?72:240)));
        if(following&&t.voice>.5&&next.voice>.5)shape=blendArticulators(shape,following.articulation.start,Math.max(0,(pos-.65)/.35)*.25);
        const areas=tractAreas(shape,sections);
        guide.setAreas(areas);
        openingArea=clamp(Math.min(...areas)/1.1+shape.velum*.7,0,1);
      }
      const air=advanceAirPressure(pressure,openingArea,Math.min(1,segment.gain*.85));
      pressure=air.pressure;
      const releaseFlow=Math.max(0,air.flow-lastFlow);lastFlow=air.flow;
      // Existing formants retain intelligibility anchors; geometry contributes
      // bounded radiated tract coloration, without replacing the entire renderer.
      const guideInput=excitation*(.65+.35*air.flow);
      const tractWave=(guide.step(guideInput)+guide.step(guideInput))*.5;
      let sum=0;
      if(j%12===0){
        for(let k=0;k<3;k++){
          smoothed[k]+=(t.formants[k]*profile.resonance-smoothed[k])*.30;
          const r=radii[k];a[k]=2*r*Math.cos(2*Math.PI*smoothed[k]/hz);b[k]=-r*r;
          gain[k]=(1-r)*2*Math.sin(2*Math.PI*smoothed[k]/hz)*weights[k];
        }
        // Distinct place-of-articulation noise spectra rather than one shared noise mix.
        const f=clamp(t.band*profile.resonance,350,8000),width=sibilants.has(segment.phone)?1400:1800;
        const r=Math.exp(-Math.PI*width/hz);
        noiseA=2*r*Math.cos(2*Math.PI*f/hz);noiseB=-r*r;noiseG=(1-r)*2*Math.sin(2*Math.PI*f/hz);
      }
      for(let k=0;k<3;k++){
        const y=gain[k]*(excitation+random*profile.breath*.035*voice)+a[k]*previous[k]+b[k]*older[k];
        older[k]=previous[k];previous[k]=y;sum+=y;
      }
      const ny=ng*excitation+na*nasal1+nb*nasal2;nasal2=nasal1;nasal1=ny;
      const turbulent=noiseG*random+noiseA*noise1+noiseB*noise2;noise2=noise1;noise1=turbulent;
      const fadeIn=afterPause?Math.min(1,j/180):1;
      const fadeOut=!following||following.phone==='REST'?Math.min(1,(count-j-1)/300):1;
      smoothGain+=(segment.gain-smoothGain)*.008;
      // Explicitly distribute acoustic energy at F1/F2/F3 instead of hoping
      // a low-pass glottal pulse excites them. Smooth coefficients continuously,
      // normalize each peak across available harmonics, and retain phase.
      const nasalCoupling=.75*nasal+.25*shape.velum;
      if(j%12===0){
        const peakLevels=[1,.72,.40], peakWidths=[115,165,230];
        desired.fill(0);
        for(let k=0;k<3;k++){
          const center=smoothed[k], width=Math.max(peakWidths[k],f0*.48);
          let energy=0;
          for(let h=1;h<=harmonicCount;h++){
            const f=h*f0;
            if(f>6500)break;
            const w=Math.exp(-.5*((f-center)/width)**2);
            energy+=w*w;
          }
          const scale=peakLevels[k]*(k===0?1: .77+.46*profile.brightness)/Math.sqrt(Math.max(.025,energy));
          for(let h=1;h<=harmonicCount;h++){
            const f=h*f0;if(f>6500)break;
            desired[h-1]+=scale*Math.exp(-.5*((f-center)/width)**2);
          }
        }
        for(let h=0;h<harmonicCount;h++){
          const f=(h+1)*f0;
          desired[h]=f>6500?0:desired[h]*(1-.29*nasalCoupling)+nasalCoupling*.42*Math.exp(-.5*((f-260)/Math.max(100,f0*.5))**2)+.075/(h+1);
        }
      }
      let tone=0;
      const angle=2*Math.PI*phase, sin1=Math.sin(angle),cos1=Math.cos(angle);
      let sh=sin1,ch=cos1;
      for(let h=0;h<harmonicCount;h++){
        harmonicWeights[h]+=(desired[h]-harmonicWeights[h])*.035;
        if((h+1)*f0>6800)continue;
        tone+=sh*harmonicWeights[h];
        const newSin=sh*cos1+ch*sin1;
        ch=ch*cos1-sh*sin1;sh=newSin;
      }
      // A small tract component retains pressure/geometry cues but cannot
      // swamp the deliberately audible spectral peaks.
      const harmonicVoice=tone*.21*voice*(.25+.75*oral);
      
      const drive=.85+.3*pressure;
      const signal=((harmonicVoice+sum*.10*oral+tractWave*.055*oral*(1-shape.velum*.5)+ny*.18*nasalCoupling+excitation*.025*(oral+.4*nasal))*drive+turbulent*noise*2.0*(1+Math.min(.3,releaseFlow*8))+random*profile.breath*.018*voice)*smoothGain;
      const ac=signal-dcIn+.995*dcOut;dcIn=signal;dcOut=ac;
      pcm[cursor+j]=Math.tanh(ac*1.4)*.85*fadeIn*fadeOut;
    }
    prevTarget=target(segment.phone,1);previousShape=segment.articulation.end;cursor+=count;
  }
  return {plan,pcm};
}
