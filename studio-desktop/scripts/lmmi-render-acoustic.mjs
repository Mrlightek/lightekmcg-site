// Explicit local research rendering, no implicit procedural or recording fallback.
import fs from 'node:fs';
import {renderAcousticSpeech} from '../web/lmmi-acoustic-generator.mjs';
import {designOriginalVoice} from '../web/lmmi-voice-design.mjs';
import {newVoiceSketch,voiceSketchFromIdentity} from '../web/lmmi-voice.mjs';
const [modelPath,requestPath,outputPath]=process.argv.slice(2);
if(!modelPath||!requestPath||!outputPath)throw new Error('Usage: node lmmi-render-acoustic.mjs model.json request.json output.wav');
const {speech,foundation='lower',profile={},seed=58169,requireLearnedTransitions=false,requireLearnedConversation=false,requireLearnedExpression=false,requireLearnedImmersion=false,useImmersion=true,voiceDesign,voiceIdentity}=JSON.parse(fs.readFileSync(requestPath,'utf8'));
const model=JSON.parse(fs.readFileSync(modelPath,'utf8'));
if(voiceDesign&&voiceIdentity)throw new Error('Choose one voice design or saved identity');
if((voiceDesign||voiceIdentity)&&Object.keys(profile).length)throw new Error('Save a revised identity before overriding voice settings');
const identity=voiceDesign?designOriginalVoice(voiceDesign):voiceIdentity;
const result=renderAcousticSpeech(speech,identity?voiceSketchFromIdentity(identity):{...newVoiceSketch(foundation),...profile},model,{seed,requireLearnedTransitions,requireLearnedConversation,requireLearnedExpression,requireLearnedImmersion,useImmersion});
const wav=Buffer.alloc(44+2*result.pcm.length);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);
wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(result.pcm.length*2,40);
result.pcm.forEach((v,i)=>wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*2));
fs.writeFileSync(outputPath,wav,{flag:'wx'});
fs.writeFileSync(outputPath+'.receipt.json',JSON.stringify({plan:result.plan,voiceIdentity:identity??null,corpus_sha256:model.corpus_sha256,source_notices:model.source_notices,founder_acceptance:false},null,2)+'\n',{flag:'wx'});

