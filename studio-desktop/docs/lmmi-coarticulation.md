# Mission 001.2K — Context-dependent coarticulation research

Founder asks for natural sound transitions and no more robotic speech. Existing procedural speech is still rejected. This increment extends the learned acoustic research generator, not the default Studio speech renderer. No founder acceptance, singing, rap, or release.

## Human pilot: measured, not trained

Using the nine real CMU Haitian Creole recordings with candidate alignments from 001.2J, measured 423 contiguous candidate phone boundaries (228 distinct ordered candidate pairs) and 3,807 acoustic windows. The median absolute endpoint spectral-envelope change averaged across the 64 bins was 6.6997 dB. These counts are descriptive of unreviewed labels and acoustic measurements, not verified phoneme transitions or intelligibility. The data remain quarantined: no native boundary review, verified unique speakers, trained human model or audition. See [receipt](evidence/lmmi-001.2k-transition-pilot.json), [alignment audit](evidence/lmmi-001.2j-alignment-pilot.json), and [license/source receipt](evidence/lmmi-001.2i-cmu-pilot.json). No recordings or transcripts committed.

## Training

- Reuse I's local acoustic and H's prosody trainer with reviewed manifest admission and speaker-disjoint holdout. No external pretrained models or inference.
- For each contiguous pair of actual reviewed speech phones, estimate nine phase-aligned targets across the boundary (up to 45 ms each side, at most 40% of each phone). Analyze 25 ms windows spanning both phones, restricting windows to the pair. Never span REST or recording gaps >0.5 ms. Exclude phone durations <20 ms.
- Extract smoothed spectral-envelope dB, periodicity (voicing) and relative energy using I's acoustic feature convention. Normalize energy within each utterance using isolated phone phase targets. Pool within speaker first, then across speakers. An exact ordered phone pair requires at least three training speakers and an independently held-out speaker, plus base acoustic coverage.
- Evaluate held-out per-feature mean absolute error across all knots and compare against a simple bridge between the isolated phase targets. Retain results even if the learned estimate is worse; no automatic promotion based on these metrics.
- Emit a numeric transition pack inside the existing acoustic model, bound to the same corpus digest, language and evidence status. Raw waveforms and speaker identifiers are not embedded. No individual speaker cloning.

## Native waveform generation

Interpolate the nine-knot curve around the boundary, smoothly blend into independent phone targets outside that window, and preserve the user's original pitch, resonance, brightness, breath and vibrato. Pitch and segment gain use bounded continuous interpolation at the transition; they are not newly learned pitch curves. The existing phase-integrated oscillators/noise and overlap-add generate fresh PCM. REST stays silent. Missing exact pair coverage is explicitly reported as unlearned; with the new pack, a numeric interpolation (not old renderer or recordings) is available for exploratory synthesis. Optional strict mode rejects missing pairs. Legacy I model without a pack keeps its previous signal path. The new model is research only; sparse pairs, C/V clusters, authentic phonetic alignment, release timing and more expressive utterances still need further work.

```sh
python3 studio-desktop/scripts/lmmi-audit-transitions.py alignment-input.json proposals.json transition-audit.json
python3 studio-desktop/scripts/lmmi-train-transitions.py manifest.json acoustic-with-transitions.json
node studio-desktop/scripts/lmmi-render-acoustic.mjs acoustic-with-transitions.json request.json output.wav
```

In request JSON, optional `requireLearnedTransitions:true` rejects any uncovered contiguous neighbor pair; rendering receipt distinguishes learned/total/unlearned. No synthetic model accepted by normal research render entrypoint.

## Acceptance

`python3 studio-desktop/test/lmmi-mission-001-2-transitions.py` generates four artificial grouped signals, fits actual trainer, checks independent heldout metrics, invokes JS generation and checks PCM changes with learned targets, continuity of shared boundary targets, deterministic rendering, strict coverage, provenance, REST separation and candidate alignment refusal. Existing I acoustic learner test also passed. These are artificial signals, not evidence of natural human speech. Need real reviewed multi-speaker training and blind listening of novel sentences before any claim of improvement in human naturalness.

Next: acquire sufficient verified speaker-grouped data and native review, train real curves, expand sparse pair generalization and learn context-sensitive pitch, breath, emphasis and timing (001.2L). Keep draft.
