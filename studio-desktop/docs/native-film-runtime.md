# Native filmmaking runtime — product reset increment

## What is actually implemented

This increment adds a local native film-stage projection to the existing Studio.Project in LOM. It does not make a separate project database or launch Blender. Film objects, materials, source images, camera, light, exposure and optional physical keyframes are independently typed/versioned; assets retain content hashes and provenance. The existing Camera.Shot focal length is the single source of truth. The native worker takes an immutable committed snapshot; preview/MP4, EXR, MaterialX and OTIO deliverables have a pinned render receipt. The project browser exposes the stage template, real render controls, editable set transforms/materials, camera/lighting control, preview/download, runtime status, cancellation and asset/anatomy import.

- MaterialX: validates standard_surface graphs and passes supported base color, roughness, metalness and texture inputs into the local path tracer. It is not a general MaterialX shader interpreter.
- OpenImageIO: reads photographic texture/alpha data and writes display PNG files.
- OpenEXR: stores linear HDR RGB image.
- OpenColorIO: linear-to-display sRGB transfer; simple exposure and highlight shoulder, not an ACES finishing suite.
- OpenTimelineIO: writes actual picture clip interchange at 24 fps.
- Mitsuba CPU/LLVM: **additional interim renderer**, not Cycles and not Blender. Native path tracing with masks, physically lit geometry, area lights, lens/focus and camera path.
- Intel OIDN: native HDR denoiser via optional 1.4.3 binding, verified Linux. Intel Mac binding is not yet tested/packaged.
- OpenMesh: imports and inspects real polygon topology.
- OpenSubdiv: generates a non-destructive geometry-only Catmull–Clark derivative with CPU evaluator (not UV-, skin-weight-, or rig-preserving refinement).
- Ozz Animation: native local joint translation/quaternion pose blending, not full retargeting/skinning or a motion library.
- Bullet: deterministic fixed-timestep gravity/floor-contact bake for box shapes; the renderer consumes saved keyframes. No garment cloth or full-body collision system claimed.
- Poly Haven and ambientCG: verified downloaded CC0 texture sources and HDRI. MakeHuman's CC0 base mesh is imported independently of the MakeHuman app. See film/asset-provenance.json. Lightek owned approved art and a four-second excerpt of approved opening master are used for the review.

## Validation and remaining work

Standalone Cycles and OpenVDB are **not integrated**. OpenVDB runtime shared library alone is not a working volume adapter. CMU asset acquisition failed at the source; no CMU motion was fabricated. No whole-character natural acting, full cloth, volumetric editing, generalized render conversion from the existing native Metal stage, procedural Lightek-language nodes or visual-canvas integration is claimed. This is a contextual production-stage editor, not W1 acceptance. Motion and anatomy operations need integration with existing character composer and motion library. No Mac SDK, WKWebView native install or Intel Big Sur hardware test is available in the Linux review environment. Third-party license notices and a platform-specific build/dependency audit are required before distribution; packages are not vendored.

## Local source use

1. Check out product-reset. Run `cd studio-desktop`.
2. Explicitly install a compatible local Python 3.12 environment: `bash film/install-runtime.sh`. The installer selects a separate candidate x86_64 Mac profile (Mitsuba 3.7.1, Dr.Jit 1.2.0, MaterialX 1.39.3, OTIO 0.17.0). Their published CPython 3.12 wheels are tagged for macOS 11 or older, and the same versions produced a real Linux render. Installation, CPU features and actual rendering on Big Sur remain unverified. `--geometry` requests optional Python native bindings. It may require CMake and a C++ compiler.
3. Build `film/cpp` with CMake using upstream OpenSubdiv 3.6.0 and Ozz Animation 0.16.0 headers/libs; point CMake at local installs, then install to `~/.lightek-studio/film-runtime` or set `LIGHTEK_FILM_GEOMETRY` to the trusted executable path. No runtime download.
4. Build Studio normally. Open My projects → Film stage template → Native cinema. Render frame, modify lens/exposure/light/set positions, save and render again. Export MP4 and EXR/OTIO/MaterialX; use Cancel during a render. Import film assets/Refine anatomy registers versioned source assets.
5. Runtime availability is honest; if the worker misses a package, it fails locally with a diagnostic. Set `LIGHTEK_FILM_PYTHON` to the trusted runtime path if needed.
6. Regression: `python test/lom-film.py`; for actual optional native evaluation, set `LIGHTEK_FILM_NATIVE_TESTS=1` and expose installed dependencies and geometry executable. Existing `python test/lom-engine.py` remains unchanged.

The four-second review is a 2.5D cutout inside a path-traced set with a measured camera dolly. It is not a walking character, full music video, or approved release. No external generation/inference or Blender was required.
