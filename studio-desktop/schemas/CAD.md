# CAD scene and chunk adapter

The CAD stage consumes a preflighted [shot sidecar and PNG manifest](README.md). It resolves named anchors and part dimensions, generates UV meshes, and exports a portable `lightek.cad-scene` v1 artifact for a specific chunk and quality.

| Module | Entry point |
| --- | --- |
| `cad_scene.py` | `resolve_scene(shot)` and `evaluate_target(scene, type, id, frame)` for geometry and camera state. |
| `web/cad-scene.mjs` | `openCadScene(scene, expectedContinuityHash)` with named anchor, geometry, camera rig and animation-target lookup. |
| `cad_worker.py` | `CadChunkAdapter.export()` and `CadChunkAdapter.execute()` for chunk artifact export and dispatch. |
| `cad_blender.py` | Worker-side Blender scene generation and PNG rendering in background mode. |

## Authoring and resolution

- Anchors use right-handed Z-up millimetres. Parent-relative `position_mm` and optional integer XYZ `rotation_mdeg` compose through the anchor tree. A camera resolves a mount, aim and optional `guide_anchor_id` for a moving rig. A guide is a named staging reference for authoring motion. Camera tracks can animate parent-local translation, roll, zoom, focal length and aperture. The aim anchor sets the look-at direction and focus distance.
- Optional `cad.assemblies` entries carry `id`, `anchor_id` and optional `parent_id`. A child assembly mounts below its parent mount in the anchor tree. A part’s optional `assembly_id` groups it under an assembly and requires its anchor to be at or below that mount.
- Optional `cad.dimension_constraints` link a destination `geometry_id` and `axis` to a `source_geometry_id`, `source_axis`, and integer `offset_mm`. The destination dimension equals the linked source plus the offset. Each destination has at most one link. Cycles, missing parts and invalid resolved sizes fail export. Meshes are emitted as vertex positions, face indices and UV coordinates. Planes lie on XY with zero thickness, boxes and cylinders center on their mount, and relief cards rise along Z with their curved face toward −Y.
- CAD bindings use the existing GIMP layer IDs and normalized UVs. Layers are stacked by authored Z order. For each frame, the Blender worker prefers the isolated prepared raster PNG for the requested quality. It maps a placed layer’s raster rectangle onto the part UVs. When a pass is absent, it uses the original color and mask files. A CAD mask override uses the source layer and override mask so the original baked mask is not applied twice.
- The artifact carries the exact `continuity_hash` from the manifest and the full anchor data. The separate `scene_hash` hashes the canonical resolved scene before chunk-specific metadata. Editing a part or track can change `scene_hash` while its continuity snapshot stays the same. Both hashes are structural references. If artwork changes at the same path, a dispatcher must synchronize or invalidate that asset independently. Stable IDs match existing JS `target_type` and `target_id` fields.

## Worker usage

```sh
python3 studio-desktop/cad_worker.py \
  --project-root /path/to/project --shot shot.json --manifest chunks.json \
  --chunk push-00 --quality draft --action export
```

- `export` writes `cad/scene.json` inside the selected manifest sequence directory using Python alone. It can build that artifact offline and before raster files arrive.
- `build` opens Blender with `-b` and writes a `cad/scene.blend` snapshot at the first chunk frame, with used images packed. `render` evaluates the chunk’s complete shot-frame range and atomically writes numbered PNGs to the manifest sequence root. The adapter uses Cycles CPU with existing Draft and Final sample presets. Video muxing remains separate.
- An indexed deployment can inject `discover(index_id)` into `execute`. It returns eligible worker callbacks accepting a relative artifact path, chunk ID, continuity hash, scene hash and action. The infrastructure adapter owns discovery deadlines, asset transfer and successful result delivery. If the index or peers are unreachable, dispatch falls back to the matching `local-mac`, `local-win` or `local-linux` registration. The default CLI runs locally. It searches PATH and the standard macOS app location, or accepts an explicit runtime `--blender` path. If Blender is unavailable, the exported artifact is retained and execution reports that rendering did not start.
- Portable artifacts contain project-relative media paths and no host paths, credentials or executable expressions. The local wrapper supplies the root and executable separately at runtime. Blender builds and renders stay within the project, including when a referenced path involves a symlink. The existing Storyboard MP4 queue remains a separate entry point.

Run `python3 studio-desktop/test/cad-scene.py` to check deterministic exports, JS and Python anchor lookup, constraints and dispatch fallback. With Blender and Pillow installed, it also builds a Blender snapshot and renders a two-frame chunk using prepared and source textures.
