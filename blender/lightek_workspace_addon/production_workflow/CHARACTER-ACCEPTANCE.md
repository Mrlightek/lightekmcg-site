# Character Creator and documentary artistic acceptance

Studio 3.4.30 and Bridge 1.2.8 add a common weighted-human specification to the
existing Character Creator. The panel action **Build Weighted Human from
Specification**, the bridge operation `build_weighted_character`, the native
documentary cast and the optional `cast[].character` on Shot Manifest builds
all call the same factory. The new backend uses pinned MakeHuman CC0 mesh,
morphs and skin weights plus Lightek-authored skin, hair, wardrobe and posing.
It preserves the legacy Character Creator and its authored animation routes.

The packager verifies the pinned upstream assets. It accepts a populated
`--character-assets` directory for offline builds. The installed add-on
contains the required data. The runtime makes no network calls for generation.

Example character specification

```json
{
  "name": "Amadou",
  "template": "african-male-old",
  "look": "seller",
  "brief": "Merchant guiding a reader toward a loose manuscript folio",
  "dimensions": {"chest": 1.04, "waist": 1.035, "hips": 1.01, "shoulders": 1.02, "forearm": 0.97},
  "skin": [0.146, 0.065, 0.034],
  "cloth": [0.032, 0.097, 0.133],
  "trim": [0.137, 0.224, 0.231]
}
```

Each dimension is a validated rest-space multiplier around the chosen model.
The old waist, hip and chest circumference tooling is still available on
legacy rigs. The new specification measures fit relative to the underlying
mesh. It creates an editable candidate with realigned joints. Changing the
specification creates a new revision. It does not mutate a signed-off
checkpoint or claim a centimeter-accurate garment fitting.

The headless legacy animation path refuses automatic walk and lip-sync jobs
on the new weighted rig until those tracks are retargeted. Native shots can
use authored animation on the weighted bones. The visible benchmark walks
are deformation tests, not a certification of contact or natural performance.

## Documentary artistic review

In addition to the four objective gates, a documentary director decision
requires a named review of the exact dailies motion. Use the
`artistic_assessment` field in the director evidence. The attached JSON must
contain its `motion_sha256`, a `reviewer`, a `classification` of
`PRODUCTION_CANDIDATE`, and all criterion keys in `workflow_artistic.py`.
Each criterion needs a human observation in its `evidence` field and an
explicit status. A `revision_required` finding stops promotion and records a
revision. Some criteria, such as animals in a sequence with none, can be
marked `not_applicable` with a reason. Creative and cultural review are human
responsibilities. Numerical gate outcomes are not substitutes.

The exact SHA-256 of WHAT-IF-S01E01-Recast-Vertical-Review.mp4 is rejected
even when the file is renamed. This is byte-identity protection; a re-encode
has a new hash and must be identified in the required human assessment.

## Verification limits

The Linux package was tested on Blender 3.6.23. Intel Mac interactive
verification, full-episode art review, grounded walk retargeting, interactive
direct manipulation of every new measurement, production asset registration
and historical wardrobe sign-off remain open.
