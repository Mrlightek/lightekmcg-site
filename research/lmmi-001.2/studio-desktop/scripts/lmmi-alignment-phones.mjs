// Canonical pronunciation planning for offline corpus review. No new lexicon.
import {planSpeech} from '../web/lmmi-speech.mjs';
import {readFileSync} from 'node:fs';
const entries=JSON.parse(readFileSync(0,'utf8'));
const styles={
  'en-TT':{language:'en-tt',region:'trinidad'},'en-JM':{language:'en',region:'jamaica'},
  'en-DM':{language:'en',region:'dominica'},'ht-native':{language:'ht-native',region:'haiti'},
  'jam-native':{language:'jam-native',region:'jamaica'},'kweyol-dm-native':{language:'kweyol-dm-native',region:'dominica'}
};
const results=entries.map(({id,text,language,pronunciations})=>{
  try {
    if(!Object.hasOwn(styles,language))throw Error('Unsupported alignment language');
    if(typeof text!=='string'||!text.trim())throw Error('Missing transcript');
    // Digits may be spoken in a number of ways; do not hallucinate a transcript.
    if(/\p{N}/u.test(text))throw Error('Expand spoken numbers with a reviewed transcript');
    const plan=planSpeech({text,rate:1,delivery:'neutral',...styles[language],...(pronunciations?{pronunciations}:{})});
    const tokens=plan.segments.filter(s=>s.phone!=='REST').map(s=>({phone:s.phone,stress:s.stress,word_index:s.wordIndex,prior_ms:s.ms}));
    if(!tokens.length)throw Error('No phonemes');
    // Word boundaries may include a pause, even when punctuation is absent.
    const states=[{phone:'REST',stress:0,word_index:null,prior_ms:60,optional:true}];
    for(let i=0;i<tokens.length;i++){
      const t=tokens[i];states.push(t);
      if(i===tokens.length-1||tokens[i+1].word_index!==t.word_index)
        states.push({phone:'REST',stress:0,word_index:null,prior_ms: i===tokens.length-1?80:25,optional:true});
    }
    const words=[];
    for(const s of plan.segments.filter(s=>s.phone!=='REST')){
      if(!words.length||words[words.length-1].index!==s.wordIndex)words.push({index:s.wordIndex,text:s.word,phones:[]});
      words[words.length-1].phones.push(s.phone);
    }
    return {id,status:'candidate',states,words,estimated_words:plan.estimatedWords.length};
  } catch(e){return {id,status:'blocked',reason:e.message};}
});
process.stdout.write(JSON.stringify(results));
