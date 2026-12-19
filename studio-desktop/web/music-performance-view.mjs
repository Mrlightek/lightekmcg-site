import {performancePatches,getPatch,articulations} from './acoustic-performance.mjs';
import {defaultMastering} from './music-mastering.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(label,action,value='')=>'<button type="button" data-music-action="'+action+'" value="'+esc(value)+'">'+esc(label)+'</button>';
const field=(label,key,value,min,max,step=1)=>'<label>'+label+'<input type="number" aria-label="'+label+'" data-music-field="'+key+'" value="'+Number(value.toFixed(4))+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
const check=(label,key,value)=>'<label class="music-check"><input type="checkbox" data-music-field="'+key+'" '+(value?'checked':'')+'>'+label+'</label>';
const pitchName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
export function patchOptions(current=''){
 return Object.entries(Object.groupBy?Object.groupBy(performancePatches,p=>p.family):performancePatches.reduce((a,p)=>{(a[p.family]??=[]).push(p);return a;},{})).map(([group,patches])=>'<optgroup label="'+esc(group)+'">'+patches.map(p=>'<option value="'+p.id+'" '+(p.id===current?'selected':'')+'>'+esc(p.instrument+' · '+p.articulation)+'</option>').join('')+'</optgroup>').join('');
}
export function pianoRoll(track,{bar=0,octave=4,noteId}={}){
 if(!track?.performance)return '';
 const p=track.performance,patch=getPatch(p.patch),note=p.notes.find(n=>n.id===noteId),first=bar*4,last=first+4,low=octave*12-12;
 const rows=Array.from({length:24},(_,i)=>low+23-i).filter(n=>n>=0&&n<=127);
 return '<section class="performance-editor"><header class="session-head"><div><h3>'+esc(track.name)+' — Piano roll</h3><p>'+(patch?esc(patch.instrument+' · '+patch.articulation):'User-recorded sample')+' · '+p.notes.length+' notes</p></div><div class="actions">'+btn('Previous bar','piano-prev')+btn('Next bar','piano-next')+btn('Duplicate bar','piano-copy')+'</div></header>'+
 '<div class="session-fields">'+field('Piano roll bar','piano-bar',bar+1,1,300)+field('Octave','piano-octave',octave,1,9)+
 (patch?'<label>Track articulation<select aria-label="Track articulation" data-music-field="instrument-patch">'+articulations(p.patch).map(x=>'<option value="'+x.id+'" '+(x.id===p.patch?'selected':'')+'>'+esc(x.articulation)+'</option>').join('')+'</select></label>':'')+
 '<button type="button" data-music-action="audition-instrument">Audition selected note / instrument</button></div>'+
 '<div class="piano-scroll"><div class="piano-grid"><div class="piano-label">Pitch</div>'+Array.from({length:16},(_,i)=>'<div class="piano-time">'+(i%4===0?i/4+1:'·')+'</div>').join('')+
 rows.map(pitch=>'<div class="piano-label '+(pitchName(pitch).includes('♯')?'black':'')+'">'+pitchName(pitch)+'</div>'+Array.from({length:16},(_,i)=>{
  const beat=first+i/4,n=p.notes.find(x=>x.pitch===pitch&&((x.beat>=beat-.00001&&x.beat<beat+.25-.00001)||(x.beat<=beat+.00001&&x.beat+x.length>beat+.00001))),exact=n&&Math.abs(n.beat-beat)<.00001;
  return '<button type="button" class="piano-cell '+(i%4===0?'bar-line ':'')+(n?'filled ':'')+(n?.id===noteId?'selected':'')+'" data-music-action="piano-cell" data-pitch="'+pitch+'" data-beat="'+beat+'" value="'+(n?.id||'')+'" aria-label="'+pitchName(pitch)+' beat '+(beat+1).toFixed(2)+'" title="'+(n?'Select note':'Add note')+'">'+(exact?'♪':'')+'</button>';
 }).join('')).join('')+'</div></div>'+
 (note?'<div class="session-fields">'+field('Note start (beats)','note-beat',note.beat,0,1200,'any')+field('Note length (beats)','note-length',note.length,.03125,64,'any')+field('Note pitch (MIDI)','note-pitch',note.pitch,0,127)+field('Note velocity','note-velocity',note.velocity,.01,1,.01)+field('Microtiming offset (ms)','note-offsetMs',note.offsetMs??0,-80,80,1)+
 (patch?'<label>Note articulation<select aria-label="Note articulation" data-music-field="note-articulation"><option value="">Track default</option>'+articulations(p.patch).map(x=>'<option value="'+x.id+'" '+(note.articulation===x.id?'selected':'')+'>'+esc(x.articulation)+'</option>').join('')+'</select></label>':'')+btn('Delete note','note-delete')+'</div>':'<p>Click a cell to add a note. Select existing notes to edit start, pitch, duration, velocity and articulation.</p>')+'</section>';
}
export function masterControls(s,metrics){
 const m=s.mastering??defaultMastering();
 return '<section class="session-master"><h3>Mastering</h3><div class="session-fields">'+check('Enable mastering chain','master-enabled',m.enabled)+field('Master low (dB)','master-low',m.low,-12,12)+field('Master mid (dB)','master-mid',m.mid,-12,12)+field('Master high (dB)','master-high',m.high,-12,12)+field('Compressor threshold (dB)','master-threshold',m.threshold,-36,0)+field('Compressor ratio','master-ratio',m.ratio,1,12,.1)+check('Loudness normalize','master-normalize',m.normalize)+field('Target loudness (LUFS)','master-target',m.target,-24,-8,.5)+check('Sample peak limiter','master-limiter',m.limiter)+field('Peak ceiling (dBFS)','master-ceiling',m.ceiling,-6,-.1,.1)+'</div><div class="actions">'+btn('Analyze mastered mix','analyze')+btn('Export 24-bit stereo WAV','bounce24')+'</div>'+
 (metrics?'<dl class="master-meter"><div><dt>Peak</dt><dd>'+metrics.peakDb.toFixed(1)+' dBFS</dd></div><div><dt>RMS</dt><dd>'+metrics.rmsDb.toFixed(1)+' dBFS</dd></div><div><dt>Estimated integrated loudness</dt><dd>'+metrics.loudness.toFixed(1)+' LUFS</dd></div><div><dt>Clipped samples</dt><dd>'+metrics.clippedSamples+'</dd></div></dl>':'')+'</section>';
}
