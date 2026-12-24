// Experimental grapheme-to-phone rules from public orthography/phonology
// references (see docs/lmmi-vocal-intelligence.md). No copied lexicon or audio.
// All automatic outputs require listening review. Unsupported spellings fail.
import {extendedVowels} from './lmmi-caribbean-phones.mjs';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const vowel=new Set([...extendedVowels,'AY','AW']);
const consonants={b:'B',d:'D',f:'F',g:'G',h:'HH',k:'K',l:'L',m:'M',n:'N',p:'P',s:'S',t:'T',v:'V',w:'W',y:'Y',z:'Z'};
const creoleOral={a:'AOPEN','à':'AOPEN','è':'EOPEN','ò':'OOPEN',i:'IBASE',o:'OMID'};
const jamVowels={aa:'ALONG',ii:'ILONG',uu:'ULONG',ie:'JIE',uo:'JUO',ai:'AY',ou:'JOU',a:'AOPEN',e:'EOPEN',i:'ISHORT',o:'OMID',u:'USHORT'};
const jamNasal={AOPEN:'ANAS',ALONG:'ANLONG',EOPEN:'ENAS',ISHORT:'INAS',ILONG:'INLONG',OMID:'ONAS',USHORT:'UNAS',ULONG:'UNLONG'};
export const ruleLanguages=Object.freeze(['ht-native','kweyol-dm-native','jam-native']);
export function caribbeanPronunciation(word,language){
  if(!ruleLanguages.includes(language)||typeof word!=='string'||word.length>48||!/^\p{L}+$/u.test(word))throw new Error('Add a pronunciation correction for: '+word);
  const jamaican=language==='jam-native',haitian=language==='ht-native',phones=[];
  const oral=jamaican?jamVowels:{...creoleOral,...(haitian?{e:'EMID'}:{'é':'EMID'})};
  const nasal=haitian?{an:'ANAS',en:'ENAS',on:'ONOPEN'}:{an:'ANAS',en:'ECLNAS',on:'ONAS'};
  const digraphs=jamaican?{ch:'CH',sh:'SH',zh:'ZH',ng:'NG'}:haitian?{ch:'SH',ou:'UBASE'}:{ch:'SH',dj:'JH',tj:'CH',ng:'NG',ou:'UBASE'};
  for(let i=0;i<word.length;){
    const pair=word.slice(i,i+2),c=word[i],after=word[i+2]??'';
    // French-lexifier spelling: a nasal digraph before another vowel can
    // be an oral vowel + onset n. Explicit corrections cover exceptions.
    if(!jamaican&&own(nasal,pair)&&!/[aeiouéèòà]/.test(after)){
      phones.push(nasal[pair]);i+=2;continue;
    }
    if(own(digraphs,pair)){phones.push(digraphs[pair]);i+=2;continue;}
    if(jamaican&&pair==='hn'){
      const prior=phones.at(-1);
      if(!own(jamNasal,prior))throw new Error('Add a pronunciation correction for: '+word);
      phones[phones.length-1]=jamNasal[prior];i+=2;continue;
    }
    if(jamaican&&own(oral,pair)){phones.push(oral[pair]);i+=2;continue;}
    if(own(oral,c)){phones.push(oral[c]);i++;continue;}
    if(c==='j'){phones.push(jamaican?'JH':'ZH');i++;continue;}
    if(c==='r'){
      phones.push(haitian?(/^(?:o|ò|ou)/.test(word.slice(i+1))?'W':'UVR'):'R');i++;continue;
    }
    if(own(consonants,c)){phones.push(consonants[c]);i++;continue;}
    throw new Error('Add a pronunciation correction for: '+word);
  }
  if(!phones.length||phones.length>40)throw new Error('Add a pronunciation correction for: '+word);
  // Bounded generic planning heuristic, not a claim of native stress.
  let stressAt=-1;
  for(let i=0;i<phones.length;i++)if(vowel.has(phones[i])){stressAt=i;if(jamaican)break;}
  return {word,source:'caribbean_rule_estimate',phones:phones.map((p,i)=>vowel.has(p)?p+(i===stressAt?'1':'0'):p).join(' '),language};
}
// Opt-in Trinidad English vowel study. A deliberately narrow transformation
// (FACE/GOAT monophthongs), not a regional identity inferred from a label.
// Explicit user corrections and Lightek-specific names remain untouched.
export function trinidadVowelStudy(entry){
  if(!['bundled','lightek','estimated'].includes(entry.source)||entry.word==='lightek')return entry;
  const phones=entry.phones.replace(/\b(EY|OW)([012])\b/g,(_,v,s)=>(v==='EY'?'ELONG':'OLONG')+s);
  return phones===entry.phones?entry:{...entry,source:'caribbean_vowel_study',basePhones:entry.phones,phones};
}
