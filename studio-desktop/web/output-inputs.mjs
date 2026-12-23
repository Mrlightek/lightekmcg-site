// Resolve the requested output against a snapshot before allocating media or jobs.
export function requireLine(text, label='Dialogue') {
  if(typeof text!=='string'||!text.trim()||Array.from(text.trim()).length>450)
    throw Error(label+' needs 1–450 characters of dialogue.');
}

export function dialoguePlan(project, lines, caps, checkSlots, resolveVoice) {
  const actors=new Map(project.actors.map(actor=>[actor.id,actor]));
  const issues=[], jobs=[];
  if(!caps.ffmpeg)issues.push('Install FFmpeg for dialogue.');
  for(const line of lines){
    const actor=actors.get(line.actor);
    try{
      if(!actor)throw Error('Assign a cast member.');
      requireLine(line.text);
      if(!actor.voiceOnly&&!caps.rhubarb)throw Error('Enable Rhubarb to align visible lips.');
      checkSlots(line,null);
      jobs.push({line,actor,voice:resolveVoice(actor)});
    }catch(error){issues.push('Line '+(project.lines.indexOf(line)+1)+' · '+error.message)}
  }
  if(issues.length)throw Error(issues.join('\n'));
  return jobs;
}

export function episodePlan(plan, makeSet) {
  if(!plan.scenes?.length)throw Error('Add a screenplay scene first.');
  const issues=[], sets=[];
  for(const [index,scene] of plan.scenes.entries()){
    const prefix='Scene '+(index+1)+' · ';
    const cast=new Set(scene.cast);
    for(const cue of scene.dialogue){
      if(!cast.has(cue.speaker))issues.push(prefix+'Assign '+cue.speaker+' to the cast.');
      try{requireLine(cue.text,prefix+'Line '+cue.line)}catch(error){issues.push(error.message)}
    }
    try{sets.push(makeSet(scene))}catch(error){issues.push(prefix+error.message)}
  }
  if(issues.length)throw Error(issues.join('\n'));
  return sets;
}

export function exrPlan(task, size, sourceAtFrame) {
  if(!Number.isInteger(size)||size<1||size>120||task.from+size-1>999999)
    throw Error('Queue 1–120 EXR frames within the six-digit frame range.');
  return Array.from({length:size},(_,index)=>{
    const sample=sourceAtFrame(index);
    if(!sample.scene?.stage3d?.objects?.length||sample.scene.use3D===false)
      throw Error('Supply an active 3D stage for EXR frame '+(task.from+index)+'.');
    return sample;
  });
}

export function mixTracks(session, onlyTrack) {
  const solo=session.tracks.some(t=>t.solo);
  const tracks=session.tracks.filter(t=>onlyTrack?t.id===onlyTrack:!t.mute&&(!solo||t.solo));
  if(onlyTrack&&!tracks.length)throw Error('Choose an existing track for this stem.');
  return tracks;
}
