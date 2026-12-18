// Regional identity and actual cadence are deliberately independent.
// Regional labels are research targets, not certified accent presets.
export const speechRegions=Object.freeze({
  general:'General English', 'african-american':'African American', trinidad:'Trinidad & Tobago',
  jamaica:'Jamaica', haiti:'Haiti', dominica:'Dominica', british:'British', custom:'Custom'
});
export const speechLanguages=Object.freeze({en:'English',ht:'Haitian Creole (phonetic study)', 'kweyol-dm':'Dominican Kwéyòl (phonetic study)', 'ht-native':'Haitian Creole (spelling study)', 'kweyol-dm-native':'Dominican Kwéyòl (spelling study)', 'jam-native':'Jamaican Patwa (Cassidy-JLU spelling study)', 'en-tt':'Trinidad English (vowel study)'});
export const speechCadences=Object.freeze({
  balanced:Object.freeze({label:'Balanced',stress:1,unstressed:1,consonant:1,pause:1,contour:1,reduction:true}),
  even:Object.freeze({label:'Even syllables',stress:.86,unstressed:1.34,consonant:1,pause:.92,contour:.8,reduction:false}),
  expressive:Object.freeze({label:'Expressive rhythm',stress:1.17,unstressed:.87,consonant:1,pause:1.12,contour:1.34,reduction:true}),
  deliberate:Object.freeze({label:'Deliberate phrasing',stress:1.08,unstressed:1.14,consonant:1.1,pause:1.24,contour:.85,reduction:false})
});
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
export function speakingStyle(speech){
  const {region='general',language='en',cadence='balanced'}=speech;
  if(!own(speechRegions,region)||!own(speechLanguages,language)||!own(speechCadences,cadence))
    throw new Error('Choose a supported regional research profile, language and cadence.');
  return {region,language,cadence,revision:1,regionalStatus:region==='general'?'general_english':'unreviewed',languageStatus:language==='en'?'english_dictionary':language==='en-tt'?'trinidad_vowels_unreviewed':language.endsWith('-native')?'orthography_estimate':'explicit_phones_only'};
}
// The current acoustic inventory remains English ARPABET. Non-English mode
// accepts authored phonetic approximations; no English G2P or numeric expansion.
export function phoneticStudyTokens(text){
  const normalized=text.normalize('NFC').toLowerCase().replace(/’/g,"'");
  if(/[^\p{L}' ,.?!;:\-\t\n]/u.test(normalized)||/(?:^|[^\p{L}])'|'(?:$|[^\p{L}])/u.test(normalized))
    throw new Error('Phonetic studies accept words and punctuation; spell out numbers.');
  return normalized.match(/\p{L}+(?:'\p{L}+)*|[,.?!;:\-]/gu)??[];
}
export const isSpeechWord=t=>/^\p{L}/u.test(t);
