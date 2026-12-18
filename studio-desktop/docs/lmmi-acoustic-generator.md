# Mission 001.2I: learned acoustic generator (research)

Founder acceptance is audible, intelligible, original speech on new text, not a successful file export. Keep PR draft. No singing/rap or release acceptance yet.

## Actual source acquisition

Retrieved ten WAV clips (train rows 0–9) and the full CMU notice from the publicly available [Haitian Creole mirror](https://huggingface.co/datasets/phatjmo/cmu_haitian), pinned to `da8aec66f8ecb3dc78944503a1e57b8b4d87e6f5`. The original [CMU announcement](https://www.cs.cmu.edu/news/2010/carnegie-mellon-releases-data-haitian-creole-hasten-development-translation-tools) confirms the corpus release. Attribution, notice preservation, marked modifications and no implied endorsement are required; the exact retrieved notice is retained with the evidence. Raw files remain outside Git.

Decoded: 10 mono PCM16 WAVs, 16 kHz, 69.69225 seconds. Measured at a 24 kHz analysis rate: 6,949 frames, 4,608 above the audit amplitude threshold, 2,735 with autocorrelation periodicity above .65. These are measurements, not intelligibility scores.

[Audited actual source receipt](evidence/lmmi-001.2i-cmu-pilot.json) contains hashes, counts and notice. The rows expose transcripts but **not verified unique speaker identities or phone boundaries**. Do not assign distinct people based on row number, accent, gender, pitch, or filename prefixes. Do not call a transcript a timed alignment. Consequently, no real-human model was fitted and no generated Caribbean speech audition is claimed.

The more recent Zilora dataset lists 30 clips all with the same speaker prefix; its rights and multi-speaker metadata are not sufficient for admission. A Jamaican noncommercial dataset is not eligible for commercial training. Trinidad, Jamaica, and Dominica still require sources with appropriate rights, transcript, and verified speaker grouping. Continue with the documented source admission rules in [001.2H](lmmi-corpus-learning.md).

## Actual engine

- Acquisition: `python3 studio-desktop/scripts/lmmi-acquire-cmu-pilot.py /path/to/new-pilot-directory` retrieves a bounded pinned pilot and performs the quarantine audit. The live audit was performed with the same pinned row URLs and audit script; the combined acquisition script has not been run end-to-end separately.
- Training: `python3 studio-desktop/scripts/lmmi-train-acoustic.py /path/to/reviewed-manifest.json /path/to/acoustic-model.json`. Uses the H manifest admission and speaker-disjoint evaluation. Python NumPy and SciPy are offline engineering dependencies only.
- Analysis: resample to 24 kHz, 25 ms window, cepstrally smoothed log spectral envelope (64 frequency-band samples from DC to Nyquist), normalized per-utterance relative energy and autocorrelation voicing. Three phase targets per phoneme represent onset, nucleus, and offset; average each speaker before pooling to avoid prolific-speaker bias. Requires at least three training speakers plus a held-out speaker per target. Stores numeric averaged parameters, provenance and spectral MAE, not audio or speaker identities.
- Synthesis: native JavaScript runtime combines newly generated phase-continuous harmonic excitation and shaped noise, interpolated spectral targets and overlap-add. Existing canonical phoneme planner and learned timing are reused. No recorded phrase selection, external voice model, service, OS voice engine or implicit old-renderer fallback. All requested phones must have acoustic and duration coverage; unsupported language and synthetic fixtures are refused by the normal research entry point. Existing default Studio UI and speech mode are unchanged.
- Render: `node studio-desktop/scripts/lmmi-render-acoustic.mjs model.json request.json output.wav`. Request: `{"speech":{"text":"Bonjou.","region":"haiti","language":"ht-native","rate":1,"delivery":"neutral"},"foundation":"lower"}`. Only works if the reviewed model covers every requested phoneme. Optional `profile` controls pitch/resonance/brightness/breath/vibrato, optional `seed` controls excitation. Emits new PCM16 WAV and attribution/plan receipt. Do not represent this as a natural voice without listening.
- A frame-based statistical vocoder is a starting point, not proof of realistic voice generation. Three phase targets do not fully learn coarticulation, spontaneous phrasing, breath, expressive range or speaker variation. The current phone estimates and alignments need native-language review. Held-out spectral MAE is not a perceptual metric.

## Acceptance

`python3 studio-desktop/test/lmmi-mission-001-2-acoustic-learning.py` creates artificial signals, fits the actual trainer and invokes the JS generator. It checks deterministic new waveforms, spectral and profile influence, rejection of missing coverage and unreviewed alignments, no speaker identifiers in the model and refusal of synthetic fixtures by the normal research API.

Next obtain genuine speaker metadata and reviewed time alignments (or develop a forced-alignment workflow with native-speaker review), fit to actual corpus, and synthesize novel lines. Human transcription and naturalness ratings, native regional listening, Intel Mac runtime and founder approval are required. No candidate audio from synthetic tones is being offered for founder speech acceptance.
