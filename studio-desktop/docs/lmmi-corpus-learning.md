# LMMI Mission 001.2H — licensed speech learning (research)

Founder directive: learn from licensed human speech to synthesize original voices on novel lines, rather than replaying or joining recordings. Independent of Ollama, hosted voice APIs, OS voices, external pretrained models and specific speaker imitation. Retain the existing canonical speech planner and voice identity; learning belongs in LMMI rather than in UI controls. No promotion of the rejected procedural renderer. No singing or rap until speech meets the founder's listening gate.

## Source discovery (2026-12-18)

| Target | Candidate and status |
| --- | --- |
| Haiti / Haitian Creole | [CMU release](https://www.cs.cmu.edu/news/2010/carnegie-mellon-releases-data-haitian-creole-hasten-development-translation-tools); [speech corpus mirror](https://huggingface.co/datasets/phatjmo/cmu_haitian). Mirror carries a permissive CMU notice requiring preservation, provenance acknowledgment, changes marked and no implied endorsement. Obtain original files, verify precise terms for each subset and retain notices. Prefer multi-speaker speech with actual speaker IDs; dialect/gender labels alone are not speaker IDs. Mirror lacks confirmed unique speaker identity. |
| Jamaica / English and Patwa | [CaribVoices](https://caribvoices.com/) is a collection lead, not an approved dataset. Obtain explicit downloadable dataset and commercial training grant. |
| Trinidad & Tobago / English and Creole | Seek explicitly licensed multi-speaker speech and commissioned voluntary recordings. Public interviews, including with musicians, are not a training permission. |
| Dominica / English and Kwéyòl | Seek community recordings with explicit authorization for pooled commercial training. Do not substitute Haitian Creole pronunciation. |
| Multiple accents | [Speech Accent Archive](https://accent.gmu.edu/about/) is noncommercial share-alike; excluded from the commercial training manifest without separate permission. |

No real corpus downloaded, admitted, aligned or trained in this increment. A source review is necessary but not sufficient: actual files and provenance must be verified. Do not scrape public celebrity clips or copy a speaker identity. Use native/heritage speakers from diverse regions and everyday conversational registers. No requirement that island populations sound uniform.

## Pipeline

1. Obtain a source-specific agreement or license permitting intended use; document reviewer, exact notice, attribution, changes and source URL. Keep original corpus and identifiers outside the product repository. Do not publish raw clips or speaker metadata.
2. Prepare mono PCM16 WAV at 8–48 kHz. Assign stable anonymous *actual speaker* group identifiers across sources, and assign each speaker to train or test. Record reviewed phone boundaries using the LMMI phone inventory (not equal-length invented boundaries). Transcript-to-phone forced alignment and correction tooling are future work.
3. Run the local CPU trainer (Python 3.9+ and NumPy; NumPy is training-only, not a production runtime dependency):
   `python3 studio-desktop/scripts/lmmi-train-vocal-corpus.py /local/corpus/manifest.json /local/corpus/prosody.json`
4. Train separate per-language/per-phone ridge models for log duration, relative pitch at both endpoints, and relative energy using stress and utterance position. Relative pitch and energy are centered per utterance. Each speaker has equal total weight per fitted target; a phone requires at least three distinct train speakers and held-out observations. Report held-out MAE and constant baseline; not an intelligibility score. Minimums are engineering guards, not adequate evidence of representative voices.
5. The resulting numeric model contains coefficients, metrics, source notices and manifest digest, not audio clips or speaker identifiers. It does not recover or recreate any particular human voice. Preserve license notices and mark this derived model as modified research material wherever shared. The explicit research entry point `renderSpeech(speech, profile, learnedModel)` applies the parameters to generated phonemes. Uncovered phones retain the research renderer's authored parameters, with coverage reported. Wrong-language and synthetic-fixture models fail closed in this entry point. No auto selection or Studio UI integration.
6. Next: real aligned corpus training, learned spectral envelope, excitation, coarticulation and a substantially improved native waveform generator. A prosody model alone will NOT fix the rejected vocal timbre or guarantee intelligibility. Evaluate a new sentence not in the corpus, independently transcribed by listeners; review naturalness and regional authenticity with native listeners. Test locally on the founder's Intel Mac; do not call voices production ready, release, or proceed to singing before quality acceptance.

## Manifest v1

JSON object: `version:1`, `evidence:"reviewed_speech"` (or `synthetic_fixture` for tests), `sources` array and `clips` array. Each source supplies `id,url,license,reviewer,notice_path,notice_sha256,commercial_training_reviewed:true,identity_policy:"pooled_no_imitation"`. These are explicit human review attestations; software does not verify legal authority. Each clip supplies `source,language,split,speaker_group,path,sha256,alignment:"reviewed",phones`. Each phone supplies `phone,start_ms,end_ms,stress` (stress 0/1/2). Relative file paths resolve within the manifest directory. Reject duplicate audio hashes, path escapes, unknown source, or speaker overlap across train and test. Supported language keys: en-TT, en-JM, en-DM, ht-native, jam-native, kweyol-dm-native. No audio or manifest bundled.

## Tests

`python3 studio-desktop/test/lmmi-mission-001-2-learning.py` tests synthetic tone fitting, held-out separation, source review and integrity rejection. `node studio-desktop/test/lmmi-mission-001-2-learning.mjs` tests numerical plan transformation and fixture/language rejection. Neither proves speech naturalness, an actual learned Caribbean model, or Mac acceptance.
