#!/usr/bin/env python3
"""chibirig - split a stylized full-body character image into rig-ready layers.

Pipeline: matte -> crop -> landmark snap -> exclusive part ownership with
tuck-under overlap -> eye/mouth hole fill -> layer PNGs -> depth -> rig.json
-> composite/debug/mesh/preview.

Python 3.8+ compatible. Requires: numpy, opencv-python-headless, Pillow.
Optional: rembg + onnxruntime (better matting).
Prints one JSON object on stdout when done; all logging goes to stderr.
"""
import argparse
import hashlib
import json
import os
import sys
import time

import cv2
import numpy as np
from PIL import Image

VERSION = "1.0.0"


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# --------------------------------------------------------------------------
# matting
# --------------------------------------------------------------------------
def matte_rembg(rgb, model):
    from rembg import remove, new_session
    out = remove(Image.fromarray(rgb), session=new_session(model))
    return np.array(out)[:, :, 3]


def matte_grabcut(rgb):
    h, w = rgb.shape[:2]
    s = min(1.0, 900.0 / max(h, w))
    small = cv2.resize(rgb, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    sh, sw = small.shape[:2]
    mask = np.zeros((sh, sw), np.uint8)
    rect = (int(sw * 0.02), int(sh * 0.01), int(sw * 0.96), int(sh * 0.98))
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(small, cv2.COLOR_RGB2BGR), mask, rect, bgd, fgd, 6, cv2.GC_INIT_WITH_RECT)
    a = np.where((mask == 1) | (mask == 3), 255, 0).astype(np.uint8)
    a = cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)
    return cv2.GaussianBlur(a, (0, 0), 1.2)


def matte_border(rgb):
    """Plain/gradient background: distance from border colour model in Lab, Otsu threshold."""
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    h, w = lab.shape[:2]
    b = max(4, int(min(h, w) * 0.02))
    ring = np.concatenate([lab[:b].reshape(-1, 3), lab[-b:].reshape(-1, 3),
                           lab[:, :b].reshape(-1, 3), lab[:, -b:].reshape(-1, 3)])
    med = np.median(ring, axis=0)
    d = np.linalg.norm(lab - med, axis=2)
    d8 = np.clip(d * 4, 0, 255).astype(np.uint8)
    _, th = cv2.threshold(d8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return cv2.GaussianBlur(th, (0, 0), 1.0)


def clean_alpha(a):
    """Drop specks, fill pinholes, tighten edge slightly."""
    a = a.astype(np.uint8)
    hard = (a > 127).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(hard, connectivity=8)
    total = hard.sum()
    keep = np.zeros_like(hard)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= max(64, 0.0005 * total):
            keep[lab == i] = 1
    # fill holes
    inv = (1 - keep).astype(np.uint8)
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv, connectivity=4)
    h, w = keep.shape
    for i in range(1, n2):
        x, y, ww, hh, area = st2[i]
        touches = x == 0 or y == 0 or x + ww == w or y + hh == h
        if not touches and area < 0.01 * total:
            keep[lab2 == i] = 1
    out = np.where(keep > 0, np.maximum(a, 200), 0).astype(np.uint8)
    out = np.where((keep == 0) & (a > 0), 0, out)
    # pull the edge in ~1.5px and re-soften: removes the old-background rim
    out = cv2.erode(out, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)), iterations=1)
    out = cv2.GaussianBlur(out, (0, 0), 0.9)
    # levels: crush the faint low-alpha skirt that carries background colour
    out = np.clip((out.astype(np.float32) - 70.0) * (255.0 / 150.0), 0, 255).astype(np.uint8)
    return out


def defringe(rgb, alpha):
    """Replace colour of semi-transparent edge pixels with colour from the solid interior."""
    core = (alpha >= 250).astype(np.uint8)
    core = cv2.erode(core, np.ones((3, 3), np.uint8), iterations=2)
    band = ((alpha > 0) & (core == 0)).astype(np.uint8) * 255
    band = cv2.dilate(band, np.ones((3, 3), np.uint8), iterations=1)
    if band.sum() == 0:
        return rgb
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    fixed = cv2.inpaint(bgr, band, 3, cv2.INPAINT_TELEA)
    return cv2.cvtColor(fixed, cv2.COLOR_BGR2RGB)


def load_character(path, matte, model):
    im = Image.open(path)
    has_alpha = im.mode in ("RGBA", "LA") or "transparency" in im.info
    rgba = im.convert("RGBA")
    arr = np.array(rgba)
    rgb, alpha = arr[:, :, :3], arr[:, :, 3]
    used = "input-alpha"
    if matte == "none" or (matte == "auto" and has_alpha and alpha.min() < 250 and alpha.max() > 5
                           and (alpha < 250).mean() > 0.02):
        pass
    else:
        order = {"auto": ["rembg", "grabcut"], "rembg": ["rembg"], "grabcut": ["grabcut"],
                 "border": ["border"]}[matte]
        alpha = None
        for m in order:
            try:
                if m == "rembg":
                    alpha = matte_rembg(rgb, model)
                elif m == "grabcut":
                    alpha = matte_grabcut(rgb)
                else:
                    alpha = matte_border(rgb)
                used = m
                break
            except Exception as e:  # noqa: BLE001
                log("matte %s unavailable: %s" % (m, str(e)[:120]))
        if alpha is None:
            raise RuntimeError("no matting backend worked (install rembg or opencv)")
    alpha = clean_alpha(alpha)
    rgb = defringe(rgb, alpha)
    return rgb, alpha, used


def crop_canvas(rgb, alpha, margin):
    ys, xs = np.where(alpha > 20)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    bw, bh = x1 - x0, y1 - y0
    H, W = bh + 2 * margin, bw + 2 * margin
    crgb = np.zeros((H, W, 3), np.uint8)
    ca = np.zeros((H, W), np.uint8)
    crgb[margin:margin + bh, margin:margin + bw] = rgb[y0:y1, x0:x1]
    ca[margin:margin + bh, margin:margin + bw] = alpha[y0:y1, x0:x1]
    return crgb, ca, (margin, margin, bw, bh)


# --------------------------------------------------------------------------
# geometry helpers
# --------------------------------------------------------------------------
class Space(object):
    def __init__(self, bbox):
        self.x0, self.y0, self.w, self.h = bbox

    def px(self, u, v):
        return self.x0 + u * self.w, self.y0 + v * self.h


def shape_mask(part, sp, shape_hw, centers):
    H, W = shape_hw
    m = np.zeros((H, W), np.uint8)
    if "polygon" in part:
        pts = np.array([sp.px(u, v) for u, v in part["polygon"]], np.float32)
        cv2.fillPoly(m, [np.round(pts).astype(np.int32)], 255)
    elif "ellipse" in part:
        e = part["ellipse"]
        cx, cy = centers[part["name"]]
        cv2.ellipse(m, (int(round(cx)), int(round(cy))),
                    (max(1, int(e["rx"] * sp.w)), max(1, int(e["ry"] * sp.h))), 0, 0, 360, 255, -1)
    return m


def snap_center(part, sp, rgb, alpha):
    e = part["ellipse"]
    cx, cy = sp.px(e["cx"], e["cy"])
    snap = part.get("snap")
    if not snap:
        return cx, cy
    rx, ry = e["rx"] * sp.w, e["ry"] * sp.h
    x0, x1 = int(cx - rx), int(cx + rx)
    y0, y1 = int(cy - ry * 0.9), int(cy + ry * 0.9)
    patch = rgb[y0:y1, x0:x1]
    if patch.size == 0:
        return cx, cy
    v = patch.max(axis=2)
    dark = (v < 90) & (alpha[y0:y1, x0:x1] > 200)
    if dark.sum() < 30:
        return cx, cy
    ys, xs = np.where(dark)
    nx, ny = x0 + xs.mean(), y0 + ys.mean()
    ms = snap.get("max_shift", 0.02)
    nx = min(max(nx, cx - ms * sp.w), cx + ms * sp.w)
    ny = min(max(ny, cy - ms * sp.h), cy + ms * sp.h)
    return nx, ny


def hair_model(rgb, alpha, sp, boxes, sigma):
    """Adaptive hair colour gate: Mahalanobis distance in Lab to hair samples
    (boxes are [u0,u1,v0,v1] in bbox-UV, e.g. crown + side strip)."""
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    sel = np.zeros(alpha.shape, bool)
    for u0, u1, v0, v1 in boxes:
        xa, xb = int(sp.x0 + u0 * sp.w), int(sp.x0 + u1 * sp.w)
        ya, yb = int(sp.y0 + v0 * sp.h), int(sp.y0 + v1 * sp.h)
        sel[max(ya, 0):yb, max(xa, 0):xb] = True
    samples = lab[sel & (alpha > 250)]
    if len(samples) < 200:
        return np.ones(alpha.shape, np.uint8) * 255
    mu = samples.mean(axis=0)
    cov = np.cov(samples.T) + np.eye(3) * 4.0
    inv = np.linalg.inv(cov)
    d = lab - mu
    md = np.sqrt(np.einsum("hwi,ij,hwj->hw", d, inv, d))
    return (md < sigma).astype(np.uint8) * 255


def keep_main_blob(m, close_px=27, rel=0.25):
    """Keep the largest component (and any >rel of it), close gaps, fill interior holes."""
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_px, close_px))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, k)
    n, lab, stats, _ = cv2.connectedComponentsWithStats((m > 0).astype(np.uint8), connectivity=8)
    if n <= 1:
        return m
    areas = stats[1:, cv2.CC_STAT_AREA]
    big = areas.max()
    out = np.zeros_like(m)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= rel * big:
            out[lab == i] = 255
    cs, _ = cv2.findContours(out, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    filled = np.zeros_like(out)
    cv2.drawContours(filled, cs, -1, 255, -1)
    return filled


def bleed(rgb, alpha, iters=6):
    """Spread solid colour outward so bilinear sampling never pulls in black/halo."""
    out = rgb.astype(np.float32)
    known = (alpha > 8).astype(np.float32)
    for _ in range(iters):
        num = cv2.blur(out * known[..., None], (5, 5))
        den = cv2.blur(known, (5, 5))[..., None]
        fill = num / np.maximum(den, 1e-4)
        miss = (known == 0)[..., None]
        out = np.where(miss, fill, out)
        known = np.maximum(known, (den[..., 0] > 0.01).astype(np.float32))
    return np.clip(out, 0, 255).astype(np.uint8)


# --------------------------------------------------------------------------
# main build
# --------------------------------------------------------------------------
def build(args):
    t0 = time.time()
    prof_path = args.profile
    if not os.path.isfile(prof_path):
        raise RuntimeError("profile not found: %s" % prof_path)
    prof = json.load(open(prof_path))
    if args.landmarks and os.path.isfile(args.landmarks):
        over = json.load(open(args.landmarks))
        pm = {p["name"]: p for p in prof["parts"]}
        for name, upd in over.items():
            if name in pm:
                pm[name].update(upd)
            else:
                log("landmarks override ignored (unknown part): %s" % name)

    rgb0, alpha0, used = load_character(args.input, args.matte, args.matte_model)
    rgb, alpha, bbox = crop_canvas(rgb0, alpha0, prof.get("canvas_margin", 24))
    H, W = alpha.shape
    sp = Space(bbox)
    log("matte=%s canvas=%dx%d bbox=%s" % (used, W, H, bbox))

    parts = sorted(prof["parts"], key=lambda p: p["z"])
    centers = {}
    for p in parts:
        if "ellipse" in p:
            centers[p["name"]] = snap_center(p, sp, rgb, alpha)

    hair_gate = hair_model(rgb, alpha, sp, prof.get("hair_samples", [[0, 1, 0, 0.10]]),
                           prof.get("hair_gate_sigma", 3.0))
    af = alpha.astype(np.float32) / 255.0

    # raw region masks (uint8 0/255)
    raw = {}
    for p in parts:
        if p.get("remainder"):
            m = (alpha > 127).astype(np.uint8) * 255
        else:
            m = shape_mask(p, sp, (H, W), centers)
            if p.get("gate") == "hair":
                m = cv2.bitwise_and(m, hair_gate)
            m = cv2.bitwise_and(m, (alpha > 127).astype(np.uint8) * 255)
            if p.get("gate") == "hair":
                m = keep_main_blob(m)
                m = cv2.bitwise_and(m, (alpha > 127).astype(np.uint8) * 255)
        raw[p["name"]] = m

    # exclusive ownership: highest z wins
    owner = -np.ones((H, W), np.int32)
    for i, p in enumerate(parts):
        owner[raw[p["name"]] > 0] = i
    zs = np.array([p["z"] for p in parts], np.int32)

    # hole fill for head: eyes + mouth replaced by inpainted skin
    holes = np.zeros((H, W), np.uint8)
    hole_names = []
    for p in parts:
        if p["name"] == "head":
            hole_names = p.get("hole_fill", [])
    for hn in hole_names:
        holes = cv2.bitwise_or(holes, cv2.dilate(raw[hn], np.ones((5, 5), np.uint8)))
    head_rgb = rgb
    if holes.any():
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        head_rgb = cv2.cvtColor(cv2.inpaint(bgr, holes, 7, cv2.INPAINT_TELEA), cv2.COLOR_BGR2RGB)

    out_dir = args.out
    layers_dir = os.path.join(out_dir, "layers")
    os.makedirs(layers_dir, exist_ok=True)

    layer_alpha = {}
    layer_meta = []
    for i, p in enumerate(parts):
        name = p["name"]
        own = (owner == i).astype(np.uint8) * 255
        if name == "head" and holes.any():
            # head keeps the (skin-filled) pixels under eyes/mouth so blink/talk never shows a hole
            own = cv2.bitwise_or(own, cv2.bitwise_and(holes, (alpha > 127).astype(np.uint8) * 255))
        if own.sum() == 0:
            log("WARN part '%s' owns no pixels - skipped (adjust profile/landmarks)" % name)
            continue
        ov = int(p.get("overlap", 0))
        reg = own.copy()
        if ov > 0:
            grown = cv2.dilate(own, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * ov + 1, 2 * ov + 1)))
            above = (zs[np.clip(owner, 0, None)] > p["z"]) & (owner >= 0)
            tuck = (grown > 0) & above & (alpha > 20)
            reg = np.where(tuck, 255, reg).astype(np.uint8)
        feather = float(p.get("feather", 1.2))
        reg_d = cv2.dilate(reg, np.ones((5, 5), np.uint8))
        soft = cv2.GaussianBlur(reg_d.astype(np.float32) / 255.0, (0, 0), feather)
        if p.get("remainder") or "ellipse" not in p:
            la = af * np.clip(soft, 0, 1)
        else:
            # eyes / mouth: soft elliptical falloff inside the ellipse only
            inner = cv2.GaussianBlur(reg.astype(np.float32) / 255.0, (0, 0), max(feather, 1.5))
            la = af * np.clip(inner * 1.4, 0, 1)
        src = head_rgb if name == "head" else rgb
        la8 = np.clip(la * 255, 0, 255).astype(np.uint8)
        layer_alpha[name] = (la8, src)

        ys, xs = np.where(la8 > 0)
        x0, x1, y0, y1 = max(xs.min() - 2, 0), min(xs.max() + 3, W), max(ys.min() - 2, 0), min(ys.max() + 3, H)
        col = bleed(src, la8)[y0:y1, x0:x1]
        rgba = np.dstack([col, la8[y0:y1, x0:x1]])
        fname = "%s.png" % name
        Image.fromarray(rgba, "RGBA").save(os.path.join(layers_dir, fname), optimize=True)
        layer_meta.append({"name": name, "bone": p["bone"], "file": "layers/" + fname,
                           "x": int(x0), "y": int(y0), "w": int(x1 - x0), "h": int(y1 - y0),
                           "z": p["z"], "depth": p.get("depth", 0.5)})

    # composite check (rest pose, painter's algorithm)
    comp = np.zeros((H, W, 3), np.float32)
    cacc = np.zeros((H, W), np.float32)
    for p in parts:
        if p["name"] not in layer_alpha:
            continue
        la8, src = layer_alpha[p["name"]]
        a = (la8.astype(np.float32) / 255.0)
        comp = src.astype(np.float32) * a[..., None] + comp * (1 - a[..., None])
        cacc = a + cacc * (1 - a)
    comp8 = np.clip(comp, 0, 255).astype(np.uint8)
    solid = alpha > 250
    err = np.abs(comp8.astype(np.int16) - rgb.astype(np.int16)).max(axis=2)
    mean_err = float(err[solid].mean())
    p99_err = float(np.percentile(err[solid], 99))
    Image.fromarray(np.dstack([comp8, np.clip(cacc * 255, 0, 255).astype(np.uint8)]), "RGBA").save(
        os.path.join(out_dir, "composite.png"))
    Image.fromarray(np.dstack([rgb, alpha]), "RGBA").save(os.path.join(out_dir, "source_matted.png"))
    log("rest-pose fidelity: mean err %.3f, p99 %.1f (0-255)" % (mean_err, p99_err))

    # depth (painter's order, per-part base + inflate)
    depth = np.zeros((H, W), np.float32)
    gain = args.depth_gain
    for p in parts:
        if p["name"] not in layer_alpha:
            continue
        la8, _ = layer_alpha[p["name"]]
        m = la8 > 127
        dt = cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5)
        if dt.max() > 0:
            dt = np.sqrt(dt / dt.max())
        d = p.get("depth", 0.5) + gain * dt
        depth = np.where(m, d, depth)
    depth = cv2.GaussianBlur(depth, (0, 0), 2.0)
    depth = np.where(alpha > 20, depth, 0)
    d8 = np.clip(depth / max(depth.max(), 1e-6) * 255, 0, 255).astype(np.uint8)
    Image.fromarray(d8, "L").save(os.path.join(out_dir, "depth.png"))

    # bones
    bones = []
    part_by_name = {p["name"]: p for p in parts}
    for b in prof["bones"]:
        pv = b["pivot"]
        if pv == "center":
            c = centers.get(b["name"])
            if c is None:
                e = part_by_name[b["name"]]["ellipse"]
                c = sp.px(e["cx"], e["cy"])
            px, py = c
        else:
            px, py = sp.px(pv[0], pv[1])
        bones.append({"name": b["name"], "parent": b["parent"], "pivot": [round(float(px), 2), round(float(py), 2)]})

    rig = {
        "format": "chibirig",
        "version": 1,
        "canvas": {"w": int(W), "h": int(H)},
        "bbox": {"x": int(bbox[0]), "y": int(bbox[1]), "w": int(bbox[2]), "h": int(bbox[3])},
        "transform_model": "world(b)=world(parent)*T(pivot+t)*R(deg,cw)*S(s)*T(-pivot); pivots absolute in canvas px, y down",
        "bones": bones,
        "parts": layer_meta,
        "animations": prof.get("animations", {}),
        "meta": {
            "tool": "lightek-chibirig " + VERSION,
            "profile": prof["name"],
            "source": os.path.basename(args.input),
            "source_sha256": hashlib.sha256(open(args.input, "rb").read()).hexdigest(),
            "matte": used,
            "rest_pose_mean_error": round(mean_err, 4),
            "rest_pose_p99_error": round(p99_err, 2),
            "seconds": round(time.time() - t0, 2),
            "landmarks_px": {k: [round(float(v[0]), 1), round(float(v[1]), 1)] for k, v in centers.items()},
        },
    }
    with open(os.path.join(out_dir, "rig.json"), "w") as f:
        json.dump(rig, f, indent=2)

    # debug overlay
    dbg = comp8.copy()
    palette = [(255, 0, 0), (0, 200, 255), (255, 200, 0), (0, 255, 120), (255, 0, 220), (120, 120, 255)]
    for i, p in enumerate(parts):
        if p["name"] not in layer_alpha:
            continue
        la8, _ = layer_alpha[p["name"]]
        cs, _ = cv2.findContours((la8 > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cv2.drawContours(dbg, cs, -1, palette[i % len(palette)], 2)
    for b in bones:
        cv2.circle(dbg, (int(b["pivot"][0]), int(b["pivot"][1])), 7, (255, 255, 255), -1)
        cv2.circle(dbg, (int(b["pivot"][0]), int(b["pivot"][1])), 7, (0, 0, 0), 2)
    Image.fromarray(dbg).save(os.path.join(out_dir, "debug.png"))

    if not args.no_mesh:
        write_obj(out_dir, depth, alpha, W, H, args.mesh_step, args.mesh_depth)
    write_preview(out_dir, rig)

    return {"ok": True, "out": out_dir, "parts": [m["name"] for m in layer_meta], "canvas": [int(W), int(H)],
            "matte": used, "rest_pose_mean_error": mean_err, "rest_pose_p99_error": p99_err,
            "seconds": round(time.time() - t0, 2)}


def write_obj(out_dir, depth, alpha, W, H, step, depth_scale):
    gx = np.arange(0, W + step, step).clip(0, W - 1)
    gy = np.arange(0, H + step, step).clip(0, H - 1)
    gx = np.unique(gx)
    gy = np.unique(gy)
    nx, ny = len(gx), len(gy)
    scale = 1.0 / H
    lines = ["# lightek-chibirig mesh (depth-displaced grid, alpha-cut)", "mtllib mesh.mtl", "o character"]
    for j, y in enumerate(gy):
        for x in gx:
            lines.append("v %.5f %.5f %.5f" % ((x - W / 2.0) * scale, (H / 2.0 - y) * scale,
                                              float(depth[y, x]) * depth_scale))
    for y in gy:
        for x in gx:
            lines.append("vt %.5f %.5f" % (x / float(W), 1.0 - y / float(H)))
    lines.append("usemtl character")
    solid = alpha > 100
    nfaces = 0
    for j in range(ny - 1):
        for i in range(nx - 1):
            c = [(gy[j], gx[i]), (gy[j], gx[i + 1]), (gy[j + 1], gx[i + 1]), (gy[j + 1], gx[i])]
            if all(solid[a, b] for a, b in c):
                a_ = j * nx + i + 1
                b_ = a_ + 1
                c_ = (j + 1) * nx + i + 2
                d_ = (j + 1) * nx + i + 1
                lines.append("f %d/%d %d/%d %d/%d" % (a_, a_, d_, d_, c_, c_))
                lines.append("f %d/%d %d/%d %d/%d" % (a_, a_, c_, c_, b_, b_))
                nfaces += 2
    with open(os.path.join(out_dir, "mesh.obj"), "w") as f:
        f.write("\n".join(lines) + "\n")
    with open(os.path.join(out_dir, "mesh.mtl"), "w") as f:
        f.write("newmtl character\nKd 1 1 1\nmap_Kd composite.png\nmap_d composite.png\n")
    log("mesh: %d verts, %d faces" % (nx * ny, nfaces))


def write_preview(out_dir, rig):
    tpl = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "preview", "preview.html")
    if not os.path.isfile(tpl):
        return
    html = open(tpl, encoding="utf-8").read().replace("/*__RIG_JSON__*/null", json.dumps(rig))
    with open(os.path.join(out_dir, "preview.html"), "w", encoding="utf-8") as f:
        f.write(html)


# --------------------------------------------------------------------------
# prep: lay a portrait photo into a full-body init canvas for img2img backends
# --------------------------------------------------------------------------
def prep(args):
    W, H = args.width, args.height
    im = Image.open(args.input).convert("RGB")
    canvas = Image.new("RGB", (W, H), tuple(int(x) for x in args.bg.split(",")))
    head_w = int(W * args.head_width)
    scale = head_w / float(im.width)
    sized = im.resize((head_w, int(im.height * scale)), Image.LANCZOS)
    x = (W - head_w) // 2
    y = int(H * args.head_top)
    canvas.paste(sized, (x, y))
    canvas.save(args.out)
    return {"ok": True, "out": args.out, "size": [W, H]}


def doctor(_args):
    info = {"python": sys.version.split()[0], "numpy": np.__version__, "cv2": cv2.__version__}
    try:
        import PIL
        info["pillow"] = PIL.__version__
    except Exception:  # noqa: BLE001
        info["pillow"] = None
    try:
        import rembg  # noqa: F401
        info["rembg"] = True
    except Exception:  # noqa: BLE001
        info["rembg"] = False
    return info


def main():
    ap = argparse.ArgumentParser(prog="chibirig.py")
    sub = ap.add_subparsers(dest="cmd")
    b = sub.add_parser("build")
    b.add_argument("input")
    b.add_argument("--out", required=True)
    b.add_argument("--profile", required=True)
    b.add_argument("--landmarks")
    b.add_argument("--matte", default="auto", choices=["auto", "rembg", "grabcut", "border", "none"])
    b.add_argument("--matte-model", default="u2net")
    b.add_argument("--depth-gain", type=float, default=0.25)
    b.add_argument("--mesh-step", type=int, default=12)
    b.add_argument("--mesh-depth", type=float, default=0.18)
    b.add_argument("--no-mesh", action="store_true")
    p = sub.add_parser("prep")
    p.add_argument("input")
    p.add_argument("--out", required=True)
    p.add_argument("--width", type=int, default=512)
    p.add_argument("--height", type=int, default=704)
    p.add_argument("--head-width", type=float, default=0.62)
    p.add_argument("--head-top", type=float, default=0.02)
    p.add_argument("--bg", default="200,200,200")
    sub.add_parser("doctor")
    args = ap.parse_args()
    try:
        if args.cmd == "build":
            os.makedirs(args.out, exist_ok=True)
            res = build(args)
        elif args.cmd == "prep":
            res = prep(args)
        elif args.cmd == "doctor":
            res = doctor(args)
        else:
            ap.print_help(sys.stderr)
            return 2
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": "%s: %s" % (type(e).__name__, e)}))
        return 1
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    sys.exit(main())
