# Production intelligence in Studio

Open a saved LOM project, choose **Production intelligence**, then **New · Granny · Artistry portrait**. Open the new brief, choose **Production intelligence** again and run **Verify film providers**. Each exercise runs against this machine. Return to the portrait recipe and select **Direct Artistry portrait** to open the Kaiso expression. Execute it once, retain the job ID and check the result on the original saved revision.

```swift
Nevaeh.lpi.verify()
Nevaeh.lpi.plan(recipe: "auto")
Nevaeh.lpi.identityReview()
Nevaeh.lpi.portrait()
Nevaeh.filmResult(job: "JOB_ID")
Nevaeh.lpi.assess(job: "JOB_ID")
```

The portrait route measures six ratios from the embedded Artistry character. The adult topology map in schemas/portrait-correspondences.json associates facial features with mesh vertices. Fitting preserves eye joints and adjusts related dental geometry and expression deltas. Measurements are uncalibrated estimates of frontal geometry. The worker checks the source digest before generating a new derivative with the existing LBI, LMMI and film workers. The 24 fps speaking take fits the recorded line. The workshop voice carries a requested accent and needs listening review. The original revision stays editable. Keep the job directory to retain the frame cache and evidence.

## What runs

- The 34 recipes can be inspected as dependency graphs. Provider coverage informs recommendations. A probe pass is an observation for a particular system and registry for up to 24 hours. Run verification again after changing installed engines. Supplemental probes use optional local tools separately from the film installer. Missing optional packages remain unverified. A pass describes only the operation and runtime in the evidence.
- The 95 Kaiso nodes support editing and evaluation. Some author content, some produce planning records, and some defer work. Inspect the stage state before scheduling. The explicit film dispatcher supports the operations in lom_lpi.OPERATIONS. On a saved bound scene, try `Nevaeh.lpi.execute(operation: "lpiMaterialAuthor", target: "auto")`.
- `Nevaeh.lpi.invalidate` previews downstream impact. Frame recovery checks the saved rig, assets, settings and EXR readability. Independent Kaiso film operations reuse a previously retrieved job only on matching input, revision, system, provider version and artifact hashes. General cross-recipe caching is still open.
- `Nevaeh.lpi.uhdReview()` requests a separate 3840×2160 HEVC review for a bound Cycles shot up to 15 seconds. Version 2 shot and chunk contracts add rational rates. The current portrait and UHD workers still run at 24 fps.
- Assessment checks frame integrity, the neutral face against the source ratios, output digests, media properties and audio peak. SQLite stores content-addressed work items, frame checkpoints and quality observations. A measured ratio match does not establish recognizable likeness. Missing measurements and artistic judgments stay open. Local candidate generation cannot grant distribution rights or certify artistic quality.

## Tests

From studio-desktop, run python3 on test/lpi-reference.py and test/lpi-runtime.py with jsonschema installed. The UI test needs Playwright and Chromium. The UHD encoder test uses synthetic frames with FFmpeg. Use the managed film environment for test/lpi-production.py with a new writable directory argument. Supply its completed job folder to test/lpi-recovery.py and test/portrait-realism.py, and its take.ltkstudio to test/lpi-adapters.py. A CPU render may take a long time.


Run test/lpi-cache.py for corruption and version-change coverage, test/lpi-dispatch.py for all independent film bindings and test/lpi-ledger.py with a completed fitted job directory for the quality records. The optional --uhd switch on the dispatch test also renders a one-second bound stage through the hosted Cycles worker. Use a temporary directory on a volume with enough space for the retained frames.

## Execution boundaries

Choose a saved revision, open **Production intelligence** and select one of the 34 recipes. Review the listed inputs. **Run recipe for review** prepares a Kaiso command for a local preview. **Render local master candidate** requests the registered delivery profile. Execute the expression, then refresh the job or reopen it from execution history.

```swift
Nevaeh.lpi.runRecipe(recipe: "lpi.recipe.vector_illustration")
Nevaeh.lpi.renderMaster(recipe: "lpi.recipe.dialogue")
```

Both commands use the saved LOM revision. The Artistry portrait and UHD recipes retain their dedicated workers and full-size review costs. Other recipes compile their capability lists into shared picture, performance, effects, editing and delivery passes. They emit review.json with ordered stage records, dependency hashes, measured media details and outstanding work. An encoder can create a local candidate while human review remains pending. The generic runner does not implement arbitrary rewiring of stages, automatic human sign-off, provider installation or distribution. Inspect pending and finalApproved before using an export.

| Work | Source and behavior |
| --- | --- |
| Drawings, cutouts, multiplane | Supply an editable Workshop character. Skia uses the layer hierarchy, pivots, masks, drawing replacements and depth. Motion is a performance study. |
| 3D and visual effects | Bind a compatible Cycles stage with the subject, set, lights and camera. Cloth needs pinned garment vertices. Character performance needs timed lines and expression tracks. The effects passes include tracked screen-space fragments and an advected density field with a verified OpenVDB snapshot. |
| Portrait | Keep the original character and registered face. The neutral mouth correction uses signed corner height divided by eye separation, accepts only improvements and preserves the timed morph deltas. Depth, age and recognizability still need review. |
| Editing, restoration and publishing | Include an embedded image named plate for plate-based jobs and active mono WAV takes for dialogue. 24 fps shot boundaries feed the OTIO edit. This does not ingest arbitrary movie files. Publication recipes stop locally. |
| Sound | Provide a voice brief for dialogue, scoreNotes for scoring and a tempo for procedural footsteps. Spatial review uses a stereo pan. |
| Interactive | Include at least two shots. The local web bundle provides selectable chapter starts. |

The generic workers use the film Python environment with NumPy, OpenCV, Skia for drawings, OpenColorIO for transforms, OpenTimelineIO for cuts and the relevant native engines. FFmpeg and ffprobe check deliverables. A 16-bit TIFF or half-float EXR derived from a display plate retains the precision limits of the original 8-bit source. Local previews use reduced resolutions. These tests do not certify color, mastering or Big Sur compatibility.

Run test/lpi-recipes.py for a live Kaiso vector job. Pass an editable fitted portrait followed by optional short recipe names to run additional workers. Set LPI_MASTER=1 to test candidate profiles. Run test/lpi-encoders.py to exercise codec and package formats. Set LPI_UI_RECIPE=1 for test/lpi-compare-ui.py to check selection through the on-screen result. Use test/lpi-production.py and test/lpi-dispatch.py --uhd for the two dedicated workers.

## Source-based likeness review

Choose **Compare 2.5D and 3D** on an Artistry portrait brief. This runs the same saved operation as Nevaeh.lpi.identityReview(). The correspondence and landmark fitting stages also route to this job with the active brief as their target. Review and full portrait jobs share the same fit. Both require the original vector surfaces and the compatible Studio adult rig. Reimport edited source artwork before fitting again.

The study renders at 864 × 1536. Refresh the job to compare the source and render. Width errors describe the rest mesh relative to the source eye spacing. They cannot establish recognition, facial depth, age or performance quality. Review the result before committing to a full render. The study does not publish a new revision.

Run test/lpi-identity.py with the study's portrait.ltkstudio. Set LPI_UI_RENDER=1 for test/lpi-compare-ui.py to exercise the live worker and set LPI_TEST_SCRATCH to a writable volume with at least 6 GiB free. Extra verification uses the local C++ compiler, SDK headers and libraries, Rhubarb CLI and an Alembic-enabled bpy interpreter (optionally selected via LIGHTEK_ALEMBIC_PYTHON). Missing dependencies remain visible in probe results.
