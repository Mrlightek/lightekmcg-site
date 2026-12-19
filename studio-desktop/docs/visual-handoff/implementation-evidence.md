# Visual handoff implementation and review

The founder rejected the prior canvas recording. The earlier orange-marker clips are regression fixtures. Keep them out of founder-facing footage.

The shell now pairs a Gatekeeper-branded launch and persistent project bar with a project rail, a central visual workspace, and a fixed live stage at desktop widths. Story presents real shot cards across connected scenes, drag and keyboard ordering, direct asset drops, pan, zoom, and the actual picture, dialogue and score cut beneath it. Shot selection drives the stage. The Composition view derives the graph from the same camera, cast, world and overlapping sound the selected shot uses. Shared wardrobe-layer opacity and 2.5D lighting edits use the existing compositor and show affected shot names in a preview. Scene-specific overrides beyond the existing cast/place links, typed prop and wardrobe assignment, and full graph version pinning remain open. Older projects load without any new fields.

| Gate | Verified engineering scope and open work |
| --- | --- |
| A. Canvas | Browser test from blank to two scenes, shared scene edits, stage frames, ordering, save and reopen. Full hands-on workflow review is pending. |
| B. Composition | Live stage and shot preview use the same compositor. A lighting edit affects both shots. Shared wardrobe-layer opacity operates on existing cutout artwork. Authored wardrobe, branch/scene/shot scope for all asset types, general graph dependency editing and a filmed wardrobe comparison remain open. |
| C. Original production | Open. This evidence does not contain two original production-quality characters, articulated interaction, synced spoken performances or a finished 30-second film. The rendered opening and draft cuts exercise assembly and export only. |
| D. Universe DNA | Local revision history, explicit causal prerequisites, alternate continuities, comparison, restoration, conflict checks on rebase and selective import of compatible events. Four editable event orders are saved independently. Narrative order can be saved as a separate footage cut from referenced shots. Full character/world state, separate episode/work/release entities, selected canon merge review and service integrations with LSI/LTI remain open. Production and Release lanes organize events, with no worker or distribution side effects. |
| E. Formats | Independent opening/closing title projects, series slot defaults and optional recap assembly, snapshot sources, runtime budget and a review-based trailer draft. Production exports use the underlying sequence editor. Recap selection from verified release receipts, distinct full non-series scaffolds, shot scoring and general spoiler analysis remain open. Exclude marked shots and require explicit review each time. |
| F. Unified desktop | Business and Cloud use the existing macOS bridge and scope. Opening and closing these panels leaves the local project loaded. Authenticated development backend checks require the real app and an authorized account; no publication was attempted. |
| G. Target and user | Linux Chromium evidence covers the public Studio workspace and real local worker. CI builds target Intel/macOS 11. The founder's compatible Mac and hands-on production review remain required. |

The new fields are optional. Story history appends local revisions; applying or undoing a change uses Studio's existing project history. A saved sequence embeds the exact source snapshots in the existing editable cut format. For trailer drafts, Studio removes unselected shot data, trims the source to the reviewed shot window and rejects overlapping spoken takes or titles that would need a separate excerpt. Treat saved cuts as private production files and review the encoded picture and sound before authorizing release.

## Reproduce the review

On macOS with the existing Studio build prerequisites, from the repository root:

```bash
git fetch origin studio/product-reset
git worktree add --detach ../lightek-studio-handoff FETCH_HEAD
bash ../lightek-studio-handoff/studio-desktop/macos/Build-Lightek-Studio.command
```

To repeat the earlier blank-route test, choose **Start from scratch** on the launcher. Name the project and choose **Add first scene**. For the default template-first workflow, see [A0](a0-evidence.md). Add a second scene. Ask Nevaeh to **Build a park**, review and apply. In **Composition**, preview **Cool** and inspect the affected shots before applying. In **Universe DNA**, create a universe and two causally linked events. Link each event to its shot. Explore an alternate continuity, revise the second event and move it earlier in Narrative. Save and reopen the project. Switch to Canon to check the original event. Save the alternate Narrative order as a separate editable cut.

In **Production cut**, make an opening and closing title project. Open either project to edit its title in Studio's Graphics tools or render it. Back in the story project, use **Assemble production** to add the reusable title projects, inspect the total duration and save the editable episode. Under **Trailer review**, select only fully reviewed shots, inspect the source timecodes and save an independent draft. Use **Open in sequence editor** to edit or play an assembled cut.

Run `node studio-desktop/test/visual-handoff.mjs` for the data regressions. With a running Studio local worker, FFmpeg and Playwright, run `node studio-desktop/test/visual-handoff.cjs`. Set `LTK_STUDIO_URL` to the worker address, `LTK_TEST_OUTPUT` to the evidence directory and `LTK_RECORD_WORKFLOW=1` for the unedited recording. Test durations measure automated execution on the test host and do not measure creative effort.
