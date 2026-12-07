# Standalone migration from Studio 3.4.9

This inventory compares the Blender 3.4.9 add-on with the standalone editor. “Partial” means there is a native entry point you can use today. Each remaining item needs verification in a standalone project.

| Add-on workflow | Standalone coverage | Remaining work |
| --- | --- | --- |
| Scene compiler, show bibles, screenplay, production catalog | Partial. Fountain editing and interchange, scene outline, production notes, casting, and shot notes that block into a separate editable scene. | Show and episode catalogs, automatic physical staging from action lines, advanced camera cues and production pack import. |
| Cameras, grip, optics, staging, multicam | Partial. Named cuts and cameras, focal presets, horizontal sensor-gate framing, anamorphic framing, targets, pans, pushes, pull-backs, timed rack focus across 2.5D subject layers, and 3D perspective with per-shot aiming, dolly, orbit, and focal-length zoom. | Zoom lens profiles, physical aperture and depth of field, Technocrane, Steadicam and rail grip rigs, eyelines, spacing, 180° checks, and multicam dailies. |
| Editorial, finishing, slates, render queue | Partial. Picture, dialogue, and score lanes, cut-boundary edits, dialogue placement, a timed lower-third track, guides, and one-file MP4 export from trimmed, reordered multi-scene assemblies. | Editorial interchange, additional tracks, render range and FPS, render queue, slates, and dailies burn-ins. |
| Voices, performance, lip sync, utterance graphs | Partial. Local stock and reference voices, WAV takes, dialogue placement, Rhubarb, mouth timing, and Nevaeh delivery, hold, and gaze drafts. | Utterance graph import and export, per-syllable direction, take recovery, pinned take manifests, and performance capture. |
| Character creator, cutouts, pose and motion tools | Partial. Bundled characters, portrait-based and illustrated character creation, Blender cutout layer slots with positioning and parallax, four-point lip marking, Vision mouth fitting, reusable character files, facial motion, 2.5D head deformation, arm IK guides, and editable staging keys for horizontal position, depth, and head angle. | Pose capture, bone-bound limbs, authored mouth drawings, wardrobe masks, editable relief, reusable motions, and custom mesh characters. |
| Material and lighting tools, character finishes | Partial. Baked 3.4.9 chair finishes, per-shot actor-follow key and fill, exposure, and a set practical, and 3D solid color, roughness, metalness and editable sign lettering. | Texture-driven PBR materials, geometry-aware lighting and shadows, gobos, skin and hair controls, and a native finishing path. |
| Set and Prop Builder, asset library, CAD, signs | Partial. Measured rooms with editable floor, walls, and rear doorway, feet/inches entry, chair/desk/bench presets, floor placement, grid snapping, and reusable .ltkset assemblies, and Blender dimension-preset import for rooms, chairs, and desks. The sample scene keeps its furniture finishes, placement anchors, and outdoor presets. The 3D stage supports primitives and editable OBJ placement. | Freeform walls, mesh authoring and full sign recipes, photo fit, rotation and wall snapping, and broader asset libraries. |
| Photo-to-2.5D, Reference Canvas, Scan Studio | Partial. Transparent portrait import, manual outline tracing with a Core Graphics path on Mac, and legacy Blender metadata intake. | Automatic photo-layer extraction, depth relief, scan reconstruction, and editable asset conversion. |
| World Conditions, weather, stagecraft | Partial. Deterministic rain, snow, and fog layers with intensity and wind for precipitation, and a 3D gravity drop to the floor. | Object collisions, bounce, jumps, slides, trails, gusts that affect scene objects, visibility checks, sleet, hail, frost, thunder and lightning, and solver-driven stage motion. |

The Music workspace uses the same project format, playback and export pipeline across the Mac and Windows launch paths. Track platform acceptance separately from feature coverage.


## Native graphics order

1. Complete the add-on foundations. Finish the mesh and rig controls, then port the stage assembly, rendering, and motion interchange commands still listed in the Mac menus.
2. Port additive graphics tools using editable Studio scene data. This includes signs, artwork shapes and masks, and shot slates.
3. Bring over effects with preview and export parity. This includes gobos, advanced weather, and cinematic finishing. Keep the CPU renderer path for export and systems without a usable Metal device.

The source add-on folders also include the Blender workspace and Nevaeh bridge. The workspace navigation and selected assistant directing actions have standalone equivalents. Blender-specific operators and datasets are tracked by the workflow rows above.


## 3D production checklist

| Area | In standalone | Next parity checks |
| --- | --- | --- |
| 3D scene and camera | Depth-tested meshes, primitive props, OBJ import, per-shot orbit, dolly and lens zoom | Rigged mesh import, shared geometry and asset instances, Technocrane, Steadicam and dolly rail rigs, f-stop and depth-based focus, eyeline and 180° checks, group blocking, six-angle multicam dailies |
| Graphics and materials | 3D sign lettering, color, roughness, metalness, key lighting | Sign recipes and editable typography, photo surfaces, PBR maps, skin and hair shading, shadows, gobos, bloom and lens streaks |
| Motion and world | Timeline gravity drop to first floor contact | Collisions and rebound, jumps and slides, glowing trails, volumetric weather, lightning and thunder, Creator Workshop layouts and power previews |
| Production planning and handoff | Fountain and Nevaeh draft controls, timed cuts, multi-scene MP4 | Show-bible and production-pack import, more script-to-stage cues, EXR and Cryptomatte, render queue and editorial interchange |
| Runtime | Shared WebGL 3D frames and Metal compositing input | Verify WebGL, native Metal presentation, and export on the Intel Big Sur Mac |
