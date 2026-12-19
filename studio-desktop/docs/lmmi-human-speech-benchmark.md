# LMMI Mission 001.2Y — Human speech calibration benchmark

**Research only.** This mission adds a local comparative measurement tool, not a new voice, training run, release gate, or naturalness score. It runs without Ollama, hosted inference, or external AI. Python, NumPy, SciPy and the existing native Node renderer are required.

## Operation

After consented speech has been enrolled, transcribed, aligned, reviewed and fitted by the existing corpus workflow, stop the local corpus server (the benchmark takes its exclusive lock). From the repository root:

```sh
python3 studio-desktop/scripts/lmmi-human-benchmark.py en-TT --limit 8
```

Supported profiles: `en-TT`, `en-JM`, `en-DM`, `ht-native`, `jam-native`, `kweyol-dm-native`. Use `--corpus /private/path` for a non-default local corpus. The command requires the current reviewed registry, matching model and manifest hashes, reviewed transcripts and timing, source notices and explicit pooled-training consent. At least three training and two calibration speakers are required. An absent or synthetic corpus is rejected. No credentials, recordings or transcripts are sent anywhere.

The comparator selects 2–12 reference clips by deterministic speaker round robin and clip hash, excluding lines longer than the renderer's 240-character/16-second bounds. It uses each reviewed transcript, not the recording, to synthesize two seeded original identities (male/female voice designs) under two conditions: existing learned acoustic/conversational model with immersion disabled and the same model with immersion enabled. It requires learned transitions and conversation coverage; unsupported render cases or timeouts are explicitly counted and not scored. No fallback voice is used. This is single-profile evaluation, not a code-switching benchmark.

The same native feature extractors analyze the review-aligned reference PCM and generated PCM, using generated timing from the renderer plan. Reported differences include:

- planned phone sequence edit error (not recognized spoken-word or phoneme error);
- aligned durations, planned stress and inter-phone gaps;
- relative pitch endpoints, relative energy, phase-normalized spectral envelope and periodicity.

Only identical phone sequences admit aligned acoustic comparisons. Pitch comparisons require shared voiced endpoints across all three signals. Each metric uses only paired available clips; first average within speaker, then give the speakers equal weight. Fewer than two paired speakers yields insufficient evidence rather than an apparent improvement. Negative deltas mean lower measured discrepancy, not proof of better audio. Differences in voice identity and recording conditions can affect spectral measurements; similarity to one reference clip is not a target for imitation.

The private report is stored under the corpus `auditions/benchmark-*/report.json` and invalidated by existing corpus change/revocation logic. It contains numeric case indices, aggregate metrics and model/manifest/registry hashes, but not references' transcripts, source audio, generated WAVs or participant identifiers. Temporary render data are deleted on normal completion or handled error. No model or voice identity is promoted or modified.

## Evidence boundary

The current trainer uses its `test` speaker group for calibration/overlay selection. These comparisons are therefore development feedback, not an independent test. A separately reserved, untouched set of speakers and conversations is needed for independent evaluation after freezing the model and settings. Native recognition on conversational speech, blind word transcription and founder listening acceptance remain separate gates. No metrics establish intelligibility, authenticity, emotion or naturalness by themselves.

Automated checks use synthetic signal and mock-renderer fixtures solely for software validation (including explicit synthetic registry rejection). No actual Caribbean recordings or training quality are claimed by these tests. The existing native PCM self-diagnosis tests remain in CI. UI integration, actual-corpus runs and independent speaker tests are outstanding. Keep this mission in the draft voice-foundation PR until those gates are satisfied.
