import {beatPresets,channels,drums,stepsPerBar} from './score.mjs';

import {instrumentsFor} from './instrument-library.mjs';

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pitches=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const pitchName=pitch=>pitches[pitch%12]+(Math.floor(pitch/12)-1);

export function scoreWorkspace(pattern,barCount,octave) {
  const grid=Array.from({length:stepsPerBar},(_,step)=>step);
  const cell=(name,step,on,attrs)=>`<button type="button" class="step${step%4===0?' downbeat':''}" aria-label="${name}" aria-pressed="${on}" data-beat-step="${step}" ${attrs}></button>`;
  const beats=grid.map(step=>`<span>${step%4===0?step/4+1:''}</span>`).join('');
  const row=(name,items,css='')=>`<div class="score-row ${css}"><span class="channel-name">${name}</span>${items}</div>`;
  const drumRows=drums.map(({id,label,color})=>row(label,grid.map(step=>
    cell(label+' step '+(step+1),step,pattern.steps[id].includes(step),`data-channel="${id}" style="--channel:${color}"`)).join(''))).join('');
  const bassRows=Array.from({length:12},(_,i)=>octave*12+23-i).map(pitch=>{
    const name=pitchName(pitch);
    const active=new Set(pattern.bass.filter(note=>note.pitch===pitch).map(note=>note.step));
    return row(name,grid.map(step=>cell(name+' step '+(step+1),step,active.has(step),
      `data-pitch="${pitch}" style="--channel:#7bb5bc"`)).join(''), name.includes('♯')?'black-key':'white-key');
  }).join('');
  const bars=Array.from({length:barCount},(_,bar)=>
    `<button type="button" aria-label="Pattern on bar ${bar+1}" data-score-bar="${bar}" aria-pressed="${!pattern.skipBars.includes(bar)}">${bar+1}</button>`).join('');
  return `<div class="score-board">
    <div class="score-board-head"><div><h2>Music</h2><p>Beat sequencer &amp; bass piano roll</p></div>
      <div class="score-actions"><label>Beat preset <select id="beat-preset"><option value="">Choose preset</option>
      ${Object.entries(beatPresets).map(([id,preset])=>`<option value="${id}">${preset.label}</option>`).join('')}</select></label></div>
    </div>
    <section class="sequence" aria-label="Drum step sequencer">
      ${row('Drums',beats,'beat-numbers')}${drumRows}
    </section>
    <section class="piano-roll" aria-label="Bass piano roll">
      <div class="section-head"><h3>Bass piano roll</h3><label>Octave <select id="bass-octave">
        ${[1,2,3,4].map(i=>`<option value="${i}" ${i===octave?'selected':''}>${i}</option>`).join('')}
      </select></label></div>
      ${bassRows}
    </section>
    <section class="pattern-arrangement"><h3>Pattern placement</h3><div class="pattern-bars">${bars}</div></section>
    <section class="channel-mixer"><h3>Instrument library</h3><div class="channel-faders">${channels.map(({id,label,color})=>
      '<label style="--channel:'+color+'">'+label+'<select data-score-instrument="'+id+'" aria-label="'+label+' instrument">'+
      '<option value="synth">Studio synth</option>'+(pattern.userSamples?.[id]?'<option value="user-'+id+'" '+(pattern.instruments?.[id]==='user-'+id?'selected':'')+'>'+esc(pattern.userSamples[id].name)+' · local sample</option>':'')+instrumentsFor(id).map(p=>'<option value="'+p.id+'" '+(pattern.instruments?.[id]===p.id?'selected':'')+'>'+p.label+'</option>').join('')+'</select></label>').join('')}</div></section>
    <section class="channel-mixer"><h3>Channel levels</h3><div class="channel-faders">${channels.map(({id,label,color})=>
      `<label style="--channel:${color}">${label}<input type="range" min="0" max="1" step=".05" value="${pattern.levels[id]}" data-score-level="${id}" aria-label="${label} level"></label>`).join('')}</div></section>
  </div>`;
}
