export const gridHz=24000;
export const scaleDegrees=Object.freeze({
  chromatic:[0,1,2,3,4,5,6,7,8,9,10,11],
  major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],pentatonic:[0,2,4,7,9]
});
export const noteNames=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const sixteenth=bpm=>15/bpm;
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const octaveClass=note=>((note%12)+12)%12;
const clamp=(number,lo,hi)=>Math.max(lo,Math.min(hi,number));

export function blankVocalGrid(duration,bpm){
  const length=clamp(Math.round((duration||0)/sixteenth(bpm))||16,1,32);
  const size=length>16?32:16;
  return {enabled:false,size,length,scale:'chromatic',root:0,notes:[],rates:Array(size).fill(100)};
}

export function gridPitches(scale){
  return Array.from({length:25},(_,i)=>12-i).filter(pitch=>scaleDegrees[scale].includes(octaveClass(pitch)));
}

export function noteLabel(root,offset){
  const note=60+root+offset;
  return noteNames[octaveClass(note)]+(Math.floor(note/12)-1);
}

export function snapPitch(pitch,scale){
  return gridPitches(scale).reduce((best,value)=>Math.abs(value-pitch)<Math.abs(best-pitch)?value:best);
}

export function validGrid(grid){
  if(!grid||typeof grid.enabled!=='boolean'||![16,32].includes(grid.size)||!integer(grid.length,1,grid.size)
      ||!Object.prototype.hasOwnProperty.call(scaleDegrees,grid.scale)||!integer(grid.root,0,11)
      ||!Array.isArray(grid.rates)||grid.rates.length!==grid.size||!grid.rates.every(value=>integer(value,50,150))
      ||!Array.isArray(grid.notes)||grid.notes.length>grid.size)return false;
  let end=0;
  return grid.notes.every(note=>{
    if(!note||!integer(note.at,end,grid.size-1)||!integer(note.length,1,grid.size-note.at)
      ||!integer(note.pitch,-12,12)||snapPitch(note.pitch,grid.scale)!==note.pitch)return false;
    end=note.at+note.length;
    return true;
  });
}

export function copyGrid(grid){
  return {...grid,notes:grid.notes.map(note=>({...note})),rates:grid.rates.slice()};
}

export function putNote(grid,at,length,pitch){
  const end=at+length;
  const notes=[];
  for(const note of grid.notes){
    const stop=note.at+note.length;
    if(stop<=at||note.at>=end)notes.push(note);
    else{
      if(note.at<at)notes.push({...note,length:at-note.at});
      if(stop>end)notes.push({...note,at:end,length:stop-end});
    }
  }
  if(pitch!==null)notes.push({at,length,pitch});
  grid.notes=notes.sort((a,b)=>a.at-b.at);
  if(pitch!==null)grid.length=Math.max(grid.length,end);
}

export function gridAnchor(bpm,start){
  const unit=sixteenth(bpm);
  const first=Math.ceil(start/unit-1e-8);
  return {first,unit,start:first*unit,lead:Math.max(0,first*unit-start)};
}

// The grid fixes output time. Cadence and sustained notes redistribute the
// original voice across the available beats without cutting off source audio.
export function vocalBeatPlan(grid,bpm,start,inputFrames){
  const {unit,lead}=gridAnchor(bpm,start);
  const leadFrames=Math.round(lead*gridHz);
  const spans=Array.from({length:grid.length},(_,i)=>{
    const note=grid.notes.find(note=>i>=note.at&&i<note.at+note.length);
    const frames=Math.round((i+1)*unit*gridHz)-Math.round(i*unit*gridHz);
    return {frames,pitch:note?.pitch??0,weight:grid.rates[i]/100/(note?Math.min(note.length,grid.length-note.at):1)};
  });
  const output=spans.reduce((sum,span)=>sum+span.frames,0);
  if(inputFrames<Math.ceil(output*.5)||inputFrames>output*2){
    throw new Error('The take cannot fit this phrase at 0.5–2× speed. Adjust Phrase steps or the project BPM.');
  }
  let low=0,high=128;
  for(let i=0;i<44;i++){
    const scale=(low+high)/2;
    const consumed=spans.reduce((sum,span)=>sum+span.frames*clamp(scale*span.weight,.5,2),0);
    if(consumed<inputFrames)low=scale;else high=scale;
  }
  let desired=0,used=0;
  const mapped=spans.map(({frames,pitch,weight},index)=>{
    desired+=frames*clamp(high*weight,.5,2);
    const end=index===spans.length-1?inputFrames:Math.round(desired);
    const span={frames,pitch,inputFrames:end-used};
    used=end;
    return span;
  });
  return {leadFrames,spans:mapped};
}

export function retimeBeatCues(cues,plan,sourceDuration,targetDuration){
  let input=0,output=plan.leadFrames;
  const spans=plan.spans.map(span=>{
    const entry={...span,input,output};
    input+=span.inputFrames;output+=span.frames;
    return entry;
  });
  function at(seconds){
    if(seconds>=sourceDuration)return targetDuration;
    const frame=seconds/sourceDuration*input;
    const span=spans.find(span=>frame<span.input+span.inputFrames)??spans[spans.length-1];
    const mapped=span.output+(frame-span.input)*span.frames/span.inputFrames;
    return mapped/output*targetDuration;
  }
  const mapped=cues.map(cue=>({...cue,start:at(cue.start),end:at(cue.end)}));
  if(plan.leadFrames)mapped.unshift({start:0,end:plan.leadFrames/output*targetDuration,value:'X'});
  return mapped;
}
