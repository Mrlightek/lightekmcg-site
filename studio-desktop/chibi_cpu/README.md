# chibi_cpu 1.0.0 - local still-image generation for Lightek Studio

CPU-only SD 1.5 via stable-diffusion.cpp (MIT). No CUDA, no paid API, no cloud at inference. Stills only: rigging,
depth, animation and character/wardrobe management stay in Studio. See INSTALL.md for macOS Big Sur setup.

    still.py            gen / sheet                  generate + persist (library/<asset>/)
    assetlib.py         persistence, hashing, uuid, request-hash reuse, validation (files only, no database)
    export_manifest.py  library -> manifest.ndjson/json, --verify
    fetch_models.py     list / inspect / download / convert / verify   (live licence + sha256 checks)
    check.py            static checks and the generation ladder (t2i -> plus -> plus_face)
    bootstrap.sh        CPU-ISA detection, pinned sd.cpp build, python venv
    dgl/*.dgl           the four generation scripts (validated with sd-cli --check)
    prompt_kit.py wardrobe.json photo_prep.py matte.py sysinfo.py config.json schema/ patches/ tests/

## Library layout (per asset)
    library/<request_hash16>_<name>/  asset.json  final.png  raw.png  plain.png?  reference_1.png?  generation.log
    library/_failed/<ts>_<hash16>/    run.json  generation.log        (failed runs are kept, never imported)
asset.json (lightek.still-asset/1) records: uuid + request_hash; generator and sd-cli (binary sha256, commit, flags);
every model used (role, path, sha256, size, repo, revision, licence, derived_from source hash); prompt (positive,
negative, resolved components with their wardrobe keys, token estimate, dropped parts); parameters (script, profile,
seed, size, steps, cfg, IP strength/variant, sampler); references (stored copy, sha256, origin: user-photo crop /
anchor-face crop / supplied; original photo only hashed unless --store-source-photo); execution (return code, wall
seconds, CPU seconds, peak RSS MiB from wait4, matte seconds, threads, exact command); machine; matte report/warnings;
series (sheet run, role, anchor uuid); studio (asset_kind, mime_type, studio_character_id, tags).

## Reuse
`request_hash` covers everything that determines the pixels (prompt, seed, size, steps, sampler, model sha256s, LoRA
strengths, reference sha256, IP strength, sd-cli commit/binary hash, matte algorithm). Same request -> `REUSED`, no render.

## Identity across outfits and poses
`sheet` renders an anchor, crops its face, and feeds that crop to IP-Adapter for every other outfit x pose with the same
seed and identical character inputs. `--ip-variant plus_face` selects the face-tuned adapter. Likeness vs. prompt freedom:
`--ip-strength` 0.5-0.8.

## Status
Tested with a stand-in sd-cli (tests/selftest.py, 27 checks, 28 with `pip install jsonschema`): persistence, reuse, --force, metadata validation (internal +
JSON Schema), series linking, resolution rules, missing-model and failed-run handling, export, corruption detection.
`sd-cli --check` passed for all four .dgl scripts on a Linux -O0 build. NOT yet tested anywhere: real inference (image
quality, identity consistency, speed, memory), the Big Sur build, macOS CPU-flag detection, Hugging Face inspect/download.
