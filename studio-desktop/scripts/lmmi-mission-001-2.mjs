// Local engineering evidence only; no runtime Dispatch, listening or founder approval.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {newVoiceSketch,voiceSketchWav,voiceIdentitySnapshot} from '../web/lmmi-voice.mjs';
import {planSpeech,speechVocabulary,speechDictionarySize,defaultSpeechText} from '../web/lmmi-speech.mjs';
const out=process.argv[2];
if(!out||process.argv.length!==3)throw new Error('Usage: node studio-desktop/scripts/lmmi-mission-001-2.mjs NEW_OUTPUT_DIRECTORY');
const check=['lmmi-mission-001-2.mjs','lmmi-mission-001-2-pronunciation.mjs','lmmi-mission-001-2-acoustics.mjs','lmmi-mission-001-2-anatomy.mjs','lmmi-mission-001-2-dialects.mjs','lmmi-mission-001-2-caribbean.mjs','lmmi-mission-001-2-clarity.mjs','lmmi-mission-001-2-recorded.mjs'].map(file=>execFileSync(process.execPath,[fileURLToPath(new URL('../test/'+file,import.meta.url))],{encoding:'utf8',timeout:60000}).trim()).join('\n');
await mkdir(out);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const receipt={mission:'LMMI-001',gate:'001.2F-procedural-regression',status:'engineering_checks_passed',quality:'founder_intelligibility_failed',prior_founder_intelligibility:'failed',speech_plan_version:7,vocal_anatomy_revision:2,
  founder_accepted:false,mac_compatibility:'not_verified',network_required:false,vocabulary_count:speechDictionarySize,lightek_priority_entries:speechVocabulary.length,
  lexicon_source:"https://github.com/cmusphinx/cmudict/tree/74790861f652b15e4ac49015a90074ad62a27690",
  host:{platform:process.platform,arch:process.arch,node:process.version},check,source_sha256:{},artifacts:[],
  limitations:['English dictionary plus experimental Haitian, Dominican and Jamaican spelling-to-phone rules, opt-in Trinidad vowel study. No verified language accent, stress, speaker or naturalness; explicit-phone mode remains available.',
    'Clarity-first harmonic formant synthesis with bounded tract contribution, not verified natural human voice or intelligible open vocabulary TTS quality.',
    'Identity snapshots are portable project assets, not a shared global artist registry.',
    'Audition/export only; no automatic cast, dialogue take, singing or rap integration.']};
for(const path of ['web/lmmi-speech.mjs','web/lmmi-speaking-style.mjs','web/lmmi-caribbean-phones.mjs','web/lmmi-caribbean-language.mjs','web/lmmi-vocal-anatomy.mjs','web/lmmi-pronunciation.mjs','web/lmmi-lexicon/LICENSE.txt',...Array.from({length:14},(_,i)=>'web/lmmi-lexicon/cmu-'+String(i).padStart(2,'0')+'.mjs'),'web/lmmi-voice.mjs','web/lmmi-voice-view.mjs','web/creative-actions.mjs','web/project.mjs','test/lmmi-mission-001-2.mjs','test/lmmi-mission-001-2-pronunciation.mjs','test/lmmi-mission-001-2-acoustics.mjs','test/lmmi-mission-001-2-anatomy.mjs','test/lmmi-mission-001-2-dialects.mjs','test/lmmi-mission-001-2-caribbean.mjs','test/lmmi-mission-001-2-clarity.mjs','test/lmmi-mission-001-2-recorded.mjs','web/lmmi-recorded-speech.mjs','scripts/lmmi-mission-001-2.mjs'])
  receipt.source_sha256[path]=digest(await readFile(new URL('../'+path,import.meta.url)));
for(const foundation of ['lower','higher']){
  const original={...newVoiceSketch(foundation),identity:{id:'mission-001-2-'+foundation,name:'Original '+foundation+' study',revision:1}};
  const identity=JSON.stringify(voiceIdentitySnapshot(original),null,2)+'\n';
  await writeFile(join(out,foundation+'-identity.json'),identity,{flag:'wx'});
  for(const [label,text,delivery,rate,pronunciations,style] of [['welcome',defaultSpeechText,'neutral',1],['anatomy','My bright blue moon. Peter took time to sing.','warm',1],['creative','This is my voice. We can create beautiful music together.','warm',.95],['expanded','In 2026, Nevaeh explores extraordinary melodies. Are you ready, Zyfravon?','energetic',1,{nevaeh:'N AH0 V EY1 AH0'}],...['neutral','joyful','concerned','firm'].map(style=>['performance-'+style,'We have something important to tell you. Are you ready?',style,1]),...['balanced','even','expressive','deliberate'].map(cadence=>['cadence-'+cadence,'We can create music together. Are you ready?','neutral',1,undefined,{cadence}]),
    ['haiti-phonetic-study','Mèsi!','warm',1,{'mèsi':'M EH0 S IY1'},{region:'haiti',language:'ht',cadence:'even'}],
    ['dominica-phonetic-study','Mèsi!','warm',1,{'mèsi':'M EH0 S IY1'},{region:'dominica',language:'kweyol-dm',cadence:'even'}],
    ['haiti-spelling-study','Bonjou. Mwen renmen mizik.','warm',1,undefined,{region:'haiti',language:'ht-native',cadence:'even'}],
    ['dominica-spelling-study','Bon jou. Sa kafèt?','warm',1,undefined,{region:'dominica',language:'kweyol-dm-native',cadence:'even'}],
    ['jamaica-spelling-study','Mi laik di fuud.','warm',1,undefined,{region:'jamaica',language:'jam-native',cadence:'even'}],
    ...['en','en-tt'].map(language=>['trinidad-compare-'+language,'Today we make great music. We go home.','warm',1,undefined,{region:'trinidad',language,cadence:'even'}]),
    ['oral-vowel-probe','test','neutral',1,{test:'EMID1'}],['nasal-vowel-probe','test','neutral',1,{test:'ECLNAS1'}]]){
    const sketch={...original,speech:{text,delivery,rate,...(pronunciations?{pronunciations}:{}),...style}},plan=planSpeech(sketch.speech,sketch.pitch);
    const start=performance.now(),wav=voiceSketchWav(sketch),ms=performance.now()-start;
    const file=foundation+'-'+label+'.wav',timing=foundation+'-'+label+'-timing.json';
    const timingJson=JSON.stringify(plan,null,2)+'\n';
    await writeFile(join(out,file),wav,{flag:'wx'});await writeFile(join(out,timing),timingJson,{flag:'wx'});
    receipt.artifacts.push({file,sha256:digest(wav),timing,timing_sha256:digest(timingJson),
      identity_file:foundation+'-identity.json',identity_sha256:digest(identity),inputs:sketch,
      duration_ms:plan.durationMs,estimated_words:plan.estimatedWords,render_ms:Math.round(ms*100)/100});
  }
}
await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(check+'; '+receipt.artifacts.length+' WAVs, timings and reusable identities written.');
