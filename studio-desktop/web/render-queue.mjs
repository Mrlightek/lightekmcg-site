import {fps,readProject} from './project.mjs';
import {readSequence,sceneFrames,sequenceFrames} from './sequence.mjs';

export const deliveryRates=['24000/1001','24','25','30000/1001','30','50','60000/1001','60'];
export function rateNumber(rate='24'){
  const [numerator,denominator=1]=rate.split('/').map(Number);
  return numerator/denominator;
}
export const deliveryFrames=(frames,rate)=>Math.ceil(frames*rate/fps-1e-8);

export function renderJob(job){
  if(!job||typeof job.id!=='string'||!job.id||typeof job.title!=='string'||!job.title.trim()||job.title.length>140||
    ![540,720,1080].includes(job.height)||!['scene','sequence','dailies','iso'].includes(job.kind))
    throw new Error('Invalid render job.');
  const sequence=job.kind==='sequence';
  const source=sequence?readSequence(job.source):readProject(job.source);
  const frames=sequence?sequenceFrames(source.clips):sceneFrames(source);
  if(job.kind==='iso'&&(!Number.isInteger(job.angle)||job.angle<0||job.angle>5))throw new Error('Choose a camera angle.');
  if(job.rate!==undefined&&!deliveryRates.includes(job.rate))throw new Error('Invalid render frame rate.');
  if(job.hdr!==undefined&&(typeof job.hdr!=='boolean'||job.hdr&&job.output!=='exr'))throw new Error('HDR lighting passes require an EXR render.');
  if(job.slate!==undefined&&(!job.slate||job.output==='exr'||!Number.isFinite(job.slate.seconds)||
    job.slate.seconds<.5||job.slate.seconds>5||!['title','label'].every(key=>typeof job.slate[key]==='string'&&job.slate[key].length<=100)))
    throw new Error('Invalid opening slate.');
  if(job.output!==undefined&&!['mp4','exr'].includes(job.output))throw new Error('Invalid render output.');
  if(job.output==='exr'){
    const scenes=sequence?source.clips.map(clip=>clip.scene):[source];
    if(['dailies','iso'].includes(job.kind)||scenes.some(scene=>!scene.stage3d||scene.use3D===false))
      throw new Error('EXR and Cryptomatte require a 3D scene or an all-3D sequence.');
    if(deliveryFrames(job.to-job.from,rateNumber(job.rate))>120)throw new Error('Queue EXR in ranges of 120 frames or fewer.');
  }
  if(!Number.isInteger(job.from)||!Number.isInteger(job.to)||job.from<0||job.to>frames||job.to<=job.from)
    throw new Error('The render range is outside the source.');
  return job;
}

export function renderRange(job) {
  return (job.from/fps).toFixed(2)+'–'+(job.to/fps).toFixed(2)+' s';
}
