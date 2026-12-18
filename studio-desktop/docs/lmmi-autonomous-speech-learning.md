# LMMI Mission 001.2P — native speech recognition and automatic intake

Status: first native recognition research implementation, not open-vocabulary ASR. No outside speech recognizer, pretrained weights, Ollama, cloud calls or model download. No human speech supplied to this mission. Do not claim that arbitrary recordings can be automatically transcribed or automatically used for production voice training.

## User workflow

Use the existing private local corpus server:

```sh
python3 studio-desktop/scripts/lmmi-voice-corpus-server.py
```

Open http://127.0.0.1:8765. Enroll a consenting contributor once. Select a recording and choose Upload & transcribe. The transcript field is now optional. LMMI automatically checks source quality, converts supported audio locally, detects candidate speech intervals, attempts native phrase recognition and proposes the existing phoneme alignment when a complete candidate transcript is available. Unknown or partially recognized recordings remain in the library, with detected intervals and no invented full transcript. The 60-second and 12 MB input limits remain. This is not automatic speaker diarization or language detection; choose the actual enrolled speaker and variety.

Use the simple Confirm words & learn action only after listening and checking the exact words. This is a separate recognition-learning tier: it does not require manually adjusting phone boundaries, and it never enters speech synthesis training merely by confirming words. Review the candidate phonemes with a qualified reviewer when admitting synthesis data, as required in 001.2O. The founder should not have to label individual phonemes in the eventual experience; verified automatic alignment is still outstanding. The prior full review also counts as transcript confirmation.

## Native recognition engine

- Mono PCM16 → 16 kHz resampling → 10 ms RMS speech activity with adaptive threshold and minimum activity, splitting on approximately 350 ms of inactivity. Padding preserves edges. These are energy-based regions, not verified words or utterance boundaries; noise, music, quiet speech and conversational pauses can mislead this stage.
- 25 ms windowed spectra → 32 triangular mel filters → log power → 12 non-energy DCT cepstral coefficients and 12 first differences → clip-level mean normalization → 48 time-normalized steps. Supports short uninterrupted known phrases (0.25–12 seconds), not general sentences.
- Exact verified transcript normalized with Unicode case folding; one prototype per repeated phrase, averaging recordings within each speaker then across training speakers. No individual templates or waveforms retained in fitted model. Minimum three training and two held-out speakers per phrase, and two distinct phrases per variety. Repeated clips from one person cannot replace independently enrolled people. Speaker assignments are reused from the existing registry.
- Fit on training speakers only; calibrate nearest-prototype distance and margin thresholds with completely separate held-out speakers. Require all eligible held-out speaker means to select the right prototype and non-overlapping positive/negative distance bands. This is calibration on known competing phrases, not independent accuracy validation or proof that arbitrary unknown speech will be rejected. Do not report these distances as probabilities. The recognizer will abstain when thresholds fail. For a multi-region clip, emit a full candidate only if every region passes; otherwise display available region candidates but no complete transcript.
- A model learns only from explicitly confirmed transcripts, never auto-labels its own training examples. Model includes normalized training phrases and pooled numerical prototypes; treat as private research material, not a shareable voice model. Uses SHA-256 receipts over source, confirmed text, participant splits and model file. Correction/removal invalidates old model and machine suggestions. Refitting revisits up to 32 waiting recordings automatically; Check/Refit recognition handles further batches. No automatic promotion, external model inference or hidden fallback.
- Recognition and synthesis remain separate. Existing reviewed phone/speaker/source gate and acoustic/conversation trainer remain unchanged. A confident phrase candidate is not a verified phone alignment. No synthesis data accepted on recognition confidence alone.

## Bootstrap without purchased hardware

For each variety, ask at least five distinct consenting native/heritage speakers to record the same two or more naturally worded short phrases, each in separate recordings. For example, in their own variety, greetings and simple questions with accurately transcribed wording. Do not ask participants to perform someone else's accent. The first and fifth enrolled contributors are held out by the default split; the second, third and fourth train. More varied natural examples are necessary before generalizing. Supply exact words only for new/uncertain phrases, confirm by listening, and LMMI refits the eligible recognition model automatically. Existing reviewed clips can be used by pressing Refit recognition. No personal identifiers should appear within the phrases.

## Validation and remaining work

```sh
python3 studio-desktop/test/lmmi-mission-001-2-native-recognition.py
python3 studio-desktop/test/lmmi-mission-001-2-corpus-intake.py
```

Synthetic frequency-pattern test verifies two recognized labels, 4/4 held-out speaker-pattern calibration matches, rejection of an unfamiliar pattern and incomplete mixed input, pause segmentation, leakage checks, conflicting-label abstention, blank-transcript upload, transcript confirmation, automatic recognition fitting, automatic reprocessing an earlier waiting upload, source withdrawal and synthesis quarantine. Existing intake regression verifies full synthetic synthesis flow and HTTP boundary. No human voice/transcription accuracy or Mac runtime acceptance claimed; no synthetic fixture audition. No training on the previously quarantined Haitian mirror clips.

Free conversational transcription requires a more general native phoneme/subword recognizer, much more paired speech and text with independent real-speaker validation, robust segmentation, a sequence decoder, and verified automatic alignment. The optional external pretrained recognizer route has not been implemented or authorized. Keep PR draft and singing/rap blocked until original human-sounding voices pass listening review.

## Mission 001.2Q follow-up

The new [native sound and sequence recognizer](lmmi-native-language-recognition.md) supersedes the phrase-only path when a reviewed phoneme model is available. Phrase recognition remains a bootstrap path; arbitrary conversational transcription is still unverified.
