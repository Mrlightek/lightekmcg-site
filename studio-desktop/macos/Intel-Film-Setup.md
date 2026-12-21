# Intel Film setup

From studio-desktop, run `bash macos/Build-Lightek-Studio.command`. Start with Apple Command Line Tools, Python 3.9+ and a working network. The first build downloads roughly a gigabyte plus package metadata and builds C++ code with two jobs. Allow several GB for extracted packages and build trees. Studio installs under ~/.lightek-studio/film-managed without sudo. Terminal Python stays in place.

The managed Python 3.12 environment includes Node, FFmpeg, NumPy, SciPy, Pillow and native film dependencies. The lock files target conda-forge osx-64 and noarch, with a separate Cycles SDK. Python wheels and source archives are pinned by SHA-256. The build tests hosted Cycles using /Applications/Blender.app or a private verified Blender 3.6.23 copy. Standalone Cycles uses the repository's patched source build. The host is used only by the hosted engine.

## Build modes

- `--require-all` requires every film test, the media checks and Metal verification before replacing the app. A partial candidate cannot replace the managed runtime in strict mode. This is now the Intel default. The flag remains available for existing scripts.
- `--repair-film` creates a fresh candidate. A previously verified engine regression prevents activation. Older runtime folders are retained. Quit Studio before repair.
- `--skip-film` skips provisioning and film tests. The packaged backend and editor page are still checked.
- Use `--build-only` on an Intel test machine for the strict checks without opening a window.

On a new candidate, Studio tests OpenTimelineIO 0.17 with a timeline containing a clip, duration and media reference. If the child crashes or produces incorrect output, the installer tries the pinned 0.16 Intel wheel and checks the same file round trip. Both paths require the full verification suite before activation.

## Automatic recovery

Quit Studio before building. Leave previous runtime directories under `~/.lightek-studio/film-managed` intact. The installer verifies the active compatible runtime or resumes a compatible failed candidate. A failed functional test schedules the registered component for repair. Repairs are attempted once per component per build, followed by the complete functional suite. If a prerequisite repair fixes a dependent test, that dependent repair is skipped.

- Package repairs select pinned entries from the wheel and conda locks. The shared NumPy import is checked before individual repairs.
- OpenSubdiv and Ozz share one cached CMake build. Standalone Cycles retains its source archive, SDK, CMake cache and previously compiled objects. Missing fmt headers are copied from the matching local runtime.
- When repairing an active runtime, Studio first takes a local snapshot, using a copy-on-write clone when supported. Allow enough space for a full copy on other filesystems. On a failed repair it restores the runtime directory. A later build can recover an interrupted snapshot. External SDK and build caches are retained.
- The last installer checks, attempted repairs and package versions are saved in `~/.lightek-studio/film-managed/last-attempt.json`. Only a fully verified candidate that passes the media checks can replace the active runtime. Incompatible or missing runtime records can require a fresh installation.

## Studio and Nevaeh

Use **Test film engines** in Native cinema for live checks. In the workshop, **Ask Nevaeh about repairs** reads the last installer result. The same analysis is available as `Nevaeh.filmHealth()` in Kaiso. It combines `lti.filmRecovery` with `lsi.filmHost`. These local analysis calls cannot run installers or change system software.

## Adding an engine

Register its component, provider or module, and operation in `film/engine_registry.json`. Components can share repair adapters and declare prerequisites with `requires`. Pin package builds in the appropriate locks and implement a functional probe in `film/verify_runtime.py`. New native build methods require a trusted adapter. Register compatible prior build fingerprints only after verifying the migration. Keep the workshop's creative tool descriptions in sync.

## Diagnostics

In Native cinema, Runtime status combines current discovery with the last build checks. Test film engines runs the exercises again. The build report is in ~/.lightek-studio/film-managed/current/verification.json. Failed candidates print their own report paths. Startup errors go to ~/Library/Logs/Lightek-Studio-startup.log. An offline repeat build reuses the matching installed runtime. An alternate timeline wheel or a fresh build may require downloads.

Run `python3 test/film-setup.py` for offline installer regression tests. Run the strict build on the target machine for actual compatibility. An SDK target, wheel tag or import cannot establish runtime compatibility.
