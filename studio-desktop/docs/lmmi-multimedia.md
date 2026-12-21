# LMMI multimedia registry 1.11

Studio reads the registry from schemas/lmmi_multimedia.json. LOM stores the versioned definition and field rows in lom_schemas and lom_properties. An existing LOM database receives these rows when it opens. The lmmiSchema action returns the definition and digest. Change the schema version before changing published definitions and supply a reader migration for existing plans.

In My projects, create a variation of Granny · A Familiar Tune · LMMI production and open Kaiso composition. In Kaiso node library choose a method, add it and inspect the node. Preview node changes, then apply the evaluated revision. Use the Kaiso field reference or the method documentation for limits and choices.

These calls illustrate inserts into a workflow where source already holds a Studio project. Return an output from the last node.

```swift
let take = source.lmmiPerformance(bind: "granny", clipRate: 0.8)
let frame = take.lmmiLens(focal: 65)
let lit = frame.lmmiLighting(keyAzimuth: -45, rimGain: 36)
let scored = lit.lmmiScore(music: .enabled, bpm: 92, musicGain: 0.25)
let genre = scored.lmmiGenreModel(genre: .calypso)
let scorePlan = genre.lmmiComposition(genreModelId: "genre", beats: 4)
let keys = scorePlan.lmmiInstrument(engine: .steelpan)
let note = keys.lmmiNote(instrumentId: "keys", compositionId: "scorePlan", pitch: 72)
let film = note.output(title: "Granny study")
```

Studio operations write supplied fields only. Lens targets all shots unless bound to a shot ID. Lighting needs a 3D stage. Clip rate and start apply to the selected rig's clip. They leave separate expression curves alone. Score controls affect the scene score. An independent recorded soundtrack retains its own timing. A camera rig or another downstream dependency may override a setting.

## Processor behavior

The 25 additional methods write editable specifications with stable IDs. Reuse an ID to edit the same object. References are scene-local typed LOM edges. Registry versions 1.0 and 1.1 remain passive until a specification edit upgrades the group. A revision stores inputs. The processor evaluates the scene afresh on seek. For a single-valued setting such as the master or grade the last declaration wins. Explicit references select a particular earlier object.

| Inputs | Local result |
| --- | --- |
| Composition, Arrangement, GenreModel | Meter, scale, section timing, swing, deterministic variation and accents. Several styles share rhythmic rules. |
| Note, Instrument, Harmony | Pitched events, inversions, voicing, synthesis and existing score-bank sample playback mixed at 48 kHz. The sampler uses the assigned keys bank. The steelpan is synthesized. |
| Sequence, Edit | Progressive raster and rational frame clock. Source ranges retime picture and audio inside the existing scene duration. Non-cut transitions fade at the edges. |
| Shot, StoryBeat, CreativeIntent | Focal framing, movement, focus on existing cameras, timed emphasis and mood lighting. |
| Rig, Motion | Joint yaw over evaluated links with motion envelopes. IK uses existing authored chains, iterations and tolerances. |
| DependencyRule | Beat, intent or motion mapped to focal length, stage key or rim. Evaluated per frame with sample delay and causal smoothing. |
| Grade, Scene | Display RGB exposure, saturation, contrast, tint and blend. |
| Caption, Typography | Timed captions and title layout. Desktop and EGL use platform fonts and may differ in text rasterization. |
| Dynamics, Emitter | Seeded screen-space particles with gravity, bounce and friction. Up to 512 recent particles per emitter. |
| BroadcastGraph | Local timing rehearsal with primary, buffer, hold, standby and slate. The alternate timeline reads the same local source. No network connection is opened. |
| Experiment | Before text and particles, measure normalized luma against a constant reference. Includes MAE, RMSE, PSNR and global SSIM. Preference records a human decision. |
| Workspace, RenderJob | Budget per output frame, review status, priority, local work batching, frame memory checks and encoder worker limits. |
| Master | Local encoder, bitrate, pixel format and container selection with compatibility checks. Available codecs depend on the local FFmpeg installation. |

Use Render stage clip from Kaiso composition for master settings. The ordinary timeline MP4 command keeps its own export settings. The local worker supports progressive 24, 25, 30, 50, 60 and standard 1001-denominator film and video rates. It limits clips to 15 seconds. Desktop rendering uses Studio WebGL and the existing audio mixer. The headless stage worker uses EGL. WebGL inputs are 8-bit even if the output container specifies higher precision.

Scope limits include optical flow, distinct wipe geometries, HDR transforms, world-space physics, per-sample dependency graphs, independent backup video feeds, live transport, training weights and distributed workers. These need separate processing support. Some fields such as protocol, model split, sample count and tile size remain descriptive. No speech model is loaded by these methods.

## Reproduce the review

Run from studio-desktop with Node, Python, Pillow, local EGL/GLES, FFmpeg and ffprobe available. Use a fresh empty directory for the isolated test store.

```bash
folder="$(mktemp -d)"
export PYTHONPATH=.
python3 test/lmmi-production.py "$folder"
node test/lmmi-processors.mjs "$folder/input.json"
python3 test/lmmi-render.py "$folder"
python3 test/lmmi-encoding.py
```

The first test round-trips the source through the board, Kaiso and a saved LOM revision. The next test varies one input per processor. The render test opens the shelf original through LOM, runs the local stage job, downloads its artifacts through the Studio API and checks video and audio duration, frame count and rehearsal states. The encoding test exercises desktop PNG assembly independently.

## Spoken dialogue

Open **Granny · A Familiar Tune · Spoken dialogue** from Studio originals. Create a variation, open Kaiso composition and inspect GlottalPhonationModel. Edit text, pace, f0Hz or start and preview. The audio control solos the line. Play auditions the mix. Apply the evaluated revision to keep it. The caption is independently editable. The existing instrumental original retains its project ID.

The 1.3 registry maps all nine v2 definitions and 25 distinct source IDs. Repeated IDs represent settings or targets in each operation. The original JSON in schemas/audio_voice includes Gemini's own validation report, separate from Studio test results. Studio registers the normalized definitions in LOM, without creating duplicate SQL tables.

Dry mono PCM is stored with its text, pace, provider and voice in lmmiTakes, keyed by cue ID. Synthesis uses Studio's local system speech provider. New takes can sound different between Linux and macOS. Revisions carry their recorded audio. Use one shared set of room, filter, analysis, restoration, mask and quality settings per scene. The last instance of each applies to every cue. The ellipsis alone disables a cue.

Studio mixes at 48 kHz. SignalAnalysis sets RMS and peak targets. RoomEnvironment accepts uniformly spaced gain bands or ascending [Hz, dB] pairs. SeparationResult accepts frequency weights or time rows of those weights. The real-valued mask operates on the dry cue. Restoration interpolates short clipped runs. VocalTractFilter supplies paired formants and bandwidths. Register shifts affect duration. Singing mode applies vibrato and weight to speech. It does not generate a sung melody. AuthorizedIdentity is a status check. No reference reproduction is available, even with consentVerified enabled.

QA uses gated mono K weighting, cubic intersample peak estimates, a loud-window periodicity estimate and SI-SDR against the resampled cue before EQ and room effects. These do not measure acting quality. Diagnostics are heuristics. Automated source discovery, WPE, instrument reconstruction, ambient resynthesis, natural prosody modeling and singing lip sync remain outside this implementation.

Run node test/lmmi-voice.mjs "$folder/input.json" after the production test. Supply a second argument for a file prefix to write the solo, mix and report.

## Directed dialogue and facial performance

Choose **Granny · A Familiar Tune · Come nah, darling**. Create a variation and open Kaiso composition. Select GlottalPhonationModel. Choose a rig under actorId and a reading under emotion. Preview node changes, solo the line, then use Play to see and hear the performance. Apply the evaluated revision to keep the edit. The earlier instrumental and spoken versions have separate project IDs.

The warm, quiet and neutral versions of the template line at pace 154 and f0Hz 163 ship in dialogue/granny-take.json. These are synthetic Flite SLT readings with a small experimental Trinidad English pronunciation lexicon and phrase direction. They are not recordings of a Trinidadian actor. The source worker uses the Linux Flite 2 shared library ABI in an isolated process. New directed text, pitch or pace settings require that backend. Standard system speech remains available with neutral emotion, system accent and an unbound actor.

For directed speech the source supplies both PCM and end samples of phonetic segments. Playback resamples once to 48 kHz without pitch by speed, random pitch jitter or added shimmer. The template Edit runs at unity speed. Anticipation defaults to 25 ms and articulation to 1. The stage consumes the same source clock as the mixer. The rig uses Jaw open plus local lip shaping for Granny's three Lip surfaces. Other rigs require compatible geometry. Caption timing is independent. Singing mode uses separate vibrato DSP and has no alignment guarantee.

Run python test/lmmi-delivery.py "$folder/input.json" and node test/lmmi-lips.mjs "$folder/input.json" after test/lmmi-production.py. The latter checks every film frame and samples lip separation from the skinned mesh. Granny-Readings.wav plays warm, quiet, then neutral.

## Trinidad cadence study

Choose **Granny · Trinidad cadence study**, create a variation, open Kaiso composition and select GlottalPhonationModel. The accent case is `.trinidadElder`. The three bundled performances use pace 154 and f0Hz 154. Compare warm, quiet and neutral in Preview before applying. The actor remains Granny. The previous projects keep their original IDs and takes.

Special thanks to IDEA (International Dialects of English Archive) for dialect research. See [Trinidad 3](https://www.dialectsarchive.com/trinidad-3), [Trinidad 4](https://www.dialectsarchive.com/trinidad-4), [Trinidad 9](https://www.dialectsarchive.com/trinidad-9) and [usage terms](https://www.dialectsarchive.com/copyright-credit-information). No archive audio is included in the repository or used as a synthesis unit.

LMMI measured up to five minutes of each recording. Estimates include median spacing between energy peaks, gaps between speech runs, pitch percentiles and relative pitch movement. Speech runs are approximate and can include other voices or background sound. These summaries describe this small research sample only. Rhythm uses equal weights. Register gives additional weight to the older speaker's recording. The resulting tt-cadence.json directs Flite before synthesis. No neural model or voice identity was trained. The five-point pitch summary influences successive phrases. Template pronunciation still uses a short hand-authored lexicon. The output is a synthetic dialect study and needs listening review.

For reproducibility with separately accessible source material, supply 16 kHz mono PCM16 WAVs in the order above to dialogue.lmmi_cadence.measure and pass the three results to pool. Only the aggregate belongs in tt-cadence.json. The optional research tool requires NumPy and SciPy. Run test/lmmi-cadence.py to measure the bundled synthetic takes without archive access.

## Production intelligence in 1.6

Open **Granny · A Familiar Tune · Production intelligence** in My projects and create a variation. In Kaiso composition, select the five nodes immediately before Master. Change a field in the inspector, preview, then apply and render the stage clip. The earlier Trinidad cadence study stays available for comparison.

The five optional nodes share the existing per-scene specification store. The last instance of each kind controls that scene. Older revisions retain their prior behavior until an author adds a node. Kaiso completions and inspector limits come from the registry.

- `lmmiVocalIntelligence` compares syllable and phrase energy to emphasize onsets and blends low midrange warmth. Phoneme timestamps remain unchanged.
- `lmmiAcousticIntelligence` subtracts low frequency rumble with a forward and reverse filter, reduces sibilant excess and uses the speech envelope to lower backing audio. Requires a separate speech cue.
- `lmmiMusicalIntelligence` uses authored harmony, meter, swing, section energy and instrument range for bass and syncopated responses. Add Harmony to hear it.
- `lmmiVisualIntelligence` eases focal length and edge light through the active story beat or the full scene if there are no beats.
- `lmmiProductionIntelligence` measures the mix after retiming, caps gain increases at 6 dB and prioritizes sample peak safety over target RMS. The frame evaluator bounds exposure compensation and records residual luma error in metrics.json. A deviation larger than 0.12 flags a frame for review. This measures the pre-overlay image and the pre-encode mix. It does not certify perceived quality or encoded true peaks.

Run `bash test/lmmi-suite.sh` on the Linux development host with the dependencies specified in the Studio integration workflow. For a retained render use `PYTHONPATH=. python3 test/lmmi-render.py "$folder"` with a fresh folder.

## Veranda performance in 1.7

Create a variation of **Granny · A Familiar Tune · Veranda performance**. In the Kaiso composition preview choose **Review mix and audition stems**. Timed dialogue and backing sum to the scene mix before WAV quantization. The dialogue bus contains LMMI cues. Other sounds including unbound timeline lines remain in the backing. This is source routing, so it cannot recover isolated singers from an imported mixed recording.

- For a recorded performance, use an authorized active mono PCM16 WAV with aligned A–H/X mouth cues in the same project's Dialogue timeline. Set GlottalPhonationModel.recordedLine to its line ID, use exactly the line text and set the cue start. The cue owns timing and processing, bypassing the original line during the mix. Reapply after changing the take or cues. A review-only handoff cannot be bound. The recording is used as supplied without learning the speaker's identity.
- For a melody variation, change GlottalPhonationModel.delivery to .singing. Edit VocalIntelligence.melody as MIDI pitches 36–84, one per vowel. Periodic vowel segments are retuned with pitch-synchronous overlap-add. Extra vowels retain their pitch. The take and mouth clock keep their duration. This cannot sustain a syllable past its source duration. Test the solo before accepting a take.
- AcousticIntelligence.noiseReduction estimates stationary noise from the quietest active windows of the cue. MusicalIntelligence.percussion adds meter-locked drum and shaker layers. VisualIntelligence.followThrough adds analytic damped head, chest and accessory rolls on compatible named joints.
- ProductionIntelligence.levelMode defaults to .rms. Choose .loudness for gated 48 kHz measurement with a 6 dB gain increase limit and estimated intersample ceiling. Inspect the printed mix and frame metrics. These estimates are not a broadcast certification.

The original 1.6 production remains available. Existing revisions retain their stored data. The next specification edit upgrades the group with inactive defaults.

## Remember This One? in 1.8

In My Projects, make a variation of **Granny · Remember This One?** Open Kaiso composition. Preview the two separate dialogue nodes, then use **Review mix and audition stems** and render the stage clip. The first line is spoken. The second is a six-note sung study. The shipped PCM and phoneme timing are synthetic Flite SLT performances stored locally. No singer was trained or cloned.

- GlottalPhonationModel.holdMs sets additional milliseconds for each vowel, including zero for short notes. Apply the cue to regenerate both sustain and lip timing. Stable cycles are repeated and blended. If there is no stable cycle, use a shorter hold or a different take. Vibrato and pitch come from SingingPerformance and VocalIntelligence.melody.
- MusicalIntelligence.doubleVocal plays the current instrument one octave above each sung pitch with a 35 ms delay. AcousticIntelligence.transientTrim reduces percussive energy on the backing only during articulation. Enable a nonzero amount to audition tonal and percussion estimates. Those two buses sum to the backing. Neither is an isolated instrument recording.
- VisualIntelligence.eyeLead controls pre-phrase gaze and phrase-level smile and brow support. ProductionIntelligence.edgeFade controls the final fade from zero to 100 ms at each end.
- The stage worker decodes the encoded print with FFmpeg. The receipt and Kaiso screening panel distinguish a technical pass, a flagged master, and unavailable verification. Review exposure, black frames, frame count, integrated loudness and true peak. A creative decision still requires a viewer and listener.

## Original timbre · Amber · 1.9

Open **Granny · Remember This One? · Amber**. Make a variation, preview VocalIntelligence in Kaiso and alternate timbre between .source and .grannyAmber. The matchAmount field controls depth (0–1). The two cues share one profile but keep their own timing, notes and phonemes. Use the solo players before comparing the full mixes. Prior projects receive .source by default.

Amber uses LMMI 001.2AO's measured SLT relative log spectra. The build pools predictions from all three local regressors, shrinks rare phones toward the median and adds a designed resonance contour. The packaged curves contain no donor audio. The matching layer smooths adjacent gains at each FFT hop and attenuates the effect on fricatives. For unaligned takes the pooled curve applies throughout. It does not grant rights to use a recorded voice. The results are a fictional composite, not speaker identification or evidence of accent authenticity.

To rebuild web/lmmi-amber.mjs with the existing Performance Workshop research package, run python3 dialogue/compile_timbre.py /path/to/Workshop/scripts with NumPy and SciPy. See dialogue/CMU-ARCTIC-LICENSE.txt for the supplied source attribution. This compilation step is unnecessary at runtime.

## Veranda concert in 1.10

Open Granny · Veranda concert from the shelf. Edit the five intelligence nodes in Studio or Kaiso. Existing plans retain zero for each new control. All five range from zero to one.

- Vocal onsetGlide bends the beginning of a sung vowel toward its note.
- Acoustic releaseSmoothing lengthens the return of the backing after speech.
- Musical panBloom varies the steelpan attack and partials with velocity.
- Visual shotEase blends lens changes at shot boundaries.
- Production vocalClearance protects other lines from backing attenuation during overlaps.

The intelligenceCatalog action lists installed LOM schemas with their digests and normalized field counts. A zero count can mean a whole-document schema. This inventory does not establish runtime availability.

Studio stores completed LMMI desktop clips and stage job results in the local LOM database. The productionHistory action lists the most recent 30 prints for a project. Each links to the source commit. productionArtifact checks the project and payload digest before returning a file up to 48 MB. Back up the SQLite database using the SQLite backup API. Prints retain their media and can increase database size. Older job directories are not bulk imported. Desktop still previews remain transient.

## Remembered in 1.11

My projects → Studio originals → Granny · Remembered · Veranda solo. Open Kaiso composition to edit the score, voice, expression and camera. The earlier Veranda concert stays a separate project. The source voice is the bundled synthetic performance with Amber filtering. No human speaker or listening panel has certified its accent.

The first three authored steelpan notes introduce the refrain. When LMMI has notes without harmony or arrangement, Studio uses the written notes instead of generating an additional score. The singer enters at 2.64 seconds. Legato tunes adjacent voiced phones on one trajectory and leaves unvoiced gaps intact. Acoustic clarityDb controls the presence band. RecognitionLead delays the head after the gaze in seconds on recognition beats. JawTravel sets additional opening on the portrait lip strips.

Run Nevaeh.lmmi.render() and then Nevaeh.lmmi.review(). The archived performance measurements compare median sung vowel pitch to MIDI notes and measure voice relative to the backing from the isolated master buses. The first aligned singer is measured on an unedited timeline. The face checks sample the first actor's evaluated rig controls, not pixels. Inspect the clip muted as well. Neither a technical pass nor passing these measurements grants artistic approval.
