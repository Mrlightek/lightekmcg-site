import {newVoiceSketch} from './lmmi-voice.mjs';

// Pure view of the canonical project settings. No decorative waveform or fake preview.
export function voiceSketchView(saved){
  const v=saved??newVoiceSketch();
  const range=(label,key,min,max,step)=>`<label>${label}<input type="range" min="${min}" max="${max}" step="${step}" value="${v[key]}" data-voice-sketch="${key}" aria-label="${label}"> <output>${v[key]}</output></label>`;
  return `<section class="voice-rack-card" aria-label="Original voice lab">
    <h3>Original voice lab · experimental</h3>
    <p>Build and hear an original synthetic voice. Try a vowel or a timed articulation study. Neither speaks words or performs lyrics.</p>
    <div class="plan-actions"><button type="button" data-voice-foundation="lower">Lower foundation</button><button type="button" data-voice-foundation="higher">Higher foundation</button></div>
    <div class="plan-actions"><button type="button" data-voice-phrase="single" aria-pressed="${!v.phrase}">Single vowel</button><button type="button" data-voice-phrase="study" aria-pressed="${Boolean(v.phrase)}">Articulation study</button></div>
    ${v.phrase?'<p>'+v.phrase.map(segment=>segment.sound+' · '+segment.ms+' ms').join(' / ')+'</p>':''}
    ${range('Pitch','pitch',36-(v.phrase?Math.min(0,...v.phrase.map(segment=>segment.offset)):0),76-(v.phrase?Math.max(0,...v.phrase.map(segment=>segment.offset)):0),1)}
    ${range('Resonance','resonance',.75,1.3,.01)}
    ${range('Breath','breath',0,.5,.01)}
    ${range('Brightness','brightness',0,1,.01)}
    ${range('Vibrato','vibrato',0,1,.01)}
    <label>Vowel <select data-voice-sketch="vowel" ${v.phrase?'disabled':''}>${['ah','eh','ee','oh','oo'].map(item=>`<option value="${item}" ${item===v.vowel?'selected':''}>${item}</option>`).join('')}</select></label>
    <div class="plan-actions"><button type="button" data-voice-audition>Hear voice</button><button type="button" data-voice-export>Export voice WAV</button></div>
    <p>Voice settings are saved inside this project when changed. WAV is an audition artifact, not an automatic score or dialogue take.</p>
  </section>`;
}
