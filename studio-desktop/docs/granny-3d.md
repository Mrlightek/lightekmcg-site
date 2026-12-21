# Granny • The Island That Dreamed

## Working in Studio

Open Granny-Recognition.ltkstudio with the accompanying changes installed. Select Granny in the 3D stage. The first frame is the approved camera pose. Scrub the three-second take to see the gaze, blink, head turn, check and smile. The preset is portrait. The review movies use a 3:4 center crop of the wide camera. The standard vertical delivery preset is narrower.

Use work/Granny-Neutral.ltkstudio for free posing. The clip stays in the asset and the active performance is cleared. Under Mesh and skeleton, choose a mesh surface and joint. Vertex positions, weights and offsets are editable. Facial morphs with the same name on several surfaces share one control.

| Surface | Control | Effect |
| --- | --- | --- |
| Portrait | Brow R or L, Smile lift, Soften smile | Raise brows or change the smile |
| Iris R or L | Look out, Look in, Look up | Shift gaze on each eye |
| Lash R or L | Lid R or L | Close each eye |
| Lip lower | Jaw open | Part lips and expose the recessed mouth |

Set Morph strength, then Key current facial expression at the playhead to change an animated value. The 40 skin joints include fingers, feet, earrings, eye anchors, temples, wrap and pendant. The skirt follows pelvis and thighs. The GLB stores the body motion and morph targets. The Studio project also stores the facial timing, skin shader overrides, camera and separate background.

Use Long lens detail under Depth range for the review shot. The WebGL near plane then tracks 44% of the camera distance. Return to Full scene when foreground props need to come closer. Select the Burgundy seamless separately. Its painted floor contact shadows are fixed to this pose.

## Performance and review

The editable motion runs for three seconds. The paired eyes scan and lock at 0.60 s. The head starts following at 0.72 s. The brow rise at full cue is about 3 mm. A slight narrowing precedes a bilateral blink from 1.88 s to 2.25 s. Cheek lift starts 60 ms before the smile. The Soften smile curve relaxes the smiling source to neutral and releases toward the original expression. The final chest motion gives the breath room to settle.

The stage uses a key azimuth of −45° and a 58% skin rim. The lighting controls are in Lighting and atmosphere. The silver groom uses strand density and curved ribbon geometry. The shell under it is a separate dark scalp. The ear bore and hoop share a pivot. The linen normal repeats in 12 mm tiles with 16 threads per tile, and the V opening exposes the same mesh as the neck. Face UVs are packed with a local rotation and global least-squares solve. Check the three UV views for distortion around the nose.

The measurement script samples the hair inside an eroded material mask at each 45° step, using the 10th and 90th brightness percentiles as shadow and lit patches. Skin readings use 15-pixel-wide squares on the 1086 by 1448 bind view. These measurements assess color only. Inspect the silhouettes, seams and acting separately.

## Rebuild

Use the product-reset checkout with the changes applied, NumPy, SciPy, Pillow and Node. From studio-desktop, set WORK to the absolute path of the supplied work folder or a fresh directory with a copy of target.png. Rebuilding replaces the generated files in that folder.

```sh
python -m artistry.granny3d "$WORK/target.png" "$WORK/Granny.glb"
node artistry/granny-stage.mjs "$WORK"
node test/granny-stage.mjs "$WORK/Granny.ltkstudio"
PYTHONPATH=. python test/granny-stage.py "$WORK/Granny.ltkstudio"
```

The LOM test checks a disposable database. The kit contains a separate populated SQLite snapshot for inspection. Open the portable project through Studio for normal use. Never replace your working database with the snapshot.

## Review limitations

The design supplied one angle. The front UV islands inherit painted color, shadows and highlights from it. Most surfaces also receive scene lighting. The iris and sclera preserve baked color. The inherited part name Tied silk now uses the same cotton material as the wrap. The sides and back use reconstructed sections, fabric and curl patterns. The mouth has articulated lips and a recessed inner surface. There are no separate teeth or tongue. The eyes use curved surfaces. Extreme rotations and simultaneous full-strength facial controls can expose seams. Skinning approximates drape without cloth collision simulation.

The review harness records the Studio WebGL commands at each requested angle or time, then replays them on Linux Mesa EGL. It requires Node with @napi-rs/canvas available, Python with Pillow, Mesa EGL and GLES, and FFmpeg. From studio-desktop, run bash /path/to/review/proof /path/to/work/Granny.ltkstudio /path/to/empty-output-directory. No Mac UI or Metal runtime test is implied.
