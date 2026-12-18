// Local engineering evidence only; no runtime Dispatch, listening or founder approval.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {newVoiceSketch,voiceSketchWav,voiceIdentitySnapshot} from '../web/lmmi-voice.mjs';
import {planSpeech,speechVocabulary,defaultSpeechText} from '../web/lmmi-speech.mjs';
const out=process.argv[2];
if(!out||process.argv.length!==3)throw new Error('Usage: node studio-desktop/scripts/lmmi-mission-001-2.mjs NEW_OUTPUT_DIRECTORY');
const check=execFileSync(process.execPath,[fileURLToPath(new URL('../test/lmmi-mission-001-2.mjs',import.meta.url))],{encoding:'utf8',timeout:60000}).trim();
await mkdir(out);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const receipt={mission:'LMMI-001',gate:'001.2',status:'engineering_checks_passed',quality:'not_reviewed',
  founder_accepted:false,mac_compatibility:'not_verified',network_required:false,vocabulary_count:speechVocabulary.length,
  host:{platform:process.platform,arch:process.arch,node:process.version},check,source_sha256:{},artifacts:[],
  limitations:['Limited reviewed English vocabulary; unsupported terms rejected.',
    'Procedural source/filter synthesis, not natural human voice or open vocabulary TTS quality.',
    'Identity snapshots are portable project assets, not a shared global artist registry.',
    'Audition/export only; no automatic cast, dialogue take, singing or rap integration.']};
for(const path of ['web/lmmi-speech.mjs','web/lmmi-voice.mjs','web/lmmi-voice-view.mjs','web/creative-actions.mjs','web/project.mjs','test/lmmi-mission-001-2.mjs','scripts/lmmi-mission-001-2.mjs'])
  receipt.source_sha256[path]=digest(await readFile(new URL('../'+path,import.meta.url)));
for(const foundation of ['lower','higher']){
  const original={...newVoiceSketch(foundation),identity:{id:'mission-001-2-'+foundation,name:'Original '+foundation+' study',revision:1}};
  const identity=JSON.stringify(voiceIdentitySnapshot(original),null,2)+'\n';
  await writeFile(join(out,foundation+'-identity.json'),identity,{flag:'wx'});
  for(const [label,text,delivery,rate] of [['welcome',defaultSpeechText,'neutral',1],['creative','This is my voice. We can create beautiful music together.','warm',.95]]){
    const sketch={...original,speech:{text,delivery,rate}},plan=planSpeech(sketch.speech,sketch.pitch);
    const start=performance.now(),wav=voiceSketchWav(sketch),ms=performance.now()-start;
    const file=foundation+'-'+label+'.wav',timing=foundation+'-'+label+'-timing.json';
    const timingJson=JSON.stringify(plan,null,2)+'\n';
    await writeFile(join(out,file),wav,{flag:'wx'});await writeFile(join(out,timing),timingJson,{flag:'wx'});
    receipt.artifacts.push({file,sha256:digest(wav),timing,timing_sha256:digest(timingJson),
      identity_file:foundation+'-identity.json',identity_sha256:digest(identity),inputs:sketch,
      duration_ms:plan.durationMs,render_ms:Math.round(ms*100)/100});
  }
}
await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(check+'; '+receipt.artifacts.length+' WAVs, timings and reusable identities written.');
