# Native film stage: standalone Cycles and editable sunrise veranda

This branch adds the standalone CPU Cycles provider to the existing LOM-backed
film jobs. It is not a Blender process and never silently substitutes Mitsuba.
The optional `cycles-host` provider remains available separately. The local
render selector uses `cycles`, `mitsuba`, or `cycles-host`.

## Build and local use

- Install the existing film runtime first (see the film runtime instructions).
- `film/install-cycles.sh` checks the pinned Cycles 4.2 source archive, applies
  the included XML VDB patch and builds a separate CPU executable. Supply CMake
  prefix hints as arguments where required. System C++/CMake, OpenImageIO,
  OpenEXR, Embree, TBB, Boost and OpenVDB development dependencies are required.
  The script does not install system packages. It retains upstream license,
  patch and revision metadata. `LIGHTEK_CYCLES_BINARY` can select a trusted
  local binary; defaults to `~/.lightek-studio/film-runtime/cycles/cycles`.
- OpenVDB Python can be provided through `LIGHTEK_OPENVDB_PYTHON`. The native
  geometry executable and other film runtime dependencies remain shared with
  the existing renderer. Runtime inventory distinguishes standalone from host.
- Standalone has been compiled and exercised on Linux CPU against actual
  OpenVDB 10, Embree and OIIO; Intel Big Sur package/build and Metal/GPU are
  **not** yet verified. Do not promise Mac redistribution from this test.
- From a blank project choose 3D, Build anatomical character (age 1), create the
  sunrise veranda set, change its editable pieces, set duration, plant/bake
  contacts, key expressions, save locally. Use My projects → Export project
  copy for portable interchange; Save project writes the database. Choose
  standalone Cycles and Render review frame or Render motion draft. Source
  scene, camera, meshes, material data, motion and atmospheric field stay in
  canonical objects, not flattened media. `Film.Set` / Lightek `location`
  applies the same recipe from procedural programs.

## Limits and evidence

The renderer transports skinned UV mesh samples, texture/alpha and SSS,
area lighting and a real sparse VDB density field into Cycles XML. It saves
EXR, display-converted PNG and local MP4 with the shared worker. The bridge is
not yet equivalent to the full Blender shader-node ecosystem (e.g. normal and
roughness maps in standalone material translation are not supported yet).
The existing native exporter is single-shot and does not mix score/dialogue.

The anatomical contact profile adds simultaneous foot/toe positions, foot
orientation, rest-space joint constraints and an approximate support region.
This is not a complete physical full-body controller: dynamic balance, joint
calibration per character and hand/prop collision still need work. Existing
source motion remains editable. The age-1 body uses separate finer face
geometry, independently editable anatomy, fitted silver hair, an original
procedural botanical print, and existing facial shape keys/cloth binding.
The CC0 sunrise HDR is an atmosphere reference from South Africa, not a
Trinidad location scan. See `film/asset-provenance.json`. Neither this asset
nor the generic human variation establishes the character's cultural identity
or passes a production-art review by itself.

`test/film-veranda-workflow.cjs` drives the existing composer using a local
Studio instance and Playwright; `LTK_TEST_CYCLES=1` includes the standalone
still. Regression tests cover the contact, rig, film and procedure layers.
