# LMMI Mission 001.2O — Lightek Caribbean Voice Corpus

A real owner-local recording intake screen for founder review, not a production Studio panel. It uses the existing alignment, source-review, acoustic, transition and conversational trainers and original voice renderer. No Ollama, hosted speech APIs, voice cloning, phrase assembly or external inference. No default renderer or canonical voice identity change.

## Start on the Mac (development branch)

From the repository root, use Python 3.9+ with NumPy and SciPy and Node.js (the same training dependencies already used in Missions 001.2I–M). FFmpeg is optional for non-WAV input. Run:

```sh
python3 studio-desktop/scripts/lmmi-voice-corpus-server.py
```

Open http://127.0.0.1:8765 in a browser. Ctrl-C stops the local process. Choose a different port with `--port 8766`. For isolated development tests, supply `--corpus /path/to/private-test-corpus`. Do not open a production Rails endpoint, bind to LAN, or put the corpus in source control. Default storage: `~/Library/Application Support/Lightek/VoiceCorpus` (also usable on Linux with an explicit path).

## Simple workflow

1. Enroll each consenting adult speaker once with a stable pseudonymous code, self-described variety and private permission reference. The reviewer attests that explicit recording and pooled commercial original-voice generation permission exists. Store actual consent evidence securely outside Git; the intake UI does not create or verify legal authority. Do not use duplicate codes for the same person or assign region by pitch. Initial pilot permits one variety per contributor code; do not re-enroll the same person under another identity. A consent reference is a pointer to privately retained documentation, not a signature.
2. Upload a short recording and its exact spoken text. WAV PCM16, mono/stereo, 8–48 kHz, 0.25–60 seconds, at most 12 MB; M4A, MP3, AIFF, FLAC, OGG are decoded locally with installed FFmpeg. Long recordings are rejected rather than silently trimmed. LMMI checks basic RMS/clipping, normalizes channel count, hashes normalized audio, rejects exact duplicates and prepares transcript-based phoneme alignment candidates. This is not automatic speech recognition or speaker verification; user supplies exact words. Native spontaneous conversational recordings are welcome if accurately transcribed.
3. A qualified reviewer listens, corrects transcript as necessary, checks phoneme labels/timing against actual audio, and approves the final boundaries. The UI exposes editable boundaries and an explicit attestation. Re-align after changing text. This is specialist work, not something that should ultimately be required of the creator; automatic verified alignment remains unfinished. Candidate labels never enter human training by default.
4. Approval automatically invokes the existing full conversation trainer once at least three training speakers and one held-out speaker have reviewed clips in the same variety. Stable per-speaker split, first contributor held out, next three train, then roughly one in four held out. Fitting can still fail if there isn't enough phonetic, transition or prosodic coverage. Record an honest waiting/blocked/research-model state; no silent fallback into procedural synthesis. All work stays in the local process; small clips first, fitting may block the local page on an older CPU.
5. Enter a novel line and request two original male/female seeded voice designs. The original acoustic renderer requires learned transition and conversation coverage. If the recorded material cannot cover the requested line, fail explicitly rather than silently substituting an untrained voice. Only neutral delivery is exposed here; paired expressive training exists separately in 001.2M and is not yet wired to intake. Listening acceptance remains mandatory.

Regional choices: Trinidad & Tobago English/Creole research (existing en-TT planner); Jamaica English and Patwa; Haiti Haitian Creole; Dominica English and Kwéyòl. Labels are research varieties, not assertions of authentic dialect output. Collect different participants, natural dialogue, and varied phonetic content. Four contributors is a software minimum, not a sufficient naturalness corpus.

## Private operation and lifecycle

A single process holds a corpus lock. Loopback-only HTTP with exact Host/Origin validation, per-launch session token for API requests, no cross-origin access, no remote endpoints, no caching, no third-party page scripts. The page is intended for the local owner's account, not a multi-user authentication boundary. Audio, consent references, exact transcripts and reviewed labels are stored privately on disk (directory 0700, registry and audio 0600). Numeric fitted artifacts retain only the generic corpus notice and existing model provenance, not contributor codes or raw audio. No external service sees recordings. As with other local apps, protect the user account, disk and backups. No encryption-at-rest claim.

Changes invalidate the active model status and remove local auditions; the renderer refuses a stale or hash-mismatched model. Removing a contributor deletes that contributor's local normalized recordings and review files, removes the affected manifest/model, and invalidates the language. Refit remaining eligible speech via Check & learn. Previously exported artifacts or backups are outside automated deletion; do not distribute unapproved models. The original uploaded file remains where the creator selected it. No permanent deletion guarantee for underlying disk media.

## Tests and remaining gate

```sh
python3 studio-desktop/test/lmmi-mission-001-2-corpus-intake.py
python3 studio-desktop/test/lmmi-mission-001-2-expression.py
```

Synthetic fixture intake runs the real alignment and training path with explicitly reviewed artificial timings, speaker-group split, exact-normalized duplicate rejection, no approval without attestation, fixture-model rejection, revocation and HTTP boundary checks. Fixture models never qualify as human speech. No actual contributor recordings were provided in this mission. No human model, authentic accent, intelligibility or Mac runtime acceptance claimed. No singing/rap, production rollout, native Studio integration or merge until founder review.


## Mission 001.2P update

The transcript field is now optional and LMMI automatically attempts native learned-phrase recognition. Confirm words & learn fits the separate recognizer without phone annotation, and a successful recognition model automatically revisits waiting recordings. See [native recognition and remaining gates](lmmi-autonomous-speech-learning.md) for the limitations and bootstrap workflow. General transcription and verified automated synthesis admission remain unimplemented.
