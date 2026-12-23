# Lightek Runtime 1

Open **Assets**, select a saved Studio project and choose a tile. Add it to a prompt or assign a project keyword. Try “Nia and Carter push in for 2 seconds then red armchair warm pull back.” Review shots, resolve each question and choose MP4. Still accepts one shot. Export the preview to keep it. Recent renders show receipts, not durable video files.

The catalog reads four supplied images, sixteen crops from the existing chair atlas, 24 surface recipes and eligible artwork from the latest 200 LII records. Surface tiles show swatches. Rendering uses the generated base texture as a plate. Artwork with reference ancestry is excluded. New artwork can be made in Images and named here. Aliases are scoped to one project in the Studio SQLite database. Removing a keyword does not delete an asset. Aliases are references, not training or publication grants. Render receipts contain resolved keys and hashes, not prompt text or media. Neither table travels in portable project exports yet.

## Scope

The resolver chooses the longest exact token phrase up to eight words, then checks for conflicts and reports missing terms. A typed camera or color command is distinct from an asset. A free-form keyword labels a visual, never a rig, motion or verified identity. When Nevaeh cannot perform an action, revise the prompt instead of labeling a still with an action. This is a 2D shot compositor. It fits one plate and up to three cutouts, applies camera moves or color adjustments, then cuts at 24 fps. Up to eight shots of one to six whole seconds each, 1280 × 720. No speech, performance synthesis, semantic blocking, automatic wardrobe changes or audio mixing. Portraits are full plates. Nia and Carter are cutouts.

## Execution

By default Studio calls the CPU renderer on the host. FFmpeg with libx264 is required. The authenticated Studio endpoint is POST /api/runtime. It supports projects, catalog, thumbnail, map, remove, plan, render and health. A render must include the digest returned by plan. Project images and procedural surfaces always render in the desktop process. Only built-in shot keys and settings travel to a configured worker. There is no automatic cloud fallback.

Build the worker from studio-desktop using Python 3.10+ with the original web assets present. The deterministic archive includes only the standard-library worker, asset manifest and five allowed files. The worker requires Python 3.10+ and FFmpeg on its host. This process serves asset renders, not other Studio subsystems.

```bash
python3 runtime/package.py worker.pyz
python3 -I worker.pyz --self-test
export LIGHTEK_RUNTIME_TOKEN="$(python3 -c 'import secrets;print(secrets.token_hex(32))')"
export LIGHTEK_RUNTIME_PORT=8791
python3 -I worker.pyz
```

Launch Studio from an environment with the same token and port. The client only connects to 127.0.0.1. To use an owned Linux host, provision the secret separately and forward its loopback port through an authenticated private tunnel. Never expose the plain HTTP listener to the Internet. Unset LIGHTEK_RUNTIME_PORT to resume native execution. The authenticated worker endpoint is POST /v1/jobs with schema lightek.runtime/1. The health operation reports the built-in count. Render accepts a bounded list of shot objects, never shell commands, filesystem paths, imported data or arbitrary URLs.

For an optional container, run the following instead of launching worker.pyz. The script stages just the archive and Dockerfile. Use the same token setup above.

```bash
bash runtime/build.sh
docker run --rm --read-only --tmpfs /tmp:rw,nosuid,nodev,size=256m --cpus=2 --memory=2g -p 127.0.0.1:8791:8791 -e LIGHTEK_RUNTIME_TOKEN lightek/runtime:1
```

Run python3 test/runtime_assets.py --browser with the Studio dependencies, Playwright, Chromium, FFmpeg and ffprobe. The tests create temporary projects and exercise local and loopback worker renders, project isolation, unknown terms, stale plans, authorization and actual browser playback. The container build is a separate test.
