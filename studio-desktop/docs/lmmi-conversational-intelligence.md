# Mission 001.2L — phrase-level conversational prosody

**Research only; founder listening acceptance required.** The user's speech-rate choice must remain effective when a learned phone model is active. No external inference, voice cloning, sample stitching, or default renderer replacement.

## Contract

The existing reviewed speaker-disjoint corpus manifest is the sole training input. The K trainer validates audio, license review, alignment and speaker partition before L measures phrase features. L separates contiguous speech at inter-phone gaps or REST intervals of at least 120 ms, excludes leading/trailing silence, and measures 40 ms frames at 10 ms intervals. Seven equally spaced bins measure median relative F0 (semitones from the utterance voiced median) and relative log RMS energy. Require speech span >=350 ms, at least four voiced bins, coverage near both ends and energy in every bin. Interpolate missing pitch bins; this is an approximation and does not infer unvoiced pitch. Bound outliers. Average per speaker then across at least three independent training speakers, with at least one independent held-out speaker in each supported language. Internal pauses are fitted independently with the same speaker gate.

`conversation` is a version 1 numeric pack embedded in the existing K acoustic model, tied to its corpus digest and evidence. Report held-out pitch/energy MAE versus flat contours, pause MAE versus a 245 ms reference. These comparators are not naturalness scores or promotion criteria. A separate held-out human listening study remains necessary.

The native acoustic renderer applies learned phrase contours over K's continuous phoneme transitions, anchored to the custom voice's base pitch, with bounded gain modulation. Learned internal pauses retime segments before boundary planning; no trailing-pause substitution, no fake breath sounds, no recorded PCM. Short phrases outside measured duration support retain phone prosody and are counted as unlearned. The receipt reports phrase and pause coverage; request `requireLearnedConversation: true` to reject missing language, short-phrase or internal-pause coverage. Existing packs without L still render, with explicit no-model receipt. Learned durations now respect speech.rate (0.75–1.3), as do learned pauses.

## Local commands

From studio-desktop, with Python NumPy/SciPy and Node:

```sh
python3 scripts/lmmi-train-conversation.py reviewed-manifest.json model.json
node scripts/lmmi-render-acoustic.mjs model.json request.json audition.wav
python3 test/lmmi-mission-001-2-conversation.py
```

Request format remains the existing speech/profile contract, with optional requireLearnedConversation and requireLearnedTransitions. Render CLI rejects synthetic fixture evidence. Fixture test deliberately uses swept artificial tones, not human speech. A reviewed corpus alone does not guarantee a pleasant or intelligible output.

## Real-source evidence and next gates

See [quarantined pilot](evidence/lmmi-001.2l-conversation-pilot.json). Nine candidate Haitian clips: 18 candidate phrases, 4,421 windows, 2,092 periodic voiced windows, 18 eligible descriptive contours, nine internal pauses (median 210 ms), median candidate pitch contour range 6.23 semitones. The source is not verified as spontaneous conversation; candidate alignment and individual speaker metadata are not verified. No admitted human training or voice model. Do not interpret these numbers as dialect norms. No breath detection, emotional style, phrase-intent mapping, question intonation, spontaneous conversational authenticity or authentic Caribbean voice claim is made by this stage. Emphasis is a pooled energy contour, not learned semantic emphasis. Developing those capabilities requires reviewed conversational data and appropriate phrase labels across Trinidad, Jamaica, Haiti and Dominica. Do not infer breath/emotion or speaker grouping from recording noise, country, sex, or punctuation.

Before singing or rap, require sufficient licensed and identity-reviewed data with held-out speakers, intelligibility on unseen sentences, natural conversational listening tests with native speakers, founder listening acceptance and no dependence on a speaker's recorded waveform at inference. Model fitting and initial acceptance must work locally on existing hardware; no hardware purchase or service billing authorized.
