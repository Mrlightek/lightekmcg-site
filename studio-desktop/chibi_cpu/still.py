#!/usr/bin/env python3
"""still.py - local, CPU-only still-image generation for Lightek Studio (SD1.5 via stable-diffusion.cpp).

  gen    one image: text-to-image, or reference-image (IP-Adapter) when --photo/--ref is given
  sheet  one anchor + variants over outfits x poses, identity carried by a face crop of the anchor

Every render is persisted to the asset library (default ./library, one directory per asset) with asset.json
(schema lightek.still-asset/1): model versions + sha256, seed, prompt + components, parameters, reference images,
wall/CPU seconds, peak RSS, machine, sd-cli build. An identical request is NOT re-rendered: the stored asset is reused
(--force renders again and keeps both). Nothing here manages characters; pass --studio-character-id to link an asset
to a Studio character (opaque string) and --tag to add tags. Nothing leaves the machine. Python >= 3.9.

  python still.py gen --profile preview  --outfit painterly_blouse --hair chestnut_curls --transparent
  python still.py gen --profile standard --width 512 --height 704 --photo me.jpg --ip-variant plus_face --transparent
  python still.py sheet --name havic --outfits painterly_blouse,power_suit --poses standing_hip,wave --transparent
"""
from __future__ import annotations
import argparse, glob, json, os, platform, shutil, subprocess, sys, tempfile, time, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import assetlib, prompt_kit, sysinfo  # noqa: E402

VERSION = (ROOT / "VERSION").read_text().strip() if (ROOT / "VERSION").exists() else "0"
CONFIG = json.loads((ROOT / "config.json").read_text())
SD_CLI = Path(os.environ.get("SD_CLI", ROOT / "bin" / "sd-cli"))
M = Path(os.environ.get("CHIBI_MODELS", ROOT / "models"))
from paths import asset_root

LIBRARY = asset_root()
PROFILES = CONFIG["profiles"]
METHOD, SCHEDULER, RNG = "euler_a", "discrete", "cuda"   # must match the var defaults in dgl/*.dgl
HASHES = assetlib.HashCache(M / ".hash_cache.json")


def first_existing(*paths):
    for p in paths:
        if Path(p).exists():
            return Path(p)
    return Path(paths[0])


DEFAULTS = {
    "ckpt": first_existing(M / "checkpoints/sd15.q8_0.gguf", M / "checkpoints/v1-5-pruned-emaonly.safetensors"),
    "lcm": M / "loras/lcm-lora-sdv1-5.safetensors",
    "vision": first_existing(M / "clip_vision/clip_vision_h.f16.safetensors", M / "clip_vision/clip_vision_h.safetensors"),
    "ipa": {"plus": M / "ipadapter/ip-adapter-plus_sd15.safetensors",
            "plus_face": M / "ipadapter/ip-adapter-plus-face_sd15.safetensors"},
}


# ----------------------------------------------------------------------------- helpers
def rel(p):
    p = Path(p)
    try:
        return str(p.resolve().relative_to(ROOT))
    except ValueError:
        return str(p.resolve())


def check_resolution(w, h, allow_large=False):
    if w % 8 or h % 8:
        raise ValueError("width/height must be multiples of 8 (got %dx%d); multiples of 64 are recommended" % (w, h))
    if max(w, h) > CONFIG["max_side"] and not allow_large:
        raise ValueError("%dx%d exceeds max_side=%d in config.json; pass --allow-large to override" % (w, h, CONFIG["max_side"]))
    if w % 64 or h % 64:
        print("note: %dx%d is not a multiple of 64; it will run but 64-multiples are the tested shape" % (w, h))


def physical_cores():
    if sys.platform == "darwin":
        try:
            return int(subprocess.run(["sysctl", "-n", "hw.physicalcpu"], capture_output=True, text=True).stdout)
        except Exception:
            pass
    return os.cpu_count() or 1


def run_measured(cmd, cwd, log_path):
    """(returncode, wall_s, cpu_s, peak_rss_mib). Peak RSS = the child's ru_maxrss from wait4 (counts touched mmap'd weights)."""
    t0 = time.monotonic()
    with open(log_path, "wb") as lf:
        p = subprocess.Popen(cmd, cwd=cwd, stdout=lf, stderr=subprocess.STDOUT)
        _, status, ru = os.wait4(p.pid, 0)
    p.returncode = os.waitstatus_to_exitcode(status)
    rss = ru.ru_maxrss / (1024 * 1024 if sys.platform == "darwin" else 1024)
    return p.returncode, round(time.monotonic() - t0, 2), round(ru.ru_utime + ru.ru_stime, 2), round(rss, 1)


def fmt(v):
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, float): return "%.4f" % v
    if isinstance(v, (list, tuple)): return json.dumps(list(v))
    return str(v)


def dgl_cmd(script, args, threads=None, max_ram=None, check=False):
    cmd = [str(SD_CLI), "-M", "dgl", "--script", str(ROOT / "dgl" / script)]
    for k, v in args.items():
        cmd += ["--dgl-arg", "%s=%s" % (k, fmt(v))]
    if threads: cmd += ["-t", str(threads)]
    if max_ram: cmd += ["--max-ram", str(max_ram)]
    if check: cmd += ["--check"]
    return cmd


def parse_loras(specs):
    paths, strengths = [], []
    for s in specs:
        p, _, st = s.partition("@")
        paths.append(Path(p)); strengths.append(float(st) if st else 0.8)
    return paths, strengths


def model_record(role, path, extra=None):
    path = Path(path)
    rec = {"role": role, "name": path.name, "path": rel(path), "sha256": HASHES.get(path), "size": path.stat().st_size,
           "repo": None, "revision": None, "licence": None, "derived_from": None}
    lock_f, derived_f = M / "models.lock.json", M / "derived.json"
    if lock_f.exists():
        for k, e in json.loads(lock_f.read_text()).items():
            if (ROOT / e["path"]).resolve() == path.resolve():
                rec.update(repo=e.get("repo"), revision=e.get("revision"),
                           licence=(e.get("licence_live") or {}).get("license"), manifest_id=k)
    if derived_f.exists():
        d = json.loads(derived_f.read_text()).get(rel(path))
        if d: rec["derived_from"] = d
    if extra: rec.update(extra)
    return rec


def build_info():
    f = ROOT / "bin" / "BUILD_INFO.json"
    bi = json.loads(f.read_text()) if f.exists() else {}
    return {"path": rel(SD_CLI), "sha256": HASHES.get(SD_CLI) if SD_CLI.exists() else None,
            "commit": bi.get("commit"), "build_info": bi}


def reuse(directory, meta):
    print("REUSED  %s  (identical request already rendered %s; --force to render again)" %
          (directory.name, meta["created_at"]))
    return {"ok": True, "reused": True, "asset_dir": directory, "uuid": meta["uuid"], "meta": meta}


def offline_match(library, recipe, dependencies, default_checkpoint):
    matches = {}
    for record in assetlib.iter_assets(library):
        meta = assetlib.read_asset(record)
        if not meta:
            continue
        try:
            parameters = meta["parameters"]
            saved = meta.get("reuse_recipe")
            if saved is None:
                # Original v1 receipts lack plain_hex; a flattened matte cannot be inferred safely.
                if "plain" in meta["files"]:
                    continue
                saved = {key: parameters.get(key) for key in
                         ("script", "seed", "width", "height", "steps", "method", "scheduler", "transparent",
                          "expect", "ip_strength")}
                saved.update(cfg=parameters.get("cfg_scale"), rng=parameters.get("rng_type"),
                             prompt=meta["prompt"]["positive"], negative=meta["prompt"]["negative"],
                             plain_hex=None, matte=(meta.get("matte") or {}).get("algorithm"),
                             ref_sha256=next((ref["sha256"] for ref in meta["references"] if ref["role"] == "identity"), None))
            if saved != recipe:
                continue
            models = {item["role"]: item for item in meta["models"]}
            if models.keys() != dependencies.keys():
                continue
            compatible = True
            for role, (path, strength) in dependencies.items():
                model = models[role]
                names = {path.name}
                if role == "checkpoint" and default_checkpoint and not path.is_file():
                    names.update(("sd15.q8_0.gguf", "v1-5-pruned-emaonly.safetensors"))
                if (model.get("name") not in names or model.get("strength") != strength or
                        (path.is_file() and HASHES.get(path) != model["sha256"])):
                    compatible = False
                    break
            if not compatible:
                continue
            if SD_CLI.is_file() and HASHES.get(SD_CLI) != meta["generator"]["sd_cli"]["sha256"]:
                continue
            matches[(meta["request_hash"], meta["uuid"])] = (record.parent, meta)
        except (OSError, TypeError, AttributeError, KeyError):
            continue
    return next(iter(matches.values())) if len(matches) == 1 else None


# ----------------------------------------------------------------------------- one render
def render(*, prompt, components, seed, profile, library=None, name="still", ref=None, ref_origin=None, ref_analysis=None,
           source_photo=None, ip_variant="plus", cfg=1.0, ip_strength=0.7, negative=None, ckpt=None, style_loras=(),
           threads=None, max_ram=None, steps=None, width=None, height=None, allow_large=False, transparent=False,
           plain_hex=None, expect="fullbody", dry_run=False, force=False, tags=(), studio_character_id=None,
           series=None, prompt_report=None):
    library = Path(library or LIBRARY)
    prof = dict(PROFILES[profile])
    if steps: prof["steps"] = steps
    if width: prof["width"] = width
    if height: prof["height"] = height
    check_resolution(prof["width"], prof["height"], allow_large)
    use_cfg = cfg > 1.0
    script = ("ipa" if ref else "t2i") + ("_cfg" if use_cfg else "") + ".dgl"
    neg = (negative or prompt_kit.NEGATIVE) if use_cfg else None
    ckpt_p = Path(ckpt) if ckpt else DEFAULTS["ckpt"]
    lp, ls = parse_loras(style_loras)
    lora_paths = [DEFAULTS["lcm"]] + lp
    ipa_p = DEFAULTS["ipa"][ip_variant]
    need = {"checkpoint": ckpt_p, "lcm_lora": DEFAULTS["lcm"]}
    for i, p in enumerate(lp, 1): need["style_lora_%d" % i] = p
    if ref: need.update(clip_vision=DEFAULTS["vision"], ip_adapter=ipa_p)

    def make_args(out_pattern):
        a = dict(weights=ckpt_p, lora_paths=[str(rel(p)) if Path(p).is_absolute() and str(p).startswith(str(ROOT)) else str(p) for p in lora_paths],
                 lora_strengths=[1.0] + ls, output_path=out_pattern, prompt=prompt, seed=seed, rng_type=RNG, method=METHOD,
                 scheduler=SCHEDULER, width=prof["width"], height=prof["height"], steps=prof["steps"])
        a["weights"] = str(ckpt_p)
        if use_cfg: a.update(negative_prompt=neg, cfg_scale=cfg)
        if ref: a.update(input_path=str(ref), vision_encoder_path=str(DEFAULTS["vision"]), ip_adapter_path=str(ipa_p), ip_strength=ip_strength)
        return a
    thr = threads or physical_cores()
    if dry_run:
        print(" ".join(map(str, dgl_cmd(script, make_args("library/.staging/<id>/render/r_%05d.png"), thr, max_ram)))); return {"ok": True, "dry_run": True}

    recipe = {"script": script, "prompt": prompt, "negative": neg, "seed": seed,
              "width": prof["width"], "height": prof["height"], "steps": prof["steps"],
              "cfg": cfg if use_cfg else 1.0, "method": METHOD, "scheduler": SCHEDULER, "rng": RNG,
              "ip_strength": ip_strength if ref else None, "ref_sha256": assetlib.sha256_file(ref) if ref else None,
              "transparent": transparent, "matte": assetlib.MATTE_VERSION if transparent else None,
              "plain_hex": plain_hex, "expect": expect}
    strengths = {"lcm_lora": 1.0, **{"style_lora_%d" % i: x for i, x in enumerate(ls, 1)}}
    dependencies = {("ip_adapter_" + ip_variant if role == "ip_adapter" else role): (Path(path), strengths.get(role))
                    for role, path in need.items()}
    missing = [(r, p) for r, p in need.items() if not Path(p).is_file()]
    if (missing or not SD_CLI.is_file()) and not force:
        match = offline_match(library, recipe, dependencies, ckpt is None)
        if match:
            return reuse(*match)
    if missing:
        for r, p in missing: print("MISSING %-12s %s" % (r, p))
        print("FAIL  required model files are missing (run fetch_models.py download/convert)")
        return {"ok": False, "error": "missing_models", "missing": [str(p) for _, p in missing]}
    if not SD_CLI.exists():
        print("MISSING %s (run bootstrap.sh)" % SD_CLI); return {"ok": False, "error": "missing_sd_cli"}

    models = [model_record("checkpoint", ckpt_p), model_record("lcm_lora", DEFAULTS["lcm"], {"strength": 1.0})]
    for i, (p, s) in enumerate(zip(lp, ls), 1): models.append(model_record("style_lora_%d" % i, p, {"strength": s}))
    if ref: models += [model_record("clip_vision", DEFAULTS["vision"]), model_record("ip_adapter_" + ip_variant, ipa_p)]
    sd = build_info()
    ref_sha = recipe["ref_sha256"]
    req = {"v": 1, **recipe, "models": {m["role"]: [m["sha256"], m.get("strength")] for m in models},
           "sd_cli_commit": sd["commit"], "sd_cli_sha256": sd["sha256"]}
    rh = assetlib.request_hash(req)
    existing = assetlib.find_existing(library, rh)
    if existing and not force:
        return reuse(existing, json.loads((existing / "asset.json").read_text()))
    failed = assetlib.find_failed(library, rh)
    if failed and not force:
        print("FAIL  identical request previously failed; use --force to retry:", failed)
        return {"ok": False, "error": "known_failed_request"}

    stage = library / ".staging" / ("%s_%d" % (rh[:16], os.getpid()))
    if stage.exists(): shutil.rmtree(stage)
    (stage / "render").mkdir(parents=True)
    args = make_args(str(stage / "render" / "r_%05d.png"))
    cmd = dgl_cmd(script, args, thr, max_ram)
    log = stage / "generation.log"
    rc, wall, cpu, rss = run_measured(cmd, str(ROOT), log)
    got = sorted(glob.glob(str(stage / "render" / "r_*.png")))
    if rc != 0 or not got:
        d = assetlib.preserve_failure(library, rh, {"returncode": rc, "wall_seconds": wall, "peak_rss_mib": rss, "command": cmd, "request": req, "machine": sysinfo.summary()}, log)
        shutil.rmtree(stage, ignore_errors=True)
        print("FAIL  rc=%s, failure preserved in %s" % (rc, d)); return {"ok": False, "error": "sd_cli_failed", "returncode": rc, "failed_dir": d}

    matte_info, matte_s = None, None
    shutil.move(got[0], stage / ("raw.png" if transparent else "final.png"))
    shutil.rmtree(stage / "render", ignore_errors=True)
    if transparent:
        import matte
        t0 = time.monotonic()
        matte_info = matte.cut_file(stage / "raw.png", stage / "final.png", plain_hex, expect)
        matte_s = round(time.monotonic() - t0, 2)
        if matte_info.get("plain_png"):
            os.rename(matte_info["plain_png"], stage / "plain.png"); matte_info["plain_png"] = "plain.png"
        matte_info["algorithm"] = matte.VERSION
    files = {"final": assetlib.file_entry(stage / "final.png", "final.png")}
    if transparent: files["raw"] = assetlib.file_entry(stage / "raw.png", "raw.png")
    if (stage / "plain.png").exists(): files["plain"] = assetlib.file_entry(stage / "plain.png", "plain.png")
    files["log"] = assetlib.file_entry(stage / "generation.log", "generation.log")
    refs = []
    if ref:
        shutil.copy2(ref, stage / "reference_1.png")
        r = {"role": "identity", "path": "reference_1.png", "sha256": ref_sha, "origin": ref_origin or {"kind": "supplied_reference"}, "analysis": ref_analysis}
        if source_photo:
            ext = Path(source_photo).suffix.lower() or ".img"
            shutil.copy2(source_photo, stage / ("source_photo" + ext)); r["source_stored"] = "source_photo" + ext
        refs.append(r)
    comp_tags = [assetlib.slug(str(components.get(k, {}).get("key") or "")) for k in ("outfit", "hair", "pose")]
    auto = [t for t in comp_tags if t and t != "still"] + [profile] + (["transparent"] if transparent else []) + (["ip-" + ip_variant] if ref else ["text-to-image"])
    uid = assetlib.asset_uuid(files["final"]["sha256"])
    meta = {
        "schema": assetlib.SCHEMA, "uuid": uid, "request_hash": rh, "created_at": assetlib.now_iso(),
        "rerun_of": existing.name if existing else None,
        "reuse_recipe": recipe,
        "generator": {"tool": "chibi_cpu", "version": VERSION, "sd_cli": sd, "python": platform.python_version()},
        "files": files, "models": models,
        "prompt": {"positive": prompt, "negative": neg, "negative_default": prompt_kit.NEGATIVE, "components": components,
                   "est_tokens": (prompt_report or {}).get("est_tokens"), "dropped": (prompt_report or {}).get("dropped", [])},
        "parameters": {"script": script, "profile": profile, "seed": seed, "width": prof["width"], "height": prof["height"], "steps": prof["steps"],
                       "cfg_scale": cfg if use_cfg else 1.0, "ip_strength": ip_strength if ref else None, "ip_variant": ip_variant if ref else None,
                       "method": METHOD, "scheduler": SCHEDULER, "rng_type": RNG, "transparent": transparent, "expect": expect},
        "references": refs,
        "execution": {"returncode": rc, "wall_seconds": wall, "cpu_seconds": cpu, "peak_rss_mib": rss, "matte_seconds": matte_s,
                      "threads": thr, "max_ram_arg": max_ram, "command": [str(c) for c in cmd]},
        "machine": sysinfo.summary(), "matte": matte_info, "series": series,
        "studio": {"asset_kind": "still_image", "mime_type": "image/png", "studio_character_id": studio_character_id,
                   "tags": sorted(set(auto + [assetlib.slug(t) for t in tags])), "suggested_name": name},
    }
    problems = assetlib.validate(meta)
    if problems:
        print("INTERNAL: metadata failed validation:", problems); shutil.rmtree(stage, ignore_errors=True)
        return {"ok": False, "error": "metadata_invalid", "problems": problems}
    (stage / "asset.json").write_text(json.dumps(meta, indent=2, default=str))
    dest = assetlib.commit_asset(library, name, rh, stage, rerun=bool(existing))
    warn = ("  WARN: " + "; ".join(matte_info["warnings"])) if matte_info and matte_info["warnings"] else ""
    print("OK  %s  %.1fs wall  peak RSS %.0f MiB  steps=%s %sx%s%s" % (dest.name, wall, rss, prof["steps"], prof["width"], prof["height"], warn))
    print("    final: %s" % (dest / "final.png"))
    return {"ok": True, "reused": False, "asset_dir": dest, "uuid": uid, "meta": meta}


# ----------------------------------------------------------------------------- CLI
def add_char_args(p):
    p.add_argument("--outfit", default="painterly_blouse")
    p.add_argument("--hair"); p.add_argument("--accessories"); p.add_argument("--skin"); p.add_argument("--eyes")
    p.add_argument("--expression", default="smile"); p.add_argument("--pose", default="standing_hip")
    p.add_argument("--bg", help="default: matte_gray with --transparent, else burgundy")
    p.add_argument("--subject", default="woman")
    p.add_argument("--style", default=prompt_kit.DEFAULT_STYLE, help="style tags; put your checkpoint/LoRA trigger word here")
    p.add_argument("--profile", choices=list(PROFILES), default="standard")
    p.add_argument("--width", type=int); p.add_argument("--height", type=int); p.add_argument("--steps", type=int)
    p.add_argument("--allow-large", action="store_true", help="allow a side above config.json max_side")
    p.add_argument("--cfg", type=float, default=1.0, help=">1.0 enables CFG + negative prompt (about 2x slower)")
    p.add_argument("--ip-variant", choices=["plus", "plus_face"], default="plus")
    p.add_argument("--ip-strength", type=float, default=0.7)
    p.add_argument("--ckpt"); p.add_argument("--style-lora", action="append", default=[], metavar="PATH[@STRENGTH]")
    p.add_argument("--threads", type=int); p.add_argument("--max-ram")
    p.add_argument("--transparent", action="store_true"); p.add_argument("--plain-hex")
    p.add_argument("--library", default=str(LIBRARY)); p.add_argument("--tag", action="append", default=[])
    p.add_argument("--studio-character-id", help="opaque Studio character id to store in the asset metadata")
    p.add_argument("--force", action="store_true", help="render again even if an identical request is already stored")
    p.add_argument("--dry-run", action="store_true")


def components_for(a, outfit, pose):
    bg = a.bg or ("matte_gray" if a.transparent else "burgundy")
    raw = {"style": a.style, "subject": a.subject, "outfit": outfit, "hair": a.hair, "pose": pose, "skin": a.skin, "eyes": a.eyes,
           "accessories": a.accessories, "expression": a.expression, "bg": bg}
    groups = {"outfit": "outfits", "hair": "hair", "pose": "poses", "skin": "skin", "eyes": "eyes", "accessories": "accessories",
              "expression": "expressions", "bg": "backgrounds"}
    comps = {k: {"key": v, "text": prompt_kit.pick(groups[k], v) if k in groups else v} for k, v in raw.items() if v}
    prompt, rep = prompt_kit.build_prompt(outfit=outfit, hair=a.hair, accessories=a.accessories, bg=bg, skin=a.skin, eyes=a.eyes,
                                          expression=a.expression, subject=a.subject, pose=pose, style=a.style)
    return comps, prompt, rep


def common(a):
    return dict(profile=a.profile, library=a.library, cfg=a.cfg, ip_strength=a.ip_strength, ip_variant=a.ip_variant, ckpt=a.ckpt,
                style_loras=a.style_lora, threads=a.threads, max_ram=a.max_ram, steps=a.steps, width=a.width, height=a.height,
                allow_large=a.allow_large, transparent=a.transparent, plain_hex=a.plain_hex, dry_run=a.dry_run, force=a.force,
                tags=a.tag, studio_character_id=a.studio_character_id,
                expect="portrait" if (a.pose == "portrait" or a.profile == "portrait") else "fullbody")


def prep_ref(photo):
    import photo_prep
    from PIL import Image
    sha = assetlib.sha256_file(photo)
    rgb = photo_prep.load_rgb(photo); box = photo_prep.detect_face(rgb)
    ref = ROOT / "work" / ("ref_%s.png" % sha[:12]); ref.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(photo_prep.square_crop(rgb, box)).save(ref)
    pal = photo_prep.palette(rgb, box)
    if not pal.get("face_found"): print("note: no face detected, used centre-top crop (check %s)" % ref)
    elif pal.get("suggest_skin"): print("palette suggestion (not applied): skin=%s hair=%s" % (pal["suggest_skin"], pal.get("suggest_hair_color")))
    return ref, {"kind": "user_photo_crop", "source_filename": Path(photo).name, "source_sha256": sha}, pal


def cmd_gen(a):
    ref = origin = analysis = None
    if a.photo: ref, origin, analysis = prep_ref(a.photo)
    elif a.ref: ref = Path(a.ref); origin = {"kind": "supplied_reference", "source_filename": ref.name, "source_sha256": assetlib.sha256_file(ref)}
    comps, prompt, rep = components_for(a, a.outfit, a.pose)
    seed = a.seed if a.seed is not None else int(time.time()) % 2**31
    print("prompt (~%d tok est): %s" % (rep["est_tokens"], prompt))
    r = render(prompt=prompt, components=comps, seed=seed, name=a.name or a.outfit, ref=ref, ref_origin=origin, ref_analysis=analysis,
               source_photo=a.photo if (a.photo and a.store_source_photo) else None, prompt_report=rep, **common(a))
    if r.get("uuid"):
        print("STUDIO_ASSET", json.dumps({"uuid": r["uuid"], "reused": r["reused"]}))
    return 0 if r.get("ok") else 1


def cmd_sheet(a):
    run_id = "%s-%d-%s" % (assetlib.slug(a.name), a.seed if a.seed is not None else 0, time.strftime("%Y%m%dT%H%M%S"))
    seed = a.seed if a.seed is not None else int(time.time()) % 2**31
    outfits = [x for x in a.outfits.split(",") if x]; poses = [x for x in a.poses.split(",") if x]
    jobs = [(o, p) for o in outfits for p in poses]
    ref0 = origin0 = analysis0 = None
    if a.photo: ref0, origin0, analysis0 = prep_ref(a.photo)
    anchor_uuid = anchor_face = anchor_sha = None; ok_all = True
    for i, (o, p) in enumerate(jobs):
        comps, prompt, rep = components_for(a, o, p)
        series = {"run_id": run_id, "label": a.name, "index": i, "count": len(jobs), "role": "anchor" if i == 0 else "variant",
                  "anchor_uuid": anchor_uuid, "outfit": o, "pose": p}
        if i == 0:
            r = render(prompt=prompt, components=comps, seed=seed, name="%s-%s-%s" % (a.name, o, p), ref=ref0, ref_origin=origin0,
                       ref_analysis=analysis0, source_photo=a.photo if (a.photo and a.store_source_photo) else None,
                       prompt_report=rep, series=series, **common(a))
            if a.dry_run: continue
            if not r.get("ok"): return 1
            anchor_uuid = r["uuid"]
            import photo_prep
            from PIL import Image
            d = Path(r["asset_dir"]); src = d / ("raw.png" if (d / "raw.png").exists() else "final.png")
            rgb = photo_prep.load_rgb(src); box = photo_prep.detect_face(rgb)
            anchor_face = ROOT / "work" / ("anchor_%s.png" % anchor_uuid[:12]); anchor_face.parent.mkdir(exist_ok=True)
            Image.fromarray(photo_prep.square_crop(rgb, box)).save(anchor_face)
            anchor_sha = r["meta"]["files"]["final"]["sha256"]
            if box is None: print("note: face not detected in anchor, centre-top crop used (%s)" % anchor_face)
        else:
            if a.dry_run: anchor_face = anchor_face or Path("work/anchor_<uuid>.png")
            series["anchor_uuid"] = anchor_uuid
            r = render(prompt=prompt, components=comps, seed=seed, name="%s-%s-%s" % (a.name, o, p), ref=anchor_face,
                       ref_origin={"kind": "anchor_face_crop", "anchor_uuid": anchor_uuid, "anchor_sha256": anchor_sha},
                       prompt_report=rep, series=series, **common(a))
            ok_all = ok_all and bool(r.get("ok"))
    return 0 if ok_all else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("gen"); add_char_args(g)
    g.add_argument("--photo"); g.add_argument("--ref", help="already-cropped reference image (skips photo prep)")
    g.add_argument("--store-source-photo", action="store_true", help="also copy the original photo into the asset directory (default: only its sha256 + filename)")
    g.add_argument("--seed", type=int); g.add_argument("--name")
    s = sub.add_parser("sheet"); add_char_args(s)
    s.add_argument("--name", required=True); s.add_argument("--outfits", required=True); s.add_argument("--poses", default="standing_hip")
    s.add_argument("--photo"); s.add_argument("--store-source-photo", action="store_true"); s.add_argument("--seed", type=int)
    a = ap.parse_args()
    for flag in ("photo", "ref"):
        p = getattr(a, flag, None)
        if p and not Path(p).is_file():
            print("MISSING --%s file: %s" % (flag, p)); return 2
    try:
        return {"gen": cmd_gen, "sheet": cmd_sheet}[a.cmd](a)
    except ValueError as e:
        print("ERROR:", e); return 2


if __name__ == "__main__":
    sys.exit(main())
