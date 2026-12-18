# LMMI Mission 001.2 — Native original speech and voice identity
Status: engineering experiment, not natural speech acceptance. See Mission 001 and official LMMI Standard on product-reset.

## Native contract
The existing canonical voice sketch v1 retains the vowel/explicit-articulation render paths for compatibility. Optional identity is {id, name, revision}; optional speech is {text, rate, delivery}. Preparing text creates an identity if absent; edits to the acoustic profile or name increment its revision; editing text or delivery does not. Switching foundation starts a new sketch. A portable JSON identity snapshot contains the exact profile and stable identity metadata; copies may evolve independently, so pin the full snapshot for reuse, not just the numeric revision. Import validates the bounded schema and replaces only the active voice sketch through the canonical edit/undo path. No global identity registry or automatic actor binding yet.

The original English pronunciation dictionary currently contains 155 words, including Lightek. No external data, samples, voice recordings, model weights, OS voices or network are required. Unsupported words, symbols, overlong requests and invalid profile values fail explicitly. Rates 0.75–1.3, four delivery styles, 1–32 words, 240 characters and a maximum 16-second study. Phonemic timing includes explicit stress, starts, durations and pitch; the glottal model, interpolated resonances, fricative noise, stop release, diphthong transitions and pitch contour produce real bounded PCM at 24 kHz. The approximations are hand-authored, not a learned neural model or a physical certification of a human tract. No open-vocabulary pronunciation, dialect model, realistic emotional acting, naturalness or intelligibility acceptance is claimed.

## Try in the review build
Open Music > Original voice lab. Choose a foundation, customize the acoustic controls, name the voice, enter a supported phrase, choose delivery/rate, Prepare speech, then Hear voice or Export voice WAV. Export voice identity saves the reusable JSON acoustic snapshot; import it into another project to use the same voice. Save/reopen the project to retain the exact prepared text and identity. Local creative commands: "Name my original voice [name]", "Prepare original voice speech study" or "Prepare original voice speech: Hello. Welcome to Lightek Studio." The same typed project operation is used by the UI and local Nevaeh interpreter. This is an audition, not a dialogue take or automatic lip-sync.

## Reproducible evidence
Run the local engineering check (Node 22+):
```sh
node studio-desktop/scripts/lmmi-mission-001-2.mjs /tmp/lmmi001-2-new
```
Pick a new directory. It writes two voice identity JSONs, four actual WAVs, each phoneme timing plan, and receipt.json with inputs, SHA-256 fingerprints, durations, host timings, source hashes and explicit unreviewed status. CI retains the artifact. Prior Mission 001.1 tests remain in force. This is not a Gatekeeper/Dispatch runtime receipt.

Local Linux x64 Node 24.24.0: four regression suites passed, studio.mjs syntax checked, all four WAVs decoded independently with FFmpeg and FFprobe confirmed mono PCM s16le at 24 kHz. Same welcome sentence 2.620 s in both voices; creative sentence 4.709 s in both voices. Cross-project snapshot roundtrip reproduces identical PCM. Existing output directory is rejected. Mac GUI, listening, intelligibility, accent and naturalness review are not verified. 
## Next gate
Human listening test with independent blind transcription and naturalness assessment; improve source excitation, acoustic/coarticulation model, lexicon and reviewed grapheme-to-phoneme rules. Add verified expressive prosody and identity reuse in dialogue takes with word/phoneme alignment; no rap/singing acceptance until words and performance quality meet the mission gate. Keep founder review and no-merge restrictions.
