#!/usr/bin/env python3
"""selftest.py - tests persistence, reuse, metadata, series linking, resolution rules, failure handling and export
with a STAND-IN sd-cli (tests/fake_sd.py). It needs no models and proves nothing about image quality or speed.
  python3 tests/selftest.py
"""
import json, os, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import assetlib  # noqa: E402

tmp = Path(tempfile.mkdtemp(prefix="chibi_selftest_"))
models, lib, count = tmp / "models", tmp / "library", tmp / "count.txt"
for rel in ["checkpoints/sd15.q8_0.gguf", "loras/lcm-lora-sdv1-5.safetensors", "clip_vision/clip_vision_h.f16.safetensors",
            "ipadapter/ip-adapter-plus_sd15.safetensors", "ipadapter/ip-adapter-plus-face_sd15.safetensors"]:
    p = models / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(os.urandom(4096) + rel.encode())
wrapper = tmp / "sd-cli"
wrapper.write_text('#!/bin/sh\nexec "%s" "%s" "$@"\n' % (sys.executable, ROOT / "tests" / "fake_sd.py")); wrapper.chmod(0o755)
ENV = dict(os.environ, CHIBI_MODELS=str(models), CHIBI_LIBRARY=str(lib), SD_CLI=str(wrapper), CHIBI_FAKE_COUNT=str(count))
ref = tmp / "ref.png"
import cv2, numpy as np
cv2.imwrite(str(ref), np.full((512, 512, 3), 120, np.uint8))
results = []


def still(*args, env=None):
    r = subprocess.run([sys.executable, str(ROOT / "still.py"), *args], capture_output=True, text=True, env=env or ENV, cwd=str(ROOT))
    return r.returncode, r.stdout + r.stderr


def calls(): return len(count.read_text().split()) if count.exists() else 0


def check(name, cond, detail=""):
    results.append(bool(cond)); print("%-5s %s%s" % ("OK" if cond else "FAIL", name, ("  -> " + detail) if (detail and not cond) else ""))


def assets(): return sorted(p for p in lib.glob("*/asset.json"))


# 1 text-to-image, 512x704 explicit, transparent
rc, out = still("gen", "--profile", "standard", "--width", "512", "--height", "704", "--transparent", "--seed", "5",
                "--studio-character-id", "char_123", "--tag", "Hero Look", "--outfit", "power_suit")
check("t2i 512x704 renders + persists", rc == 0 and len(assets()) == 1 and calls() == 1, out[-300:])
meta = json.loads(assets()[0].read_text())
d = assets()[0].parent
check("asset.json validates (internal)", assetlib.validate(meta) == [], str(assetlib.validate(meta)))
try:
    import jsonschema
    jsonschema.validate(meta, json.loads((ROOT / "schema/still-asset.schema.json").read_text())); check("asset.json validates (JSON Schema)", True)
except ImportError:
    print("SKIP  JSON Schema validation (pip install jsonschema to enable)")
except Exception as e:
    check("asset.json validates (JSON Schema)", False, str(e)[:300])
check("files on disk match recorded sha256", all(assetlib.sha256_file(d / e["path"]) == e["sha256"] for e in meta["files"].values()))
check("final.png is RGBA 512x704", meta["files"]["final"]["has_alpha"] and (meta["files"]["final"]["width"], meta["files"]["final"]["height"]) == (512, 704))
check("raw.png kept beside cut-out", "raw" in meta["files"] and (d / "raw.png").exists())
check("models have sha256 + role", {m["role"] for m in meta["models"]} == {"checkpoint", "lcm_lora"} and all(len(m["sha256"]) == 64 for m in meta["models"]))
check("seed/prompt/components recorded", meta["parameters"]["seed"] == 5 and "power_suit" in json.dumps(meta["prompt"]["components"]) and meta["prompt"]["positive"])
check("time + memory recorded", meta["execution"]["wall_seconds"] > 0 and meta["execution"]["peak_rss_mib"] > 0 and meta["execution"]["matte_seconds"] is not None)
check("studio fields", meta["studio"]["studio_character_id"] == "char_123" and "hero-look" in meta["studio"]["tags"] and "transparent" in meta["studio"]["tags"])
check("uuid is content-addressed", meta["uuid"] == assetlib.asset_uuid(meta["files"]["final"]["sha256"]))

# 2 identical request -> reuse, no second render
rc, out = still("gen", "--profile", "standard", "--width", "512", "--height", "704", "--transparent", "--seed", "5", "--outfit", "power_suit",
                "--studio-character-id", "char_123", "--tag", "Hero Look")
check("identical request reused (no re-render)", rc == 0 and "REUSED" in out and calls() == 1 and len(assets()) == 1, out[-200:])

# 3 --force keeps both
rc, out = still("gen", "--profile", "standard", "--width", "512", "--height", "704", "--transparent", "--seed", "5", "--outfit", "power_suit", "--force")
check("--force re-renders and preserves the original", rc == 0 and calls() == 2 and len(assets()) == 2 and any(".rerun-" in p.parent.name for p in assets()), out[-200:])

# 4 reference image: plus, then plus_face (separate requests)
rc, o1 = still("gen", "--profile", "preview", "--ref", str(ref), "--seed", "6")
rc2, o2 = still("gen", "--profile", "preview", "--ref", str(ref), "--seed", "6", "--ip-variant", "plus_face")
m_plus = [json.loads(p.read_text()) for p in assets() if json.loads(p.read_text())["parameters"].get("ip_variant") == "plus"]
m_face = [json.loads(p.read_text()) for p in assets() if json.loads(p.read_text())["parameters"].get("ip_variant") == "plus_face"]
check("IP-Adapter plus and plus_face both run, distinct assets", rc == 0 and rc2 == 0 and len(m_plus) == 1 and len(m_face) == 1 and m_plus[0]["uuid"] != m_face[0]["uuid"], o1[-150:] + o2[-150:])
check("reference image + origin stored", m_face and m_face[0]["references"][0]["origin"]["kind"] == "supplied_reference" and any(len(list(p.parent.glob("reference_1.png"))) for p in assets()))
check("face-tuned adapter recorded as a model", m_face and any(m["role"] == "ip_adapter_plus_face" for m in m_face[0]["models"]))

# 5 sheet: 2 outfits x 2 poses
before = len(assets())
rc, out = still("sheet", "--name", "demo", "--outfits", "painterly_blouse,power_suit", "--poses", "standing_hip,wave", "--profile", "preview", "--seed", "9", "--transparent")
sheet = [json.loads(p.read_text()) for p in assets() if (json.loads(p.read_text()).get("series") or {}).get("label") == "demo"]
anchor = [m for m in sheet if m["series"]["role"] == "anchor"]
variants = [m for m in sheet if m["series"]["role"] == "variant"]
check("sheet renders 4 assets", rc == 0 and len(sheet) == 4 and len(assets()) == before + 4, out[-300:])
check("variants point at the anchor", len(anchor) == 1 and len(variants) == 3 and all(v["series"]["anchor_uuid"] == anchor[0]["uuid"] for v in variants))
check("variant reference = anchor face crop", all(v["references"][0]["origin"]["kind"] == "anchor_face_crop" and v["references"][0]["origin"]["anchor_sha256"] == anchor[0]["files"]["final"]["sha256"] for v in variants))
check("same seed across the sheet", len({m["parameters"]["seed"] for m in sheet}) == 1)

# 6 resolution rules
rc1, o1 = still("gen", "--width", "500", "--height", "704", "--dry-run")
rc2, o2 = still("gen", "--width", "832", "--height", "1216", "--dry-run")
rc3, o3 = still("gen", "--width", "832", "--height", "1216", "--allow-large", "--dry-run")
check("resolution: non-multiple-of-8 rejected", rc1 == 2 and "multiples of 8" in o1, o1)
check("resolution: over max_side rejected unless --allow-large", rc2 == 2 and rc3 == 0, o2 + o3[-100:])

# 7 missing model -> clean failure, nothing persisted, no render
n_assets, n_calls = len(assets()), calls()
(models / "ipadapter/ip-adapter-plus_sd15.safetensors").rename(models / "ipadapter/hidden")
rc, out = still("gen", "--profile", "preview", "--ref", str(ref), "--seed", "77")
(models / "ipadapter/hidden").rename(models / "ipadapter/ip-adapter-plus_sd15.safetensors")
check("missing model: clean MISSING, no asset, no render", rc == 1 and "MISSING" in out and len(assets()) == n_assets and calls() == n_calls, out[-200:])

# 8 failure preserved
rc, out = still("gen", "--profile", "preview", "--seed", "78", env=dict(ENV, FAKE_SD_FAIL="1"))
fails = list((lib / "_failed").glob("*/run.json"))
check("failed run preserved (run.json + log), no asset", rc == 1 and len(fails) == 1 and (fails[0].parent / "generation.log").exists() and len(assets()) == n_assets, out[-200:])

# 9 export + verify
r = subprocess.run([sys.executable, str(ROOT / "export_manifest.py"), "--library", str(lib)], capture_output=True, text=True)
lines = (lib / "export" / "manifest.ndjson").read_text().splitlines()
uuids = {json.loads(l)["uuid"] for l in lines}
check("manifest: one record per uuid (reruns deduped)", r.returncode == 0 and len(lines) == len(uuids) and len(lines) == len({json.loads(p.read_text())["uuid"] for p in assets()}), r.stdout + r.stderr)
check("manifest records carry base_dir + full metadata", all("base_dir" in json.loads(l) and "models" in json.loads(l) for l in lines))
rv = subprocess.run([sys.executable, str(ROOT / "export_manifest.py"), "--library", str(lib), "--verify"], capture_output=True, text=True)
check("verify passes on intact library", rv.returncode == 0, rv.stdout)
(d / "final.png").write_bytes(b"corrupted")
rv = subprocess.run([sys.executable, str(ROOT / "export_manifest.py"), "--library", str(lib), "--verify"], capture_output=True, text=True)
check("verify detects corruption", rv.returncode == 1 and "CORRUPT" in rv.stdout, rv.stdout)

print("\n%d/%d passed" % (sum(results), len(results)))
sys.exit(0 if all(results) else 1)
