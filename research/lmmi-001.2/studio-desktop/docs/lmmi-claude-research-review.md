# LMMI 001.2U — Claude research package review

Reviewed founder-supplied LMMI_Caribbean_Vocal_Research_v0.1.zip, SHA-256 609557c3474511837c41d870e6efa9996c5d154ca59ab0c257b5ed2c3584c371. The archive remains private; no raw audio, third-party code bundle, or private corpus added to Git. No renderer or admission policy changes.

## Independent reproduction

- All 26 included no-argument test functions executed directly and passed (pytest unavailable; not a pytest run). NumPy 2.3.5 / SciPy 1.17.0 in review container, not founder Mac.
- Re-ran included verification script. Synthetic harmonic median pitch error ranged 0.007 to 0.370 cents; mean formant errors by profile F1 3.46–5.62%, F2 0.85–2.45%, F3 0.43–1.76%; two missing low-male estimates. No human accuracy demonstrated.
- Synthetic energy VAD: at 10 dB SNR first onset 260 ms late, fragmented into two regions. Syllable-nucleus recall 0.667, precision 0.714. Jitter floor ~0.47%. No admission-quality segmentation.
- Included STOI implementation responded monotonically to noise; optional external pystoi reference was unavailable during our rerun. This is a matched-reference degradation test, not a test of new speech intelligibility.
- 18 supplied WAVs, PCM at 16 kHz, ~0.675–2.275 seconds each. No perceptual listening evaluation performed here. All are rule-based formant demonstrations, not human-trained Caribbean speech.
- Corpus inventory carries only unverified leads. No new recordings, verified licence/consent, trained corpus, or native-speaker annotations. No human naturalness evidence.

## Integration decision

Adopt the blind transcription and human-rating scoring methodology in the shared LMMI review tools; keep the existing native generator and corpus pipeline. New stdlib-only scorer validates references, ratings and distinct pseudonymous listener IDs, handles Unicode/case/punctuation, supports predeclared spelling variants, and keeps variety/voice/condition independent. It reports median listener WER and rating medians, complete-listener counts and per-trial coverage. Three distinct prompts and five complete listeners per voice/condition are proposed pilot minima, not a production quality guarantee. No automatic approval or release. Six synthetic metadata tests passed. The scorer does not verify actual human identity, audio provenance, listener independence, blinding, or recording rights; the operator must establish these.

Do not integrate the submitted replacement synthesizer, unverified G2P rules or accent presets. Existing renderer already learns measured pooled prosody and coarticulation. Corpus validator in submitted package accepts a nonempty consent string as authorization; it is not a replacement for the existing reviewed admission workflow. Proposed future diagnostic candidates: YIN pitch and LPC formants, vowel-onset locus equations, rhythm metrics using reviewed phonemes; compare against existing features on real data before adopting. Submitted segmentation uses unsanitized speaker IDs in output filenames and overwrites manifest.jsonl on repeated runs, so do not run it against the owner corpus.

## Use the scorer on an actual listening trial

Prepare randomized anonymous audio IDs at matched playback gain using the existing LMMI renderer, on novel prompts. Keep condition, voice identity, exact source prompts and approved spelling variants private. One trial per prompt per variety/voice/condition. Example private manifest row:

```json
{"trial_id":"t_A1","variety":"ht","voice":"original-female-1","condition":"learned","prompt_id":"p1","references":["Bonjou, mèsi anpil."]}
```

Collect native listeners' transcriptions without revealing expected text or condition, then 1–5 ratings for each dimension. One response per listener/trial:

```json
{"trial_id":"t_A1","listener_id":"l_01","transcript":"bonjou mèsi anpil","intelligibility":4,"naturalness":4,"regional_credibility":4,"continuity":4}
```

Examples are illustrative, not observations. Store arrays of these objects outside Git and run:

```sh
python3 studio-desktop/scripts/lmmi-listening-review.py private-manifest.json responses.json
python3 studio-desktop/test/lmmi-mission-001-2-listening-review.py
```

WER includes insertions (may exceed 100%); acceptable spelling variants must be finalized before listening. Report median over complete listeners, with word errors pooled within each listener. The proposed numeric targets are median WER <=0.10, median naturalness and regional credibility >=4/5. Do not infer that all listeners or all phrases pass; review individual errors separately. This tool does not test authenticity, generate sound, or enable release. Founder listening approval remains separate.

## Next Claude task (repository access not needed)

Gather actual authorized recordings and source manifests instead of more rule-based speech generators. Prepare pseudonymous stable speaker IDs, variety and session mapping, source hashes, reviewed turn offsets and exact transcripts, explicit use permissions, and independently reviewed phonetic boundaries. Supply a small rights-cleared pilot with real human speech and original recordings kept private. If no such source exists, return specific acquisition contacts and unresolved requirements, not synthetic substitutes. A second useful task is incremental, path-safe review-only segmentation (never auto-approve or overwrite source data), with an explicit noisy/overlap failure evaluation. No duplicate TTS or ASR backend, external AI, or pretrained weights. Existing LMMI owns learning and waveform generation.
