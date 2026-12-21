# Intel Film setup

From studio-desktop, run `bash macos/Build-Lightek-Studio.command`. Start with Apple Command Line Tools, Python 3.9+ and a working network. The first build downloads roughly a gigabyte plus package metadata and builds C++ code with two jobs. Allow several GB for extracted packages and build trees. Studio installs under ~/.lightek-studio/film-managed without sudo. Terminal Python stays in place.

The managed Python 3.12 environment includes Node, FFmpeg, NumPy, SciPy, Pillow and native film dependencies. The lock files target conda-forge osx-64 and noarch, with a separate Cycles SDK. Python wheels and source archives are pinned by SHA-256. The build tests hosted Cycles using /Applications/Blender.app or a private verified Blender 3.6.23 copy. Standalone Cycles uses the repository's patched source build. The host is used only by the hosted engine.

## Build modes

- `--require-all` requires every film test, the media checks and Metal verification before replacing the app. A partial candidate cannot replace the managed runtime in strict mode. A normal build warns on incomplete film setup and can still open the editor.
- `--repair-film` creates a fresh candidate. A previously verified engine regression prevents activation. Older runtime folders are retained. Quit Studio before repair.
- `--skip-film` skips provisioning and film tests. `--build-only` also skips them by default for packaging. Both still test the packaged backend and editor page.
- Use `--build-only --require-all` on an Intel test machine for the strict checks without opening a window.

## Diagnostics

In Native cinema, Runtime status combines current discovery with the last build checks. Test film engines runs the exercises again. The build report is in ~/.lightek-studio/film-managed/current/verification.json. Failed candidates print their own report paths. Startup errors go to ~/Library/Logs/Lightek-Studio-startup.log. An offline repeat build reuses the matching installed runtime. Changing the recipe or requesting repair requires downloads.

Run `python3 test/film-setup.py` for offline installer regression tests. Run the strict build on the target machine for actual compatibility. An SDK target, wheel tag or import cannot establish runtime compatibility.
