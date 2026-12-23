# Image Studio on desktop

Save a project in the Studio object library. Choose Images in the toolbar, select that project and open Nevaeh · Model library. Use Find & verify models to start setup. The [Mac build](lii.md) provisions the pinned engine. Project registration verifies the engine and checkpoint digests plus machine-specific probe receipts. Refresh evidence older than 30 days using the strict probe described there.

Compose a scene or illustration at 384 × 512 or 512 × 512, then generate. Select an artwork to edit it. Reference intake accepts PNGs up to 4 MB and 4,194,304 pixels. To condition a generation, check Use selected image. Inputs are padded. Redraw strength in this view is 45%. Cancel discards late results at commit. A running CPU process may still finish. Reopening the gallery picks up queued work and recovers expired leases after 40 minutes.

Install depth model is optional. It downloads [Depth Anything V2 Small ONNX](https://huggingface.co/onnx-community/depth-anything-v2-small) at a fixed revision and ONNX Runtime 1.19.2 into the user's Studio directory. The installer pins CPython 3.12 wheels for macOS 11 universal2 and Linux x86-64 and film Python with NumPy, SciPy and Pillow. It verifies the weights and runs CPU inference before switching. Relative depth produces an image with nearer regions brighter. No physical scale or hidden surfaces are recovered.

## Local API

POST JSON through Studio's authenticated /api/lii/operations route. Use catalog to enumerate all 39 operations, their Kaiso aliases and required fields. Each operation takes project (saved object ID), operation, args, optional requestId for retry, expectedRevision, mode, confirmed and dryRun. The operation inspector submits manual requests. Use Selected record to copy a pin. See film/lii_v1/schemas for argument types. This is a local dispatcher. Registering aliases here does not add syntax to a separate compiler.

- generate.create accepts top-level prompt, seed, steps, width and optionally reference (a pin) and strength. Studio selects the active model, stores prompt bytes in the vault and pins the CPU recipe. Replay requests the same recipe without guaranteeing identical pixels.
- reference.ingest takes top-level image (PNG data URL), consent set to local-storage, and args.purpose. Studio assigns the consent ID. Private bytes and prompts live in SQLite outside portable project history. Anyone with access to the database or backups may be able to read them. Revocation removes unshared source bytes from the live vault and blocks dependent previews. Derived bytes, prompts, revisions and backups may persist.
- edit operations accept source and automatically use the CPU processor. Inpaint takes top-level maskValues as row-major bytes. It fills from nearby pixels. Outpaint reflects borders, relight applies a gradient, matte flood-fills the top-left background, restore sharpens, denoise uses median filtering and upscale uses Lanczos capped at 1024. These are deterministic edits.
- camera accepts a calibrated camera object. Use its returned pin with dimensional.handoff and an optional relative depth digest from Selected record. The result is a handoff record. No geometry or video is built. Environment, style, cast and material operations manage records and dependencies.
- evaluation.run requires technical set to not_run and empty measurements. Studio checks PNG integrity. evaluation.correct accepts candidates containing only pin, with iterations and cost. It uses aligned portrait comparisons and requires a single linked reference. Likeness needs human review.
- The desktop service defaults to artist. LIGHTEK_LII_ROLE selects a local process role from the permissions registry. This is a single-user workflow control. It does not isolate users sharing an OS account. Review requires a separate reviewer identity. Model install, verify and repair require librarian, manual confirmation and empty args. They use the pinned setup and real probes. Quarantine and activation apply to this project queue. The earlier Look & Cast preview path is independent.
- Storage consent never grants training, publication or external processing rights. Publication fails closed without LAI clearance. Export returns a record list only. Dataset and adapter contracts do not train weights. External edit is a permission check and cannot send anything here.

Run python3 test/image_studio.py --browser with Playwright and Chromium to test the local API, jobs, browser and revocation on synthetic data. No live model is required for that test.


## Choosing a model

Find & verify models runs one background setup for the selected project. Closing Images leaves the worker running until Studio exits. Checks run serially with project rendering. Setup may take several minutes on CPU. Cached weights are reused. Run setup again to refresh receipts, retry a failed download or update the public candidate list.

The local catalog is versioned with Studio. A public Hub search retrieves metadata for image and video candidates. Tags alone cannot establish eligibility. Candidates shown for review have no installation path until the adapter, terms, digest and functional probe are added. No prompts, images, training records or project names go into search requests.

| Task | Supported weights | Selection |
| --- | --- | --- |
| Text and reference images | [SD 1.5](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5) | Default for references and 9–40 steps |
| Text drafts | [LCM SD 1.5 adapter](https://huggingface.co/latent-consistency/lcm-lora-sdv1-5) | 4–8 steps with a valid probe and no preference for standard |
| Relative depth | [Depth Anything Small](https://huggingface.co/onnx-community/depth-anything-v2-small) | Depth action |
| Intermediate frames | [RIFE 4.9](https://huggingface.co/edgetools/rife) | Motion panel, two distinct keyframes |

Use Motion to set a starting artwork, select the second artwork and render. The preview contains both endpoints and 11 interpolated frames at 24 fps. Save MP4 writes a local H.264 clip. The model expects similar compositions and modest motion. It cannot invent a performance from text or a single still. No remote inference or fallback runs.

The accelerated adapter uses a separate probe and a pinned digest in the queued recipe. A missing adapter before submission selects standard SD. A missing adapter during replay blocks the accelerated recipe. The probe verifies actual tensor application and image output. It does not rate the art. Look & Cast's earlier preview path stays separate.

## Learning from Lightek work

Both actions require manual confirmation on an original local generation in the selected project. Imports, reference-conditioned images and edits are ineligible.

- Approve draft casts one vote per distinct output for the sampler used. Auto prefers the sampler with more approved drafts, with verified LCM winning ties. Force standard allows a direct comparison. Remove vote reverses the example.
- Approve & learn stores RGB sums and counts for 16 luminance bins. Apply learned color fits a tint curve from the approved examples and creates another artwork. Forget frame removes the statistics for future fits. Existing renders remain.

These project-local tables store no training image bytes. No weights are uploaded, fine-tuned or shared between projects. Approval is an ownership attestation by the user. Review upstream model terms separately before distribution.

Run python3 test/lii_library.py for offline checks. With the library installed, python3 test/lii_library.py --live uses a fresh temporary project, generates a CPU draft, learns and removes a color example, and verifies the interpolated clip with ffprobe.
