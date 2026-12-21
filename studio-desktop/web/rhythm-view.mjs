import {allRhythmPatches,rhythmPresets,phraseBars,laneHits,stepEvents,defaultPitch,maxBars,maxLanes} from './rhythm-pattern.mjs';
import {getPatch,articulations} from './acoustic-performance.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(name,key,val='',attrs='')=>'<button type="button" data-music-action="'+key+'" value="'+esc(val)+'" '+attrs+'>'+esc(name)+'</button>';
const opt=(value,label,chosen)=>'<option value="'+esc(value)+'" '+(String(value)===String(chosen)?'selected':'')+'>'+esc(label)+'</option>';
const n=v=>Number(Number(v).toFixed(4));
const field=(label,key,value,min,max,step=.01,attrs='')=>'<label>'+esc(label)+'<input aria-label="'+esc(label)+'" type="number" data-rhythm-field="'+key+'" value="'+n(value)+'" min="'+min+'" max="'+max+'" step="'+step+'" '+attrs+'></label>';
const slider=(label,key,value,min,max,step,attrs='')=>'<label>'+esc(label)+'<input aria-label="'+esc(label)+'" type="range" data-rhythm-field="'+key+'" value="'+n(value)+'" min="'+min+'" max="'+max+'" step="'+step+'" '+attrs+'></label>';
const notes=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const pitchOptions=pitch=>Array.from({length:128},(_,i)=>opt(i,notes[i%12]+(Math.floor(i/12)-1),pitch)).join('');
const patches=allRhythmPatches();
const patchOptions=selected=>[...new Set(patches.map(p=>p.family))].map(f=>'<optgroup label="'+esc(f)+'">'+patches.filter(p=>p.family===f).map(p=>opt(p.id,p.instrument+' · '+p.articulation,selected)).join('')+'</optgroup>').join('');
export function rhythmView(pattern,{editing=false,playing=false,tempo=90,bar=0,half=0,laneId=null,step=-1,inspect=false,previewBar=false}={}){
 const count=phraseBars(pattern),b=Math.min(Math.max(0,bar),count-1),page=pattern.steps===32?Math.min(1,half):0,first=b*pattern.steps+page*16;
 const visible=Array.from({length:16},(_,i)=>first+i);
 return '<section class="rhythm-studio"><header class="rhythm-title"><h2>'+(editing?'Edit rhythm track':'Make a beat')+'</h2><span class="rhythm-state">'+(playing?'Playing · ':'')+tempo+' BPM</span></header>'+
 '<div class="rhythm-toolbar rhythm-actions">'+btn(playing?'Stop preview':'▶ Preview rhythm','rhythm-preview','','class="rhythm-primary" aria-pressed="'+playing+'"')+
 (editing?btn('New beat','rhythm-new'):btn('Add rhythm to song','rhythm-add','','class="rhythm-primary"'))+
 btn('Add sound','rhythm-add-lane','','class="rhythm-add" title="Add a recorded instrument lane"')+
 '<label class="daw-upload rhythm-file">Import sample<input type="file" accept="audio/*,.wav,.mp3,.m4a,.flac" data-rhythm-import multiple aria-label="Import rhythm sample"></label>'+
 btn('Midnight Mas sections','library-tab','projects')+btn('Clear all hits','rhythm-clear')+'</div>'+
 '<div class="rhythm-toolbar rhythm-settings"><label>Starter rhythm<select aria-label="Starter rhythm" data-rhythm-field="preset"><option value="">Choose a rhythm</option>'+Object.entries(rhythmPresets).map(([id,p])=>opt(id,p.name,'')).join('')+'</select></label>'+
 '<label>Grid<select data-rhythm-field="steps" aria-label="Rhythm grid">'+opt(16,'16 steps',pattern.steps)+opt(32,'32 steps',pattern.steps)+'</select></label>'+
 field('Phrase bars','phraseBars',count,1,maxBars,1)+field('Repeat bars','bars',pattern.bars,count,maxBars,1)+slider('Swing','swing',pattern.swing,0,.6,.05)+
 '<label>Preview<select aria-label="Rhythm preview range" data-rhythm-field="previewRange">'+opt('phrase','Phrase',previewBar?'bar':'phrase')+opt('bar','Current bar',previewBar?'bar':'phrase')+'</select></label></div>'+
 '<div class="rhythm-page">'+btn('◀','rhythm-prev','','aria-label="Previous rhythm page"'+(first===0?' disabled':''))+
 '<label>Bar <select aria-label="Rhythm bar" data-rhythm-field="bar">'+Array.from({length:count},(_,i)=>opt(i,i+1,b)).join('')+'</select> / '+count+'</label>'+
 (pattern.steps===32?'<label>Beats <select aria-label="Rhythm half" data-rhythm-field="half">'+opt(0,'1–2',page)+opt(1,'3–4',page)+'</select></label>':'')+
 btn('▶','rhythm-next','','aria-label="Next rhythm page"'+(first+16>=count*pattern.steps?' disabled':''))+
 btn(inspect?'Inspecting hits':'Toggle hits','rhythm-inspect','','aria-pressed="'+inspect+'" title="Switch between adding/removing pads and selecting a hit for editing"')+
 '<span>'+pattern.lanes.length+' sounds</span></div>'+
 '<div class="rhythm-scroll"><div class="rhythm-grid" style="--steps:16"><div class="rhythm-row rhythm-beats"><span>SOUND</span>'+visible.map(i=>'<span class="'+(i%(pattern.steps/4)===0?'beat-start':'')+'">'+(i%(pattern.steps/4)===0?(i%pattern.steps)/(pattern.steps/4)+1:'·')+'</span>').join('')+'<span>LEVEL</span></div>'+
 pattern.lanes.map(l=>{
 const hits=new Set(laneHits(pattern,l)),selected=l.id===laneId;
 return '<div class="rhythm-row '+(l.mute?'rhythm-muted ':'')+(selected?'rhythm-selected':'')+'"><div class="rhythm-sound">'+btn('▶','rhythm-audition',l.id,'aria-label="Hear '+esc(l.name)+'" title="Hear '+esc(l.name)+'"')+
 btn(l.name,'rhythm-lane-select',l.id,'class="rhythm-lane-name" title="Edit '+esc(l.name)+'" aria-label="Edit sound '+esc(l.name)+'"')+
 btn(l.mute?'Muted':'M','rhythm-mute',l.id,'aria-label="Mute '+esc(l.name)+'" aria-pressed="'+l.mute+'"')+'</div>'+
 visible.map((i,j)=>'<button type="button" class="rhythm-pad '+(i%(pattern.steps/4)===0?'beat-start ':'')+(selected&&i===step?'rhythm-hit-selected':'')+'" data-music-action="rhythm-hit" data-lane="'+esc(l.id)+'" data-rhythm-step="'+i+'" value="'+i+'" aria-label="'+esc(l.name)+' hit '+(i+1)+'" aria-pressed="'+hits.has(i)+'" title="'+(l.events?stepEvents(pattern,l,i).length+' events':hits.has(i)?'Hit':'Empty')+'"></button>').join('')+
 '<div class="rhythm-level"><input type="range" aria-label="'+esc(l.name)+' volume" min="0" max="1" step=".05" data-rhythm-field="level" data-lane="'+esc(l.id)+'" value="'+l.level+'">'+btn('Edit','rhythm-lane-select',l.id,'title="Edit sound"')+'</div></div>';
 }).join('')+'</div></div><div class="rhythm-footer"><span>'+(editing?'Changes saved to this track.':'Preview before adding to song.')+'</span></div></section>';
}
export function rhythmLaneInspector(pattern,{laneId,step=-1,sources=[],tempo=90}={}){
 const l=pattern.lanes.find(l=>l.id===laneId)??pattern.lanes[0];if(!l)return '<section class="daw-inspector"><h3>Sound editor</h3><p>Add a sound to begin.</p></section>';
 const attrs='data-lane="'+esc(l.id)+'"', source=sources.find(a=>a.id===l.sourceId),isCustom=l.patch==='custom',chosenStep=Math.max(0,Math.min(pattern.steps*phraseBars(pattern)-1,step)),events=stepEvents(pattern,l,chosenStep),active=laneHits(pattern,l).includes(chosenStep);
 return '<section class="daw-inspector rhythm-inspector"><h3>Sound editor</h3>'+btn('Track settings','pane','track')+'<label>Sound name<input aria-label="Rhythm sound name" data-rhythm-field="name" '+attrs+' maxlength="100" value="'+esc(l.name)+'"></label>'+
 '<label>Instrument / articulation<select aria-label="Rhythm instrument" data-rhythm-field="patch" '+attrs+'>'+(isCustom?opt('custom','Recorded sample','custom'):'')+patchOptions(l.patch)+'</select></label>'+
 (sources.length?'<label>Replace with project sample<select aria-label="Replace with project sample" data-rhythm-field="source" '+attrs+'><option value="">Choose sample</option>'+sources.map(a=>opt(a.id,a.title,l.sourceId)).join('')+'</select></label>':'')+
 '<div class="session-fields">'+slider('Sound volume','level',l.level,0,1,.05,attrs)+slider('Sound pan','pan',l.pan,-1,1,.05,attrs)+field('Default trigger (beats)','length',l.length??.72,.03125,64,.03125,attrs)+'</div>'+
 (!isCustom&&getPatch(l.patch)?.samples.some(s=>s.root!==null)?'<label>New hit pitch<select aria-label="New hit pitch" data-rhythm-field="pitch" '+attrs+'>'+pitchOptions(defaultPitch(l))+'</select></label>':'')+
 (isCustom&&source?'<h4>Sample trim</h4><small>'+esc(source.title)+' · '+n(source.duration)+' s</small><div class="session-fields">'+field('Sample start (s)','trimIn',l.trimIn??0,0,source.duration-.01,.01,attrs)+field('Sample end (s)','trimOut',l.trimOut??source.duration,.01,source.duration,.01,attrs)+field('Sample speed','rate',l.rate??1,.5,2,.05,attrs)+'</div>':'')+
 '<div class="actions">'+btn('Hear sound','rhythm-audition',l.id)+btn('Duplicate sound','rhythm-lane-duplicate',l.id)+btn('Clear hits','rhythm-lane-clear',l.id)+btn('Remove sound','rhythm-lane-delete',l.id)+'</div>'+
 '<h4>Hit editor</h4><label>Selected step<select aria-label="Selected rhythm step" data-rhythm-field="selectedStep">'+Array.from({length:pattern.steps},(_,i)=>{const at=Math.floor(chosenStep/pattern.steps)*pattern.steps+i;return opt(at,'Bar '+(Math.floor(at/pattern.steps)+1)+' · step '+(i+1),chosenStep)}).join('')+'</select></label>'+
 '<div class="actions">'+btn('Add hit','rhythm-event-add',l.id)+btn('Remove step hits','rhythm-event-clear',l.id)+'</div>'+
 (events.length?events.map((e,i)=>'<div class="rhythm-event"><strong>Hit '+(i+1)+'</strong>'+
 (!isCustom&&getPatch(l.patch)?.samples.some(s=>s.root!==null)?'<label>Pitch<select aria-label="Hit '+(i+1)+' pitch" data-rhythm-field="event-pitch" '+attrs+' data-event="'+i+'">'+pitchOptions(e.pitch)+'</select></label>':'')+
 '<div class="session-fields">'+field('Length (beats)','event-length',e.length,.03125,64,.03125,attrs+' data-event="'+i+'"')+field('Velocity','event-velocity',e.velocity,.01,1,.01,attrs+' data-event="'+i+'"')+field('Timing (ms)','event-offsetMs',e.offsetMs??0,-80,80,1,attrs+' data-event="'+i+'"')+'</div>'+
 (!isCustom&&articulations(l.patch).length>1?'<label>Articulation<select data-rhythm-field="event-articulation" '+attrs+' data-event="'+i+'">'+opt('', 'Default',e.articulation??'')+articulations(l.patch).map(p=>opt(p.id,p.articulation,e.articulation)).join('')+'</select></label>':'')+
 btn('Remove hit','rhythm-event-delete',l.id,'data-event="'+i+'"')+'</div>').join(''):active?btn('Edit this hit','rhythm-materialize',l.id):'<p>No hit on this step.</p>')+
 '<h4>Reuse as a sample</h4><div class="actions">'+btn('Save bar to samples','rhythm-save-bar',l.id)+btn('Save phrase to samples','rhythm-save-phrase',l.id)+'</div></section>';
}
export function rhythmSourceLibrary(s,{section='all',part='all'}={}){
 const sections=[{label:'Whole song · '+Math.ceil(s.lengthBeats/4)+' bars',value:'all'},...s.markers.map((m,i)=>({value:String(i),label:m.name+' · '+((s.markers[i+1]?.beat??s.lengthBeats)-m.beat)/4+' bars'}))];
 return '<section class="daw-project-card rhythm-source"><strong>Midnight Mas · editable beat parts</strong><small>Original performances · '+s.tempo+' BPM</small><label>Section<select id="rhythm-source-section" aria-label="Midnight Mas section">'+sections.map(o=>opt(o.value,o.label,section)).join('')+'</select></label><label>Instruments<select id="rhythm-source-part" aria-label="Midnight Mas instruments">'+opt('all','All instruments',part)+s.tracks.map((t,i)=>opt(String(i),t.name,part)).join('')+'</select></label>'+btn('Load into beat editor','rhythm-source-load')+btn('Layer into current beat','rhythm-source-layer')+btn('Use original tempo ('+s.tempo+' BPM)','rhythm-source-tempo')+'<small>Load or layer the original parts, not a mixed audio track.</small></section>';
}
// These are source performances from the original project, not estimates from its mix.
export const originalPhraseSamples=[
 {id:'pan-intro',title:'Steelpan · midnight opening',part:0,bar:0,bars:2},
 {id:'pan-engine',title:'Steelpan · engine room melody',part:0,bar:4,bars:2},
 {id:'pan-hook',title:'Steelpan · main road hook',part:0,bar:12,bars:2},
 {id:'pan-answer',title:'Steelpan · hook answer',part:0,bar:14,bars:2},
 {id:'pan-breakdown',title:'Steelpan · breakdown',part:0,bar:20,bars:2},
 {id:'bass-hook',title:'Finger bass · hook pocket',part:1,bar:12,bars:2},
 {id:'guitar-skank',title:'Guitar · offbeat skank',part:2,bar:4,bars:2},
 {id:'iron-engine',title:'Iron · engine room',part:11,bar:4,bars:2},
 {id:'conga-hook',title:'Conga · main road',part:9,bar:12,bars:2},
 {id:'bongo-answer',title:'Bongos · counter rhythm',part:10,bar:12,bars:2},
 {id:'guiro-engine',title:'Scratcher · güiro',part:12,bar:4,bars:2},
 {id:'shaker-hook',title:'Shaker · push and pull',part:13,bar:12,bars:2}
];
export function rhythmSampleLibrary(filter=''){
 return '<section class="rhythm-phrase-samples"><h3>Midnight Mas · original phrases</h3>'+originalPhraseSamples.filter(p=>('Midnight Mas '+p.title).toLowerCase().includes(filter.toLowerCase())).map(p=>'<article class="daw-project-card"><strong>'+esc(p.title)+'</strong><small>'+p.bars+' bars · recorded instrument performance</small><div class="daw-library-actions">'+btn('Play','rhythm-phrase-play',p.id)+btn('Layer editable','rhythm-phrase-layer',p.id)+btn('Use as sample','rhythm-phrase-sample',p.id)+btn('Save sample','rhythm-phrase-save',p.id)+'</div></article>').join('')+'</section>';
}
