# Mission 001.2N — real human speech admission and listening gate

Status: blocked on verified human corpus. The objective is an original, intelligible, expressive male and female voice, generated from unseen text locally without external inference, not playback of source recordings. No further procedural demo is a substitute for that result.

## Actual acquisition

The original CMU Haitian Creole speech archive could not be retrieved during this session. A second mirror, [Frostie08/cmu_haitian_creole_speech](https://huggingface.co/datasets/Frostie08/cmu_haitian_creole_speech/tree/8a7b0effed3fdaac874bb3e254c7cfbd4ab3d394), includes the CMU permission notice (including acknowledgment, retention and modification-marking requirements). Of the first 100 metadata rows, all 100 have a speaker_id equal to the individual utterance ID; all 100 list gender as Unknown. Five repeated filename prefixes are candidates, not verified speaker identities. Downloaded five PCM WAV clips, 42.776 seconds total, one per candidate prefix, and retained the source notice and content hashes. The existing alignment engine proposed 279 speech intervals and 37 pauses in five clips. These are inferred candidates, not approved ground truth. This is read-speech research, not evidence of authentic conversational or expressive delivery.

Evidence: [source audit](evidence/lmmi-001.2n-source-audit.json). No source WAV, transcript, individual identity mapping or signed download URL is committed. The five clips are a separate mirror pilot; overlap with earlier CMU pilot is not ruled out. Do not count their duration as additional unique speech.

Other leads: Common Voice Haitian Creole is a candidate with anonymous participant metadata and a CC0 release; obtain the actual speech archive and inspect it before admitting. Its Haitian collection is small. Do not use noncommercial or evaluation-only sources for Lightek's commercial generative training. No admitted Trinidad, Jamaican or Dominican/Kwéyòl recordings in this mission. Do not substitute Haitian speech for the other varieties, or use celebrity recordings without verified applicable rights.

## Reproduction (local quarantine)

```sh
python3 scripts/lmmi-acquire-cmu-speaker-pilot.py /path/to/new-quarantine-directory
python3 scripts/lmmi-align-corpus.py /path/to/new-quarantine-directory/alignment-input.json /path/to/new-quarantine-directory/proposals.json
python3 test/lmmi-mission-001-2-speaker-audit.py
```

The acquisition script checks the pinned audio endpoint and bounds the pilot to one clip per candidate prefix. Even apparently valid metadata never automatically admits a speaker. The test uses fake metadata only. No automatic approval, training or publication. Acquisition requires internet access; training and inference remain local.

## Required evidence before fitting human voices

1. Obtain the original speaker mapping and provenance, or independent opt-in recordings with exact transcripts, unique pseudonymous speaker IDs, self-described regional language/variety and permission for pooled original commercial voice generation. Store consent and audio outside source control. Do not infer sex, ethnicity or nationality from pitch or filenames.
2. Review alignment boundaries against speech and native pronunciation. Reserve entirely disjoint speakers and unseen text for evaluation. Existing trainer requires at least three training speakers and one held-out speaker for relevant language/delivery; this minimum is not a quality target. Collect substantially more diverse, naturally spoken and matched expressive speech.
3. Fit existing acoustic, transition, conversational and expression models; retain measured coverage and held-out errors. No synthetic fixture counts as training evidence. If the statistical generator still sounds robotic, evaluate a locally trained waveform decoder before spending further effort on hand-tuned voice filters. No external inference or prebuilt voice clone substitution.
4. Generate independent original seeded male/female profiles from unseen prompts. Use one fixed identity across different emotions and sentences. Ship WAVs and model/training/split receipts for review; clearly distinguish generated audio from source and training references.
5. Blind native/heritage listeners transcribe held-out lines before seeing the reference and rate intelligibility, regional pronunciation, natural cadence, emotion and artifact burden. Founder must listen and accept both voice families. Any misses trigger further speech research, not a pass or upgrade to singing/rap.

Keep branch draft. No default renderer change, release, hardware purchase, singing or rap. As of this mission no human model has been trained and no new original voice audition exists.
