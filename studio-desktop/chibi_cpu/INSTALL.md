# Install - macOS Big Sur 11 (Intel), no GPU, no network at inference time

Network is needed only for: cloning stable-diffusion.cpp (GitHub), `pip install` (PyPI), and model downloads
(Hugging Face). Generation itself is fully offline. Disk: plan on ~8 GB free (4.3 GB SD1.5 download + 2.5 GB CLIP-H
download + converted copies + build tree).

## 0. Prerequisites (once)
1. Command Line Tools: `xcode-select --install`. If Software Update says nothing is available for Big Sur, download
   "Command Line Tools for Xcode 13.x" from developer.apple.com/download/all (Apple ID required).
2. Python 3.9-3.12 from python.org (not Apple's 3.8 and not required to be the default). Check: `python3 --version`.
   The pins in requirements.txt were chosen from PyPI wheel tags for Big Sur: NumPy 1.26.4, opencv-python-headless
   4.9.0.80 (newer opencv wheels need macOS 12+), Pillow 10.x.
3. Nothing else: bootstrap.sh installs cmake from a pip wheel if cmake >= 3.16 isn't present.

## 1. Unpack and build
    unzip lightek-chibi_cpu-1.0.0.zip && cd chibi_cpu
    bash bootstrap.sh --detect-only      # shows your CPU's real instruction support + the flags it will use
    bash bootstrap.sh                    # venv, pinned stable-diffusion.cpp build, dgl --check of the 4 scripts
Use `bash bootstrap.sh` (zip extraction may drop the executable bit). Expect a long compile on a 2013 laptop; it is
unmeasured. With <12 GiB RAM the build applies patches/vocab_slim.cpp (SD1.5 does not need the other tokenizers);
`--full-vocab` opts out. No AVX2 (Early-2013 Ivy Bridge) still builds but will be slow; use `--profile preview`.

## 2. Models (verified downloads)
    .venv/bin/python fetch_models.py inspect                       # live licence + file list + sha256; downloads nothing
    .venv/bin/python fetch_models.py download --accept-licenses
    .venv/bin/python fetch_models.py convert                       # q8_0 GGUF + f16 CLIP-H; records source hashes in models/derived.json
`inspect` reads the licence from each model card at the time you run it; read them (OpenRAIL carries use restrictions).

## 3. Verify, one operation at a time
    .venv/bin/python check.py                  # files, dgl --check, self-tests (no inference)
    .venv/bin/python check.py --ops --stop     # text-to-image first, then IP-Adapter plus, then plus_face; time + RSS per rung
    .venv/bin/python tests/selftest.py         # persistence/reuse/export tests with a stand-in sd-cli (needs no models)
Keep the `--ops` output: it is the first real measurement of time and memory on this machine.

## 4. Generate
    .venv/bin/python still.py gen --profile standard --transparent --outfit painterly_blouse --hair chestnut_curls \
        --accessories turquoise_pendant --skin brown --eyes brown --studio-character-id <StudioCharId> --tag hero
    .venv/bin/python still.py gen --profile standard --photo me.jpg --ip-variant plus_face --transparent
    .venv/bin/python still.py sheet --name havic --outfits painterly_blouse,power_suit --poses standing_hip,wave --transparent
Resolution: `--profile preview|standard|hq|portrait` or `--width/--height` (multiples of 8, 64 recommended; 512x704 is the
standard full-body size; `max_side` in config.json guards runaway sizes, `--allow-large` overrides).

## 5. Assets and import into Studio
Everything lands in `library/` (override with `CHIBI_LIBRARY=/path` or `--library`). One directory per asset:
`asset.json` (schema `schema/still-asset.schema.json`), `final.png`, `raw.png`, `reference_1.png`, `generation.log`.
    .venv/bin/python export_manifest.py            # library/export/manifest.ndjson, one record per asset uuid
    .venv/bin/python export_manifest.py --verify   # re-hash every stored file
Identical requests are never re-rendered (the stored asset is returned); `--force` renders again and keeps both.
uuid = content-addressed (uuid5 of final.png sha256), so repeated imports are idempotent. This package stores no
characters or wardrobes; `studio.studio_character_id` and tags are opaque values Studio owns.

## Troubleshooting
- Build killed / "Killed: 9" while compiling: close other apps, re-run `bash bootstrap.sh --slim-vocab`.
- `MISSING models/...`: run the download and convert steps; `still.py` refuses to start with missing files and persists nothing.
- Out of memory while generating: `--profile preview`, close apps, try `--max-ram 3` (passed to sd-cli), lower `--threads`.
- Face not detected: the crop falls back to centre-top and says so; pass a tighter photo or `--ref` with your own 512x512 crop.
