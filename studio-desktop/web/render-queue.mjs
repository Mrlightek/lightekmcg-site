import {fps,readProject} from './project.mjs';
import {readSequence,sceneFrames,sequenceFrames} from './sequence.mjs';

export function renderJob(job){
  if(!job||typeof job.id!=='string'||!job.id||typeof job.title!=='string'||!job.title.trim()||job.title.length>140||
    ![540,720,1080].includes(job.height)||!['scene','sequence','dailies'].includes(job.kind))
    throw new Error('Invalid render job.');
  const sequence=job.kind==='sequence';
  const source=sequence?readSequence(job.source):readProject(job.source);
  const frames=sequence?sequenceFrames(source.clips):sceneFrames(source);
  if(job.output!==undefined&&!['mp4','exr'].includes(job.output))throw new Error('Invalid render output.');
  if(job.output==='exr'){
    const scenes=sequence?source.clips.map(clip=>clip.scene):[source];
    if(job.kind==='dailies'||scenes.some(scene=>!scene.stage3d||scene.use3D===false))
      throw new Error('EXR and Cryptomatte require a 3D scene or an all-3D sequence.');
    if(job.to-job.from>120)throw new Error('Queue EXR in ranges of 120 frames or fewer.');
  }
  if(!Number.isInteger(job.from)||!Number.isInteger(job.to)||job.from<0||job.to>frames||job.to<=job.from)
    throw new Error('The render range is outside the source.');
  return job;
}

export function renderRange(job) {
  return (job.from/fps).toFixed(2)+'–'+(job.to/fps).toFixed(2)+' s';
}
