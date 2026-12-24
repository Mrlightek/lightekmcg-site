# LMMI Mission 001.2T — conversational acoustic learning

Research engine, not a production voice. The new layer consumes the private conversation corpus from Mission S, existing approved phoneme alignments, and the existing pooled acoustic/prosody generator. No external AI, pretrained models, recorded phrase assembly, or runtime network access. No change to the default Studio renderer.

## Learning contract

Only explicitly reviewed same-speaker turn children with matching parent, transcript, clip hash and fixed speaker split are eligible. The parent and clip audio hashes and admitted phone timing are verified. Per-variety profiles stay independent. No unreviewed candidate words, unverified Internet audio, or speaker identity estimates become acoustic targets.

* Context-specific duration: for each observed previous phone / current phone / stress / next phone tuple, measure the log-duration residual against the existing pooled positional/stress duration model. Gaps in reviewed timing break the context. Pool independent per-speaker means, clamp the fitted log correction to ±0.5, compare absolute held-out residuals against no correction.
* Conversational coarticulation: measure existing nine-knot spectral envelope, voicing and relative energy curves on reviewed conversational boundaries. Compare against the existing generic learned transition, not a hand-picked synthetic waveform. The fitted curve is applied to continuous excitation through the existing coarticulation renderer.
* Switch pacing: only adjacent, fully reviewed turns by the same speaker in different profiles, with a 20–1000 ms gap between their reviewed speech phones and low RMS in the corresponding parent recording, are eligible. Low RMS is a quiet-signal test, not proof of silence or absence of another speaker. Learn a directional profile-pair pause; compare to the declared 245 ms punctuation baseline. No cross-profile zero-gap coarticulation, automatic language assignment, or diarization is implemented.
* Every new target requires three distinct training speakers AND two independent held-out calibration speakers, without leakage. Keep only targets with strictly lower speaker-balanced MAE than the corresponding baseline. The calibration set is used for selection; it is not a final independent test set or human naturalness measure. Unsupported contexts use the existing base research model, explicitly reported; strict audition requires at least one qualified immersion pattern per span and all existing transition/phrase coverage requirements. Mixed-language switches fail closed without a calibrated directional pause. Limits on output duration and source storage remain in force.

The versioned immersion pack stores numeric targets, aggregate support and calibration errors plus corpus and source-snapshot hashes. No audio samples or raw speaker IDs in the pack. Original pitch, resonance and other voice identity properties remain independent of the corpus. The same synthesis pass, continuous oscillator phase, and seeded excitation cover multiple explicitly tagged spans. Synthesized silence at a switch is the learned pause, not a replay of a recording. Explicit text spans are not an automatic semantic or bilingual pronunciation engine.

## Try on the Mac

From the repository root:

```sh
python3 studio-desktop/scripts/lmmi-voice-corpus-server.py
```

Open the localhost URL it prints. Use Conversation immersion to upload authorized spontaneous dialogue, verify each participant, speech variety and interval, confirm words, and have a specialist review/correct phone boundaries. Refit from **Check & learn** if an existing model predates this mission. The UI shows calibrated timing/transition counts. Under Original voice audition, type a fresh line; optionally open **Switch speech variety in the same line** and enter the second variety and words. The two original male/female identity auditions use a shared model but distinct deterministic identities. Mixed fitting uses current reviewed data from both requested profiles, with no persistent cross-variety cache. Local auditions are invalidated on source changes; failed rendering cleans up partial files. Existing models may lack coverage and will report missing data rather than silently fall back to the rejected procedural voice.

CLI: `node studio-desktop/scripts/lmmi-render-acoustic.mjs model.json request.json output.wav`. Request speech can be a single existing speech object or an array of 2–8 explicit speech objects with differing adjacent varieties, neutral delivery, and a shared rate. The renderer supports `requireLearnedImmersion:true` and a single-language diagnostic `useImmersion:false` to compare timing/spectrum against the base learned synthetic research path. Receipt lists applied counts and learned switch pauses. The CLI refuses synthetic fixtures; test-only direct renderer uses explicit allowFixture.

## Verification and acceptance

Run `python3 studio-desktop/test/lmmi-mission-001-2-immersion.py`. Artificial tone fixtures fit a numeric model from 5 speakers (3 train / 2 held-out) over two profiles. Tests verify changed duration and changed PCM attributable separately to spectral boundary learning, measured directional pause in one mixed synthesis pass, zero PCM in the pause, deterministic rendering, rejection of unsupported reverse direction or weak provenance, and source withdrawal/tamper behavior. These are not human speakers, accuracy or authenticity results. No new verified licensed/consented human corpus was supplied; previous quarantined files remain excluded. No new human-trained voice or audition is claimed.

Next acceptance requires actual authorized Caribbean conversational data, held-out independently labeled phonemes and speaker turns, fresh unrecorded lines, blind transcription and regional listener ratings, then founder listening approval. No singing, rap, merge or release until the human speech quality gate is satisfied. Mac playback/GUI and Studio integration remain unverified.
