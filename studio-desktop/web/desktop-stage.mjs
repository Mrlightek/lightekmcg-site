// Render the reopened LOM revision in the desktop WebKit process. The canvas,
// shot evaluator, PCM mixer and PNG encoder are the normal Studio export path.
export async function desktopStage({snapshot,mode,time,progress,active,api,loadArt,prepareSceneDetail,stage,png,makeMix}){
  const doc=snapshot.document;
  if(!doc.stage3d||doc.use3D===false)throw Error('Choose a 3D production.');
  const clip=mode==='clip',count=clip?Math.round(doc.duration*24):1;
  const canvas=document.createElement('canvas');
  canvas.width=clip?1280:1920;canvas.height=clip?720:1080;
  await loadArt(doc);
  let job;
  try{
    if(clip)({job}=await api('render').then(r=>r.json()));
    for(let i=0;i<count;i++){
      if(!active())throw Error('Render cancelled.');
      const t=clip?i/24:time;
      await prepareSceneDetail(doc,t);
      stage(canvas,doc,t,null,false,true);
      const frame=await png(canvas);
      if(!clip)return frame;
      const size=new DataView(new ArrayBuffer(4));size.setUint32(0,frame.size);
      await api('render/'+job+'/png-frames?start='+i,new Blob([size.buffer,frame]));
      progress(i+1,count);
    }
    const audio=await makeMix(doc);
    const result=await api('render/'+job+'/finish-png?fps=24&count='+count,audio);
    job=null;
    return result.blob();
  }finally{
    if(job)await api('render/'+job+'/cancel').catch(()=>{});
  }
}
