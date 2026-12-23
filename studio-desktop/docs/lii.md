# Local image previews

Open Film & Television → Look & Cast → Create → Shelly standard → Generate locally. Enter a description or reuse the character description. The seed and steps control variation and sampling work. Use 256×320 for composition drafts or 384×512 for a larger preview. Check Use selected reference locally to condition on the current image, fit without cropping and pad with light grey. Leaving the box unchecked keeps the image out of the request. The paid illustration action is separate.

## Build and verify

Run `bash macos/Build-Lightek-Studio.command` from studio-desktop. On first build this downloads the SD 1.5 checkpoint (approximately 4.27 GB) and pinned sources, then runs two local probes before activation. Review the [model card and license](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5) before building. Use `--skip-lii` to opt out or provision a custom model first. The film-only switch does not suppress LII.

Later builds check binary and model digests and reuse evidence tied to that runtime, platform and adapter. Missing or outdated evidence triggers new probes. The normal build warns and keeps the editor available on failure. `--require-all` forces both renders and fails the build if verification fails. Use `python3 -m film.lii_setup --strict` to verify LII independently.

## Create a local portrait

Choose Create → Add reference. Expand Shelly standard → Generate locally → Finish → Shelly · illustrated portrait. Describe the subject's age, features, hair and clothing in Image direction. Set Redraw between 25% and 75%. Try 32% for closer resemblance or the default 46% for more illustration. Generate preview compares the reference and result. The app fits the photo to a square canvas and blends its colour distribution toward opaque pixels sampled from the approved artwork. Studio supplies an illustration prompt and uses a lower denoising strength to retain more of the input. This is a single still. Check likeness and the visible framing before saving. A cropped photo does not supply an animation-ready full body. The separate paid editor requires its own confirmation.

## Manual provisioning from studio-desktop

Use Python 3, curl, tar, CMake 3.16+ and a C++17 toolchain. Allow space for the weights, source archives, build tree and a second runtime during upgrades. The low-memory profile uses a serial CPU build, two inference threads, single-pass VAE decoding, a single render per server and a 30 minute timeout per image. Peak memory and Intel macOS 11 support still need measurement. The optional engine is independent of film maintenance.

Review the [SD 1.5 model card and license](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5) before choosing the multi-GB download.

    bash film/install-lii.sh --download-sd15

Alternatively supply an absolute path and its trusted SHA-256 digest for a compatible single-file checkpoint.

    bash film/install-lii.sh /absolute/path/model.safetensors YOUR_SHA256

Both commands fetch pinned stable-diffusion.cpp and ggml source archives over HTTPS and check SHA-256 before extraction. Installation copies weights into a private runtime, builds the CPU CLI, exercises both generation modes and replaces ~/.lightek-studio/lii/current atomically after PNG checks. Old runtimes remain on disk. To undo a change while Studio is closed, point current back to the previously verified runtime directory. Avoid deleting a runtime in use. Launch Studio under the same OS user. The local path uses no API key or cloud fallback.

## Review and tests

Save PNG exports the visible preview. On a flat background, raise Background removal to remove connected pixels similar to the top left corner. Inspect edges, then choose Use as illustrated actor. Review the layer cuts before adding the actor. Opaque scenes, cropped faces and complex backgrounds may require manual preparation. The model receives a prompt and optionally one initial image. It has no trained Shelly style adapter or guaranteed identity lock.

Run python3 test/lii.py for service checks. LS_LII_LIVE=1 python3 test/lii.py also runs inference twice with the installed model. Probe receipts identify the model, engine, settings and PNG checksum. Source pixels and prompts live in temporary files during inference. Studio removes those files on normal completion and handled errors and strips ancillary PNG chunks before returning the preview. Existing project reference storage and downloaded files follow their own retention rules. Local configuration digests detect changed files, not a compromised OS account.

## Private portraits and review

In Look & Cast → Create → Shelly standard → Generate locally, choose **Choose private photo** instead of the project reference picker. This input is held in the panel and only sent to Studio's local generation and review routes. Selecting a private photo takes precedence over an existing project reference. **Clear private photo** resets the private preview and unchecks source conditioning. This does not erase earlier projects, downloaded files or saved actors. Saving or casting a derived portrait can expose recognizable details. The paid editor has no access to this picker.

Select **Shelly · illustrated portrait**. With automatic restoration enabled, Studio compares the new render with the aligned source before the palette transformation. The local film worker measures lost and displaced luminance detail at two scales. It tries up to four blends of generated shading and edge-preserving source detail, retaining the lowest measured error and stopping on regression or sufficient improvement. The preview can contain source-derived pixels. The measurement favors centered portraits and fades toward the frame edges. Reframe off-center subjects first. It cannot certify identity, determine biological age or grant approval. Confirm likeness yourself. Review the matte before the 15-part cut.

This implements a bounded local variant of LII 1.0 evaluation.correct. Scores are calculated by the worker. The synchronous route accepts only paired PNG previews and one-use local review intent. It stores no evaluation in LOM. No vault, permission service, training, publishing or acceptance of client-supplied verdicts is implied. The original generation checksum covers the uncorrected render. The review response supplies a separate digest for the corrected PNG.
