# Standalone migration from Studio 3.4.9

This inventory compares the Blender 3.4.9 add-on with the standalone editor. “Partial” means there is a native entry point you can use today. Each remaining item needs verification in a standalone project.

| Add-on workflow | Standalone coverage | Remaining work |
| --- | --- | --- |
| Scene compiler, show bibles, screenplay, production catalog | Partial. Fountain editing and interchange, scene outline, production notes, casting, and shot notes that block into a separate editable scene. | Show and episode catalogs, automatic physical staging from action lines, advanced camera cues, multi-scene assembly, and production pack import. |
| Cameras, grip, optics, staging, multicam | Partial. Named cuts and cameras, focal presets, horizontal sensor-gate framing, anamorphic framing, targets, pans, pushes, and pull-backs. | Zoom kits, physical aperture and depth of field, rack focus, grip rigs, eyelines, spacing, 180° checks, and multicam dailies. |
| Editorial, finishing, slates, render queue | Partial. Picture, dialogue, and score lanes, cut-boundary edits, dialogue placement, a timed lower-third track, guides, and MP4 export. | Editorial interchange, additional tracks, render range and FPS, render queue, slates, and dailies burn-ins. |
| Voices, performance, lip sync, utterance graphs | Partial. Local stock and reference voices, WAV takes, dialogue placement, Rhubarb, and mouth timing. | Utterance graph import and export, per-syllable direction, take recovery, pinned take manifests, and performance capture. |
| Character creator, cutouts, pose and motion tools | Partial. Bundled characters, transparent art replacement, facial motion, 2.5D head deformation, arm IK guides, and editable staging keys for horizontal position, depth, and head angle. | Reference tracing, pose capture, editable layer bindings, limbs and full rigs, wardrobe, reusable motions, and custom mesh characters. |
| Material and lighting tools, character finishes | Partial. Baked 3.4.9 chairs and finish variants. | Editable PBR materials, cinema lights, skin and hair controls, and a native finishing path. |
| Set and Prop Builder, asset library, CAD, signs | Partial. Measured rooms with editable floor, walls, and rear doorway, feet/inches entry, chair/desk/bench presets, floor placement, grid snapping, and reusable .ltkset assemblies, and Blender dimension-preset import for rooms, chairs, and desks. The sample scene keeps its furniture finishes, placement anchors, and outdoor presets. | Freeform walls, custom meshes and signs, photo fit, rotation and wall snapping, and broader asset libraries. |
| Photo-to-2.5D, Reference Canvas, Scan Studio | Partial. Transparent portrait import and legacy Blender metadata intake. | Photo-layer extraction, reference tracing, depth relief, scan reconstruction, and editable asset conversion. |
| World Conditions, weather, stagecraft | Partial. Deterministic rain, snow, and fog layers with intensity and wind for precipitation. | Ground interaction, gravity, gusts that affect scene objects, visibility checks, sleet, hail, frost, thunder and lightning, and solver-driven stage motion. |

The Music workspace uses the same project format, playback and export pipeline across the Mac and Windows launch paths. Track platform acceptance separately from feature coverage.
