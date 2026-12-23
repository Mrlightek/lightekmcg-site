# WDD: native original glamour character
Wish: create a reusable editable speaking character from a photograph, without requiring an existing finished illustration.

Work backward from 1080p/24 spoken performance through mouth variants, local phoneme timing and audio, canonical scene/LOM, a calibrated layer rig, independent artwork and reviewed photo measurements. The native painter implements the actual artwork rather than running a cutout of the visual target.

In Studio create a Characters project, select **Paint original glamour character**, upload the face photo (and optional wardrobe photo), mark all eight named facial landmarks and sample seven colors. Choose **Measure marked photograph**. Adjust palette, geometry controls, hairstyle and outfit; select **Paint editable character**. Inspect pose slider, install the actor and use Layer and bone editor, Animation and Save reusable character. The saved actor contains a validated `glam-art/1` recipe and independently editable art plates. Reopen the recipe or rebuild as a separate variant rather than overwriting the existing actor. The photo pixels are not embedded in the generated artwork. Recipe measurements are reviewed manually and do not establish biometric similarity.

In the voice panel select **Generate native phoneme-timed take** for the local LMMI synthetic voice. Its cues describe generated speech, not an independently aligned recording; recorded voices keep the Rhubarb path. The voice is not cloned from a photograph.

## Reproducible technical acceptance
Run from studio-desktop with Node, @napi-rs/canvas, Python numpy/Pillow and FFmpeg installed:
```sh
node test/glam-character-outcome.mjs /path/to/evidence
python test/glam-character-delivery.py --evidence /path/to/evidence
python test/glam-workshop.py --evidence /path/to/evidence
```
The public fixture is synthetic. The private-photo test uses the same painter and renderer with separate local references and reviewed marks; private photos and measured actor assets are not committed. Receipts verify independently rasterized parts, alpha continuity at 13 neutral joints, hidden neutral plates, deterministic reconstruction, edits, actual poses, variant animation, LOM import/reopen, the native provider and encoded 72-frame speech shot. Joint sample coverage is not proof of seam-free arbitrary poses. The browser gate requires Playwright Chromium; the local test environment lacked a working browser binary.

## Open wish gates
This is a native stylized 2D articulated illustration, not a cinematic 3D reconstruction or a verified match to the benchmark. There is no verified side/rear likeness, volumetric anatomy, individual physical hair dynamics, photoreal skin or physically based material transport. The technical pass does not imply artistic approval. No claim of Big Sur or native Cycles rendering verification is made for this milestone.

## Dimensional glamour finish
New recipes include an optional validated relief finish with independent skin polish, hair shine, makeup and sequin gloss controls. Previously saved recipes without the finish still use the classic painter. Choose **Dimensional skin and glamour finish** in the workshop, including when rebuilding an older actor as a new version. The finish compiles a local analytic normal field based on smooth authored facial surface elevations, soft cosmetic shading, mirrored eyes with shaded irises, longer continuous tapered S-wave ribbons with strand highlights and root detail, and individually shaded sequins following irregular folds. These are painted 2D surfaces, not physical 3D material transport. Hair has editable rig motion, not simulated individual fiber dynamics; the jewelry detail on the hand/nose plates follows those bones.

Run `node test/glam-finish-outcome.mjs /path/to/evidence` after the outcome test. It compares classic and new rendered parts and exercises changes to all four material controls while checking the same bone hierarchy. Optional `GLAM_LEGACY_ACTOR` checks exact classic plates against a previous locally saved actor with matching recipe. The actual output must still undergo artistic review, and the benchmark-quality, multi-view volumetric reconstruction, and Big Sur gates remain outstanding.
