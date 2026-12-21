# Studio creative libraries — first reusable production bank

All library entries are local, versioned, editable sources, not flattened preview movies.

## Visual Effects

From the launcher, choose **Visual Effects**. Preview **Cobalt Throne** to see the approved opening; choose **Use Cobalt Throne**, name a project, and Studio opens the editable opening inspector. The source document is bundled and a new revision is created without changing the approved master.

- Change the wordmark, material finish, plasma, liquid light and performance cue times.
- Compose a new background from local source artwork, replace the chamber plate or transparent character artwork, and choose the pose mode.
- Replace, trim and adjust soundtrack audio, or use the attached approved cue.
- Save the editable project or export the actual render.

**Pressure Wave Reveal** is a second composition using the same working scene with the pulse finish. The strike-synchronized cue is removed from that variant so it does not falsely claim sync. Attach your own cue. The approved master embeds its composed background, not the full original album art or full song.

## Music & Audio

The **Cinematic Dread** pack is an original 16-second score: slow low-register tension using bowed double bass, tuba and orchestral percussion. Open Music to edit the score, piano roll, beat steps, instrument assignments, and channel levels. Select Studio synth to retain the prior sound. Save and reopen the same assignment; bounce WAV or use the score in picture playback/export.

Eight new acoustic instrument patches use 18 recorded samples (mono MP3 to keep the install small): double bass, cello, tuba, upright piano, orchestral bass drum, orchestral snare, muted triangle, and wood claves. The native sequencer plays the nearest recorded note and transposes in a bounded sample bank; percussion alternates available recordings. Timing still uses the shared Studio Music core. Files are bundled inside the app; no network or AI service is needed for playback.

Recordings: [Versilian Studios Chamber Orchestra 2 Community Edition](https://github.com/sgossner/VSCO-2-CE), CC0-1.0. Pinned source paths and SHA-256 hashes are in `web/assets/instruments/provenance.json`. The selected excerpts are re-encoded locally. These are first-pass multi-sample patches, not a full professional orchestral workstation, multitrack stem library, sampler editor, or finished score.

## Verification

Run `node test/starter-libraries.mjs` from studio-desktop. To render the real mix through the portable Linux proof runner with FFmpeg as its Web Audio decoder, run `node test/render-sampled-cue.mjs /tmp/Cinematic-Dread.wav`. On macOS, the application uses Web Audio decoding and the same mixing path; FFmpeg is not needed for instrument playback. Test the actual native build on Intel Big Sur before accepting the release.

## Growth rule

Each approved production should contribute reusable compositions, modular effects, editable animation timings, audio patches, and testable source assets to Studio's libraries. Whole-production recipes alone are not yet a universal effect or animation module library.
