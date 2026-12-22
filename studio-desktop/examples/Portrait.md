# Speaking portraits

Open Granny-Veranda.ltkstudio in Studio and save a local revision in LOM. In its object browser, choose **Nevaeh · Speaking portrait**. Run the selected Kaiso expression. Reopen **Execution history** on that revision to check progress and open the new project.

```swift
Nevaeh.createHuman()
```

The worker uses the configured local Cycles host, the managed film runtime, FFmpeg and Flite SLT. The portrait is a vertical 2160 × 3840 PNG. The short review MP4 uses 1920 × 1080 at 24 fps. Save portrait.ltkstudio for the vertical camera or take.ltkstudio for the landscape camera. Both use the same performance. The editable project contains the rig, materials, camera, voice take and timed facial curves. Re-running from the brief regenerates the actor and does not preserve manual mesh edits.

## Direction

Choose **Vary portrait brief** to change dialogue, styling, pitch, delivery and framing. Saving creates a separate project. The current adult female preset supports a fitted headwrap with temple curls and hoops or sculpted coils with studs. Choose a balanced, rounded or angular face. Choose the complexion, age blend from 0 to 1, indigo or terracotta wardrobe, and focal length from 65 to 90 mm. The current look uses teal plaid. Text, voice pace, pitch and emotion are explicit artist choices. The Trinidadian English pronunciation setting is experimental.

Expand **Skin, hair, eyes and expression** for optional overrides. The controls use the ranges in the LOM realism schema. Empty fields follow the preset. Pigment strength and regional shading are artistic controls applied to a shared anatomical texture. Skin pore relief is evaluated in the local Cycles host. The wrap preset grows fine fibers around the rigged temple guides. The coils preset uses the existing mesh groom. Change the brief and regenerate to rebake maps and movement.

The elder speech setting uses a local pronunciation lexicon and aggregate cadence measurements with Flite SLT. Its phoneme timing drives the mouth, eyelids and gaze. The preset does not contain a recording of a Trinidadian performer.

Inspect the fictional context without starting a render with `Nevaeh.lbi.buildContextPack()`. Only original fictional direction is supported here. The local adapter packages an Agent in a ContextPack for LMMI. It does not accept reference recordings or derive physical traits from community identity. It does not implement general LBI archival, grant adjudication or historical evidence workflows.

## Verification

From the studio-desktop directory with the local runtime installed, run the following commands in order. The contract and render tests use jsonschema. The UI test uses Playwright and Chromium. Use a fresh fixture directory for each run.

```sh
fixture=$(mktemp -d)
python3 test/portrait-contract.py
python3 test/portrait-human.py "$fixture"
python3 test/portrait-ui.py "$fixture"
```

## Surface detail and recovery

After denoising, Studio evaluates fine pigmentation and iris detail in the character's rest coordinates. The eyelid depth check hides iris detail during a blink. The render receipt records this pass under surfaceDetail.

If a 1080p portrait stops during Cycles rendering, open Execution history on the source revision. Choose the failed job, then **Resume interrupted portrait**. Recovery requires the completed still and the saved pose and camera data. It creates a separate job, checks the original assets and pose arrays and decodes the available linear frames before reusing them. Missing or damaged frames are rendered again. A changed source requires a new render.

To repeat the finishing pass on a compatible source revision, run the following expression with the original job identifier.

```swift
Nevaeh.refinePortrait(job: "JOB_ID")
```

Run test/portrait-realism.py with the original job directory and test/portrait-recovery.py with no arguments using the managed film interpreter. Both run without a second Cycles render.
