// Portable proof: use the real Studio mix with ffmpeg only as a stand-in for
// WebAudio decoding in the Linux test runner.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {composeStarter} from '../web/lmmi-starters.mjs';
globalThis.window={AudioContext:class {
  decodeAudioData(bytes,ok,fail){
    const result=spawnSync('ffmpeg',['-v','error','-i','pipe:0','-f','f32le','-ac','1','-ar','48000','pipe:1'],{input:Buffer.from(bytes),maxBuffer:2000000});
    if(result.status!==0){fail(Error(result.stderr.toString()));return;}
    const wave=new Float32Array(result.stdout.buffer.slice(result.stdout.byteOffset,result.stdout.byteOffset+result.stdout.byteLength));
    ok({sampleRate:48000,numberOfChannels:1,getChannelData:()=>wave,duration:wave.length/48000});
  }
}};
globalThis.fetch=async p=>{const data=fs.readFileSync(new URL('../web/'+p,import.meta.url));return {arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)}};
const core=fs.readFileSync(new URL('../../public/lightek/studio-music-core.js',import.meta.url),'utf8');
new Function('window',core)(globalThis.window);
const {makeMix}=await import('../web/sound.mjs');
let n=0;const cue=composeStarter({pack:'cinematic-dread'},()=>String(++n));
const wav=await makeMix(cue);
fs.writeFileSync(process.argv[2]??'Cinematic-Dread.wav',Buffer.from(await wav.arrayBuffer()));
