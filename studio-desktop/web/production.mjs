import {blankProject,fps,readProject} from './project.mjs';
import {blankStage3D,defaultCamera3D,newObject3D} from './stage3d-project.mjs';
import {workshopLayout} from './stage3d-motion.mjs';
import {clipLimit,editLimits,readSequence,sceneFrames,sequenceFrames,sequenceLimit} from './sequence.mjs';

import {readBible,readPack} from './production-format.mjs';

function mergeBible(base,override){
  const result={...base};
  for(const [key,value] of Object.entries(override)){
    if(['__proto__','constructor','prototype'].includes(key))continue;
    result[key]=value&&typeof value==='object'&&!Array.isArray(value)&&base[key]&&typeof base[key]==='object'&&!Array.isArray(base[key])?
      mergeBible(base[key],value):value;
  }
  return result;
}

export function resolveBible(value,catalog,chain=[]){
  const bible=readBible(value);
  if(chain.includes(bible.key)||chain.length>12)throw new Error('The show bible inherits itself.');
  let body={};
  for(const key of Array.isArray(bible.inherits)?bible.inherits:[]){
    const parent=catalog.find(item=>item.key===key);
    if(parent)body=mergeBible(body,resolveBible(parent,catalog,[...chain,bible.key]).body);
  }
  return {...bible,body:mergeBible(body,bible.body)};
}

export function biblePack(bible,episodeIndex=0){
  const episode=bible.episodes?.[episodeIndex],plan=episode?.segments??bible.shot_plan;
  if(!Array.isArray(plan)||!plan.length)throw new Error('This show bible needs a timed shot plan or episode.');
  const title=(episode?.title?bible.title+' · '+episode.title:bible.title).slice(0,100);
  const segments=plan.map(shot=>{
    const name=String(shot.name??shot.slug??'Scene').replace(/_/g,' ');
    const generator=shot.scene_generator??bible.config?.scene_generator??'';
    const set_recipe=generator==='game_show_stage'?'tpl_game_show':generator==='sports_broadcast_set'?'tpl_sports':generator==='dating_show_set'?'tpl_dating':'tpl_single_camera_drama';
    return {name,duration_seconds:shot.duration_seconds,brief:shot.purpose??'Timed shot from '+bible.title,
      setup:{set_recipe},coverage:[shot.camera_grammar==='camera/hero_push_in'?'PUSH_A':/confessional|analysis/i.test(name)?'A':'WIDE'],
      mode:shot.overlay==='title_card'?'TITLE':shot.overlay==='logo_endcard'?'IDENT':'',
      lower_third:shot.lower_third,overlay_title:shot.title_overlay};
  });
  return readPack({kind:'production_template',version:'1.0.0',key:bible.key,title,segments});
}

export function buildPackReels(pack,id){
  readPack(pack);
  const reels=[];
  let clips=[],frames=0;
  const commit=()=>{
    if(!clips.length)return;
    const title=pack.title.slice(0,84)+' · Reel '+(reels.length+1);
    reels.push({format:'lightek.sequence',version:1,title,clips});
    clips=[];frames=0;
  };
  for(const segment of pack.segments){
    const length=Math.round(segment.duration_seconds*fps);
    const style=Array.isArray(segment.coverage)?segment.coverage:[];
    const coverageAngles={
      WIDE:[35,[0,-8,2]],ESTABLISH:[24,[2,-10,3]],A:[75,[2,-5,1.8]],B:[75,[-2,-5,1.8]],
      OTS_A:[50,[3,-4,1.65]],OTS_B:[50,[-3,-4,1.65]],MED_A:[50,[2,-5,1.8]],MED_B:[50,[-2,-5,1.8]],
      PUSH_A:[65,[2,-6,1.8]],INSERT:[85,[0,-3,1.4]],DUTCH:[35,[4,-6,2.1]]
    };
    const authored=segment.setup?.coverage??style.map((name,i)=>{
      const [lens,location]=coverageAngles[name]??coverageAngles.WIDE;
      return {name,lens,location,start_seconds:segment.duration_seconds*i/style.length};
    });
    const coverage=authored.slice().sort((a,b)=>a.start_seconds-b.start_seconds);
    for(let start=0;start<length;start+=60*fps){
      const end=Math.min(length,start+60*fps), duration=(end-start)/fps;
      const name=(segment.name+(length>60*fps?' · '+(start/(60*fps)+1):'')).slice(0,100);
      const scene=blankProject({title:name,show:pack.title});
      scene.scene=name;scene.duration=duration;scene.use3D=true;scene.stage3d=blankStage3D();
      const recipe=segment.setup?.set_recipe??'';
      const isExterior=/exterior|crime|outdoor/.test(recipe);
      scene.stage3d.objects=isExterior?workshopLayout('courtyard',(kind,label)=>newObject3D(kind,id(),label)):[
        {...newObject3D('box',id(),'Rear wall'),x:0,z:-4,width:10,height:3.2,depth:.2,color:'#6e665e',collider:true},
        {...newObject3D('box',id(),'Blocking table'),x:0,z:-1.5,width:2.1,height:.74,depth:.88,color:'#77635b',collider:true}
      ];
      if(/game_show|sports|dating/.test(recipe)){
        const [platform,wall]=recipe==='tpl_game_show'?['#505b8e','#332c68']:recipe==='tpl_sports'?['#31597b','#162c46']:['#b57a87','#5d3c50'];
        scene.stage3d.objects=[
          {...newObject3D('box',id(),'Stage deck'),width:8,height:.35,depth:5,color:platform,collider:true},
          {...newObject3D('box',id(),'Backdrop'),z:-2.6,width:8,height:3.4,depth:.18,color:wall,collider:true},
          ...[-1.9,1.9].map((x,i)=>({...newObject3D(recipe==='tpl_game_show'?'cylinder':'box',id(),'Presenter station '+(i+1)),
            x,y:.35,width:1,height:1.1,depth:.72,color:platform,collider:true}))
        ];
      }
      scene.stage3d.shadows=true;
      const previous=coverage.filter(s=>s.start_seconds<=start/fps).pop();
      const settings=coverage.filter(s=>s.start_seconds>start/fps&&s.start_seconds<end/fps);
      const shots=new Map([[0,previous]]);
      for(const shot of settings)shots.set(Math.round(shot.start_seconds*fps)-start,shot);
      scene.shots=[...shots.entries()].filter(([frame])=>frame<end-start).map(([frame,preset])=>{
        if(!preset)return {id:id(),name:'Master shot',start:0,focal:35,target:'both',camera3d:{...defaultCamera3D}};
        const [x,z,y]=preset.location, horizontal=Math.hypot(x,z)||1;
        return {id:id(),name:preset.name,start:frame/fps,focal:preset.lens,target:'both',
          camera3d:{...defaultCamera3D,azimuth:Math.atan2(x,-z)*180/Math.PI,
            elevation:Math.max(-15,Math.min(85,Math.atan2(y-1,horizontal)*180/Math.PI)),
            distance:Math.max(1,Math.min(30,Math.hypot(horizontal,y-1))) }};
      });
      const notes=[String(segment.brief??''),'Set recipe: '+recipe];
      for(const [key,label] of [['performance_cues','Performance'],['music_cues','Music']]){
        for(const cue of (Array.isArray(segment[key])?segment[key]:[])){
          const when=Number(cue.time??cue.start);
          if(when>=start/fps&&when<end/fps)notes.push(label+' '+(when-start/fps).toFixed(2)+' s — '+
            String(cue.direction??[cue.purpose,cue.instrumentation,cue.sync].filter(Boolean).join(' · ')));
        }
      }
      scene.planning={script:'',casting:{},notes:notes.join('\n').slice(0,64_000)};
      if(typeof segment.lower_third==='string'||['TITLE','IDENT','CREDITS'].includes(segment.mode)){
        scene.titles=[{id:id(),text:String(segment.lower_third??segment.overlay_title??pack.branding?.series_title??pack.title).slice(0,64)||pack.title.slice(0,64),
          detail:segment.name.slice(0,80),start:0,duration}];
      }
      if(clips.length>=clipLimit||frames+end-start>sequenceLimit)commit();
      clips.push({id:id(),name,scene:readProject(scene),inFrame:0,outFrame:sceneFrames(scene)});
      frames+=end-start;
    }
  }
  commit();
  return reels;
}

export function assembleEpisode(reels,title){
  if(!Array.isArray(reels)||!reels.length)throw new Error('Build production reels before assembling this episode.');
  return readSequence({format:'lightek.sequence',version:1,episode:true,title:String(title).slice(0,100),
    clips:reels.flatMap(reel=>reel.clips)});
}

export function readSeries(document){
  if(document?.format!=='lightek.series'||document.version!==1||typeof document.title!=='string'||!document.title.trim()||
    document.title.length>100||!Array.isArray(document.episodes)||document.episodes.length>40)throw new Error('Choose a .ltkseries workspace.');
  const seen=new Set();
  for(const episode of document.episodes){
    if(!episode||typeof episode.id!=='string'||!episode.id||seen.has(episode.id)||
      typeof episode.name!=='string'||!episode.name.trim()||episode.name.length>100||!episode.edit?.episode)
      throw new Error('The workspace contains an invalid episode.');
    seen.add(episode.id);readSequence(episode.edit);
  }
  return document;
}

const tc=frames=>{
  const total=Math.max(0,frames),sec=Math.floor(total/fps);
  return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60,total%fps].map(n=>String(n).padStart(2,'0')).join(':');
};
const urlFor=path=>/^file:\/\//i.test(path)?path:encodeURI(path.replace(/\\/g,'/')).replace(/#/g,'%23').replace(/\?/g,'%3F');
const fileName=name=>(name.replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'')||'Lightek-Studio')+'-Cut.mp4';
const tag=(schema,fields={})=>({OTIO_SCHEMA:schema,...fields});
const rational=value=>tag('RationalTime.1',{rate:fps,value});
const range=(start,length)=>tag('TimeRange.1',{start_time:rational(start),duration:rational(length)});
const xmlEscape=value=>String(value).replace(/[<>&"']/g,key=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[key]));

export function editableCuts(sequence) {
  let record=0;
  return sequence.clips.map((clip,i)=>{
    const duration=clip.outFrame-clip.inFrame;
    const cut={name:clip.name,reel:'LTK'+String(i+1).padStart(3,'0'),media:clip.mediaName??fileName(clip.scene.title),
      inFrame:clip.inFrame,outFrame:clip.outFrame,sourceFrames:sceneFrames(clip.scene),record,duration};
    record+=duration;
    return cut;
  });
}

function editorialTracks(sequence,cuts){
  const original=sequence.editorial?.tracks??[];
  const duration=sequenceFrames(sequence.clips);
  const tracks=original.map(layer=>({name:layer.name,kind:layer.kind,
    entries:layer.clips.filter(item=>item.start<duration).map(item=>{
      const source=sequence.editorial.sources[item.source];
      return {name:item.name,record:item.start,duration:Math.min(item.end,duration)-item.start,
        media:source.mediaName,sourceFrames:sceneFrames(source.scene),inFrame:item.inFrame};
    })}));
  if(!original.some(layer=>layer.kind==='Video'))tracks.unshift({name:'Picture',kind:'Video',entries:cuts});
  if(!sequence.editorial)tracks.push({name:'Scene mix',kind:'Audio',entries:cuts});
  return tracks;
}

function multitrackXML(sequence,rate,cuts){
  const sources=new Map();
  const tracks=editorialTracks(sequence,cuts);
  const trackXML=track=>{
    const kind=track.kind.toLowerCase();
    const clips=track.entries.map((item,index)=>{
      const key=JSON.stringify([item.media,item.sourceFrames]);
      let file=sources.get(key),fileXML;
      if(!file){
        file='source-'+(sources.size+1);
        sources.set(key,file);
        const path=xmlEscape(urlFor(item.media));
        fileXML='<file id="'+file+'"><name>'+xmlEscape(item.media)+'</name><pathurl>'+path+'</pathurl>'+
          '<duration>'+item.sourceFrames+'</duration>'+rate+'<media><video/><audio/></media></file>';
      }else fileXML='<file id="'+file+'"/>';
      const id=kind+'-'+(tracks.indexOf(track)+1)+'-'+(index+1);
      return '<clipitem id="'+id+'"><name>'+xmlEscape(item.name)+'</name><duration>'+item.sourceFrames+'</duration>'+rate+
        '<start>'+item.record+'</start><end>'+(item.record+item.duration)+'</end><in>'+item.inFrame+'</in>'+
        '<out>'+(item.inFrame+item.duration)+'</out>'+fileXML+
        '<sourcetrack><mediatype>'+kind+'</mediatype><trackindex>1</trackindex></sourcetrack></clipitem>';
    }).join('');
    return '<track><name>'+xmlEscape(track.name)+'</name>'+clips+'</track>';
  };
  const part=kind=>'<'+kind.toLowerCase()+'>'+tracks.filter(track=>track.kind===kind).map(trackXML).join('')+'</'+kind.toLowerCase()+'>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="5"><sequence><name>'+
    xmlEscape(sequence.title)+'</name><duration>'+sequenceFrames(sequence.clips)+'</duration>'+rate+
    '<media>'+part('Video')+part('Audio')+'</media></sequence></xmeml>';
}

export function editorialFile(sequence,kind) {
  const cuts=editableCuts(sequence), title=sequence.title;
  if(!cuts.length)throw new Error('Add a scene to the sequence before exporting an edit.');
  if(kind==='edl'){
    return ['TITLE: '+title.replace(/[\r\n]/g,' '),'FCM: NON-DROP FRAME','',
      ...cuts.flatMap((c,i)=>[String(i+1).padStart(3,'0')+'  '+c.reel+'   V     C        '+
        [c.inFrame,c.outFrame,c.record,c.record+c.duration].map(tc).join(' '),
      '* FROM CLIP NAME: '+c.media.replace(/[\r\n]/g,' '),''])].join('\n');
  }
  if(kind==='otio'){
    const track=(name,kind,entries)=>{
      const children=[];
      let position=0;
      for(const entry of entries){
        if(entry.record>position)children.push(tag('Gap.1',{name:'',source_range:range(0,entry.record-position),
          effects:[],markers:[],metadata:{}}));
        children.push(tag('Clip.2',{name:entry.name,source_range:range(entry.inFrame,entry.duration),
          media_references:{DEFAULT_MEDIA:tag('ExternalReference.1',{target_url:urlFor(entry.media),
            available_range:range(0,entry.sourceFrames),metadata:{}})},active_media_reference_key:'DEFAULT_MEDIA',
          effects:[],markers:[],metadata:entry.reel?{reel:entry.reel}:{}}));
        position=entry.record+entry.duration;
      }
      return tag('Track.1',{name,kind,source_range:null,effects:[],markers:[],metadata:{},children});
    };
    const tracks=editorialTracks(sequence,cuts).map(layer=>track(layer.name,layer.kind,layer.entries));
    return JSON.stringify(tag('Timeline.1',{name:title,metadata:{},global_start_time:rational(0),
      tracks:tag('Stack.1',{name:'tracks',source_range:null,children:tracks,effects:[],markers:[],metadata:{}})}),null,2);
  }
  if(kind!=='xml')throw new Error('Choose OTIO, CMX EDL, or XML.');
  const rate='<rate><timebase>'+fps+'</timebase><ntsc>FALSE</ntsc></rate>';
  if(sequence.editorial)return multitrackXML(sequence,rate,cuts);
  const elements=(audio)=>cuts.map((c,i)=>`<clipitem id="${c.reel}-${audio?'a':'v'}"><name>${xmlEscape(c.name)}</name>`+
    `<duration>${c.sourceFrames}</duration>${rate}<start>${c.record}</start><end>${c.record+c.duration}</end>`+
    `<in>${c.inFrame}</in><out>${c.outFrame}</out>`+
    (audio?`<file id="${c.reel}"/>`:`<file id="${c.reel}"><name>${xmlEscape(c.media)}</name><pathurl>${xmlEscape(urlFor(c.media))}</pathurl>`+
    `<duration>${c.sourceFrames}</duration>${rate}<media><video/><audio/></media></file>`)+
    `<sourcetrack><mediatype>${audio?'audio':'video'}</mediatype><trackindex>1</trackindex></sourcetrack>`+
    `<link><linkclipref>${c.reel}-${audio?'v':'a'}</linkclipref><mediatype>${audio?'video':'audio'}</mediatype>`+
    `<trackindex>1</trackindex><clipindex>${i+1}</clipindex></link></clipitem>`).join('');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="5"><sequence><name>'+
    xmlEscape(title)+'</name><duration>'+cuts.reduce((sum,c)=>sum+c.duration,0)+'</duration>'+rate+
    '<media><video><track>'+elements(false)+'</track></video><audio><track>'+elements(true)+
    '</track></audio></media></sequence></xmeml>';
}

export async function productionCatalog(){
  const read=async name=>{
    const response=await fetch('./assets/production/'+name+'.json');
    if(!response.ok)throw new Error('Studio could not open the production catalog.');
    return response.json();
  };
  const [bibles,packs,formats]=await Promise.all([read('show_bible_packs'),read('production_packs'),read('production_formats')]);
  return {bibles:bibles.map(item=>resolveBible(item,bibles)),packs:[...packs,...formats]};
}


const decodeMedia=value=>{
  try{return decodeURIComponent(value).replace(/\\/g,'/').split('/').pop().toLowerCase();}
  catch(_){return String(value).toLowerCase();}
};
const clockFrame=value=>{
  const match=/^(\d{2}):(\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if(!match||Number(match[2])>59||Number(match[3])>59||Number(match[4])>=fps)throw new Error('Use 24 fps non-drop-frame timecode.');
  const [hh,mm,ss,ff]=match.slice(1).map(Number);
  return ((hh*60+mm)*60+ss)*fps+ff;
};
const timed=value=>{
  if(!value||value.rate!==fps||!Number.isInteger(value.value))throw new Error('Import editorial at 24 fps.');
  return value.value;
};

function otioTracks(source) {
  const timeline=JSON.parse(source);
  if(!timeline.OTIO_SCHEMA?.startsWith('Timeline.')||!Array.isArray(timeline.tracks?.children))
    throw new Error('Choose an OpenTimelineIO timeline.');
  return timeline.tracks.children.map(track=>{
    if(!['Video','Audio'].includes(track.kind)||track.effects?.length||track.source_range)
      throw new Error('Import picture and audio tracks without track effects or trims.');
    const clips=[];
    let record=0;
    for(const item of track.children){
      const range=item.source_range,count=timed(range?.duration);
      if(count<=0)throw new Error('Each editorial item needs a positive duration.');
      if(item.OTIO_SCHEMA?.startsWith('Clip.')&&!item.effects?.length){
        const media=item.media_reference??item.media_references?.[item.active_media_reference_key];
        clips.push({name:item.name,media:media?.target_url,start:timed(range?.start_time),record,end:record+count,count});
      }else if(!item.OTIO_SCHEMA?.startsWith('Gap.')){
        throw new Error('Bake transitions and retimes before importing.');
      }
      record+=count;
    }
    return {name:track.name,kind:track.kind,clips};
  });
}

function xmlTracks(source) {
  const xml=new DOMParser().parseFromString(source,'text/xml');
  const root=xml.querySelector('xmeml > sequence');
  if(!root||root.querySelector('rate > timebase')?.textContent!==String(fps)||
      root.querySelector('rate > ntsc')?.textContent==='TRUE')
    throw new Error('Import Final Cut Pro 7 XML at 24 fps.');
  const text=(node,tag)=>node.querySelector(tag)?.textContent;
  const files=new Map([...xml.querySelectorAll('file[id]')].filter(f=>text(f,'pathurl')||text(f,'name')).
    map(f=>[f.getAttribute('id'),text(f,'pathurl')??text(f,'name')]));
  return [...root.querySelectorAll('media > video > track, media > audio > track')].map((track,index)=>{
    if(track.querySelector('transitionitem'))throw new Error('Bake XML transitions before importing.');
    return {kind:track.parentElement.tagName==='video'?'Video':'Audio',name:text(track,':scope > name')??'Track '+(index+1),
      clips:[...track.querySelectorAll(':scope > clipitem')].map(item=>{
        if(item.querySelector('filter > effect > effectid')?.textContent==='timeremap')throw new Error('Bake XML retimes before importing.');
        const start=Number(text(item,'in')),count=Number(text(item,'out'))-start;
        return {name:text(item,'name'),media:files.get(item.querySelector('file')?.getAttribute('id')),start,count,
          record:Number(text(item,'start')),end:Number(text(item,'end'))};
      })};
  });
}

function edlEvents(source){
  if(/FCM:\s*DROP FRAME/i.test(source))throw new Error('Use non-drop-frame CMX timecode.');
  const cuts=[];
  for(const line of source.split(/\r?\n/)){
    const mark=/^\*\s*FROM CLIP NAME:\s*(.+)$/i.exec(line);
    if(mark&&cuts.length){cuts[cuts.length-1].media=mark[1].trim();continue;}
    const event=/^\s*\d+\s+(\S+)\s+V\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s*$/.exec(line);
    if(!event)continue;
    const [,reel,type,from,to,start,end]=event;
    if(type!=='C')throw new Error('Import CMX picture cuts without transitions.');
    const first=clockFrame(from);
    cuts.push({name:reel,media:reel,start:first,count:clockFrame(to)-first,record:clockFrame(start),end:clockFrame(end)});
  }
  return cuts;
}

export function importEditorial(source,kind,sequence,id){
  const readers={otio:otioTracks,xml:xmlTracks,edl:source=>[{kind:'Video',name:'Picture',clips:edlEvents(source)}]};
  if(!readers[kind])throw new Error('Choose an OTIO, EDL, or Final Cut Pro 7 XML file.');
  const raw=readers[kind](source);
  const limits=editLimits(sequence);
  if(raw.length>16||raw.reduce((sum,track)=>sum+track.clips.length,0)>limits.clips*4)
    throw new Error('This edit exceeds its editorial track or item limit.');
  const known=editableCuts(sequence).map((entry,i)=>({item:sequence.clips[i],media:entry.media,reel:entry.reel}));
  const pool=[...known,...(sequence.editorial?.sources??[]).map(item=>({item,media:item.mediaName}))];
  const sources=[];
  const origin=kind==='edl'?raw[0].clips[0]?.record??0:0;
  const tracks=raw.map(track=>({
    name:String(track.name||track.kind).slice(0,100),kind:track.kind,
    clips:track.clips.map(event=>{
      const media=event.media?decodeMedia(event.media):'';
      const matches=pool.filter(entry=>(media&&decodeMedia(entry.media)===media)||entry.reel===event.media&&Boolean(entry.reel));
      const unique=[...new Map(matches.map(match=>[match.item.scene.title+'\0'+match.media,match])).values()];
      if(unique.length!==1)throw new Error('Set a unique source media reference for '+String(event.media??event.name??'the incoming clip')+'.');
      const {item,media:mediaName}=unique[0];
      if(!Number.isInteger(event.start)||!Number.isInteger(event.count)||event.start<0||event.count<=0||
          event.start+event.count>sceneFrames(item.scene)||!Number.isInteger(event.record)||event.record<origin||
          event.end-event.record!==event.count||event.end-origin>limits.frames)
        throw new Error('The edit has an invalid source or record range.');
      let source=sources.findIndex(entry=>entry.scene===item.scene&&entry.mediaName===mediaName);
      if(source<0){source=sources.length;sources.push({scene:item.scene,mediaName});}
      return {name:String(event.name??item.name).slice(0,100)||item.scene.title,
        source,start:event.record-origin,end:event.end-origin,inFrame:event.start};
    }).sort((a,b)=>a.start-b.start)
  }));
  const next={...sequence,title:sequence.title.slice(0,91)+' · Edit'};
  const applied=applyEditorialTracks(next,{tracks,sources},id);
  if(kind==='edl')delete applied.editorial;
  return applied;
}

export function editableTrackDocument(sequence) {
  const previous=sequence.editorial??{tracks:[],sources:[]};
  const tracks=previous.tracks.slice(),sources=previous.sources.slice();
  const clips=editableCuts(sequence).map((cut,index)=>{
    const scene=sequence.clips[index].scene;
    let source=sources.findIndex(entry=>entry.scene===scene&&entry.mediaName===cut.media);
    if(source<0){source=sources.length;sources.push({scene,mediaName:cut.media});}
    return {name:cut.name,source,start:cut.record,end:cut.record+cut.duration,inFrame:cut.inFrame};
  });
  if(!tracks.some(track=>track.kind==='Video'))tracks.unshift({name:'Picture',kind:'Video',clips});
  if(!sequence.editorial)tracks.push({name:'Scene mix',kind:'Audio',clips});
  return {tracks,sources};
}

export function applyEditorialTracks(sequence,editorial,id){
  readSequence({...sequence,editorial});
  const {tracks,sources}=editorial,limits=editLimits(sequence);
  const picture=tracks.filter(track=>track.kind==='Video'),audio=tracks.filter(track=>track.kind==='Audio');
  const changes=[...new Set([0,...picture.flatMap(track=>track.clips.flatMap(clip=>[clip.start,clip.end]))])].sort((a,b)=>a-b);
  const clips=[];
  let previous;
  for(let index=0;index+1<changes.length;index++){
    const start=changes[index],end=changes[index+1];
    const covered=picture.map(track=>track.clips.find(clip=>clip.start<=start&&clip.end>=end)).filter(Boolean);
    const item=covered[covered.length-1];
    if(!item)throw new Error('Cover picture gaps with a linked scene before applying the tracks.');
    const inFrame=item.inFrame+start-item.start,outFrame=inFrame+end-start;
    if(previous===item)clips[clips.length-1].outFrame=outFrame;
    else clips.push({id:id(),name:item.name,...sources[item.source],inFrame,outFrame});
    previous=item;
  }
  if(!clips.length||clips.length>limits.clips)throw new Error('The resulting picture cut exceeds this edit’s scene limit.');
  if(audio.some(track=>track.clips.some(item=>item.end>sequenceFrames(clips))))
    throw new Error('Extend picture to cover the audio.');
  return readSequence({...sequence,clips,editorial});
}
