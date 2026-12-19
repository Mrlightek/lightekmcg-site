# A0 · Template-first production review

The original Gatekeeper launch artwork remains in the opening. Choose **Film & Television** directly from the eight visual entrances. No project name is required to browse or play. The gallery uses local rendered frames from each pack as thumbnails. **Preview** plays the pack's native scene, picture timing and score on Studio's real stage. **Use** asks for a project name and, for a series, a preselected episode number. **Start from scratch** explicitly takes the empty route.

| Story pack | Authored structure | Cut |
| --- | --- | --- |
| Harbour Light | Opening, handover, decision, closing. Two characters in the editable harbour office. Episode two has rewritten scene beats and an explicit recap status. | 30 s |
| The Last Mile | Opening, set-up, inciting choice, closing. A two-character feature opening on a road, with its own coverage and score. | 38 s |
| Look Up | Opening, one self-contained visual beat across three shots, closing. A single performer and a different score and landscape. | 20 s |

The packs are local authored 2.5D drafts. Each combines Lightek's existing bundled character artwork with original story beats, production-specific staging, editable sets, camera moves, lighting, intertitles and an original synthesized score. No pre-rendered video is embedded, and no Blender, remote service or Ollama is used for preview or creation. The dialogue lines seen in some shots are silent intertitles. Simple environments, repeated cast artwork and limited portrait performance remain visible in the footage.

Pack composition lives behind the typed `production-pack` operation in the existing Nevaeh creative operation boundary. Studio validates the output, checks scene and sequence links, and commits the combined project to the usual undo history. The gallery uses a candidate built from the same recipe as the project. The cut contains normal editable Studio entities and can be opened without fetching a template. Opening and closing titles are tied to their shot timing and can be saved as independent reusable title projects. **Starter runtime and titles** in **Production cut** exposes the target without truncating the picture. The same section saves a reusable opening or closing title. The source production retains its continuous score.

Episode two creates a separate project with different beats and does not overwrite episode one. It explicitly waits for authorized, reviewed recap source material. The pack has no released-source connector. The **Music & Audio** entrance has a 16-second editable score with a native WAV export. **Worlds & Environments** has an editable measured workshop set and two real camera views. The other five entrances display an unavailable state with a path back and a scratch option.

## Founder review on Mac

From the existing repository checkout, build the review branch in a separate worktree.

```bash
git fetch origin studio/product-reset
git worktree add --detach ../lightek-studio-a0 FETCH_HEAD
bash ../lightek-studio-a0/studio-desktop/macos/Build-Lightek-Studio.command
```

1. Confirm all eight entrances are visible or reachable by scrolling. Choose Film & Television and preview all three packs before naming anything. Pause or scrub to see the real cut before choosing one.
2. Use **Harbour Light** with the default episode number. Confirm the 30-second cut, opening and closing, editable shots and music. Select **Mara stays**, change framing and preview it. Apply, undo, save and reopen the file.
3. Create a second episode from a new launch. Use the same show title and episode 2. Check that Studio suggests a distinct episode-numbered project filename, then save and reopen episode one. Check that its original edits remain independent.
4. Repeat creation with **The Last Mile** and try **Start from scratch** separately. Check that the blank project has no authored picture, cast or score.
5. From the launcher, open Music & Audio and Worlds & Environments and play their distinct editable packs. Record mandatory decisions, corrections, time to the first useful preview and whether the real film is useful as a starting point.

## Engineering checks

Run `node studio-desktop/test/production-starter.mjs`. To repeat the recorded run, start the local Studio worker and run `node studio-desktop/test/production-starter.cjs` with Playwright, Chromium and FFmpeg. `LTK_STUDIO_URL` sets the worker URL, `LTK_TEST_OUTPUT` saves evidence, `LTK_RECORD_WORKFLOW=1` enables the unedited recording and `LTK_STARTER_RENDER=1` exports and probes all three cuts.

The workflow recording and timings are from Linux Chromium with the local worker. Automated clicks and time do not measure founder effort or acceptance. The Intel Big Sur build and real user review are separate. No later tools or release are authorized by this evidence.
