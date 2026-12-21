import {compileSong,player} from '../web/lmmi-stage-song.mjs';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
const doc=JSON.parse(fs.readFileSync(process.argv[2]));
const film=compileSong(doc.source,doc.motion.length);
const images=doc.surfaces.map(url=>execFileSync('ffmpeg',['-v','error','-i','pipe:0','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-'],{input:Buffer.from(url.split(',')[1],'base64')}));
if(images.some(i=>i.length!==640*360*4))throw Error('Unexpected surface size');
const draw=player(film,images,doc.motion,doc.stageRigs,doc.singing);
for(let n=0;n<film.frames;n++){
  if(process.argv.length>3&&!process.argv.slice(3).includes(String(n)))continue;
  if(!process.stdout.write(Buffer.from(draw(n))))await once(process.stdout,'drain');
}
