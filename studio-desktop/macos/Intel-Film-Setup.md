# Intel Film setup

From studio-desktop, run `bash macos/Build-Lightek-Studio.command`. Start with Apple Command Line Tools, Python 3.9+ and a working network. The first film setup downloads roughly a gigabyte plus package metadata and builds C++ code with two jobs. Allow several GB for extracted packages and build trees. Studio installs under ~/.lightek-studio/film-managed without sudo. Terminal Python stays in place.

The managed Python 3.12 environment includes Node, FFmpeg, NumPy, SciPy, Pillow and native film dependencies. The lock files target conda-forge osx-64 and noarch, with a separate Cycles SDK. Python wheels and source archives are pinned by SHA-256. Nevaeh tests hosted Cycles using /Applications/Blender.app or a private verified Blender 3.6.23 copy. Standalone Cycles uses the repository's patched source build. The host is used only by the hosted engine.

## Build modes

The default Intel build checks the packaged editor and launches Studio. Nevaeh starts with the app and runs film setup in the background. You can edit and save while setup runs. A failed check opens Film Engine Maintenance and keeps the editor available. Native cinema rendering waits for successful verification.

- `--require-all` enforces film, media and Metal checks before replacing the app. Use this for release validation.
- `--repair-film` requests a fresh candidate before launch. For incremental recovery, use the normal launch.
- `--skip-film` skips setup during the build and the launch it initiates. The next ordinary launch checks again.
- `--build-only` attempts film setup without opening Studio. Add `--require-all` to fail the build on incomplete film setup.

On a new candidate, Studio tests OpenTimelineIO 0.17 with a timeline containing a clip, duration and media reference. If the child crashes or produces incorrect output, the installer tries the pinned 0.16 Intel wheel and checks the same file round trip. Both paths require the full verification suite before activation.

## Automatic recovery

Quit Studio before building. Leave previous runtime directories under `~/.lightek-studio/film-managed` intact. The installer verifies the active compatible runtime or resumes a compatible failed candidate. A failed functional test schedules the registered component for repair. Repairs are attempted once per component per setup run, followed by the complete functional suite. If a prerequisite repair fixes a dependent test, that dependent repair is skipped.

- Package repairs select pinned entries from the wheel and conda locks. The shared NumPy import is checked before individual repairs.
- OpenSubdiv and Ozz share one cached CMake build. Standalone Cycles retains its source archive, SDK, CMake cache and previously compiled objects. Missing fmt headers are copied from the matching local runtime.
- When repairing an active runtime, Studio first takes a local snapshot, using a copy-on-write clone when supported. Allow enough space for a full copy on other filesystems. On a failed repair it restores the runtime directory. A later build can recover an interrupted snapshot. External SDK and build caches are retained.
- The last installer checks, attempted repairs and package versions are saved in `~/.lightek-studio/film-managed/last-attempt.json`. Only a fully verified candidate that passes the media checks can replace the active runtime. Incompatible or missing runtime records can require a fresh installation.

## Studio and Nevaeh

Use **Nevaeh → App State and Capabilities** to inspect editor and film readiness separately. If the editor fails, use the Nevaeh menu to inspect logs and retry the editor.

Open **Nevaeh → Film Engine Maintenance** in the Mac menu bar. Leave **All engines** selected for automatic recovery. The panel runs from the installed app bundle and can open even if the editor web view has failed. The native menu is available after installing a Studio version containing this feature. No source checkout or rebuild is needed for subsequent maintenance of this engine profile.

- **Diagnose** runs real functional checks and identifies affected components. Select a single engine to narrow this check.
- **Repair & Verify** checks the active runtime, repairs failures and reruns all engine and media checks. If no runtime is active, choose **All engines** to resume a compatible candidate or provision one. Some repairs require downloads and C++ tools. When several independent engines fail, use **All engines**. A repair cannot be committed with other failures outstanding.
- **Save Checkpoint** saves the complete verified baseline. The first successful installation or verified repair creates a baseline automatically. Saving again replaces it.
- **Roll Back** restores the selected component or the complete runtime from this baseline. Shared packages are restored together. The managed runtime is restored to its pre-operation state if verification fails. This does not roll back projects, the Studio application, system software or external build caches.

Allow space for the baseline and temporary recovery copy. Studio uses copy-on-write when supported. Finish current renders first and keep Studio open until maintenance ends. The installer and maintenance panel use the same lock. Film jobs cannot start during a repair.

In the workshop, **Ask Nevaeh about repairs** reads the latest diagnosis or installer result. The same analysis is available as `Nevaeh.filmHealth()` in Kaiso. It combines `lti.filmRecovery` with `lsi.filmHost`. Only native controls can request changes inside Studio. Project scripts and the web API have no installer authority. The latest diagnosis is stored in `~/.lightek-studio/film-managed/diagnosis.json`.

## Adding an engine

Register its component, provider or module, and operation in `film/engine_registry.json`. Components can share repair adapters and declare prerequisites with `requires`. Pin package builds in the appropriate locks and implement a functional probe in `film/verify_runtime.py`. New native build methods require a trusted adapter. Register compatible prior build fingerprints only after verifying the migration. Keep the workshop's creative tool descriptions in sync.

## Diagnostics

In Native cinema, Runtime status combines current discovery with the last build checks. Test film engines runs the exercises again. The build report is in ~/.lightek-studio/film-managed/current/verification.json. Failed candidates print their own report paths. Startup errors go to ~/Library/Logs/Lightek-Studio-startup.log. An offline repeat build reuses the matching installed runtime. An alternate timeline wheel or a fresh build may require downloads.

Run `python3 test/film-setup.py` and `python3 test/film-maintenance.py` for installer and maintenance regression tests. Run the strict build on the target machine for actual compatibility. An SDK target, wheel tag or import cannot establish runtime compatibility.

Test lifecycle transitions with `swiftc macos/NevaehLifecycle.swift test/nevaeh-lifecycle.swift -o /tmp/ls-lifecycle && /tmp/ls-lifecycle`.
