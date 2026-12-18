import {newVoiceSketch} from './lmmi-voice.mjs';

// Pure view of the canonical project settings. No decorative waveform or fake preview.
export function voiceSketchView(saved){
  const v=saved??newVoiceSketch();
  const range=(label,key,min,max,step)=>`<label>${label}<input type="range" min="${min}" max="${max}" step="${step}" value="${v[key]}" data-voice-sketch="${key}" aria-label="${label}"> <output>${v[key]}</output></label>`;
  return `<section class="voice-rack-card" aria-label="Original voice lab">
    <h3>Original voice lab · experimental</h3>
    <p>Build and hear a synthetic vowel from scratch. This first engine study does not speak words or perform lyrics.</p>
    <div class="plan-actions"><button type="button" data-voice-foundation="lower">Lower foundation</button><button type="button" data-voice-foundation="higher">Higher foundation</button></div>
    ${range('Duration (seconds)','seconds',.25,4,.05)}
    ${range('Pitch','pitch',36,76,1)}
    ${range('Resonance','resonance',.75,1.3,.01)}
    ${range('Breath','breath',0,.5,.01)}
    ${range('Brightness','brightness',0,1,.01)}
    ${range('Vibrato','vibrato',0,1,.01)}
    <label>Vowel <select data-voice-sketch="vowel">${['ah','eh','ee','oh','oo'].map(item=>`<option value="${item}" ${item===v.vowel?'selected':''}>${item}</option>`).join('')}</select></label>
    <div class="plan-actions"><button type="button" data-voice-audition>Hear voice</button><button type="button" data-voice-export>Export voice WAV</button><button type="button" data-voice-place>Add voice at playhead</button><button type="button" data-action="bounce">Export full mix WAV</button></div>
    <p>Placed vocals keep their source settings and play with the current score.</p>
  </section>`;
}
