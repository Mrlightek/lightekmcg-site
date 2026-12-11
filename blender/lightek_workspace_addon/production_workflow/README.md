# Lightek Studio Production Command Center

Studio add-on 3.4.35 · Nevaeh Bridge 1.2.13 · Lightek Standard 1.0

## Start or onboard a project

Install the Studio ZIP through **Edit → Preferences → Add-ons → Install** and enable Lightek Studio. Replace the older enabled copy to avoid duplicate operators. Install the matching Bridge ZIP if you use Nevaeh. Open or save the project, show the 3D View sidebar with **N**, and choose **Production**. Use **Set Up Production Workflow** for an existing project. The project folder is the workflow root. Use a separate folder for each production or episode.

The Command Center lists nine stages with actual completion, review status and prerequisites. **Focus** keeps the selected task in that tab between sessions. You can switch to Studio or Blender's workspaces for creative work. Use **Add a Scoped Production Task** to record an independent asset, character, scene or shot. Copy displayed task IDs into the prerequisites field to define the affected branches. Character and environment work can run independently after pre-production. The aggregate stage still requires its own production-level review.

## Submit evidence and review

Each stage has an **Evidence Template**. Fill the JSON in the project folder with the requested values and attach the actual files. Every evidence path is relative to the project folder. Use `supporting_files` to attach additional files by name, such as a source bibliography, lighting test, per-character rig or synchronized audio. Reviewers should inspect the named checkpoint and supporting files in the associated Studio tools. The early stages validate completeness and file integrity and require human review of artistic, cultural and historical choices.

Use **Validate Evidence** to record verifiable deliverables. Use **Director Decision** to record your name, notes and an approval or request a revision. Unfinished, proxy or placeholder classifications are blocked. Projects explicitly configured without featured characters or environments can submit `not_applicable` with a specific reason. The settings do not waive mandatory technical QA.

In **Dailies and four-gate QA**, pick a Shot Manifest kept inside the project folder. **Run Production Dailies** calls the existing production worker. **Validate Latest Rendered Dailies** checks that all four objective gates passed and that the reports, contact sheet, motion preview and Blend checkpoint match the worker receipt. Review the media and warnings. Director approval requires an evidence file with the approved deliverables. For the single-shot worker the label is `shot`.

```json
{
  "stage": "director_approval",
  "subject": "production",
  "deliveries": {
    "shot": {"width": 768, "height": 432, "fps": 24, "frames": 60, "audio": true}
  }
}
```

After a governed render, **Final production and mastering** requires an evidence file that maps the approved labels from `deliveries` to the actual outputs under `masters`, plus a `captions` path for the matching SRT. Studio validates the outputs against the recorded render receipt, decodes each stream, and checks picture dimensions, rate, frame count, runtime, audio presence/peak/timing, and caption cue bounds. An earlier review encode cannot be submitted in place of a current governed render.

Distribution also requires separate explicit human approval and an evidence file with rights, music clearance, asset and voice permissions, credits, captions, thumbnail, description and destinations. Use `local_export` as a destination to enable **Export Approved Local Master**. Remote publishing destinations require a future authenticated publisher integration.

## Existing projects and WHAT IF?

Opening an older Blend keeps it editable. Create a workflow alongside the existing project and submit existing assets as evidence. Run current dailies to obtain checkpoint-bound receipts. Existing contact sheets and recast reviews remain useful for comparison. They have no imported approval. Transfer the project directory, including the state JSON and relative media, together between machines.

The new documentary generator creates draft performers through Character Creator and marks their provenance. Specialized sets that need period-specific or technical costumes still need authored assets. The existing WHAT IF? recast is a separate, already editable production. The release includes rendered samples from that recast and an editable generator proof. The full episode still requires editorial QA at episode scale and human decisions.

## Developer and worker contract

Do not use a separate render engine. `production_workflow.py` coordinates stages. `workflow_requirements.py` validates evidence. `workflow_panel.py` owns Blender UI and explicit local director actions. `workflow_render.py` supplies resumable Blender PNG sequences and local FFmpeg encoding. The existing `lightek_linter.py` remains Gate 1 and the existing dailies runner still owns Gates 2–4 and its bounded retry mechanism.

Call `Workflow(root).claim(task, worker, seconds=...)`, then submit the evidence with the returned lease. Failed or expired leases can be reclaimed. Checkpoint paths must stay inside the project. Keep approvals and render inputs distinct from working copies so an edit can be intentionally submitted. Inspect `refresh()` before acting. Use `add_task` dependencies to scope invalidation. The receipt carries the project revision, task scope and worker identity. Shared filesystems must support POSIX advisory locks and atomic local-style replacement. There is no remote compute scheduler in this release.

Nevaeh can request `workflow_status` and `workflow_run_dailies` through the updated local bridge. The workflow receipt contains real states, dependencies and the recommended next task. The approval operators are excluded from the Bridge catalog and require an interactive dialog. Approval records the supplied director name and local OS account. Local state integrity depends on control of the project folder. A server-authenticated director identity is outside this release.

Use Blender background mode for preview and approved MP4 rendering. Existing native Blender renders and the explicitly experimental EXR/short-film controls remain available without governed master status. FFmpeg and FFprobe must be available locally. The director-approved checkpoint, source Shot Manifest and captured input digests are rechecked before headless final rendering. Masters and cached image sequences are scoped to the approved checkpoint and existing masters are protected from replacement.

## Reproduce the workstation test

On Intel macOS Big Sur, use Blender 3.6.0 and local FFmpeg/FFprobe. Open one Blender instance and run a single CPU worker at a time. Launch the command from the acceptance folder and substitute the path to the installed add-on.

```bash
/usr/bin/time -l /Applications/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --disable-autoexec --threads 2 \
  --python /path/to/lightek_blender_tools/headless.py -- \
  --shot courtyard-revised.json --dailies --output workstation-dailies
```

The output folder must be new for each dailies run. Inspect the contact sheet, motion preview, gate reports and system peak RSS from `time`. To check render recovery in a test project, interrupt the authorized headless final command after several frames and rerun against the same output folder. Confirm prior valid frame timestamps remain stable and the finished MP4 plays. Do not interrupt or modify an approved production master.

## Release boundaries

The validation run used Blender 3.6.23 on Linux x86-64. The add-on declares 3.6.0 compatibility. Native Intel Big Sur, interactive panel screenshots, the standalone editor, authenticated publishing, and distributed worker orchestration remain unverified or unimplemented. The director and publishing decisions in the render regression exist only inside its isolated test fixture. The WHAT IF? episode carries no release approval from those tests.

See [Reference stippling and pointillism](REFERENCE-POINTS.md) for the shared points and optional UV bake.
