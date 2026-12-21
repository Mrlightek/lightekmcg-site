# Directing a film shot with Nevaeh

Open **My projects** and select a saved Studio project with a Native cinema scene. The Film stage template is one starting point. Wait for film verification. Choose automatic framing, intimate or establishing, then **Nevaeh · Direct frame** or **Nevaeh · Direct clip**.

Studio saves your current scene edits first. Nevaeh works on a copy of that revision. Automatic framing uses the shot target and bound cast count to choose between intimate and establishing coverage. Nevaeh changes focal length, tints the strongest area light and measures a small render from the scene's chosen renderer. She adjusts exposure by at most one additional stop before rendering at 480 × 270, eight samples. Clips are limited to 15 seconds at 24 fps. **Open as new project** imports the editable take separately. A change of look does not switch renderers.

## Kaiso and LOM

Under **Storyboard · New Kaiso variation** or **Kaiso composition**, expand **Nevaeh · Intelligence registry**. Expressions run on the saved source revision, independent of pending graph edits. Choose a capability to see its arguments. Run one expression at a time.

```swift
Nevaeh.directFilm(look: "auto", mode: "clip")
```

Use **Refresh Nevaeh job** for status and **Execution history** to reopen results for the same revision. You can also call `Nevaeh.filmResult(job: "JOB_ID")` with the returned job identifier. Save individual artifacts and the receipt from the completed result. Cancellation uses the existing film job controls. Maintenance takes an exclusive runtime lock. Studio runs one production job at a time.

| Engine | Expression | Input and result |
| --- | --- | --- |
| OpenImageIO | `Nevaeh.film.prepareImage(target: "auto")` | RGB preview of an image asset |
| OpenEXR | `Nevaeh.film.linearMaster(target: "auto")` | Linear image asset as EXR |
| OpenColorIO | `Nevaeh.film.displayGrade(target: "auto")` | Exposure and display transform of an image asset |
| MaterialX | `Nevaeh.film.exportMaterials()` | Validated surface graph. Keep referenced textures with the graph |
| OpenTimelineIO | `Nevaeh.film.exportTimeline()` | Single picture clip for the selected shot at scene duration |
| Mitsuba | `Nevaeh.film.lightFrame()` | CPU still of the scene |
| OIDN | `Nevaeh.film.denoise(target: "auto")` | Filtered image preview |
| Bullet | `Nevaeh.film.bakeGravity(target: "auto")` | Set cube with baked motion in a separate take |
| OpenMesh | `Nevaeh.film.inspectMesh(target: "auto")` | OBJ set object topology counts |
| OpenSubdiv | `Nevaeh.film.subdivide(target: "auto")` | Geometry-only OBJ derivative |
| Ozz Animation | `Nevaeh.film.blendPose(target: "auto")` | Bound character's authored blend evaluated at midpoint |
| OpenVDB | `Nevaeh.film.buildVolume()` | Bound atmosphere field with voxel readback |
| Cycles | `Nevaeh.film.hostedFrame()` | Bound character stage through the configured local host |
| Cycles Standalone | `Nevaeh.film.standaloneFrame()` | Bound character stage through standalone Cycles |

Replace `"auto"` with an image asset ID, film object ID or character ID to choose a specific input. Automatic targeting selects the first compatible input in scene order. Both Cycles providers require static set cubes or planes and a bound character stage. A missing input or an unavailable engine fails the job. The worker never substitutes a sample scene.

LOM clients use `intelligenceCatalog` and `intelligenceRun` with the project ID, revision and Kaiso program or selector and arguments. For example, the selector for the director is `nevaeh.directFilm`. The job pins the source commit. Read the completed receipt through `nevaeh.filmResult` and retrieve its listed files with `filmArtifact`.

## Integration test

From studio-desktop, run `python3 test/film-direction.py` with the full local film runtime. The suite creates temporary projects, invokes all registered commands, reimports takes, decodes a one-second clip and checks revision and project boundaries. It requires both Cycles providers. Run on the target Mac to verify the Mac binaries.
