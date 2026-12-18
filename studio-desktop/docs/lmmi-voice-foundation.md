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
