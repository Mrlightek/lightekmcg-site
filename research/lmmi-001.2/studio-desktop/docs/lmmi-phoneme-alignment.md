# Mission 001.2J — offline acoustic alignment proposals

Founder objective: make engineering handle segmentation of licensed spoken audio, not make the creator time each phoneme. Actual human speech synthesis remains unaccepted. No singing or rap until intelligibility and naturalness acceptance.

## Implementation

1. Reuse the canonical LMMI phoneme planner and existing language-specific pronunciation studies. Accept six regional language keys from the H/I trainer. Extract ordered phonemes, stress and word boundaries; add optional pause states at word and clip boundaries. Numeric transcripts are blocked pending a reviewed spoken expansion. Unsupported spellings remain explicit blocks, not guessed.
2. Validate each WAV's hash and path. Resample offline to 16 kHz and extract 30 ms windows at 10 ms cadence: energy/activity, autocorrelation periodicity, upper/lower-band energy and spectral flux.
3. Use bounded monotonic semi-Markov dynamic programming, with phone-class spectral/voicing costs, duration priors, optional silence states and weak acoustic-change boundary rewards. Every nonpause phone occupies a minimum two frames; pauses may be skipped. Return continuous proposed time intervals with descriptive acoustic measurements and cost. This is not a trained phonetic recognizer; broad acoustic classes cannot distinguish all vowels/consonants, and automatic word pronunciation is still unreviewed. Objective is not calibrated confidence, phoneme accuracy or evidence of natural speech.
4. Never mark generated labels reviewed or create training inputs automatically. The explicit review adapter requires actual speaker grouping, source license review, a reviewer, exact audio/transcript/proposal hashes and final corrected timed phones. The adapter verifies timing and split consistency; human attestations are not independently verified. The existing trainer re-runs all corpus admission checks.

## Live pilot

Ran against ten previously acquired real Haitian Creole recordings. Nine produced candidate alignments covering 59.8443125 seconds, 458 speech-phoneme intervals, 44 pause intervals, 28 distinct proposed phone labels. One transcript includes numbers and was blocked. No speaker groups received, no native-language boundary review, no true phoneme accuracy, no actual speech model fitted. See [audit receipt](evidence/lmmi-001.2j-alignment-pilot.json) and [source notice](evidence/lmmi-001.2i-cmu-pilot.json). No raw waveforms, transcriptions, or speaker IDs committed. Acquisition script now retains transcripts and hashes in a local-only alignment input; previous full pilot acquisition replay completed before this increment, the added handoff was not independently replayed over the network.

## Local commands

All operations local after acquisition. Python NumPy/SciPy and Node are engineering dependencies, not external model inference.

```sh
python3 studio-desktop/scripts/lmmi-acquire-cmu-pilot.py /path/to/new-pilot
python3 studio-desktop/scripts/lmmi-align-corpus.py /path/to/new-pilot/alignment-input.json /path/to/new-pilot/proposals.json
```

Input format: version 1, clips array with id, relative path, SHA-256, language, transcript text and optional pronunciation corrections (existing LMMI contract). The output labels are always candidate_unreviewed; the clip must receive native or qualified reviewer review before training. Corpus acquisition does not establish speaker identity.

An explicit review record is version 1 with proposal_sha256, evidence (reviewed_speech or synthetic_fixture), sources using H's source schema, and clips. Each clip contains id, source, decision approved, speaker_metadata_verified true, speaker_metadata_reference (local reference to verified stable anonymous grouping), speaker_group, split, reviewer, audio_sha256, transcript_sha256, and final phones (phone, start_ms, end_ms, stress). A reviewed manifest must be written alongside the original alignment input.

```sh
python3 studio-desktop/scripts/lmmi-review-alignment.py input.json proposals.json review.json manifest.json
python3 studio-desktop/scripts/lmmi-train-acoustic.py manifest.json model.json
```

No production default changed, and no new audio audition is claimed. Next: native-speaker review workflow and greater phone-specific alignment accuracy with an admitted multi-speaker acoustic corpus, then train learned coarticulation and novel text. The synthetic test checks known acoustic boundaries, monotonicity, rejection of unresolved numerals, review provenance/hash gates and trainer rejection of unreviewed labels. Keep draft, no merge/release without founder acceptance.
