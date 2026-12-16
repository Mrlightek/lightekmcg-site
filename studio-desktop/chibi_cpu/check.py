#!/usr/bin/env python3
"""check.py - verify each operation independently, in order, with OK / MISSING / FAIL per item.

  python check.py                # static: host, files, models, dgl --check, matte + prompt self-tests (no weights, no inference)
  python check.py --ops          # + the generation ladder (needs models): t2i preview -> t2i 512x704 -> IP-Adapter preview -> IP-Adapter 512x704 -> cut-out
  python check.py --ops --stop   # stop at first failure
Each ladder step reports wall-clock seconds and peak RSS measured on THIS machine. Step N is only meaningful if N-1 passed.
"""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import sysinfo  # noqa: E402

RES = []


def rep(status, what, extra=""):
    RES.append((status, what)); print("%-7s %s%s" % (status, what, ("  " + extra) if extra else ""), flush=True)


def static(a):
    s = sysinfo.summary()
    print("host: %s | %s | isa=%s | %s cores | %.1f GiB RAM" % (s["cpu"], s["arch"], ",".join(s["isa"]), s["cores"], s["ram_gib"]))
    if s["ram_gib"] and s["ram_gib"] < 7.5: print("note: <8 GiB RAM; use --profile preview and close other apps")
    import still
    for f in ["assetlib.py", "export_manifest.py", "schema/still-asset.schema.json", "config.json", "dgl/t2i.dgl", "dgl/t2i_cfg.dgl", "dgl/ipa.dgl", "dgl/ipa_cfg.dgl", "wardrobe.json", "prompt_kit.py", "photo_prep.py", "matte.py"]:
        rep("OK" if (ROOT / f).exists() else "MISSING", f)
    flat = [("ckpt", still.DEFAULTS["ckpt"]), ("lcm", still.DEFAULTS["lcm"]), ("vision", still.DEFAULTS["vision"]),
            ("ipa plus", still.DEFAULTS["ipa"]["plus"]), ("ipa plus_face", still.DEFAULTS["ipa"]["plus_face"])]
    rep("OK" if still.SD_CLI.exists() else "MISSING", still.rel(still.SD_CLI))
    for k, p in flat:
        p = Path(p); rep("OK" if p.exists() else "MISSING", still.rel(p), "(%.2f GiB)" % (p.stat().st_size / 2**30) if p.exists() else "")
    if still.SD_CLI.exists():
        import subprocess
        for sc in ("t2i", "t2i_cfg", "ipa", "ipa_cfg"):
            r = subprocess.run(still.dgl_cmd(sc + ".dgl", {}, check=True), cwd=ROOT, capture_output=True, text=True)
            rep("OK" if r.returncode == 0 else "FAIL", "dgl/%s.dgl --check" % sc, "" if r.returncode == 0 else (r.stdout + r.stderr).strip()[-300:])
    else:
        rep("SKIPPED", "dgl --check (no bin/sd-cli)")
    # prompt kit
    import prompt_kit
    p, r = prompt_kit.build_prompt(outfit="painterly_blouse", hair="chestnut_curls", accessories="turquoise_pendant", bg="matte_gray", skin="brown", eyes="brown")
    rep("OK" if not r["dropped"] and r["est_tokens"] <= r["budget"] else "FAIL", "prompt_kit full prompt", "(~%d tok, dropped=%s)" % (r["est_tokens"], r["dropped"]))
    # matte on a synthetic render: plain gray backdrop, dark-clothed figure
    import numpy as np, matte
    h, w = 704, 512; img = np.full((h, w, 3), 190, np.uint8)
    import cv2
    cv2.ellipse(img, (256, 150), (90, 110), 0, 0, 360, (150, 100, 70), -1)       # head
    cv2.rectangle(img, (170, 250), (342, 480), (200, 60, 60), -1)                # torso
    cv2.rectangle(img, (190, 480), (322, 660), (35, 35, 40), -1)                 # dark legs
    rgba, m = matte.cutout(img)
    a_ = rgba[..., 3] > 127; truth = np.zeros((h, w), bool); truth[40:660, 170:342] |= True
    inter = (a_ & truth).sum() / max(1, a_.sum())
    rep("OK" if not m["warnings"] and 0.10 < m["coverage"] < 0.5 and inter > 0.9 else "FAIL", "matte synthetic figure", "(coverage %.2f, warnings=%s)" % (m["coverage"], m["warnings"]))


def ladder(a):
    """Each rung is an independent operation, run in this order: text-to-image first, then the standard IP-Adapter,
    then the face-tuned IP-Adapter. Every render is persisted to library/ (force=True so timings are fresh, originals kept)."""
    import still, photo_prep, prompt_kit
    from PIL import Image
    work = ROOT / "work"; work.mkdir(exist_ok=True)
    comps = {"outfit": {"key": "painterly_blouse"}, "hair": {"key": "chestnut_curls"}, "pose": {"key": "standing_hip"}}
    prompt, prep = prompt_kit.build_prompt(outfit="painterly_blouse", hair="chestnut_curls", accessories="turquoise_pendant",
                                           bg="matte_gray", skin="brown", eyes="brown", pose="standing_hip")
    ref = None
    rungs = [("t2i preview 320x448", "preview", None, False), ("t2i standard 512x704", "standard", None, True),
             ("ip-adapter plus preview", "preview", "plus", False), ("ip-adapter plus 512x704", "standard", "plus", True),
             ("ip-adapter plus_face preview", "preview", "plus_face", False), ("ip-adapter plus_face 512x704", "standard", "plus_face", True)]
    for tag, prof, variant, cut in rungs:
        if variant and ref is None:
            rep("SKIPPED", tag, "(no anchor image from the text-to-image rung)"); continue
        r = still.render(prompt=prompt, components=comps, seed=7, profile=prof, name="check-" + tag.replace(" ", "-"), ref=ref if variant else None,
                         ref_origin={"kind": "anchor_face_crop", "source": "check.py"} if variant else None, ip_variant=variant or "plus",
                         transparent=cut, force=True, tags=["check"], prompt_report=prep)
        if r.get("ok"):
            m = r["meta"]["execution"]
            rep("OK", tag, "%.1fs wall, peak RSS %.0f MiB  [%s]" % (m["wall_seconds"], m["peak_rss_mib"], r["asset_dir"].name))
            if ref is None:
                d = Path(r["asset_dir"]); src = d / ("raw.png" if (d / "raw.png").exists() else "final.png")
                rgb = photo_prep.load_rgb(src); box = photo_prep.detect_face(rgb)
                ref = work / "check_anchor_face.png"; Image.fromarray(photo_prep.square_crop(rgb, box)).save(ref)
            if cut and r["meta"].get("matte"):
                w = r["meta"]["matte"]["warnings"]; rep("OK" if not w else "WARN", "cut-out (%s)" % tag, "; ".join(w) or "no warnings")
        else:
            rep("FAIL", tag, str(r.get("error")))
            if a.stop: break


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ops", action="store_true"); ap.add_argument("--stop", action="store_true")
    a = ap.parse_args(); static(a)
    if a.ops: ladder(a)
    bad = [w for s, w in RES if s in ("FAIL", "MISSING")]
    print("\n%d checks, %d FAIL/MISSING" % (len(RES), len(bad)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
