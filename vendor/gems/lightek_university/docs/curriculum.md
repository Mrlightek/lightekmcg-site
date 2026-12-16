# Studio curriculum

`curriculum/index.json` records the lab sequence, short production briefs, exact manifest hashes and input locations. Each of the 16 manifests defines all expected artifacts, gate assertions, rubric weights, targeted drills, and an optional extension. Human and engine assessments use the same lab catalog.

| Track | Stage 1 · Provision & Prototype | Stage 2 · Critique & Telemetry | Stage 3 · Shipped Artifact | Stage 4 · Network / Creator Showcase |
| --- | --- | --- | --- | --- |
| Graphics | `LAB-GFX-101-01` Palette proof | `LAB-GFX-102-01` Transparent matte review | `LAB-GFX-103-01` Color-locked sprite release | `LAB-GFX-104-01` Palette showcase |
| CAD | `LAB-CAD-101-01` Dimensioned profile | `LAB-CAD-102-01` Scale and clearance review | `LAB-CAD-103-01` CAD interchange release | `LAB-CAD-104-01` Tolerance showcase |
| Motion | `LAB-MOT-101-01` Two-pose blocking | `LAB-MOT-102-01` Spacing and cadence review | `LAB-MOT-103-01` Motion sequence release | `LAB-MOT-104-01` Creator motion reel |
| Pipeline Engineering | `LAB-PIPE-101-01` GIMP to PNG prototype | `LAB-PIPE-102-01` Telemetry and branch triage | `LAB-PIPE-103-01` Deterministic handoff release | `LAB-PIPE-104-01` Pipeline demo gate |

All labs use a bounded sprite-production exercise with palette, dimension, motion, and package checks that vary by track and stage.

1. Export a GIMP palette with the named swatch and exact RGB defined by the rubric. Place its `.gpl` file at the manifest's declared input path.
2. Draw a closed axis-aligned rectangle with the track's specified width and height in millimeters. Export a DXF containing four ordered vertices, traversing lower-left, lower-right, upper-right, then upper-left. Name the file as declared in the manifest.
3. Author the JS timeline input as JSON with equally sized integer `ticks`, `x`, and `y` arrays and the prescribed `fps`. Use the bundled file as reference for each lab's stage and track. The first tick is zero and placement must preserve at least one fully transparent pixel on each side at 5 mm/px.
4. Submit the three input files through the host. The running lab produces a 96 × 64 transparent PNG sequence, three intermediate JSON handoffs, a hashed delivery manifest, and both runs of evidence.
5. To earn the extension, increase vertical motion by four pixels relative to the assigned timeline. Preserve cadence, required travel, and alpha coverage. The automated rubric retains the 100-point baseline.
6. For showcase submissions, present the six 30 fps frames, the delivery manifest and credential verification result to the host's creator showcase. The stage credential covers the assessed artefacts. The host manages presentation and publishing.
