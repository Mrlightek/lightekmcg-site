import {planRecordedSpeech} from './lmmi-recorded-speech.mjs';
import {speechRegions,speechLanguages,speechCadences} from './lmmi-speaking-style.mjs';
import {newVoiceSketch} from './lmmi-voice.mjs';

import {defaultSpeechText,speechDeliveries,speechDictionarySize,planSpeech} from './lmmi-speech.mjs';
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Pure view of the canonical project settings. No decorative waveform or fake preview.
export function voiceSketchView(saved){
  const v=saved??newVoiceSketch();
  const recorded=v.speechMode==='recorded';
  const plan=v.speech&&!recorded?planSpeech(v.speech,v.pitch):null;
  const recordingPlan=v.speech&&recorded?planRecordedSpeech(v.speech,v.recordedCorpus??{version:1,clips:[]}):null;
  const range=(label,key,min,max,step)=>`<label>${label}<input type="range" min="${min}" max="${max}" step="${step}" value="${v[key]}" data-voice-sketch="${key}" aria-label="${label}"> <output>${v[key]}</output></label>`;
  const select=(label,key,choices,value)=>`<label>${label} <select data-voice-speech-${key}>${Object.entries(choices).map(([id,name])=>`<option value="${id}" ${id===value?'selected':''}>${escape(name)}</option>`).join('')}</select></label>`;
  return `<section class="voice-rack-card" aria-label="Original voice lab">
    <h3>Original voice lab · experimental</h3>
    <p>The procedural speech renderer failed listening review. Use authorized recordings for real speech studies; original voice synthesis remains research.</p>
    <div class="plan-actions"><button type="button" data-voice-foundation="lower">Lower foundation</button><button type="button" data-voice-foundation="higher">Higher foundation</button></div>
    <div class="plan-actions"><button type="button" data-voice-phrase="single" aria-pressed="${!v.phrase&&!v.speech}">Single vowel</button><button type="button" data-voice-phrase="study" aria-pressed="${Boolean(v.phrase)}">Articulation study</button></div>
    <div class="plan-actions"><label>Voice name <input data-voice-name maxlength="80" value="${escape(v.identity?.name??'')}" placeholder="Name your original voice"></label><button type="button" data-voice-save-name>Name voice</button></div>
    ${v.identity?'<p>Voice revision '+v.identity.revision+'</p>':''}
    <div class="plan-actions"><button type="button" data-voice-identity-export ${v.identity?'':'disabled'}>Export voice identity</button><label>Import voice identity <input type="file" accept=".json,application/json" data-voice-identity-import></label></div>
    <label>Speech source <select data-voice-speech-mode><option value="procedural" ${recorded?'':'selected'}>Procedural research (not approved)</option><option value="recorded" ${recorded?'selected':''}>Recorded speech</option></select></label>
    <label>Speech text <textarea data-voice-speech-text maxlength="240" rows="2">${escape(v.speech?.text??defaultSpeechText)}</textarea></label>
    <label>Delivery <select data-voice-speech-delivery>${speechDeliveries.map(item=>'<option value="'+item+'" '+(item===(v.speech?.delivery??'neutral')?'selected':'')+'>'+item+'</option>').join('')}</select></label>
    <label>Speaking rate <input type="number" data-voice-speech-rate min=".75" max="1.3" step=".05" value="${v.speech?.rate??1}"></label>
    ${select('Regional profile','region',speechRegions,v.speech?.region??'general')}
    ${select('Language','language',speechLanguages,v.speech?.language??'en')}
    ${select('Speaking rhythm','cadence',Object.fromEntries(Object.entries(speechCadences).map(([id,c])=>[id,c.label])),v.speech?.cadence??'balanced')}
    <p>Regional profiles are unreviewed. Rhythm and pronunciation are editable; selecting a region alone does not change the accent. Spelling studies generate reviewable estimates; phonetic-only studies require a correction for every word.</p>
    <div class="plan-actions"><button type="button" data-voice-speech-prepare>Prepare speech</button></div>
    <details ${recorded?'open':''}><summary>Recordings for this voice (${v.recordedCorpus?.clips.length??0})</summary>
      <p>Enter the exact transcript, region, language and delivery above. Add a recording of those words (up to 12 seconds). Recordings are stored locally in this project; an exported project includes the audio.</p>
      <label><input type="checkbox" data-voice-recording-consent> I own this recording or have permission to use this voice.</label>
      <label>Add speech recording <input type="file" accept="audio/*,.wav,.m4a" data-voice-recording-import></label>
      ${v.recordedCorpus?.clips.length?'<ul>'+v.recordedCorpus.clips.map(c=>'<li>'+escape(c.text)+' · '+escape(c.language)+' · '+escape(c.delivery)+' <button type="button" data-voice-recording-remove="'+escape(c.id)+'">Remove recording</button></li>').join('')+'</ul>':''}
      ${recordingPlan?'<p role="status">'+(recordingPlan.missing?'Missing matching recordings. No synthetic fallback.':recordingPlan.status==='exact_recording'?'Exact original utterance.':'Experimental joined recordings.')+'</p>':''}
      <p>Recorded mode uses the original rate and delivery, not the pitch or anatomy sliders. Voice identity JSON excludes audio; use the full project to retain recordings.</p>
    </details>
    <p>${speechDictionarySize.toLocaleString('en-US')} local dictionary entries, plus Lightek terms and estimated pronunciation for new words.</p>
    ${plan?.estimatedWords.length?'<p role="status">Review estimated pronunciation: '+escape(plan.estimatedWords.join(', '))+'</p>':''}
    ${plan?.pronunciation.some(p=>p.source.startsWith('caribbean_'))?`<details><summary>Inspect language pronunciation</summary><ul>${plan.pronunciation.map(p=>`<li>${escape(p.word)}: ${escape(p.spokenPhones)} (${escape(p.source==='caribbean_rule_estimate'||p.source==='caribbean_vowel_study'?'estimate':'explicit or dictionary')})</li>`).join('')}</ul></details>`:''}
    <details><summary>Correct a pronunciation</summary><label>One word = phonemes per line <textarea data-voice-pronunciations maxlength="4000" rows="3" placeholder="nevaeh = N AH0 V EY1 AH0">${escape(Object.entries(v.speech?.pronunciations??{}).map(([word,phones])=>word+' = '+phones).join('\n'))}</textarea></label><p>Use supported LMMI phone symbols (English ARPABET plus extensions in the vocal intelligence guide) with vowel stress 0, 1 or 2. All regional and language studies require listening review. Prepare speech to apply.</p></details>
    ${v.speech?'<p>Speech prepared: '+escape(v.speech.text)+'</p>':''}
    ${v.phrase?'<p>'+v.phrase.map(segment=>segment.sound+' · '+segment.ms+' ms').join(' / ')+'</p>':''}
    ${range('Pitch','pitch',36-(v.phrase?Math.min(0,...v.phrase.map(segment=>segment.offset)):0),76-(v.phrase?Math.max(0,...v.phrase.map(segment=>segment.offset)):0),1)}
    ${range('Resonance','resonance',.75,1.3,.01)}
    ${range('Breath','breath',0,.5,.01)}
    ${range('Brightness','brightness',0,1,.01)}
    ${range('Vibrato','vibrato',0,1,.01)}
    <label>Vowel <select data-voice-sketch="vowel" ${v.phrase||v.speech?'disabled':''}>${['ah','eh','ee','oh','oo'].map(item=>`<option value="${item}" ${item===v.vowel?'selected':''}>${item}</option>`).join('')}</select></label>
    <div class="plan-actions"><button type="button" data-voice-audition>Hear voice</button><button type="button" data-voice-export>Export voice WAV</button></div>
    <p>Voice settings are saved inside this project when changed. WAV is an audition artifact, not an automatic score or dialogue take.</p>
  </section>`;
}
