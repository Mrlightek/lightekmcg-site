import {extendedVowels,extendedConsonants} from './lmmi-caribbean-phones.mjs';
import shard0 from './lmmi-lexicon/cmu-00.mjs';
import shard1 from './lmmi-lexicon/cmu-01.mjs';
import shard2 from './lmmi-lexicon/cmu-02.mjs';
import shard3 from './lmmi-lexicon/cmu-03.mjs';
import shard4 from './lmmi-lexicon/cmu-04.mjs';
import shard5 from './lmmi-lexicon/cmu-05.mjs';
import shard6 from './lmmi-lexicon/cmu-06.mjs';
import shard7 from './lmmi-lexicon/cmu-07.mjs';
import shard8 from './lmmi-lexicon/cmu-08.mjs';
import shard9 from './lmmi-lexicon/cmu-09.mjs';
import shard10 from './lmmi-lexicon/cmu-10.mjs';
import shard11 from './lmmi-lexicon/cmu-11.mjs';
import shard12 from './lmmi-lexicon/cmu-12.mjs';
import shard13 from './lmmi-lexicon/cmu-13.mjs';
const shards=[shard0,shard1,shard2,shard3,shard4,shard5,shard6,shard7,shard8,shard9,shard10,shard11,shard12,shard13];
// Local pronunciation data, not a voice model. See lmmi-lexicon/LICENSE.txt.
export const bundledVocabularyCount=124101;
let lexicon;
function entries(){
  if(!lexicon){
    lexicon=new Map();
    for(const shard of shards)for(const row of shard.split('\n')){
      const first=row.indexOf(' ');lexicon.set(row.slice(0,first),row.slice(first+1));
    }
    if(lexicon.size!==bundledVocabularyCount)throw new Error('Bundled pronunciation data is incomplete.');
  }
  return lexicon;
}
const vowels=new Set('AA AE AH AO EH ER IH IY UH UW AY AW EY OW OY'.split(' '));
const consonants=new Set('M N NG L R W Y F V TH DH S Z SH ZH HH P B T D K G CH JH'.split(' '));
for(const p of extendedVowels)vowels.add(p);
for(const p of extendedConsonants)consonants.add(p);
const wordShape=/^\p{L}+(?:'\p{L}+)*$/u;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function validatePronunciation(raw){
  if(typeof raw!=='string'||raw.length>180)throw new Error('Enter a bounded phoneme sequence.');
  const phones=raw.trim().toUpperCase().split(/\s+/);
  if(!phones.length||phones.length>40||!phones.every(p=>consonants.has(p)||(/[012]$/.test(p)&&vowels.has(p.slice(0,-1)))))
    throw new Error('Use supported LMMI phones, with vowel stress 0, 1 or 2.');
  return phones.join(' ');
}
export function normalizeOverrides(value){
  if(value===undefined)return Object.create(null);
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>20)
    throw new Error('Use up to 20 pronunciation corrections.');
  const result=Object.create(null);
  for(const [word,raw] of Object.entries(value)){
    if(!wordShape.test(word)||word.length>48||word!==word.normalize('NFC').toLowerCase())throw new Error('Invalid pronunciation correction word.');
    result[word]=validatePronunciation(raw);
  }
  return result;
}
export function parsePronunciationOverrides(text){
  const result=Object.create(null);
  if(typeof text!=='string'||text.length>4000)throw new Error('Pronunciation corrections exceed 4000 characters.');
  for(const line of text.split(/\r?\n/)){
    if(!line.trim())continue;
    const match=/^\s*(\p{L}+(?:'\p{L}+)*)\s*=\s*(.+)\s*$/iu.exec(line);
    if(!match||own(result,match[1].normalize('NFC').toLowerCase()))throw new Error('Use one unique word = PHONE PHONE line per correction.');
    result[match[1].normalize('NFC').toLowerCase()]=match[2];
  }
  return normalizeOverrides(result);
}
const small=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function numberWords(n){
  if(n<20)return [small[n]];
  if(n<100)return [tens[Math.floor(n/10)],...(n%10?numberWords(n%10):[])];
  if(n<1000)return [...numberWords(Math.floor(n/100)),'hundred',...(n%100?numberWords(n%100):[])];
  return [...numberWords(Math.floor(n/1000)),'thousand',...(n%1000?numberWords(n%1000):[])];
}
export function speechTokens(text){
  const normalized=text.toLowerCase().replace(/’/g,"'");
  // Reject rather than silently dropping unsupported characters or malformed apostrophes.
  if(/[^a-z0-9' ,.?!;:\-\t\n]/.test(normalized))throw new Error('Use English words, numbers and basic punctuation.');
  if(/(?:^|[^a-z])'|'(?:$|[^a-z])/.test(normalized))throw new Error('Use apostrophes inside words.');
  if(/[a-z]\d|\d[a-z]/.test(normalized))throw new Error('Separate words and numbers with spaces.');
  const grouped=normalized.replace(/\b\d{1,3}(?:,\d{3})+\b/g,n=>n.replace(/,/g,''));
  if(/\d,\d/.test(grouped))throw new Error('Use valid thousands separators or spaces.');
  const tokens=grouped.match(/[a-z]+(?:'[a-z]+)*|\d+(?:\.\d+)?|[,.?!;:\-]/g)??[];
  return tokens.flatMap(t=>{
    if(!/^\d/.test(t))return [t];
    const [integer,decimal]=t.split('.');
    if(integer.length>6||decimal?.length>6)throw new Error('Use numbers up to six digits; spell out longer numbers.');
    return [...(integer.length>1&&integer[0]==='0'?Array.from(integer,d=>small[Number(d)]):numberWords(Number(integer))),
      ...(decimal?['point',...Array.from(decimal,d=>small[Number(d)])]:[])];
  });
}
const digraphs=[['tion','SH AH0 N'],['sion','ZH AH0 N'],['ture','CH ER0'],['ough','AH F'],['eigh','EY'],['igh','AY'],['tch','CH'],['dge','JH'],
  ['ch','CH'],['sh','SH'],['th','TH'],['ph','F'],['ng','NG'],['ck','K'],['wh','W'],['qu','K W'],
  ['ee','IY'],['ea','IY'],['oo','UW'],['ai','EY'],['ay','EY'],['oa','OW'],['ow','AW'],['ou','AW'],
  ['oi','OY'],['oy','OY'],['au','AO'],['aw','AO'],['er','ER'],['ir','ER'],['ur','ER'],['ar','AA R'],['or','AO R']];
const letters={a:'AE',b:'B',c:'K',d:'D',e:'EH',f:'F',g:'G',h:'HH',i:'IH',j:'JH',k:'K',l:'L',m:'M',n:'N',o:'AA',p:'P',q:'K',r:'R',s:'S',t:'T',u:'AH',v:'V',w:'W',x:'K S',y:'Y',z:'Z'};
const longVowels={a:'EY',e:'IY',i:'AY',o:'OW',u:'UW'};
function rulePronunciation(word){
  let s=word.replace(/'/g,'');
  if(!s||s.length>48)throw new Error('Use words up to 48 letters.');
  s=s.replace(/^(kn|wr|gn)/,m=>m[1]);
  const phones=[];
  for(let i=0;i<s.length;){
    const rest=s.slice(i),c=s[i];
    if(c==='e'&&i===s.length-1&&i>1&&!/[aeiouy]/.test(s[i-1]))break;
    let match=digraphs.find(([g])=>rest.startsWith(g));
    if(match){phones.push(...match[1].split(' '));i+=match[0].length;continue;}
    let p=letters[c];
    if(longVowels[c]&&/^[aeiou][^aeiou]e$/.test(rest)&&rest.length===3)p=longVowels[c];
    if(c==='c'&&/[eiy]/.test(s[i+1]??''))p='S';
    if(c==='g'&&/[eiy]/.test(s[i+1]??''))p='JH';
    if(c==='y'&&i===s.length-1)p='IY';
    if(c==='s'&&i===s.length-1&&/[aeioubdgvlmnr]/.test(s[i-1]??''))p='Z';
    phones.push(...p.split(' '));i+=s[i+1]===c&&!/[aeiouy]/.test(c)?2:1;
  }
  // Predict stress conservatively; unknown names are not certified pronunciations.
  let stressed=false;
  const result=phones.map(p=>{
    if(!vowels.has(p))return p;
    const suffix=stressed?'0':'1';stressed=true;return p+suffix;
  });
  return validatePronunciation(result.join(' '));
}
export function resolvePronunciation(word,local,overrides){
  if(own(overrides,word))return {word,source:'correction',phones:overrides[word]};
  if(own(local,word))return {word,source:'lightek',phones:local[word]};
  const known=entries().get(word);
  if(known)return {word,source:'bundled',phones:known};
  // Possessives and productive contractions first, with an explicit estimate label.
  if(word.endsWith("'s")){
    const root=word.slice(0,-2),base=own(local,root)?local[root]:entries().get(root);
    if(base){const last=base.split(' ').at(-1).replace(/[012]$/,'');
      return {word,source:'estimated',phones:base+(['S','Z','SH','ZH','CH','JH'].includes(last)?' IH0 Z':['P','T','K','F','TH'].includes(last)?' S':' Z')};}
  }
  return {word,source:'estimated',phones:rulePronunciation(word)};
}
