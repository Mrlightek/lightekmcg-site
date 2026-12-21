import {delivery} from './lmmi-engine.mjs';
// Render the reopened LOM revision in the desktop WebKit process. The canvas,
// shot evaluator, PCM mixer and PNG encoder are the normal Studio export path.
export async function desktopStage({snapshot,mode,time,progress,active,api,loadArt,prepareSceneDetail,stage,png,makeMix}){
  const doc=snapshot.document;
  if(!doc.stage3d||doc.use3D===false)throw Error('Choose a 3D production.');
  const clip=mode==='clip',plan=delivery(doc,clip),count=clip?plan.count:1;
  const canvas=document.createElement('canvas');
  canvas.width=plan.width;canvas.height=plan.height;
  await loadArt(doc);
  const metrics=[];
  let job;
  try{
    if(clip)({job}=await api('render').then(r=>r.json()));
    const batches=clip?plan.batches:[[0,1]];
    for(const [first,end] of batches)for(let i=first;i<end;i++){
      if(!active())throw Error('Render cancelled.');
      const t=clip?i/plan.fps:time;
      await prepareSceneDetail(doc,t);
      stage(canvas,doc,t,null,false,true);
      if(clip&&canvas.lmmiMetrics)metrics.push({frame:i,...canvas.lmmiMetrics});
      const frame=await png(canvas);
      if(!clip)return frame;
      const size=new DataView(new ArrayBuffer(4));size.setUint32(0,frame.size);
      await api('render/'+job+'/png-frames?start='+i,new Blob([size.buffer,frame]));
      progress(i+1,count);
    }
    const {printPerformance}=await import('./lmmi-audition.mjs');
    const performance=await printPerformance(doc);
    if(metrics.length&&performance?.audit)metrics[0].audition=performance.audit;
    if(snapshot.project&&doc.lmmi){
      const {id,revision,head}=snapshot.project;
      await api('render/'+job+'/print-source',JSON.stringify({project:id,revision,commit:head,metrics}));
    }
    const audio=performance?.wave??await makeMix(doc);
    const settings=['lmmi.multimedia/1.2','lmmi.multimedia/1.3','lmmi.multimedia/1.4','lmmi.multimedia/1.5','lmmi.multimedia/1.6','lmmi.multimedia/1.7','lmmi.multimedia/1.8','lmmi.multimedia/1.9','lmmi.multimedia/1.10','lmmi.multimedia/1.11'].includes(doc.lmmi?.schema)?'&delivery='+encodeURIComponent(JSON.stringify({master:plan.master??{},threads:plan.threads})):'';
    const result=await api('render/'+job+'/finish-png?fps='+encodeURIComponent(plan.rate)+'&count='+count+settings,audio);
    job=null;
    return result.blob();
  }finally{
    if(job)await api('render/'+job+'/cancel').catch(()=>{});
  }
}
