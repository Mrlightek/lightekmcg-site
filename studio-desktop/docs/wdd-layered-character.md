# WDD: offline photo palette, painted layers and articulated cutouts

## Wish and non-negotiable dependencies (Z → A)

**Wish:** preserve carefully painted likeness while moving a character in an editable
Studio scene, without an AI service. A neutral illustrated character is not a 3D
reconstruction, and a flat source does not contain concealed anatomy. Do not mark
photo-to-cinematic-art, complete hidden surfaces or animation quality as satisfied
merely because a PNG can move.

| Desired result | Prior dependencies |
| --- | --- |
| 1080p motion deliverable | Reopened Studio scene, pose keys and actual scene frames, FFmpeg encoding/probe |
| Edit pose after reopen | Canonical ChibiRig layers, hierarchy, absolute pivots, native motion controls, LOM round-trip |
| Native painted-part actor | Same coordinate canvas, complete separate group PNGs, valid parent links and draw order |
| Flat-image conversion | Reviewed transparent illustration, explicit first-match polygons and joint pivots; limited visible-pixel support under seams |
| Reference color recipe | Local photo, reviewed sample coordinates and median RGB patch |

## Use in Studio
Open Characters → Create a character → Rig / Local character workshop.

- **Import painted layers or ChibiRig folder:** choose a portable folder containing
  rig.json and independent PNGs. The simple manifest uses
  `canvas: [width,height]` and `parts: [{name,parent,file,x,y,z,pivot}]`.
  Use one root whose parent is null, viewer-left/viewer-right naming, and unique
  names. PNGs may be full-canvas exports at 0,0 or cropped with their true offsets.
  LS crops only transparent margins, not the artwork or coordinate system. A GIMP
  group (flat, shadow, light, blush, rim) is flattened into its PNG; the group
  remains individually poseable, but its internal brush layers are not imported.
  Manifest `sourceKind: "traced-cutout"` retains the explicit hidden-surface limitation;
  absent provenance means completeness is unknown, never assumed.
- **Trace artwork and sample photo colors:** load a transparent PNG, choose each
  part and click its outline vertices in order, switch to Joint pivot and mark
  its hinge. Select torso to mark root. Choose joint and internal seam support
  radius. Review the polygons. The photo picker independently samples skin, hair,
  lips and outfit, using the median of a 9 × 9 pixel opaque patch. Palette is
  stored with the cutout rig, without the source photograph, and may be saved
  separately. Save/reopen trace profiles as JSON. The JSON rig property names
  match the supplied Ruby script's settings: root/root_z/root_pivot, alpha_floor,
  joint_overlap, and parts with name/parent/z/pivot/polygon. Convert YAML to JSON
  locally if using that script's configuration; Studio does not execute Ruby or
  YAML. Optional seam_overlap defaults to a bounded fraction of joint_overlap.
- Build and inspect, then install the character. Use the standard bone editor
  and reusable motion library to place the pose_check animation and key poses.
  Save the actor or whole scene. The importer and cutout are offline CPU paths.
  Move the hair separately only if it was supplied as its own painted group.
- The trace copies original pixels under adjacent layers at the joint and along
  shared internal boundaries. It improves modest motion but can leave seams,
  duplicated edges or missing occluded areas at larger rotations. The original
  illustration remains the visual reference. Review actual performance.

## Reproducible acceptance
```sh
node test/chibi-layered-outcome.mjs /tmp/ls-layered
python test/chibi-layered-delivery.py --evidence /tmp/ls-layered
python test/chibi-layered-workshop.py --evidence /tmp/ls-layered
```
Requires Node with @napi-rs/canvas, Python with Pillow, FFmpeg/ffprobe, and
Playwright Chromium for the UI gate. The public fixture is created by the test
and consists of independent, overlapping artwork, not the private benchmark.
The deterministic tests verify graph validation, missing/empty layer rejection,
full-canvas and cropped PNG support, pixel-level neutral recomposition, palette
sampling, assignment of all foreground pixels, copied seam support, real pose
keys, export/reimport, actual production stage rendering, LOM reopen and
1080p/24fps delivery. The browser test drives the real Studio worker and UI.

For a private authorized illustration and matching photographed color reference,
provide the paths locally, never add the originals to repository or CI:
```sh
node test/chibi-layered-outcome.mjs /private/evidence illustration.png settings.json photo.jpg
python test/chibi-layered-delivery.py --evidence /private/evidence
```
Private WDD technical evidence and artistic review are separate. Photo-to-art
creation, true concealed-surface painting, facial articulation, separate hair
when absent, 3D rig reconstruction, 4K and Intel macOS acceptance remain separate
gates. This feature does not replace the semantic 2.5D or native 3D pipelines.
