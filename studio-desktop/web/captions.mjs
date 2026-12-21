export const captionLimit=320;
export const captionFonts={sans:'Bold sans',condensed:'Condensed',serif:'Serif'};
export const captionDefaults={font:'sans',size:7,fill:'#ffffff',outline:'#141118',shadow:true,
  background:'#15121a',pill:true,highlight:'word',accent:'#ffdf70',position:72};
const tokens=text=>text.match(/\S+/gu)??[];
const hex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const integer=(value,a,b)=>Number.isInteger(value)&&value>=a&&value<=b;
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);

export function validCaptionStyle(value){
  return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>{
    if(key==='font')return own(captionFonts,value.font);
    if(key==='size')return integer(value.size,4,12);
    if(key==='position')return integer(value.position,42,78);
    if(['fill','outline','background','accent'].includes(key))return hex(value[key]);
    if(key==='shadow'||key==='pill')return typeof value[key]==='boolean';
    return key==='highlight'&&['none','line','word'].includes(value.highlight);
  });
}

export function validateCaptions(project,capacity){
  if(project.captionStyle!==undefined&&!validCaptionStyle(project.captionStyle))throw new Error('Invalid caption style.');
  if(project.captions===undefined)return;
  const items=project.captions;
  if(!Array.isArray(items)||items.length>captionLimit||items.some(item=>!item||typeof item.id!=='string'||
    !/^[A-Za-z0-9-]{1,100}$/.test(item.id)||!integer(item.start,0,(item.link?1440:capacity)-1)||
    !integer(item.length,1,(item.link?1440:capacity)-item.start)||
    item.link!==undefined&&(!item.link||typeof item.link.id!=='string'||!project.lines.some(line=>line.id===item.link.id)||
      !integer(item.link.from,0,2880-item.length))||!integer(item.inFrame,0,1440)||
    !integer(item.sourceLength,item.inFrame+item.length,2880)||
    typeof item.text!=='string'||item.text.length>450||
    item.words!==undefined&&(!Array.isArray(item.words)||item.words.length!==tokens(item.text).length||
      item.words.some(pair=>pair!==null&&(!Array.isArray(pair)||pair.length!==2||!integer(pair[0],0,item.sourceLength-1)||
        !integer(pair[1],pair[0]+1,item.sourceLength)))))||
    new Set(items.map(item=>item.id)).size!==items.length)throw new Error('A caption has invalid text or timing.');
}

export const newCaption=(id,start,length,text)=>({id,start,length,text,inFrame:0,sourceLength:length});
export const captionStyle=(project,profile)=>({...captionDefaults,...profile?.captionStyle,...project.captionStyle});
export const captionAt=(captions,frame)=>captions.filter(cue=>cue.start<=frame&&frame<cue.start+cue.length&&cue.text.trim());

function estimatedWords(text,start,end){
  const words=tokens(text);
  const weight=words.map(word=>Math.max(2,Math.min(12,word.length)));
  const total=weight.reduce((a,b)=>a+b,0);
  let cursor=0;
  return words.map((word,i)=>{
    const from=start+(end-start)*cursor/total;
    cursor+=weight[i];
    return {word,from,to:start+(end-start)*cursor/total};
  });
}

function spokenWords(text,line,take,length,fps){
  const graph=take?.pin?.graph??(!take||line.utterance?.take_ref?.take_id===take.id?line.utterance:null);
  const source=(line.edit?.inFrame??0);
  const normalize=word=>word.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const groups=[];
  for(const segment of graph?.segments??[]){
    const marks=new Map();
    for(const syllable of segment.syllables){
      if(typeof syllable?.word!=='string'||!Number.isInteger(syllable.word_index)||
         !Number.isFinite(syllable.start)||!Number.isFinite(syllable.end))continue;
      const from=(segment.start+syllable.start)*fps/1000-source;
      const to=(segment.start+syllable.end)*fps/1000-source;
      const prior=marks.get(syllable.word_index);
      marks.set(syllable.word_index,{word:syllable.word,from:Math.min(prior?.from??from,from),to:Math.max(prior?.to??to,to)});
    }
    groups.push(...[...marks.entries()].sort(([a],[b])=>a-b).map(([,word])=>word));
  }
  const words=tokens(text);
  if(groups.length===words.length&&groups.every((group,index)=>normalize(group.word)===normalize(words[index]))){
    return groups.map((group,i)=>({...group,word:words[i]}));
  }

  // Rhubarb cues define the voiced window. Word boundaries within it are estimated.
  const voiced=(take?.cues??[]).filter(cue=>cue.value!=='X');
  const first=voiced[0]?.start??0,last=voiced[voiced.length-1]?.end??take?.duration??(length+source)/fps;
  return estimatedWords(text,first*fps-source,last*fps-source);
}

export function generateCaptions(records,existing,id,fps){
  const output=[];
  for(const {start,length,text,line,take} of records){
    const timed=(line?spokenWords(text,line,take,length,fps):estimatedWords(text,0,length))
      .filter(word=>word.to>0&&word.from<length);
    for(let index=0;index<timed.length;){
      const group=[];
      let size=0;
      while(index<timed.length&&group.length<6&&(!group.length||size+timed[index].word.length<=44)){
        const word=timed[index++];
        group.push(word);size+=word.word.length+1;
        if(/[.!?…]["”']?$/.test(word.word))break;
      }
      const from=Math.max(0,Math.min(length-1,Math.floor(group[0].from)));
      const to=Math.min(length,Math.max(from+1,Math.floor(group[group.length-1].to)));
      if(existing.some(cue=>cue.start<start+to&&cue.start+cue.length>start+from))continue;
      const cue=newCaption(id(),start+from,to-from,group.map(word=>word.word).join(' '));
      cue.words=group.map(word=>{
        const a=Math.max(0,Math.min(cue.length-1,Math.floor(word.from)-from));
        const b=Math.max(a+1,Math.min(cue.length,Math.round(word.to)-from));
        return [a,b];
      });
      if(line?.id)cue.link={id:line.id,from:(line.edit?.inFrame??0)+from};
      output.push(cue);
    }
  }
  return output;
}

export function projectCaption(cue,voice) {
  if(!cue.link)return cue;
  if(!voice)return null;
  const from=Math.max(cue.link.from,voice.inFrame);
  const to=Math.min(cue.link.from+cue.length,voice.inFrame+voice.length);
  if(to<=from)return null;
  return {...cue,start:voice.start+from-voice.inFrame,length:to-from,inFrame:cue.inFrame+from-cue.link.from};
}

export function editDialogueCaptions(captions,oldId,newId,operation,splitAt,id){
  return captions.flatMap(cue=>{
    if(cue.link?.id!==oldId)return [cue];
    if(operation==='delete')return [];
    if(operation==='duplicate')return [cue,{...cue,id:id(),link:{...cue.link,id:newId}}];
    const from=cue.link.from,to=from+cue.length;
    if(splitAt>=to)return [cue];
    if(splitAt<=from)return [{...cue,link:{...cue.link,id:newId}}];
    const leftLength=splitAt-from;
    return [{...cue,length:leftLength},{...cue,id:id(),inFrame:cue.inFrame+leftLength,length:to-splitAt,
      link:{id:newId,from:splitAt}}];
  });
}

const timestamp=/^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/;
function timecode(value,fps){
  const match=timestamp.exec(value);
  if(!match)return NaN;
  const [,h,m,s,ms]=match.map(Number);
  return Math.round((h*3600+m*60+s+ms/1000)*fps);
}
const showTime=(frame,fps)=>{
  const ms=Math.round(frame*1000/fps);
  return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60]
    .map(n=>String(n).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');
};

function mapRanges(from,to,ranges,inverse,emit){
  let delivered=0;
  for(const [start,end] of ranges){
    const source=inverse?delivered:start,destination=inverse?start:delivered;
    const a=Math.max(from,source),b=Math.min(to,source+end-start);
    if(a<b)emit(destination+a-source,destination+b-source);
    delivered+=end-start;
  }
}

export function importSRT(source,ranges,id,fps){
  const normalized=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if(!normalized)throw new Error('The SRT file is empty.');
  const cues=[];
  const duration=ranges.reduce((sum,[a,b])=>sum+b-a,0);
  for(const [index,raw] of normalized.split(/\n[ \t]*\n+/).entries()){
    const rows=raw.split('\n');
    if(/^\s*\d+\s*$/.test(rows[0]))rows.shift();
    const match=/^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(rows.shift()??'');
    const from=timecode(match?.[1],fps),to=timecode(match?.[2],fps);
    const text=rows.join('\n').replace(/<\/?(?:b|i|u|font)\b[^>]*>/gi,'').trim();
    if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||!text||text.length>450)
      throw new Error('Invalid SRT cue '+(index+1)+'. Check timestamps and text.');
    if(from>=duration||to>duration)throw new Error('SRT cue '+(index+1)+' extends beyond the selected time range.');
    mapRanges(from,to,ranges,true,(a,b)=>cues.push(newCaption(id(),a,b-a,text)));
    if(cues.length>captionLimit)throw new Error('This scene supports up to '+captionLimit+' captions.');
  }
  return cues;
}

export function exportSRT(captions,ranges,fps){
  const output=[];
  for(const cue of captions){
    if(!cue.text.trim())continue;
    mapRanges(cue.start,cue.start+cue.length,ranges,false,(from,to)=>{
      const last=output[output.length-1];
      const text=cue.text.trim().replace(/\n\s*\n/g,'\n');
      if(last?.id===cue.id&&last.to===from)last.to=to;
      else output.push({id:cue.id,from,to,text});
    });
  }
  output.sort((a,b)=>a.from-b.from||a.to-b.to);
  return output.map(({from,to,text},i)=>[i+1,showTime(from,fps)+' --> '+showTime(to,fps),text].join('\r\n')).join('\r\n\r\n')+
    (output.length?'\r\n':'');
}

export function activeCaptionWord(cue,frame){
  const offset=frame-cue.start+cue.inFrame;
  if(cue.words)return cue.words.findIndex(range=>range&&range[0]<=offset&&offset<range[1]);
  const words=estimatedWords(cue.text,0,cue.sourceLength);
  return words.findIndex(word=>word.from<=offset&&offset<word.to);
}
