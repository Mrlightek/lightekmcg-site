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

| Action | Output |
| --- | --- |
| `render_chunk` | Verified numbered PNGs. Draft uses half resolution and four Cycles samples. Final uses full resolution and 32 samples. |
| `apply_camera_preset` | A derived `camera-preset.blend`, using the scene optics or a bounded focal length and aperture preset. |
| `bake_lookdev_pass` | A diffuse color UV bake to `lookdev.png`. Tag the mesh with `lightek_character_bible_ref`. The mesh needs UVs and node materials. |
| `render_addon_preview` | `preview.mp4` through the add-on’s headless preview operator. This short preview follows the add-on’s duration limits. |
| `extract_photo_layers`, `mesh_retarget_pass` | Reserved action identifiers. Version 1 returns `unsupported_action`. |

Blender writes a [result](schemas/blender-bridge-result.v1.schema.json). Studio checks the output inventory, PNG integrity, canonical manifest and continuity hashes, and reported frame count before publishing the new directory. `frames_rendered` counts numbered sequence PNGs. Bake, scene edit, and add-on preview jobs report zero sequence frames. Elapsed milliseconds are telemetry. CPU rendering uses a fixed seed and thread count. The bridge strips Blender timestamps and textual metadata from PNGs while preserving image data and color profiles. Cross-version or cross-machine pixel identity requires separate acceptance, especially for scenes with simulations or external assets.

The CLI prints a single result with exit code 0 for completion, 2 for readiness fallback, or 1 for failure. Invalid requests return a fixed diagnostic. Published output includes `result.json`; failed and fallback jobs leave no partial publish directory. The bridge does not transmit project files. It starts Blender with factory preferences and embedded scene scripts disabled, filters the child environment, and suppresses raw process output. The installed add-on and Blender are trusted executables. Keep authentication and signing material in Keychain or LightekVault::Service, with only portable Blender inputs and Studio references in manifests.

```text
python studio-desktop/test/blender-bridge.py
```

Set `LTK_LIVE_BRIDGE=1` for the optional headless render, camera save, and UV bake with a synthetic registered test package and the local Blender executable. To check an installed add-on, run the CLI with that package and a real scene. Native Intel Big Sur runtime acceptance uses the same commands on the target Mac.
