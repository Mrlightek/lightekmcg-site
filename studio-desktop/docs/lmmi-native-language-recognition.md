# LMMI Mission 001.2Q — native sound and word sequence recognition

## Standard

A creator uploads a consenting speaker's recording, selects the speaker and variety, and receives a time-aligned candidate transcript and detected speech units. LMMI should learn from verified examples and reuse sound knowledge in unfamiliar combinations, not require memorizing whole sentences. No hosted recognition, Ollama, pretrained weights or external inference. The implementation is local Python/NumPy/SciPy with the existing canonical JavaScript pronunciation planner.

## Implemented research architecture

1. Existing energy-based speech activity segmentation, 16 kHz mono. Per-frame relative mel spectrum and 14 cepstral coefficients.
2. Learn phone prototypes from *reviewed* phone intervals, pooled by training speaker. Calibrate distances/margins using separate held-out speakers and competing labels. At least three training and two held-out speakers per eligible class. Duration constraints come from reviewed examples. Central half of each span is used for acoustic estimation.
3. Bounded segmental dynamic programming recognizes phones from audio alone: no prompt, transcript, lexical match or preselected sentence needed. Inactive frames may be skipped. Maximum 12 seconds per detected region. Candidate phone timestamps are returned in recording time.
4. Approximate vowel-nucleus syllable grouping; syllables are inferred from the recognized sound sequence, not independently trained syllable classifiers. Exact syllabification and accents remain unresolved.
5. Build a lexicon from explicitly reviewed phone sequences that agree with the canonical planner and written word sequence. A word pronunciation needs three distinct training speakers; test speakers never contribute lexical entries. Exact sequence parsing supports new combinations of learned words and repeated words. Ambiguous segmentation/homophones or unknown pronunciations abstain rather than invent a transcript. No open vocabulary, language model or independent spelling learner yet.
6. A sound model can return phones without learned words. Prefer the sequence model when ready, including when it abstains; prior closed-set phrase model is used only before the sequence model is available. An entire clip is a transcript candidate only if all detected regions are resolved. The same corpus page displays sound, syllable and word candidates with times.
7. Existing consent, separate speaker splits, SHA-256 source/model receipts, review gate and bounded automatic reprocessing remain. Only confirmed, fully reviewed clips contribute phone learning. Machine output never silently becomes training evidence. Re-alignment/correction and contributor removal invalidate the affected sequence model. Recognition remains separate from synthesis.

## Run

From repository root:

```sh
python3 studio-desktop/scripts/lmmi-voice-corpus-server.py
```

Open http://127.0.0.1:8765. Existing corpus remains intact. Click Refit recognition once to fit from previously verified phone alignments. Upload a recording without a transcript to request recognition. Review exact words and candidate timings; qualified review remains mandatory to admit new phoneme training. No automatic multi-speaker diarization, automatic language identification, or production Studio integration is claimed.

## Acceptance evidence and next gate

```sh
python3 studio-desktop/test/lmmi-mission-001-2-native-sequence.py
python3 studio-desktop/test/lmmi-mission-001-2-native-recognition.py
python3 studio-desktop/test/lmmi-mission-001-2-corpus-intake.py
```

Synthetic fixtures: four artificial spectral classes, two labeled word patterns, three train and two calibration sources, an independent sixth source; decode novel contiguous and repeated word sequences, preserve phone-only candidates, reject unfamiliar tone and homophone ambiguity, reject speaker leakage. End-to-end corpus test constructs reviewed *synthetic* clips and decodes a new blank-transcript upload without admitting it into synthesis; revoking a held-out contributor removes the sequence model.

No real human training was performed. Calibration is not independent human accuracy validation, and a synthetic frequency-pattern distinction is not evidence of actual phoneme recognition. Static acoustic prototypes and one-best phone decoding are limited under coarticulation, noise, ambiguous sounds and accents. An unknown word can sound like known words, and rejection is not guaranteed. Next milestone: real consented multi-speaker recordings, verified alignment at scale, contextual acoustic/subword learning, held-out natural conversation with phone and word error rates, out-of-vocabulary tests, then founder listening acceptance of original generated voices. Singing and rap remain blocked. No merge or release.

## Mission 001.2R follow-up

[Contextual language learning](lmmi-contextual-linguistic-intelligence.md) adds conservative contextual resolution of same-boundary lexical ambiguity, learned reviewed pronunciation variants and provisional vocabulary discovery from confirmed text. Unrestricted conversational ASR is still unverified.
