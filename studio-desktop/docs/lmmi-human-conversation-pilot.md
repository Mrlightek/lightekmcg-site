# Mission 001.2U — human Caribbean conversation acceptance and independent review

Status: BLOCKED on admissible human conversation evidence, not on a synthetic demo. No human model or new audition is claimed. Mission T implementation remains unchanged. The goal is a Lightek-owned, native generator that learns aggregate speech behavior rather than cloning a contributor or stitching recorded phrases; no hosted inference, external ASR/TTS, Ollama, downloaded pretrained model weights, or cloud GPU purchase.

## December 18, 2026 source audit

| Candidate | Evidence | Decision |
|---|---|---|
| [Zilora Haitian Creole](https://huggingface.co/datasets/ZiloraSystems/zilora-haitian-creole-speech) | MIT-tagged card advertises natural conversations; Mission S pinned metadata has 30 rows but only one distinct speaker ID and no verified consent mapping. | Keep quarantined; request metadata and original-voice-use authorization. |
| [ICE Trinidad and Tobago](https://www.uni-muenster.de/ICE/ICE-T_T.html) | Corpus terms restrict usage to nonprofit academic research, explicitly excluding commercial products. | Not admitted. |
| [Radio Haïti-Inter sample](https://zenodo.org/records/17818122) / [Duke archive](https://archives.lib.duke.edu/catalog/radiohaiti_aspace_27f84be1515b977645080a2d0bd52fa3) | Broadcast corpus; underlying rights not transferred to Duke. Commercial pooled voice-training authority not verified. | Not admitted. |
| [IARPA Babel Haitian Creole](https://catalog.ldc.upenn.edu/LDC2017S03) | Telephone conversations with separate for-profit user agreement; acquisition/authority not established. | Not admitted; no purchase or agreement signed. |
| [Jamaican Patwa candidate](https://huggingface.co/datasets/shaun3141/jamaican-patwa-whisper) | MIT-tagged small ASR dataset; no verified multi-participant conversation and speaker-disjoint mapping. | Not admitted. |
| [Mozilla Common Voice](https://common-voice.github.io/common-voice-docs/en/datasets/) | CC0 datasets subject to participant privacy/usage terms; Haitian scripted dataset is not spontaneous conversation. | Candidate only for separate permitted auxiliary evaluation; not proof of conversational or original-voice training readiness. |
| Dominica English / Kwéyòl | No eligible conversation corpus verified in this review. | Obtain consented contributors. |

Do not download raw copyrighted or uncertain media into training; do not infer speaker identity or demographic attributes from pitch or filenames. Do not send private material to other cloud assistants. Previously quarantined files and synthetic fixtures remain excluded.

## Minimal pilot collection (engineering target, not a quality guarantee)

Start with Trinidad and Tobago, then Jamaican English/Patwa, Haitian Kreyòl and Dominica English/Kwéyòl as separate profiles. Aim for eight adult participants per initial variety, 15–30 minutes of natural speech each (2–4 hours of recorded source speech per variety before overlap and quality exclusions). Three independent training speakers and two independent calibration speakers are the per-pattern minimum from T, not a sufficient quality corpus. Reserve at least two additional previously unseen speakers entirely outside intake/fitting as independent audit material. Expand coverage when the held-out evidence is weak. Seek varied self-described voice ranges without stereotyping identity. Record spontaneous exchanges about daily life, telling a story, explaining a task, friendly disagreement, excitement and quiet reflection; code-switch naturally, do not force borrowed words. Use separate tracks where possible. Obtain explicit contributor permission for pooled commercial generation of original voices, keep the consent record privately, and permit withdrawal per the existing corpus lifecycle. Use stable pseudonymous participant codes, language labels, private authorization references, exact turns, and source checksums. Avoid sensitive conversations and private personal details. No sample recordings in Git.

The existing intake UI accepts 0.25–60 second segments (12 MB limit). The data preparation team, not the founder, should split longer recordings into lossless turn windows with source offsets, retain source hashes, label speaker and variety, review exact words and phoneme boundaries, and resolve overlap or reject it. Do not pass off automatically proposed annotation as human review. Use the existing conversation intake contract and trainer; no separate recognition or synthesis engine. Start the local UI from the repository root with:

```sh
python3 studio-desktop/scripts/lmmi-voice-corpus-server.py
```

See [corpus workflow](lmmi-caribbean-voice-corpus.md), [conversation intake](lmmi-natural-speech-immersion.md) and [learned acoustics](lmmi-conversational-acoustic-learning.md). Owners keep recordings on their own machine. The delivery team should execute in a private authorized local environment; if no qualified reviewer or authorized recording is available, report blocked.

## Independent acceptance plan

1. Record a source receipt (unique speakers, usable seconds, profile, recording hashes, reviewed turns and phones, training vs calibration vs untouched audit counts). Do not treat audio uploaded as approved training.
2. Fit with existing native pipeline, record current model fingerprint, measured baseline vs fitted error and coverage. Test held-out speaker recognition/transcription separately; say explicitly what is unsupported.
3. Generate two distinct seeded original identities (male/female designs) reading identical previously unrecorded conversational lines using the same learned profile. Compare learned baseline versus conversational acoustics in randomized WAV trials at matched playback gain. Retain technical receipts and indicate any rejected line; no phrase reuse or external speech services.
4. Independent blind listeners transcribe without seeing text and score 1–5 intelligibility, naturalness, regional credibility, and continuity. Suggested pilot targets: at least 90% word accuracy using agreed acceptable spelling variants, and median >=4/5 naturalness and regional credibility from at least five native listeners per tested variety. Report each voice separately, sample counts, and disagreement. These are proposed acceptance targets, not measured results; founder listening approval and larger tests are still required.
5. On failure, inspect actual error clusters (phoneme coverage, voicing, vowel transitions, stress, breath, phrase timing), improve the shared native engine or gather missing data, rerun with untouched prompts. Do not bypass coverage gates or tune on final audit speakers.

## Claude handoff — independent corpus engineering and quality assurance

Work on a new branch from studio/lmmi-voice-foundation; use PR #554 as reference. Do not merge or release. Read Missions O through T and this document. Deliver an audit of commercially suitable Caribbean speech sources with direct source/terms links and speaker metadata; a consented collection protocol and local-only batch segmentation/annotation adapter that calls existing intake contracts; evidence of review on real authorized recordings; and an independent blind-listening plan/results using the existing renderer. Prioritize eliminating manual founder work. If recording rights or independent speakers are unavailable, report the blocker, not synthetic substitutes. Do not create a new TTS, ASR or model backend, alter voice architecture, introduce pretrained/external AI, expose recordings/secrets or weaken admission. Keep engineering changes review-only and propose fixes with tests; do not claim natural voice based on test fixtures. LMMI core owners retain the acoustic generator, shared intelligence routing and integration. Founder approves the actual listening experience before Mission 001.3 singing/rap.

No new human training, listening scores, Mac runtime verification or release in this documentation-only mission update.
