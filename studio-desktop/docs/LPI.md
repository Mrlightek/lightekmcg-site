# Production intelligence in Studio

Open a saved LOM project, choose **Production intelligence**, then **New · Granny · Artistry portrait**. Open the new brief, choose **Production intelligence** again and run **Verify film providers**. Each exercise runs against this machine. Return to the portrait recipe and select **Direct Artistry portrait** to open the Kaiso expression. Execute it once, retain the job ID and check the result on the original saved revision.

```swift
Nevaeh.lpi.verify()
Nevaeh.lpi.plan(recipe: "auto")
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
- Assessment checks frame integrity, the neutral face against the source ratios, output digests, media properties and audio peak. SQLite stores content-addressed work items, frame checkpoints and quality observations. A measured ratio match does not establish recognizable likeness. Missing measurements and artistic judgments stay open. No publication grant, automatic artistic approval or full DAG executor is provided.

## Tests

From studio-desktop, run python3 on test/lpi-reference.py and test/lpi-runtime.py with jsonschema installed. The UI test needs Playwright and Chromium. The UHD encoder test uses synthetic frames with FFmpeg. Use the managed film environment for test/lpi-production.py with a new writable directory argument. Supply its completed job folder to test/lpi-recovery.py and test/portrait-realism.py, and its take.ltkstudio to test/lpi-adapters.py. A CPU render may take a long time.


Run test/lpi-cache.py for corruption and version-change coverage, test/lpi-dispatch.py for all independent film bindings and test/lpi-ledger.py with a completed fitted job directory for the quality records. The optional --uhd switch on the dispatch test also renders a one-second bound stage through the hosted Cycles worker. Use a temporary directory on a volume with enough space for the retained frames.

## Remaining integration work

Automatic planning covers the full registry. Recipe-specific execution covers the Artistry portrait and the bound UHD review. Other stages may require authored input, independent operation dispatch or new providers. Named reviewers, quality calibration, publication grants and automated artistic correction are still outside these review paths. No stage can authorize external distribution.
