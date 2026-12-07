# Standalone migration from Studio 3.4.9

This inventory compares the Blender 3.4.9 add-on with the standalone editor. “Partial” means there is a native entry point you can use today. Each remaining item needs verification in a standalone project.

| Add-on workflow | Standalone coverage | Remaining work |
| --- | --- | --- |
| Scene compiler, show bibles, screenplay, production catalog | Fountain outline, scene casting, show bibles, production packs and reel compiler, and timed blocking, grip, focus, storm, and power cues. | Automatic staging from unstructured action lines and a multi-episode catalog workspace. |
| Cameras, grip, optics, staging, multicam | 2.5D layer focus, per-shot 3D lens and aperture, grip rigs, performer marks and stage formations, continuity checks, and six-angle dailies. | Full lens profiles, occlusion-aware eyelines, and separately recorded camera ISOs. |
| Editorial, finishing, slates, render queue | Picture, dialogue, score, and lower thirds, mixed 2.5D/3D sequences, persistent ranged MP4 and 3D EXR/Cryptomatte queue, dailies with burn-ins, and OTIO, CMX EDL, and XML exports. | Multi-track editorial import, additional tracks, slates, variable FPS, and HDR lighting pass exports. |
| Voices, performance, lip sync, utterance graphs | Partial. Local stock and reference voices, WAV takes, dialogue placement, Rhubarb, mouth timing, and Nevaeh delivery, hold, and gaze drafts. | Utterance graph import and export, per-syllable direction, take recovery, pinned take manifests, and performance capture. |
| Character creator, cutouts, pose and motion tools | Skinned GLB import and joint poses, bundled characters, portrait-based and illustrated character creation, Blender cutout layer slots with positioning and parallax, four-point lip marking, Vision mouth fitting, reusable character files, facial motion, 2.5D head deformation, arm IK guides, and editable staging keys for horizontal position, depth, and head angle. | Pose capture, bone-bound limbs, authored mouth drawings, wardrobe masks, editable relief, reusable motions, and in-app mesh authoring, IK, and morph targets. |
| Material and lighting tools, character finishes | Texture-driven PBR, skin and hair shading, shadow maps, and gobos in 3D. Baked chair finishes, per-shot portrait light, exposure, and practicals in 2.5D. | Custom gobo textures, subsurface scattering, groom shading, and a native finishing path. |
| Set and Prop Builder, asset library, CAD, signs | Partial. Measured rooms with editable floor, walls, and rear doorway, feet/inches entry, chair/desk/bench presets, floor placement, grid snapping, and reusable .ltkset assemblies, and Blender dimension-preset import for rooms, chairs, and desks. The sample scene keeps its furniture finishes, placement anchors, and outdoor presets. The 3D stage supports primitives and editable OBJ placement. | Freeform walls, mesh authoring and full sign recipes, photo fit, rotation and wall snapping, and broader asset libraries. |
| Photo-to-2.5D, Reference Canvas, Scan Studio | Partial. Transparent portrait import, manual outline tracing with a Core Graphics path on Mac, and legacy Blender metadata intake. | Automatic photo-layer extraction, depth relief, scan reconstruction, and editable asset conversion. |
| World Conditions, weather, stagecraft | Local box contacts, gravity, bounce, friction, trails, height-based 3D fog volume, lightning and thunder, deterministic 2.5D rain and snow, and Workshop worlds and powers. | Mesh colliders and constraints, gust forces, visibility checks, precipitation accumulation, sleet, hail, and frost. |

The Music workspace uses the same project format, playback and export pipeline across the Mac and Windows launch paths. Track platform acceptance separately from feature coverage.


## 3D production checklist

| Area | In standalone | Remaining parity and acceptance |
| --- | --- | --- |
| Characters and materials | GLB skin weights and animation, joint offsets, texture-driven PBR, skin and hair shading modes, shadow maps, and window/blinds gobos | Mesh and skeleton authoring, facial morph animation, IK and retargeting, groom curves, subsurface scattering, and arbitrary Blender materials |
| Camera and production | Technocrane, Steadicam, dolly rail, focus rack and aperture, 180°/framing/facing checks, group formations, and six-angle PNG or MP4 dailies | Full lens profiles, occlusion-aware eyeline checks, and separately recorded camera ISOs |
| Graphics and effects | Editable sign and lower-third typography, bloom and lens streaks, box contacts, jumps, slides, trails, depth-based fog, rain and snow volumes, lightning and thunder, Creator Workshop worlds and powers | Full rigid-body shapes and constraints, fog shadows, richer precipitation volumes, and reusable sign and effects recipes |
| Planning and finishing | 3.4.9 show bibles and production packs, timed reel compilation, explicit Fountain stage cues, persistent ranged MP4 and EXR/Cryptomatte queue, and linked OTIO/EDL/XML cuts in and out | Free-form action-to-staging, full episode editorial beyond reels, scene-linear HDR lighting passes, variable render FPS, and multi-track editorial import |
| Platform acceptance | Shared local scene renderer, projects, and export pipeline on the Mac and Windows launch paths | On-device native Mac Big Sur and Windows acceptance, and a native Metal mesh renderer |

The add-on's Blender workspace and Nevaeh bridge also include authoring, operator and asset workflows tracked in the table above.
