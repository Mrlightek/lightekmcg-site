# Empire of Grace / LMMI integration audit

Scope covers the Studio multimedia schema 1.11, audio and voice package 2.0, the LMMI web modules, the local label and film workers and the character paths used for this production. A registered object type does not establish that a processor ran. The audit does not inventory installations on individual Macs.

## Operator walkthrough

Open Music → Empire of Grace → Performance. Seek to 25 seconds. Choose Soloist or Conductor in Cast. Save any outstanding changes.

* **Add shot rig to scene** installs an editable copy of that camera view in the current Studio scene and opens Rig. This is an image rig for the parts visible in that view. Its pose library is filtered to compatible tracks.
* **Add full-body study to scene** runs the native human graph compiler and installs the result in Rig. Use Edit character composition to change proportions, materials, hair, costume and motion. These five new designs are studies. Their acting controls and appearance are distinct from the source-derived views.
* **Apply to shot** assigns a compatible motion in the stage. Save revision to commit the Kaiso change to LOM. Select Original performance to remove the extra motion. Rig edits to an installed copy do not overwrite the film.
* The singing control adjusts a Rhubarb cue across the production. Its timing comes from the center-channel estimate. A cue is an estimate of a mouth shape, not a transcription. The singing views reuse pixels from the photographed lips. Quiet views hold expression.

Kaiso example for the stage performance block, replacing the existing motion for shot 7. Shot numbers start at one. Frames within a shot start at zero.

```swift
film.motion(shot: 7, actor: .Lead, clip: .look_down, weight: 0.58)
```

## Libraries and execution evidence

| Component | Role and limits |
|---|---|
| lom_multimedia.py, lmmi-engine.mjs | Typed Sequence, Master, VisualIntelligence and ProductionIntelligence specifications. Frame evaluation, visual direction, grade metrics and delivery settings. |
| lmmi-stage-song.mjs, rig-stage.mjs | Compile stage Kaiso, evaluate motion and camera, render independent layers. Source outlines are baked once at creation or migration. Export requires the saved sets. |
| ChibiRig, chibi-ik, performance-library, pose-capture | Validate hierarchy, bind layers, retarget compatible tracks, sample motion, solve conductor wrist. Three manually marked poses are the capture input. There is no measured motion between stills. |
| human-character-graph, human-character-painter, human-cinematic-face, human-anatomy, human-surface, anatomy-library | Editable anatomical, material, facial and costume controls for new full-body builds. Compile on adding to a scene. |
| Rhubarb, mouth.mjs, stage-singing, empire_alignment.py | Offline phonetic recognition on a center estimate. Native speech poses guide singing views. No vocal stem or verified lyric boundaries. |
| lmmi-intelligence.mjs | Visual framing and exposure. The vocal, room and music functions would change the delivered recording and are outside this reproduction pass. |
| lmmi-face, lmmi-performance, lmmi-refrain, lmmi-timbre, lmmi-voice, lmmi-amber | Aligned dialogue, vocal model, rhythm, gesture, expression, voice repair, synthesis and voice profiles. Generated speech or model identity would replace the supplied master. The phone-driven 3D gesture solver requires a skinned 3D character and phone track. |
| lmmi-audition, lmmi-dialogue-handoff, lmmi-starters, lmmi.mjs | Dialogue interchange, listening prints, starter composition and production readiness. The label stage has a separate performance document. |
| lmmi_label.py, lmmi_visual_album.py | Source analysis and older visual album workflow. Original recording and existing timing retained. Album warping is outside the new render path. |
| lmmi_delivery.py, lmmi_review.py, FFmpeg | Validate encoder choices, mux, decode and check frame count, black intervals, peaks and exposure. Review flags require human evaluation. |
| Camera and motion alternatives | 3D skinning, volumetric rendering and mesh tracing require geometry, calibration or source views absent from these 13 stills. The shot rigs have no hidden back views. |

## Regression checks

Run from studio-desktop with Node, FFmpeg and the Studio Python dependencies available.

```sh
PYTHONPATH=. python3 test/label-stage.py
node test/label-stage.mjs
bash test/lmmi-suite.sh
```

The database test checks 17 rig objects and 66 bindings, removes all reference GIFs from the test document and evaluates a shot. It checks motion isolation, invalid clip rejection and visual direction. The stage test covers deterministic seeking, joint edits, cue overrides, silent reactions and mix-level independence. CI is engineering evidence only.

## Registry inventory

All 43 object types grouped by domain. The four live adapters are Score, Lens, Lighting and Performance.

* **accessibility** — Caption
* **animation** — Performance, Rig, Motion
* **audio** — VocalIntelligence, AcousticIntelligence
* **audio_quality_evaluation** — AudioQualityReport
* **audio_restoration** — AudioRestoration
* **audio_signal_intelligence** — SignalAnalysis
* **audio_source_separation** — SeparationResult
* **authorized_voice_reproduction** — AuthorizedIdentity
* **cinema** — Lens, Lighting, Shot, StoryBeat
* **delivery** — RenderJob, Master
* **dependencies** — DependencyRule
* **graphics** — Scene, Typography
* **intelligence** — CreativeIntent
* **live** — BroadcastGraph
* **music** — Score, Composition, Arrangement, GenreModel, Note, Instrument, Harmony, MusicalIntelligence
* **physics** — Dynamics
* **production** — Workspace
* **recording_environment_modeling** — RoomEnvironment
* **singing_voice_synthesis** — SingingPerformance
* **speech_synthesis** — VocalTractFilter
* **training** — Experiment
* **vfx** — Emitter
* **video** — Sequence, Edit, Grade, VisualIntelligence, ProductionIntelligence
* **voice_identity** — GlottalPhonationModel

The audio and voice package declares 25 properties, seven diagnostic rules and three chains for authorized voice synthesis, isolated instrument modeling and environmental reconstruction. Its nine object types follow.

* Audio Signal Analysis
* Recording Environment Model
* Glottal & Phonation Model
* Vocal Tract Filter
* Singing Performance Model
* Authorized Voice Identity
* Source Separation Result
* Audio Restoration Spec
* Audio Quality Evaluation Report

## Reusable reference materials

Open Performance → Reference → Open look. The LMMI tool library searches the current Kaiso operations, processor bindings, and selected native modules. Bindings describe controls. Only registered programs can run through the intelligence dispatcher, and some require a saved production or job.

Select a solid layer and choose **Extract texture**. A revision saves the source layer digest, sample bounds in layer coordinates, median color, mirrored log luminance residual and signed slopes in the project's material shelf. Choose another look, select a matching material and pick the sample. Adjust detail, repeats and pigment tint, then save. The face shares coordinates with the nose unless the nose has its own material. Returning to Original surface clears the binding. No movement is inferred.

For independent artwork choose **Character skin** in Performance before adding a full-body study. The map travels in the cinematic human composition. Adjust Skin detail, or remove the map in the character editor. This path uses detail and slope only, preserving the destination complexion. The reference look uses local layer coordinates. Its scene copy bakes appearance into parts. The project's look remains editable.

Kaiso analysis takes zero-based reference and part indices from referenceLook. The following commands are independent calls. They return data without saving a project revision.

```swift
Nevaeh.lmmi.toolLibrary()
Nevaeh.lmmi.bakeTexture(index: 0, layer: 8)
Nevaeh.lmmi.transferTexture(index: 0, layer: 8, target: 3, part: 6, tint: 0.35)
```

Transfer returns an isolated preview of the destination skin with the new binding. The tile is an appearance estimate. A single lit still cannot establish absolute albedo, pore geometry, roughness or invisible surfaces. The workflow requires Studio Python with Pillow and NumPy, Node and FFmpeg.
