import {delivery} from '../web/lmmi-engine.mjs';
import {stageAssets} from '../web/empire-cast.mjs';
import {compileSong,player} from '../web/lmmi-stage-song.mjs';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
const doc=JSON.parse(fs.readFileSync(process.argv[2]));
const film=compileSong(doc.source,doc.motion.length);
const images=await stageAssets(doc,(url,w,h)=>{
  const raw=execFileSync('ffmpeg',['-v','error','-threads','1','-i','pipe:0','-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-'],{input:Buffer.from(url.split(',')[1],'base64')});
  if(raw.length!==w*h*4)throw Error('Invalid artwork dimensions');
  return new Uint8ClampedArray(raw);
});
const settings=delivery(doc.production),metrics=[];
if(settings.count!==film.frames||settings.fps!==24||settings.width!==1280||settings.height!==560)
  throw Error('Empire requires the 24 fps Studio scope sequence');
const draw=player(film,images,doc.motion,images.map(s=>s.cast),doc.singing,(n,m)=>{metrics[n]=m;});
for(let n=0;n<film.frames;n++){
  if(process.argv.length>3&&!process.argv.slice(3).includes(String(n)))continue;
  if(!process.stdout.write(Buffer.from(draw(n))))await once(process.stdout,'drain');
}

if(process.env.LIGHTEK_STAGE_REVIEW)fs.writeFileSync(process.env.LIGHTEK_STAGE_REVIEW,JSON.stringify({settings,metrics}));
