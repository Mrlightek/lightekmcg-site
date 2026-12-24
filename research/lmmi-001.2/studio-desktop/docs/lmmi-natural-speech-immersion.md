# LMMI Mission 001.2S — natural speech immersion

**Research milestone, not production speech acceptance.** LMMI learns from authorized recordings on the owner's machine. No hosted AI, pretrained recognizer, Ollama, downloaded weights, or network calls during intake, decoding or fitting. Python/NumPy and optional local FFmpeg are ordinary runtime dependencies. Existing speech recognition, alignment and acoustic training contracts remain the source of truth.

## Creator workflow
From the repository root:

```sh
python3 studio-desktop/scripts/lmmi-voice-corpus-server.py
```

Open the localhost URL printed by the process. Enroll every adult participant using a stable pseudonymous code and private authorization reference. Add each additional variety using the SAME code so that one individual's training/held-out assignment stays consistent across dialects. Supported profiles remain Trinidad regional English, Jamaican English and Patwa, Haitian Kreyòl, Dominica English and Dominica Kwéyòl. These are research profiles, not certified dialect models.

Choose Conversation immersion, select every participant and confirm permission. Upload a clean 0.25–60 second WAV (12 MB limit) or locally decodable recording. LMMI derives speech regions, energy and pauses and attempts time-tagged lexical candidates using current acoustic models. Play the audio; review the exact participant, language, start/end and words in each proposed interval. If there is no candidate, use the manual interval review. Overlapping speakers cannot be reviewed as a single-speaker interval. Confirming a turn extracts a bounded audio segment into the existing corpus, confirms its text and updates eligible recognition research. The full conversation is not admitted as a training sample. Phoneme review and existing acoustic synthesis admission gates still apply. No automatic speaker diarization or independent consent verification.

## Technical contract

- Multi-profile segmental search computes frame features once per speech region. Each competing model must independently pass its calibrated duration, class-distance and margin thresholds. Disagreement on the phone label for a candidate interval rejects that interval. The minimum normalized engineering cost is used for path selection; not a calibrated probability.
- Exact lexical parsing requires each constituent phone to support the word's profile. Multiple complete language/word paths or unknown sounds abstain; path enumeration is bounded. Long continuous regions beyond the existing 12-second decoder ceiling require review. A full candidate transcript requires coverage of every selected profile and uniquely resolved speech regions. A missing profile is not evidence of monolingual speech.
- Adjacent tagged words can yield a potential language switch inside one region or across a pause. This does not prove that a single person switched languages. No unsupported cross-language context prior is applied. Conversation profile scope is fixed on upload; newly enrolled profiles apply to future uploads.
- Reviewed adjacent same-speaker turns with a different profile and no more than two seconds between them provide speaker-balanced transition observations. The median gap uses per-speaker medians, and repeated evidence requires at least three training and two held-out speakers per direction. This is a descriptive statistic, not a decoder prior, timing model, or measured conversational prediction accuracy.
- Source hashes and model snapshot receipts are checked before candidate decoding; source/model changes mark existing suggestions stale. Withdrawal deletes conversations containing that contributor and all linked extracted turns, invalidates affected models and refits eligible recognition. Re-uploading arbitrary edited copies cannot be detected as the same source; owner must respect consent and stable participant identity. Private corpus storage must not be committed into Git.

## External source audit (not admitted)

Candidate: [Zilora Haitian Creole Speech](https://huggingface.co/datasets/ZiloraSystems/zilora-haitian-creole-speech), pinned dataset revision `1c4539385ced71fdb4aff0a902a67bfdc2355d2e`. The dataset card advertises spontaneous/code-switched speech and an MIT license. Downloaded metadata contains 30 recording/transcript rows but just one distinct speaker_id; 20 Pòtoprens and 10 Okap labels, one gender label, three age bands; switch tags 23 none, four French, three English. Metadata is not independently corroborated. No individualized consent or reliable independent speaker mapping was verified. French is not a supported native profile. Do not treat the advertised license as proof of consent for pooled commercial voice creation.

Three MP3 samples were downloaded and decoded to PCM solely for non-training signal audit:

| Sample | SHA256 (original MP3) | Decoded seconds | Energy-detected regions | Detected region seconds | Internal gap ms |
|---|---|---:|---:|---:|---:|
| 0 | 2e842d125436c6155bd0d9b022e15410b23fee427cc10ba090e00f02bdcbde56 | 7.129 | 2 | 4.990 | 510 |
| 1 | bc76f21e7f992d46a587082b187505c6b9c970d8808c1f71411b3e390c42f8af | 5.712 | 2 | 3.100 | 970 |
| 2 | 002b840be80383793e1893b09882b16113826c13bf580ffd8ae360e67ab10dd6 | 5.805 | 2 | 3.290 | 640 |

All returned needs_review with no ready model. Not verified human identity, words, dialect switching, or conversational authenticity. No raw source clips, metadata, transcripts or fitted human models are added to the repository. Earlier quarantined recordings remain excluded.

## Verification and next gate

Run `python3 studio-desktop/test/lmmi-mission-001-2-conversation.py` and previous context, native-sequence, native-recognition and corpus-intake regressions. Synthetic fixtures test uninterrupted and cross-pause tagging, direction reversal, ambiguity rejection, unknown rejection, multi-variety enrollment, consent, duplicate and overlapping interval rejection, source changes and withdrawal. They do not measure human speech accuracy.

Require diverse consented spontaneous dialogue from at least three training and two independent held-out speakers per variety (more needed for meaningful quality), reviewed lexical/phonetic evidence, unseen speaker code-switch accuracy, independent transcription and listener evaluation of newly synthesized original voices. No claim of general conversation comprehension, automatic reliable transcription, authentic accent synthesis, or natural-sounding male/female generation. No Mac GUI/live Studio acceptance yet; retain draft status, no merge, production release, singing or rap.

Mission 001.2T uses fully reviewed conversation children to fit additional acoustics and directional pause timing for original synthetic speech; see [Conversational acoustic learning](lmmi-conversational-acoustic-learning.md).
