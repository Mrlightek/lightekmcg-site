# Vault to Horizon — second direction pass (unreviewed)

The founder's eight-shot treatment is authoritative. This is a native local
production and technical acceptance pass, not an approved music video.
No source song, private artwork, or video binary is committed to Git.
The recording is selected on the user's computer and deduplicated by LOM.

## Actual authoring
Music Videos → Vault to Horizon → Choose song and create video. Studio
uses the existing editable sequence and graphics renderer. In Sequence,
select any shot. Each has its assigned direction, start/end, lens and
separate image planes. Edit X/Y/zoom endpoints, depth focus, aperture,
handheld/orbit, plane placement/depth/opacity, deformation strength and
speed, and light cue offsets/intensities. On an animated character plane,
motion speed and independently editable component dimensions, placement
and ordering use the same ChibiRig parts as the character engine. Portable
rig import/export lets a creator replace the reconstructed standing/rear
rig with improved author artwork without replacing the shot. Cue seek and
explicit user-confirmed vocal timings are independent from attack
measurements; editing an offset also retimes its matching flare/title.

| Time | Authored staging and camera | Outstanding visual acceptance |
|---|---|---|
| 00:00–00:10 | Material-textured blue orb, wet stone reflection, stone doorway, near grass and wire, dolly + focus | Wet-floor realism and orb illumination need refinement |
| 00:10–00:40 | Split-rail fence and road, 95 BPM independent two-bone leg IK; stationary torso/head; hem/cape sway; lateral pan | Reconstructed standing robe/boots and grounded contacts need artist approval; dust is high-band candidate analysis |
| 00:40–01:11 | Two fragmenting vault layers reveal open fields, crane up, gold flares | Fracture, terrain and warm bounce light need art approval; exact vocal timestamps unverified |
| 01:11–01:31 | Original grip/staff detail, sunrise space, slight orbital parallax, embers | 2.5D optical orbit, not a true 3D reverse angle |
| 01:31–01:51 | Separately authored rear-facing robe/hood, road track, lantern, boots, skyline | Hidden cloth reconstruction is not approved original rear artwork |
| 01:51–02:11 | Storm clean plates, feathered animated light shafts, beacon, camera push/handheld | Shafts are raster compositing, not true participating media |
| 02:11–02:42 | Two groups of distant human silhouettes, pullback and measured bass candidate whip cues | Crowd silhouettes are a blocking study, not individually rigged performances |
| 02:42–end | Locked camera, foreground focus falloff, indigo/gold horizon, requested title | Title hook timing is provisional |

The reusable contracts live in cinema-performance.mjs and the existing
cinematic-plates.mjs/ChibiRig renderer. LOM gives plane, rig, component,
optics, camera/focus keys, effects, light/transient cues and lyric cue
objects independent versions. They are portable with the sequence.
vault-character.mjs derives visible hood/staff/glove from original
Gatekeeper source; hidden standing/rear surfaces are reconstructed
locally using sampled fabric and native painter code. No external model
or Blender is required. No claim of exact hidden surface reconstruction.
vault-world.mjs authors original local clean plates.

## Verification
Run node test/cinematic-plates.mjs and node test/guardian-ident.mjs.
Use RENDER_VIDEO=1 node test/vault-local-review.cjs /local/song.mp3 /local/review
with test-only NAPI Canvas and FFmpeg, then
node test/vault-direction.mjs /local/review/Light-Upon-a-Familiar-Face.ltkcut
and python3 test/vault-lom.py /local/review/Light-Upon-a-Familiar-Face.ltkcut.
The review renderer uses the application compositor and original master,
360x640 at 24 fps. It does not prove native Mac WKWebView export, and FFmpeg
muxes the master rather than exercising the app's live stereo mixer.

The four-bar markers are a 95 BPM grid from time zero. Actual downbeat
and sung-word alignment remain unverified; measured high/low-band
attacks do not identify specific instruments or lyrics. Every shot
remains unreviewed until the founder accepts actual artwork and performance.
