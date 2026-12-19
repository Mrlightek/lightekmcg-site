import {activeMusic,musicCover,productionPalette} from './lmmi-music-production.mjs';

const e=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const button=(label,action,value='',extra='')=>'<button type="button" data-creative="'+action+'" value="'+e(value)+'" '+extra+'>'+e(label)+'</button>';
const option=(value,label,current)=>'<option value="'+e(value)+'"'+(value===current?' selected':'')+'>'+e(label)+'</option>';
const field=(label,name,value,limit=100)=>'<label>'+label+'<input name="'+name+'" required maxlength="'+limit+'" value="'+e(value)+'"></label>';
const number=(label,name,value,min,max,step='1')=>'<label>'+label+'<input name="'+name+'" required type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+e(value)+'"></label>';
const form=(kind,body,action)=>'<form data-decision="'+kind+'">'+body+'<button type="submit">'+action+'</button></form>';
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+e(value)+'">';
const time=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
const parts=['kick','snare','hat','clap'];
const colors={kick:'coral',snare:'gold',hat:'gold',bass:'teal',keys:'blue',lead:'violet',pad:'teal'};
const instruments={kick:'Kick',snare:'Snare',hat:'Hi-hat',clap:'Clap',bass:'Bass',keys:'Keys',pad:'Pad',lead:'Lead'};
const select=(label,name,items,current)=>'<label>'+e(label)+'<select aria-label="'+e(label)+'" name="'+name+'">'+
  Object.entries(items).map(([value,label])=>option(value,label,current)).join('')+'</select></label>';
const check=(label,name,value)=>'<label class="canvas-check"><input type="checkbox" name="'+name+'" '+(value?'checked':'')+'>'+e(label)+'</label>';

function arrange(score,recordings,selection){
  const part=score.playlist.find(item=>item.id===selection.clip)??score.playlist[0];
  const pattern=score.patterns.find(item=>item.id===part.pattern_id);
  const track=score.tracks.find(item=>item.id===selection.track)??score.tracks.find(item=>item.id==='lead')??score.tracks[0];
  const bar=selection.bar<pattern.bars?selection.bar:0;
  const lane=pattern.tracks.find(item=>item.track_id===track.id);
  const hits=new Set(lane?.notes.map(note=>Math.floor(note.beat*4)+'/'+(parts.includes(track.instrument)?48:note.pitch)));
  const band=parts.includes(track.instrument)?[48]:Array.from({length:29},(_,i)=>
    Math.min(96,Math.max(24,...(lane?.notes.map(note=>note.pitch)??[72]))+2)-i).filter(pitch=>pitch>=0);
  const graph='<div class="music-graph" aria-label="Composition dependencies">'+
    '<div><b>'+e(pattern.name)+'</b><small>Reusable pattern</small>'+
    form('music-connect',hidden('id',part.id)+'<label>Pattern source<select name="pattern" aria-label="Pattern source">'+score.patterns
      .filter(item=>item.bars===pattern.bars).map(item=>option(item.id,item.name,pattern.id)).join('')+
      '</select></label>','Connect')+'</div><span aria-hidden="true">→</span>'+
    '<div><b>'+e(track.name)+'</b>'+form('music-instrument',hidden('id',track.id)+
      select('Instrument source','instrument',Object.fromEntries(Object.entries(instruments)
        .filter(([voice])=>parts.includes(voice)===parts.includes(track.instrument))),track.instrument),'Connect instrument')+
    '</div><span aria-hidden="true">→</span>'+
    '<div><b>Output</b><small>Studio audio mixer</small></div></div>';
  const timeline='<section aria-label="Song timeline" class="music-timeline"><div class="music-ruler">'+
    score.playlist.map(clip=>{
      const block=score.patterns.find(item=>item.id===clip.pattern_id);
      return button(block.name,'music-clip',clip.id,'data-music-drag="'+e(clip.id)+'" draggable="true" aria-pressed="'+String(clip===part)+
        '" style="flex:'+block.bars*clip.repeat+'" title="Bar '+(clip.bar+1)+' · '+e(block.name)+'"');
    }).join('')+'</div>'+
    score.tracks.map(item=>'<div class="music-lane"><span>'+e(item.name)+'</span><div>'+score.playlist.map(clip=>{
      const block=score.patterns.find(p=>p.id===clip.pattern_id);
      const count=block.tracks.find(l=>l.track_id===item.id)?.notes.length??0;
      return '<button type="button" data-creative="music-lane" value="'+e(JSON.stringify([clip.id,item.id]))+
        '" title="'+e(item.name+' · '+block.name)+'" style="flex:'+block.bars*clip.repeat+
        '" class="'+(count&&!item.muted?colors[item.instrument]??'blue':'')+'" aria-pressed="'+String(clip===part&&track===item)+'">'+
        (count?count*clip.repeat:'')+'</button>';
    }).join('')+'</div></div>').join('')+
    (recordings.length?'<div class="music-lane music-recordings"><span>Recordings</span><div>'+recordings.map(clip=>
      '<span title="'+e(clip.name)+'" style="left:'+100*clip.beat/(score.bars*4)+'%;width:'+
      100*clip.seconds*score.tempo/60/(score.bars*4)+'%">'+e(clip.name)+'</span>').join('')+'</div></div>':'')+
    '</section>';
  const options=score.playlist.filter(item=>item!==part).map(item=>option(item.id,score.patterns.find(p=>p.id===item.pattern_id).name)).join('');
  return timeline+graph+'<details class="music-source" data-music-details="add-track"><summary>Add instrument track</summary>'+
    form('music-add-track',field('Track name','name','')+select('New instrument','instrument',instruments,'keys'),'Add track')+'</details>'+
    '<details class="music-editor" open><summary>Section and notes</summary><div class="music-editors">'+
    '<section><h3>'+e(pattern.name)+'</h3>'+form('music-block',hidden('id',part.id)+
      number('Repeat the pattern','repeat',part.repeat,1,8)+number('Intensity','velocity',part.velocity,0,1,.05),'Apply section')+
    (options?form('music-order',hidden('id',part.id)+'<label>Move to the position of<select name="before">'+options+'</select></label>','Move section'):'')+
    '</section><section><h3>'+e(track.name)+'</h3><div class="music-grid-tools">'+
    '<label>Instrument<select data-music-select="track" aria-label="Piano roll instrument">'+score.tracks.map(item=>option(item.id,item.name,track.id)).join('')+'</select></label>'+
    '<label>Pattern bar<select data-music-select="bar" aria-label="Pattern bar">'+Array.from({length:pattern.bars},(_,i)=>
      option(String(i),String(i+1),String(bar))).join('')+'</select></label></div>'+
    '<div class="music-piano" aria-label="Interactive piano roll">'+band.map(pitch=>'<div class="music-piano-row"><span>'+(
      parts.includes(track.instrument)?'Hit':(['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][pitch%12]+(Math.floor(pitch/12)-1)))+'</span>'+
      Array.from({length:16},(_,i)=>{
        const beat=bar*4+i/4;
        return button('Note '+pitch+' step '+(i+1),'music-note',JSON.stringify({pattern:pattern.id,track:track.id,pitch,beat}),
          'aria-pressed="'+String(hits.has((bar*16+i)+'/'+pitch))+'" class="note-step"');
      }).join('')+'</div>').join('')+'</div></section></div></details>';
}

function inserts(id,effects){
  const core=window.LightekMusicCore;
  return '<details data-music-details="effects-'+e(id)+'"><summary>Effects'+(effects?.length?' · '+effects.length:'')+'</summary>'+
    (effects??[]).map((effect,index)=>{
      const spec=core.effectSpecs[effect.kind], values=core.effectParams(effect);
      return '<h4>'+e(spec.label)+'</h4>'+form('music-effect',hidden('id',id)+hidden('effectId',effect.id)+
        Object.entries(spec.params).map(([key,[min,max,,step,label]])=>number(label,key,values[key],min,max,step)).join('')+
        check('Bypass','muted',!effect.enabled)+check('Remove insert','remove',false)+
        select('Position in chain','direction',{keep:'Keep position',...(index?{up:'Earlier'}:{}),
          ...(index<effects.length-1?{down:'Later'}:{})},'keep'),'Apply effect');
    }).join('')+form('music-insert',hidden('id',id)+
      select('Insert effect','effect',Object.fromEntries(Object.entries(core.effectSpecs).map(([key,spec])=>[key,spec.label])),'eq'),
      'Add effect')+'</details>';
}

function automation(score,id){
  const core=window.LightekMusicCore;
  const target=id==='master'?{master:true}:core.mixerState(score).buses.some(bus=>bus.id===id)?{bus_id:id}:id;
  const specs=core.automationSpecs(target,score);
  const points=Object.entries(specs).flatMap(([parameter,spec])=>[...(core.automationLane(score,target,parameter)?.points??[])]
    .sort((a,b)=>a.beat-b.beat).map(point=>'<li>'+e(spec.label)+' · Beat '+point.beat+' · '+point.value+' · '+e(point.curve)+'</li>')).join('');
  return '<details data-music-details="automation-'+e(id)+'"><summary>Automation</summary>'+
    (points?'<ul>'+points+'</ul>':'')+
    form('music-automation',hidden('id',id)+select('Automate','parameter',Object.fromEntries(Object.entries(specs).map(([key,spec])=>
      [key,spec.label+' ('+spec.min+' to '+spec.max+')'])),'gain')+
      number('Automation beat','beat',0,0,score.bars*4,.25)+number('Automation value','value',.75,-1,18000,'any')+
      select('Transition','curve',{linear:'Fade to point',hold:'Jump at point'},'linear')+
      check('Remove this point','remove',false),'Write point')+'</details>';
}

function mix(score,recordings,mastering){
  const {master,buses}=window.LightekMusicCore.mixerState(score);
  return '<section class="music-mixer" aria-label="Track mixer">'+score.tracks.map(track=>'<section><h3>'+e(track.name)+'</h3>'+
    form('music-mix',hidden('id',track.id)+number('Level','gain',track.gain,0,1.5,.01)+
      number('Pan','pan',track.pan,-1,1,.05)+number('Low-pass Hz','cutoff',track.cutoff,100,18000,1)+
      number('Echo','delay',track.delay,0,.6,.01)+check('Mute','muted',track.muted)+check('Solo','solo',track.solo),'Apply mix')+
    (buses.length?form('music-route',hidden('id',track.id)+select('Channel output','bus',
      {'':'Master',...Object.fromEntries(buses.map(bus=>[bus.id,bus.name]))},track.bus_id??''),'Connect output'):'')+
    inserts(track.id,track.effects)+automation(score,track.id)+
    button('Export stem','music-stem',track.id)+'</section>').join('')+'</section>'+
    '<details class="music-source" data-music-details="mix-groups"><summary>Mix groups</summary>'+
    form('music-bus',field('New group name','name','')+hidden('gain',1)+hidden('pan',0),'Add group')+
    buses.map(bus=>'<section><h3>'+e(bus.name)+'</h3>'+form('music-bus',hidden('id',bus.id)+field('Group name','name',bus.name)+
      number('Group level','gain',bus.gain,0,1.5,.01)+number('Group pan','pan',bus.pan,-1,1,.05)+
      check('Mute group','muted',bus.muted)+check('Solo group','solo',bus.solo),'Apply group')+inserts(bus.id,bus.effects)+automation(score,bus.id)+
      '</section>').join('')+'</details>'+
    '<section class="music-source music-master" aria-label="Master output"><h3>Master output</h3>'+
    form('music-master',number('Output level','gain',master.gain,0,1.5,.01)+
      number('Sample peak ceiling (dBFS)','ceiling',mastering?.ceiling??-1,-12,-.1,.1)+
      check('Normalize mix to ceiling','normalize',mastering?.normalize),'Apply master')+
    inserts('master',master.effects)+automation(score,'master')+'</section>'+
    '<section class="music-source"><h3>Recordings</h3><div class="creative-actions">'+button('Start recording','music-record')+
    button('Finish recording','music-record-stop')+(recordings.length?button('Export recordings stem','music-stem','recordings'):'')+'</div>'+
    '<label>Add local audio<input type="file" data-music-file="recording" accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"></label>'+
    (recordings.length?recordings.map(clip=>'<section><h3>'+e(clip.name)+'</h3>'+form('music-recording-mix',hidden('id',clip.id)+
      number('Start beat','beat',clip.beat,0,score.bars*4,.25)+number('Volume','gain',clip.gain,0,1,.01)+
      '<label class="canvas-check"><input type="checkbox" name="remove">Remove from arrangement</label>','Apply recording')+'</section>').join(''):'')+
    '</section>';
}

function albumView(production){
  return '<section class="music-source"><h3>Album sequence</h3><ol>'+production.arrangements.map(item=>
    '<li>'+button(item.label,'music-open-arrangement',item.id,'aria-pressed="'+String(item.id===production.active)+'"')+'</li>').join('')+
    '</ol>'+form('music-track-order',select('Move current track','direction',{up:'Earlier',down:'Later'},'up'),'Move track')+
    button('Remove selected track','music-remove-arrangement')+
    '<label>Add an editable production<input type="file" data-music-file="album-track" accept=".ltkstudio"></label></section>';
}

function artistView(production,project){
  const a=production.artist??{};
  const active=activeMusic(production);
  return '<div class="music-artist-layout"><section aria-label="Album artwork" class="music-art">'+musicCover(production,project.title)+
    '<div class="creative-actions">'+productionPalette.map(color=>button(color[0].toUpperCase()+color.slice(1),'music-art',color)).join('')+
    button('Export album artwork','music-cover')+'</div></section><section><h2>Artist identity</h2>'+
    form('music-artist',field('Artist name','name',a.name)+field('Genres','genres',a.genres,140)+
      field('Artistic identity','identity',a.identity,240)+field('Character reference','character',a.character,160)+
      field('Wardrobe','wardrobe',a.wardrobe,160)+field('Performance character','performance',a.performance,160)+
      number('Low MIDI note','low',a.range?.[0]??48,0,127)+number('High MIDI note','high',a.range?.[1]??72,1,127),'Save artist identity')+
    '<div class="music-source"><label>Reuse artist identity<input type="file" data-music-file="artist" accept=".json,.ltkartist"></label>'+
    (a.id?button('Export artist identity','music-artist-export'):'')+
    '<label>Link LMMI voice identity<input type="file" data-music-file="voice" accept=".json"></label>'+
    '<p>'+(a.voice?e(a.voice.identity.name)+' · revision '+a.voice.identity.revision+' linked. ':'')+
    'Natural voice performance awaits a reviewed LMMI vocal capability.</p></div><h3>Discography in this project</h3><ul>'+
    production.arrangements.map(item=>'<li>'+e(item.label)+(item===active?' · Current':'')+'</li>').join('')+
    '</ul></section></div>';
}

export function musicProductionMarkup(project,selection){
  const production=project.musicProduction;
  const {score,recordings,revision,mastering,label}=activeMusic(production);
  const panel=selection.panel;
  return '<section class="music-production" aria-label="Music production"><header class="music-session-head"><div><h2>'+
    e(project.title)+'</h2><p>'+e(production.artist?.name??'Original production')+' · '+time(score.bars*240/score.tempo)+
    ' · '+score.tempo+' BPM · Revision '+revision+'</p></div><div class="creative-actions">'+
    button('Play arrangement','music-play','', 'class="accent"')+button('Stop music','music-stop')+
    button('Export mix WAV','music-export')+button('Export MIDI','music-midi')+'</div></header>'+
    '<div class="music-branch-bar"><label>Arrangement<select aria-label="Arrangement" data-music-select="arrangement">'+production.arrangements.map(item=>
    option(item.id,item.label,production.active)).join('')+'</select></label>'+
    button('Fork arrangement','music-branch')+button('Create soundtrack variation','music-cinematic')+
    '<details data-music-details="song-settings"><summary>Song settings</summary>'+form('music-tempo',number('Tempo in BPM','tempo',score.tempo,40,240),'Apply tempo')+
    form('music-track-name',field('Arrangement name','name',label),'Rename')+
    '<label>Import MIDI as a new arrangement<input type="file" data-music-file="midi" accept=".mid,.midi"></label></details></div>'+
    '<nav class="music-panels" aria-label="Production views">'+['Arrange','Mix','Artist',...(production.template==='album'?['Album']:[])].map(view=>
    button(view,'music-panel',view,'aria-pressed="'+String(panel===view)+'"')).join('')+'</nav>'+
    (panel==='Mix'?mix(score,recordings,mastering):panel==='Artist'?artistView(production,project):
      panel==='Album'&&production.template==='album'?albumView(production):arrange(score,recordings,selection))+'</section>';
}
