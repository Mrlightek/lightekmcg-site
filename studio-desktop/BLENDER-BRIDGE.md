# Local headless Blender add-on bridge

Open **Chunk Render settings** in the standalone Studio app to see the local add-on bridge readiness. The same detector runs through the packaged Python CLI. It reports a portable worker name and versions, without returning the add-on or binary directory.

| State | Meaning |
| --- | --- |
| `ready` | The binary responds to `--version`, and the add-on package metadata matches a supported pair. |
| `blender_missing` | Studio could not find the configured or discovered executable. |
| `addon_missing` | A suitable Blender executable was found, but no installed Studio add-on package was found. |
| `incompatible_version` | Blender is older than 3.6, the package metadata is invalid, or the binary and add-on compatibility declarations do not match. |

The bridge supports the Studio add-on series 3.4.4 through 3.x. Blender 3.6 is the legacy add-on target. Other Blender families require the add-on metadata to declare that family and the executable to meet its minimum version. Registration and operation support are checked when the job runs. This is a bridge compatibility check. The existing standalone renderer and plain-Blender import and chunk paths continue to use their own discovery and controls. Studio exposes `local-mac`, `local-win`, or `local-linux` as its native fallback when the bridge is unavailable. A fallback result leaves the source and output directory untouched, so the caller can choose an available Studio workflow.

By default Studio searches PATH, the trusted Studio resource directory, Mac Applications, standard Windows installations, and the current platform’s Blender add-on profile. Explicit overrides are `--blender` and `--addon` or the local `LIGHTEK_BLENDER` and `LIGHTEK_BLENDER_ADDON` environment settings. The add-on path can be the extracted `lightek_blender_tools` folder or its parent. An explicit relative path is resolved from the project root for CLI jobs. The app readiness check resolves its relative add-on override from Studio resources. Automatic discovery ignores executable packages placed inside a project.

## Set up Blender from the Mac app

Open **Lightek Studio → Blender & Add-on Setup…** or **Chunk render settings → Blender & Add-on Setup**. The setup window opens on request and downloads only after you choose **Download and Install**.

| Choice | What happens |
| --- | --- |
| **Auto-Detect Existing Blender** | Scans standard installations and verifies the executable and add-on pairing. Use the native pickers to choose a specific `Blender.app` or Lightek Studio add-on folder, then **Verify and Link**. Studio saves the link after a one-frame headless CPU render verifies the bridge. |
| **Guided Install** | Downloads the pinned Blender 3.6.23 disk image for Intel or Apple silicon, verifies its SHA-256 against the official Blender release checksums, and verifies the bundled Lightek Studio 3.4.4 add-on ZIP. Studio copies Blender into its private Tools directory, installs and enables the add-on for Studio's managed worker, and runs the same headless PNG test before activating the install. |
| **Standalone Mode** | Persists the `local-mac` selection. Native Stage, PNG-first rendering and editorial delivery remain available. Choose a Blender configuration again to run jobs that explicitly target the headless Blender backend. |

Progress shows checking, downloading, SHA-256 verification, installation, bridge verification, and readiness. Closing the setup dialog lets the task continue. **Cancel Setup** stops the task and removes incomplete files after the current disk-image operation can be safely cleaned up. A failed or canceled setup preserves the prior selection. Guided installation needs about 2 GB of free space. Studio uses the current user's Application Support directory and a relative installation identifier. Existing app links are stored locally as absolute file paths. Project bundles carry neither those paths nor installer data.

Blender settings and the add-on from Guided Install are scoped to Studio's worker. The managed worker uses Cycles CPU so it can run on the Intel Iris baseline without depending on GPU compute. Setup does not request administrator privileges or write to the system Blender installation. The installer exposes fixed diagnostic codes, and raw child output stays out of its logs.

Run the portable setup tests with `python3 studio-desktop/test/blender-setup.py`. Set `LTK_BLENDER_SETUP_TEST_BINARY` to a verified Blender 3.6 executable to test the real bundled add-on and a PNG dry run. On macOS, `LTK_BLENDER_SETUP_LIVE_MAC=1` enables the end-to-end disk image installation test in a temporary Tools folder. The Intel macOS CI runner exercises the installation separately from Big Sur hardware acceptance.

## Submit a job

From the repository root, use Python 3.9+ and a local trusted Blender and add-on installation:

```text
python studio-desktop/blender_bridge.py detect --project-root project
python studio-desktop/blender_bridge.py run --project-root project jobs/render.json
```

Copy the [sample job](schemas/fixtures/blender-bridge-job.json) into the project and update its scene, camera and Bible references. The [job contract](schemas/blender-bridge-job.v1.schema.json) uses a half-open frame range `[start, end)`, canonical `SceneContinuityState`, and a new project-relative output directory. Set the Blender camera name or its `lightek_anchor_id` to the continuity state’s active camera ID. The Bible reference is a portable identifier. A source scene with conflicting Studio metadata is rejected. These operations preserve the source `.blend`.

### Run the add-on entry point directly

Run this from the repository root. Paths after `--lightek-job` are relative to the project root. The launcher also ships inside the add-on package built from this checkout. For an installed launcher, point `--studio-runtime` at Studio's bundled Resources directory or this checkout's `studio-desktop` directory. Omit `--addon` when the launcher sits inside the installed add-on.

```text
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python blender/lightek_workspace_addon/headless.py -- --project-root project --lightek-job jobs/render.json --addon addons/lightek_blender_tools
```

The [headless fixture](schemas/fixtures/blender-bridge-headless-job.json) illustrates the camera position and aim lock. Match the scene camera's world transform to those anchors, or use the corresponding anchors from your project. Locks use Blender scene units converted to millimeters and are evaluated at the first requested frame. Position tolerance is 1 mm and aim tolerance is 0.5°. Ordinary camera animation can continue through the rest of the chunk.

| Action | Options and outputs |
| --- | --- |
| `render_chunk` | Writes verified `frame-000001.png` style files at absolute frame indices. Draft uses 50% resolution and four Cycles CPU samples. Final uses 100% resolution and 32 samples. |
| `apply_camera_preset` | Writes `camera-preset.blend`. Preset modifies focal length and aperture. Optional `camera_anchor_id` and `camera_target_anchor_id` verify camera position and aim. The options also work on other actions. |
| `mesh_retarget_pass` | Requires `source_armature`, `target_armature`, and a one-to-one `bone_map` of source and target bone names. Bakes evaluated rotation into the target's rest axes, preserving target scale and translation. Destination bones must be unconstrained. Emits `retarget.blend` and the numbered PNGs. |
| `bake_lookdev_pass` | Default `diffuse` bakes a tagged UV-mapped character mesh with node materials to `lookdev.png`. The `material`, `groom`, and `sss` options require a named `lookdev_subject` and render isolated camera-space PNG sequences with scene lighting. Supply an authored groom or Principled SSS material for the corresponding pass. |
| `extract_photo_layers` | Requires `photo_path` to an 8-bit PNG with existing alpha and up to four megapixels. Writes `photo-layer.png` and `photo-mask.png`, with alpha bounds reported in top-left pixel coordinates. |
| `assemble_sign_recipe` | Requires `sign_anchor_id`, `sign_recipe` (`wall_plate` or `wayfinding`), and `sign_label` (letters, digits and underscores, with underscores rendered as spaces). Builds a dimensioned plate and editable text oriented to the continuity anchor. Writes `sign-assembly.blend` and numbered PNGs. |
| `render_addon_preview` | The legacy add-on preview operator writes `preview.mp4` within its short duration limits. |

The [result contract](schemas/blender-bridge-result.v1.schema.json) binds the receipt to the canonical manifest and continuity SHA-256 hashes. `frames_rendered` counts numbered PNGs. The verifier checks the inventory and PNG integrity before publishing the output directory. SME measurements include camera error, evaluated subject bounds where available, retargeted bone count, alpha bounds, and render timing. Render and wall time vary by run. CPU PNG rendering fixes the seed and thread count and strips volatile metadata. Blender build, external assets, and authored simulations can affect image reproducibility across workers.

The direct launcher exits 0 on success or 1 on failure. A valid job gets `bridge_result.json`, including a fixed diagnostic code on failure. Invalid input without a safe output directory and a preexisting destination leave the project untouched. The desktop wrapper retains `result.json` as a receipt alias on success and exits 2 when a dependency is missing so the caller can use local standalone mode. It returns fixed diagnostics for failures and leaves failed output unpublished. Both modes stage artifacts before publishing, disable embedded scene scripts, and suppress raw Blender output. Keep credentials in Keychain or LightekVault::Service and configure executables and add-ons from trusted local installations.

```text
python studio-desktop/test/blender-bridge.py
```

Set `LTK_LIVE_BRIDGE=1` to run the Blender smoke tests with the local executable. They exercise the packaged entry-point layout with a synthetic add-on, both PNG presets, camera locks, retargeting, material/groom/SSS passes, alpha extraction, sign assembly, and failure cleanup. Use the same command on Intel Big Sur with a compatible Blender release for native acceptance.

## Intel Big Sur acceptance · Signed / Nerd Gang

Run this from a checkout of `studio/standalone-desktop` with Python 3.9+, Pillow, Node, FFmpeg, and ffprobe. In the Mac app, start from **File → Open Signed Example**. The acceptance script produces its own small waiting-room geometry from the Signed CAD fixture and keeps it separate from the editable `Signed` project.

### Saved project and viewport evidence

Collect **standalone first**, then **bridge**, so the verified Blender selection is active when you start the command. Use a clean sample copy for each session:

1. Select **Standalone Mode** in **Blender & Add-on Setup**. Name the show project `Signed Bridge QA standalone` and change the **Waiting room** master shot focal length to **24 mm**. Generate or import and select a take on one dialogue line. Keep Nevaeh and Havic, and keep all three camera cuts. Save to `standalone/edited.ltkstudio`.
2. Reopen that file in the app. Play through the camera cuts and confirm the take is audible and the 24 mm change survived. Save the reopened project to `standalone/reopened.ltkstudio`. Export the complete timeline to `standalone/timeline.mp4`. Save a plain text file called `standalone/playback-confirmed.txt` containing `standalone` only after reviewing playback.
3. Enable the 3D Stage and **Metal preview** for the viewport capture. Play continuously for at least 3 seconds, then choose **Save Metal Performance Readings…** and save to `standalone/metal.json`. Use a fresh app session for each mode so the sample buffer contains that mode’s readings.
4. Select or install a verified Blender and Studio add-on pair. Repeat the project steps with the title `Signed Bridge QA bridge`, the evidence files in `bridge/`, and the playback marker `bridge`. In this mode, run a **Headless Blender** Storyboard chunk and verify it appears on Picture before publishing a separate bridge-backed editorial export if the chunk is detached from the original timeline. Record the Metal samples while the CPU Blender worker is active to measure contention. The acceptance harness verifies the manifest-based PNG-to-mux path separately from these editor actions.

The two mode folders share one parent directory. Preserve the edited and reopened project copies exactly. The harness verifies the saved title, cast, focal edit, active take, reopened project equivalence, and H.264/AAC export timing in each mode. The playback marker is a human observation. Metal validation uses continuous frame samples from both captures, recomputes p95 and max, and checks that captures identify Intel Iris on an x86_64 Big Sur host. A frame of 100 ms or more is a stall. A p95 above 50 ms without a stall opens an optimization finding. Missing or insufficient device evidence leaves hardware acceptance open.

```sh
python3 studio-desktop/verify_bridge.py \
  --output ./bridge-acceptance-final \
  --evidence ./signed-device-evidence \
  --quality final \
  --workflow-store "$HOME/Library/Application Support/Lightek Studio/Intelligence/workflow.sqlite3" \
  --learner engine_li_001
```

Choose a new output directory each run. If using an external install, add `--blender /path/to/Blender` and `--addon /path/to/lightek_blender_tools`. Without `--evidence` the script performs the automated checks only. Exit 0 means every rubric check passed, 2 means the report was written with incomplete or failed checks, and 1 means the harness could not evaluate its inputs. Open the evidence report at `acceptance.json`. The three render receipts remain in their preset folders alongside the separate camera reference and saved request manifests. The approved Standard 35 PNGs pass through Studio’s evaluated JS frame states, animated raster blur and overlays, and the same PNG assembly/mux function used by the NLE. The harness checks both codec streams, frame count, synchronized duration, and non-silent test audio.

### Intelligence review and University grading

With `--workflow-store`, the run automatically records bridge capability, camera drift, bad PNG handoff, failed round trip, and frame-stall findings on `should/*`. Outside the stall threshold, p95 overruns create `could/*` benchmark candidates. Reported metrics use the validated job receipts and normalized frame observations. The Native Intelligence Preferences panel shows these alongside workflow proposals. A finding retains its exact `main` snapshot and cannot merge by itself. Run a separate controlled optimizer benchmark before merging any configuration change. To reset an evidence branch while leaving trusted configuration untouched, use `verify_bridge.py --workflow-store <db> --reset-branch <branch> --snapshot <original-main>`.

In **Plan → Lightek University**, expand **LAB-BRG-302-01 · Headless Blender Bridge**, choose the creator or **Lightek Intelligence** candidate, and load `acceptance.json`. This grades the same pinned checks and saves a hash-chained calibration event on the corresponding learner ledger. You can export the schema-valid lab record. Calibration leaves credentials pending and makes no changes to University `main` or the engine’s routing rules. The engine display name is `engine_li_001`; its ledger learner reference uses the existing opaque engine format.

Run the portable tests with `python3 studio-desktop/test/bridge-acceptance.py`. Set `LTK_BLENDER_QA_BINARY` to an installed Blender 3.6 executable to exercise real camera preset rendering and verified muxing with the bundled add-on. That run is portable and does not substitute for Intel Iris viewport and Mac UI acceptance.
