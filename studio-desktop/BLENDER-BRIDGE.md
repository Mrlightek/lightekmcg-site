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
