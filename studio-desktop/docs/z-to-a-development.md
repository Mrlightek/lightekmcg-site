# Z→A development in Lightek Studio

Z→A is the founder's outcome-driven variation of test-driven development. Start with the successful, observable result and work back through its dependencies to the user's first input. This applies to Studio, LOM, Kaiso and Nevaeh.

## Development sequence

1. Specify the output, its quality requirements and how to inspect it. Write the acceptance test before changing the producer.
2. Trace the required input of the final operation to the preceding output. Describe revision, format, units and the editable structure the next operation consumes.
3. Follow the chain to a saved asset, project input or a creator capable of producing it. Where a producer is missing, build or extend it and test its output against the consumer.
4. Assemble the same chain in the Studio interface, Kaiso and Nevaeh. Use the existing canonical project, asset and operation contracts.
5. Validate the entire available input graph before beginning expensive work. Resolve ambiguity through a selection or an authored mapping. Keep errors actionable and preserve the editable source.
6. Execute the complete workflow on the target platform. Inspect the actual output and record the source, settings, provider and verification result. Only claim the outcomes that were exercised.

## Examples

For motion transfer, the desired result is independently editable animation which moves the intended joint through the expected positions. Work backward from the evaluated motion channel, through the joint map and source rest coordinates, to the original keyed rig. The motion producer exports named channels, time keys, interpolation and source rest points. A missing joint requires a mapping or an explicit omission. Independent authoring and source preservation are covered by the rig acceptance tests.

For captured 2D and 2.5D cutout motion, the desired result is a complete set of independently editable artwork joints evaluated on the scene clock. The capture emits named rotation tracks. The consumer resolves every animated role, existing joint and supported timeline interval before constructing replacement keys. Missing or unsupported roles require authoring the matching independent layers or selecting a compatible motion. The acceptance test samples both arms at their expected angles and checks that incomplete inputs leave the source unchanged.

For a delivery chunk, begin with the encoded video's expected frame count, resolution and audio. The encoder requires a render source and an audio decision. The renderer requires the configured worker, shot range and the exact media inputs. The queue validates saved input bytes and checks worker configuration before scheduling, and verifies the source digests again before starting the worker.

For timeline editing, start with the exact rendered source frames selected by the final cut. Split and move operations preserve the source range, validate the edit against the scene capacity, and reject out-of-bounds rendered frames before writing changes. Imported timeline ranges use the same media bounds. The test exercises a split, a move and the resulting picture selection, including a deliberate picture gap.

For Kaiso, start with the returned document. Walk the declared ports to all source nodes and resolve the saved object or project revisions before evaluation. Derived results become available through the typed graph. The composition preview continues to evaluate the real operations and requires a receipt before applying the result.

## Run the acceptance suite

From studio-desktop:

    python3 test/run_z_to_a.py

This suite includes saved-project, recipe graph, asset metadata, dependency validation, independent layer motion, skeletal retargeting, dialogue and export preparation, reusable assembly resolution, native request preparation and actual FFmpeg delivery checks.

The suite uses FFmpeg, Node.js and the configured film runtime (NumPy and Pillow for preview tests). The suite does not constitute a verification of the 14 native engines. Run the existing film provider exercises on each supported host and execute the applicable production recipes. A dependency graph or valid input does not establish the artistic quality or successful execution of every recipe. For an additional browser exercise, the existing runtime asset test accepts --browser in a full Studio installation.

## Authoring and delivery contracts

An editable facial performance needs its exact mouth, eye and head variant artwork on the target rig. Capture validates the source and independent pose keys, and installation validates the destination before committing. Geometry editing owns its coordinate inputs and only accepts real tool operations with valid selections. Its output is exercised through Studio's native mesh draw-packet producer.

For music, the goal is the actual stereo master and isolated stems. Resolve the selected clips, decode the underlying recordings and selected instrument takes, and verify source ranges before creating the offline audio context. Invalid audio edits must preserve the previous editable session. The browser acceptance uses real Web Audio rendering, a sampled instrument, 24-bit WAV output and independently animated canvas pixels.

LPI review planning now validates the actual review worker's required Artistry document, picture edit, plate, visible stage, rig/cloth, timed dialogue and selected audio sources. It checks generic review runtime imports before allocating a render job. Worker and launcher share the same preflight rules. Delivered audio must decode and match the expected scene clock at 48 kHz stereo. Human artistic approval, rights and publication remain explicit, separate gates.

The default acceptance runner includes the existing mesh, rig, camera, character, creative composition, music, rhythm, motion effects and project regression suites. For actual media and 17 local non-Cycles/non-realtime review recipes:

    python3 test/run_z_to_a.py --browser --recipes

The browser exercise requires Playwright and a local Chromium installation (or `LTK_CHROMIUM`). The recipe exercise requires the configured film Python with NumPy, Pillow, OpenCV, Skia, OCIO, OTIO and OIIO, plus FFmpeg/FFprobe and Node.js. The recipe test builds a selected dialogue take using the existing LMMI producer, then verifies the actual artifacts and revision ownership. These are review-resolution outputs. They do not establish the full native-engine build, artistic quality, rights clearance, delivery-profile masters or acceptance on Intel macOS Big Sur. The Linux Actions workflow runs both the regular and extended acceptance paths.

## Native review renderer selection

A Cycles recipe defaults to standalone Cycles. It only uses the optional hosted provider when the saved film scene explicitly selects `cycles-host`; it never silently replaces standalone with the host. Before a generic recipe or UHD review allocates a job, Studio checks the selected provider in the configured worker interpreter, the imported libraries used by that path, and any required sparse-volume runtime. A missing runtime is an actionable repair requirement, not a failed production render. The saved scene must provide valid rigged character geometry and supported set geometry. The hosted integration fixture opts into that provider explicitly; its results are not standalone evidence.

The dedicated speaking-portrait path additionally checks the local anatomy OBJ, morphs, skin weights, wardrobe and complexion source files, OpenSubdiv geometry output, and actual OIDN filter output before generating a take. The portrait editor provides a renderer choice: native standalone is the default and the optional host must be selected explicitly. Delivery verification decodes the final 4K and portrait media, not just their container metadata; portrait performance resamples the 24 kHz authoring dialogue to a stereo 48 kHz delivery track. Artistic review and rights remain separate from technical compliance.

Provider readiness follows the project’s selected Cycles implementation: a hosted probe cannot satisfy a standalone requirement. Multi-provider stages are only marked provider-probed when every required library has passed. The browser acceptance path also exercises the portrait renderer selector, verifies that it persists in LOM, and checks the Kaiso handoff.

Registry acceptance uses an appropriate saved input for each function rather than running all local-analysis selectors against the same project. The HTTP test deliberately rejects an incomplete portrait project and exercises a valid LBI → LMMI handoff on a separate portrait revision.

## Lightek Wish-Driven Development (WDD): actual native production

The founder's Z→A method is **Lightek Wish-Driven Development**. A wish is a
user-observable successful outcome, not a new function name or a passing mock.
Define the artifact and its acceptance conditions first. Walk back from it to
the edit/encode/render/pose/material/geometry/voice/authoring inputs; build the
missing producers and verify their outputs. Execute forward on that immutable
revision. Record observed provider, dependency and delivery evidence; do not
mark a wish complete if any producer or actual output is missing.

For the production wishes:

| Wish | Required evidence |
| --- | --- |
| Standalone CPU Cycles works | Pinned source builds, binary SHA-256, native 16×16 EXR probe, valid scene graphs and decoded PNG/EXR from that executable, no hosted fallback. |
| Granny speaks and remains editable | Original Artistry source and LBI → LMMI handoff; anatomical independently editable rig and expression tracks; matching 2160×3840 portrait and 1920×1080 performance; decoded 24 fps, stereo 48 kHz, distinct frames, matching delivery hashes and revised LOM take. |
| A screenplay becomes an episode | Saved script and selected renderer; complete preconstructed validated shots and speech; native physics, topology, materials, pose and volume results; editable LOM/OTIO cut; decoded 1920×1080 24 fps master, continuous frame ranges and 48 kHz stereo. |

The standalone renderer is the default. An explicitly selected optional host
can be useful for diagnosis, but cannot satisfy the standalone wish. Mitsuba
is an independent native provider for establishing and volume shots; it is
not a substitute for selected Cycles coverage. The episode receipts report
only providers actually used, not every installed engine. Held animation
samples (e.g. the example's 6 poses/s) are not 24 unique poses/s.

Scratch admission is calculated from the actual synthesized PCM length,
requested pixel dimensions, held exposures, and the selected renderer's
working plates instead of a fixed 6 GiB. The production worker checks again
before rendering; this is a conservative admission estimate rather than a
claim of measured peak memory. Portrait recovery validates matching saved
scene, rig poses and render assets and only restores standalone display plates
whose completed checksums and decoded dimensions match.

The separate `Studio native production wishes` CI workflow builds the pinned
native renderer and geometry helper without a Blender host, independently
exercises all required native producers, runs both actual production jobs
through Kaiso and LOM publication, and uploads the real delivered media,
editable sources, provider results and digests. A failed job uploads diagnostics
but never a fabricated delivery. Linux runner evidence does not establish
Intel macOS Big Sur compatibility; the managed runtime still needs its actual
Big Sur install and on-device acceptance. Artistic likeness, voice, and release
approval remain human-review gates even when technical delivery passes.
