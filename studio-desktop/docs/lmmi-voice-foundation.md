# LMMI Voice V0 — original phonation experiment

Review branch only. This is a V0 engineering slice, not finished Voice Studio, W8 or founder acceptance.

## Try it
Open the existing Studio app from this branch and create/open an editable project. In the Music workspace, scroll to **Original voice lab · experimental**. Choose a lower or higher synthetic foundation; adjust pitch, resonance, breath, brightness, vibrato or vowel. Hear voice plays the real locally generated mono audio. Export voice WAV saves the actual audition artifact. Changes use the existing canonical project command and undo history; save/reopen the .ltkstudio project to keep the profile. The bounded Nevaeh creative action accepts "Create a lower synthetic voice" or "Create a higher synthetic voice"; review and apply as with other creative changes.

No network, OS voice, input recording, model or Ollama is used for the synthetic audio. Harmonic excitation, vowel resonance, controlled breath noise, vibrato and attack/release generate 24 kHz PCM from explicit parameters. The profiles have no association with a real person's vocal identity.

## Evidence
Run from the repository root:
    node studio-desktop/test/lmmi-voice.mjs
    node studio-desktop/test/lmmi-voice-project.mjs

Local Node 24 verification using a fetched source subset: both tests passed, and studio.mjs syntax checked. FFprobe identified the two exported synthesized samples as 1.5-second mono PCM s16le at 24 kHz; FFmpeg decoded both without error. Tests check deterministic non-silent bounded samples, parameter-dependent changes, malformed profile rejection, valid WAV, typed creative command, preservation of original project, serialization and re-open. The app wiring uses the existing score workspace, audio playback, save handler, project schema and creative action path. No actual macOS GUI or auditory quality acceptance was performed.

## Remaining work
V0 only synthesizes sustained vowels, not phoneme sequences, speech, rap, or finished singing. The WAV is an independently exported audition, not an automatic timeline or cast asset. Reusable identity library, pitch/duration/performance sequences, natural pronunciation, artist links, stem/arrangement integration, native UI usability and performance testing are outstanding. Prioritize these against the roadmap rather than making cosmetic changes or claiming a finished record label. No merge into the reset, standalone, develop or production branches without owner acceptance.

## Mission 001.1 — timed articulation increment
On this experimental branch, the same canonical voice sketch now optionally contains a sequence of 1–32 explicitly selected sound tokens, each with integer duration in milliseconds (60–4000) and relative MIDI semitone offset (-12 to +12, effective pitch 36–76). Total duration is bounded at 12 seconds. Available tokens: ah, eh, ee, oh, oo, m, n, s, sh, f and rest. A null/missing phrase keeps the original single-vowel behavior. The existing synth handles voiced segments, with deterministic filtered-noise excitation for fricatives and exact silent rests. The separate segment envelopes are a limitation; natural vocal-tract transitions, text-to-phoneme conversion, accurate pronunciation, word intelligibility, artist library and natural rap/singing remain unimplemented.

Choose **Articulation study** or **Single vowel** in the original voice lab, or use the local creative request "Prepare original voice articulation study". The same typed creative edit updates the project and history, without changes to cast or shots. Custom segment arrays are a typed engine input; a full visual articulation editor is not delivered. Hear voice and Export voice WAV use the same engine. These outputs are studies rather than production takes.

Reproduce the engineering experiment (requires Node 22+; this is a developer check, not the intended creator journey):
```sh
node studio-desktop/scripts/lmmi-mission-001.mjs /tmp/lmmi001-new
```
Choose a nonexistent output directory. It runs independent regression checks and creates two WAV files and a receipt.json with exact inputs, artifact hashes, source hashes, timings and limitations. Existing output directories are refused. CI retains these as review artifacts; this is not a runtime Nevaeh Dispatch report, founder acceptance or evidence of musical quality.

Local test on Linux x64 Node 24.24.0: all three voice/project/mission regression suites passed; studio.mjs syntax check passed. Two independently decoded mono PCM s16le WAVs at 24 kHz, 1.320 s each (FFprobe and FFmpeg); lower render 30.08 ms, higher 10.20 ms on this host, not a Mac performance claim. Existing output directory rejected. No GUI, human listening or Big Sur verification performed. See the founder-approved LMMI Standard and Mission 001 on the product-reset base. The gate remains pending experience and listening review. 

## Mission 001.2 follow-up
See [Vocal Intelligence and original speech](lmmi-vocal-intelligence.md) for the new bounded pronunciation, continuous speech synthesis, revised identity contract and engineering evidence. Natural speech acceptance is still pending.
