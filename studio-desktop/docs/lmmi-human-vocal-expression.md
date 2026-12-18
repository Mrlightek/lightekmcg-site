# Mission 001.2M — original voices and vocal expression

Research capability, not a claim of human-like voice quality. No network inference, Ollama, identity cloning, waveform concatenation, default Studio renderer swap or external API.

## Independent performance and identity

The original voice identity describes the performer (base pitch, resonance, breathiness, brightness and vibrato). A delivery describes how that performer reads a line. The existing reusable versioned identity snapshot is unchanged. The deterministic design factory generates editable independent profiles from a uint32 seed and a creative male/female family. The ranges are authored design choices, not measured sex characteristics, classification or identity embeddings. No recording is required for a voice design. Voice quality remains unverified; the profiles are not learned speaker models. A seed is a reproducible starting point, not a guarantee of globally unique perceptual identity.

A separate expressive model learns transformations relative to neutral speech from explicitly reviewed matched pairs from the same speaker, source, prompt and language. Matching phone sequences are required; do not infer emotion from text punctuation or recording noise. Each reviewed clip may carry:

```json
{"performance":{"prompt_id":"line_01","delivery":"joyful","reviewer":"reviewer-id","matched_recording_gain":true}}
```

The review adapter retains only valid explicit metadata. One neutral take and one take per delivery per prompt; duplicate delivery takes must be resolved during review. Accepted labels are neutral, warm, energetic, calm, joyful, concerned and firm. These describe directed delivery, not inferred emotional states. Recording gain must be matched by the reviewer for meaningful relative energy.

Train an acoustic, transition and conversational reference from the neutral takes; retain the full admitted manifest digest and neutral subset digest. Fit paired differences in median F0 (semitones), F0 range (90th minus 10th percentile), first-to-last speech duration ratio and voiced RMS energy (dB). Bound each transformation, pool per independent speaker then average across speakers. Require three training speakers plus one held-out speaker per language/delivery; report held-out error versus unchanged neutral delivery. No speaker IDs, recordings, individual pitch profiles or utterance excerpts in the model. No automatic promotion.

The acoustic renderer uses neutral planning for learned non-neutral delivery, scales both speech and internal pauses before building transition geometry, transforms relative pitch about the selected base pitch and applies bounded gain. The same saved identity can perform different deliveries without changing its identity snapshot. Unsupported non-neutral deliveries are explicitly reported as unlearned; strict mode rejects them. No learned breath generation, hesitation, question-specific intonation, acting or authenticity claim is made yet. Silence remains silence.

## Local research commands

```sh
python3 scripts/lmmi-train-expression.py reviewed-manifest.json model.json
node scripts/lmmi-render-acoustic.mjs model.json request.json audition.wav
python3 test/lmmi-mission-001-2-expression.py
```

Request adds optional `requireLearnedExpression: true`, plus either `voiceDesign` (e.g. `{"family":"female","seed":123,"name":"Original performer"}`) or a previously saved `voiceIdentity` snapshot. Existing foundation/profile requests still work. No silent profile overrides with a versioned identity. The local WAV receipt includes identity and expression coverage. The CLI rejects synthetic models.

## Recording study for real voices

Start with independent adult participants who have given permission for local commercial voice research and pooled generation (not imitation), with verified anonymous individual IDs and dialect metadata, appropriate licenses/consent, plain PCM WAV and exact spoken transcripts. For each language/variety, reserve participants completely unseen during fitting. Minimum three train and one held-out speakers is only an implementation gate; more diverse speakers and substantially more speech are essential for meaningful quality.

Record a small matched prompt set in the speaker's natural variety, using consistent microphone position and gain, no music/effects, separate takes. Use natural local wording, same exact words across requested performances, and retain native speaker-reviewed transcripts and delivery labels. Example English prompts for native adaptation:
- “I wasn't expecting to see you today.”
- “Come and sit down, I have something to tell you.”
- “We finally finished it.”
- “I need you to listen carefully.”
- “Let me think about that for a minute.”
- “Are you coming with us?”

Record neutral first and repeat warm, joyful, concerned, firm, calm and energetic where natural. Add independent free conversation for future breath, question and spontaneous rhythm work; do not claim matched read speech is spontaneous. No need to imitate a celebrity. No guessing dialect, sex or speaker identity from acoustic metadata. Include Trinidad & Tobago, Jamaica, Haiti and Dominica as separate varieties; use their native forms and reviewer-confirmed pronunciation.

The previous Haitian pilot has no verified paired performance labels or independent speaker grouping. No human expressive model trained. Synthetic tests establish data-to-PCM wiring and profile separation, not intelligibility or authenticity. Founder and native listener acceptance on unseen speech are required; do not proceed to singing or rap before that. No hardware purchase authorized.
