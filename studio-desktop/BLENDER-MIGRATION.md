# Standalone migration from Studio 3.4.9

This inventory compares the Blender 3.4.9 add-on with the standalone editor. Each remaining item needs implementation or verification in a standalone project.

| Add-on workflow | Standalone coverage | Remaining work |
| --- | --- | --- |
| Scene compiler, show bibles, screenplay, production catalog | Fountain outline, scene casting, show bibles, production packs, full episode and series files, timed cues, and action-derived entrances, exits, and moves. | Free-form scene understanding and authored performance from complex action. |
| Cameras, grip, optics, staging, multicam | 2.5D layer focus, per-shot 3D optics, lens kits, grip rigs, marks, formations, occlusion checks, six-angle dailies and individual angle recordings. | Native on-device acceptance and visual parity for all camera presets. |
| Editorial, finishing, slates, render queue | Mixed 2.5D/3D episode cuts, local ranged MP4 and 3D HDR EXR/Cryptomatte, frame-rate selection, slates, burn-ins, and linked multitrack OTIO and XML import, mixed audio track playback and render, multitrack OTIO and XML export, timeline clip selection, independent picture and audio track editing, and flattened picture interchange via CMX EDL. | Transitions and speed ramps. |
| Voices, performance, lip sync, utterance graphs | Local stock and reference voices, WAV takes, dialogue placement, Rhubarb, Timed Utterance Graph import/export, syllable direction, pinned take manifests, and integrity-checked recovery from a saved manifest or the latest local pin. | Automatic recovery of unsaved sessions and live performance capture. |
| Character creator, cutouts, pose and motion tools | Vertex and triangle editing, skinned GLB, Studio joint authoring and weighting, CCD chains, authored morphs, keyed motion exchange and name-mapped retargeting, bound cutout limbs, wardrobe masks, imported body pose sequences, and a macOS Vision video tracking path pending native acceptance. | Full topology editing, advanced IK constraints and retargeting, and facial and live performance capture. |
| Material and lighting tools, character finishes | Texture PBR, basic skin and hair shading, shadow maps, image gobos, HDR lighting passes, per-shot portrait light, and 2.5D practicals. | Subsurface scattering, groom authoring and shading, and a native finishing path. |
| Set and Prop Builder, asset library, CAD, signs | Measured rooms, partition walls, rotated props, wall and grid snapping, expanded furniture, measured sign presets, atmosphere, reusable .ltkset assemblies and editable OBJ. | Full Blender sign recipes and a broader production asset library. |
| Photo-to-2.5D, Reference Canvas, Scan Studio | Transparent portraits, manual outline tracing with a Core Graphics path on Mac, editable photo relief, grayscale depth-map import, and legacy Blender metadata intake. | Automatic photo-layer extraction, perspective calibration, scan reconstruction, and editable scan conversion. |
| World Conditions, weather, stagecraft | Box contacts, static mesh contacts, tether and fixed-length constraints, gravity, bounce, friction, trails, surface accumulation, weather and Workshop worlds and powers. | General dynamic mesh-to-mesh collisions, rotational contact dynamics, gust forces, sleet, hail, and frost. |

The Music workspace uses the same project format, playback and export pipeline across the Mac and Windows launch paths. The Intel Big Sur app is the P1 release target. Windows acceptance follows as P2.


## 3D production checklist

The native Mac viewport accepts mesh geometry and camera data directly and includes PBR textures, cast shadows, gobos, weather, and optical finishing. The JavaScript bridge passed its Chromium integration check. The app build includes a Metal device and rendered-pixel check that still needs to run on Intel Big Sur. Big Sur still needs a full Nerd Gang edit, reload, playback, and export test. Local export uses the shared renderer and native Metal export remains open.

The add-on's Blender workspace and Nevaeh bridge also include authoring, operator, and asset workflows tracked by category above.
