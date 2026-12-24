// Local engineering experiment, not a runtime Dispatch receipt or creative approval.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {newVoiceSketch,newArticulationStudy,voiceSketchWav,vocalSampleRate} from '../web/lmmi-voice.mjs';

const out=process.argv[2];
if(!out||process.argv.length!==3)throw new Error('Usage: node studio-desktop/scripts/lmmi-mission-001.mjs NEW_OUTPUT_DIRECTORY');
const test=fileURLToPath(new URL('../test/lmmi-mission-001.mjs',import.meta.url));
const check=execFileSync(process.execPath,[test],{encoding:'utf8',timeout:60000}).trim();
await mkdir(out); // refuse existing directory to preserve prior evidence
const receipt={mission:'LMMI-001',gate:'001.1',contract:'voice-sketch/v1',status:'engineering_checks_passed',
  quality:'not_reviewed',mac_compatibility:'not_verified',founder_accepted:false,
  network_required:false,host:{platform:process.platform,arch:process.arch,node:process.version},
  check,limitations:['Explicit phonetic tokens only; no text-to-speech, rap, singing or trained voice identity.',
    'Separate segments use independent envelopes; natural coarticulation is not implemented.',
    'Not a runtime Nevaeh/Gatekeeper receipt.'], artifacts:[]};
receipt.source_sha256={};
for(const path of ['web/lmmi-voice.mjs','web/lmmi-voice-view.mjs','web/creative-actions.mjs','web/project.mjs','test/lmmi-mission-001.mjs','scripts/lmmi-mission-001.mjs']){
  receipt.source_sha256[path]=createHash('sha256').update(await readFile(new URL('../'+path,import.meta.url))).digest('hex');
}
for(const foundation of ['lower','higher']){
  const inputs={...newVoiceSketch(foundation),phrase:newArticulationStudy()};
  const start=performance.now(),bytes=voiceSketchWav(inputs),elapsed=performance.now()-start;
  const file=foundation+'-articulation.wav';
  await writeFile(join(out,file),bytes,{flag:'wx'});
  receipt.artifacts.push({file,inputs,sha256:createHash('sha256').update(bytes).digest('hex'),
    bytes:bytes.length,duration_ms:(bytes.length-44)/2/vocalSampleRate*1000,render_ms:Math.round(elapsed*100)/100});
}
await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(receipt,null,2));
