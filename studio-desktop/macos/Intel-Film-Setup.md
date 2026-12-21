# Intel Film setup

From studio-desktop, run `bash macos/Build-Lightek-Studio.command`. Start with Apple Command Line Tools, Python 3.9+ and a working network. The first build downloads roughly a gigabyte plus package metadata and builds C++ code with two jobs. Allow several GB for extracted packages and build trees. Studio installs under ~/.lightek-studio/film-managed without sudo. Terminal Python stays in place.

The managed Python 3.12 environment includes Node, FFmpeg, NumPy, SciPy, Pillow and native film dependencies. The lock files target conda-forge osx-64 and noarch, with a separate Cycles SDK. Python wheels and source archives are pinned by SHA-256. The build tests hosted Cycles using /Applications/Blender.app or a private verified Blender 3.6.23 copy. Standalone Cycles uses the repository's patched source build. The host is used only by the hosted engine.

## Build modes

- `--require-all` requires every film test, the media checks and Metal verification before replacing the app. A partial candidate cannot replace the managed runtime in strict mode. This is now the Intel default. The flag remains available for existing scripts.
- `--repair-film` creates a fresh candidate. A previously verified engine regression prevents activation. Older runtime folders are retained. Quit Studio before repair.
- `--skip-film` skips provisioning and film tests. The packaged backend and editor page are still checked.
- Use `--build-only` on an Intel test machine for the strict checks without opening a window.

On a new candidate, Studio tests OpenTimelineIO 0.17 with a timeline containing a clip, duration and media reference. If the child crashes or produces incorrect output, the installer tries the pinned 0.16 Intel wheel and checks the same file round trip. Both paths require the full verification suite before activation.

## Resuming a failed Intel build

Run the normal build again. Leave the failed folder under `~/.lightek-studio/film-managed` intact. If no compatible, verified runtime is active, Studio checks saved reports for the most recent compatible inactive build whose only failures were OpenTimelineIO, standalone Cycles, or both. It keeps the existing Python environment and all passing engines. OpenTimelineIO gets a fresh probe before any wheel change. Cycles reuses the installed SDK, local fmt headers, source archive, build directory and CMake cache. CMake decides which objects need recompilation.

The media tests and all 14 engine checks run again. A failed retry updates the candidate report without activating it. Use `--repair-film` only to force a fresh candidate. Missing or incompatible reports can require a fresh build.

## Diagnostics

In Native cinema, Runtime status combines current discovery with the last build checks. Test film engines runs the exercises again. The build report is in ~/.lightek-studio/film-managed/current/verification.json. Failed candidates print their own report paths. Startup errors go to ~/Library/Logs/Lightek-Studio-startup.log. An offline repeat build reuses the matching installed runtime. An alternate timeline wheel or a fresh build may require downloads.

Run `python3 test/film-setup.py` for offline installer regression tests. Run the strict build on the target machine for actual compatibility. An SDK target, wheel tag or import cannot establish runtime compatibility.
