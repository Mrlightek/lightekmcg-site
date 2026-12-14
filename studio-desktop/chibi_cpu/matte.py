#!/usr/bin/env python3
"""matte.py - cut the character out of a plain-backdrop render -> transparent RGBA PNG for Studio.

CPU-only (OpenCV GrabCut seeded from the border-colour model). Designed for the plain flat backdrops that
still.py asks for (bg 'matte_gray' etc). It is NOT a learned matting model: fine hair strands and
backdrop-coloured clothing are its weak spots, so a report with warnings is written next to every cut-out.

  python matte.py --in out/x_raw.png --out out/x.png [--also-plain "#808080"]
"""
from __future__ import annotations
import argparse, json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from assetlib import MATTE_VERSION as VERSION


def _largest_components(binary, keep_ratio=0.01):
    n, lab, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if n <= 1:
        return binary
    areas = stats[1:, cv2.CC_STAT_AREA]
    big = areas.max()
    keep = np.zeros_like(binary)
    for i, a in enumerate(areas, start=1):
        if a >= big * keep_ratio:
            keep[lab == i] = 255
    return keep


def _fill_holes(binary):
    h, w = binary.shape
    inv = cv2.bitwise_not(binary)
    flood = inv.copy()
    mask = np.zeros((h + 2, w + 2), np.uint8)
    for seed in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        if flood[seed[1], seed[0]] == 255:
            cv2.floodFill(flood, mask, seed, 0)
    holes = flood  # whatever remains of inv is enclosed by the figure
    # only fill holes that are small relative to the figure (avoid filling the gap between arm and torso)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(holes, connectivity=8)
    out = binary.copy()
    fig = max(1, int((binary > 0).sum()))
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < 0.004 * fig:
            out[lab == i] = 255
    return out


def _backdrop_model(lab, ring):
    """Least-squares quadratic surface per Lab channel fitted on the border ring -> per-pixel backdrop estimate.
    Handles vignettes/gradients that a single median colour cannot."""
    h, w = ring.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = xx / w - 0.5, yy / h - 0.5
    basis = np.stack([np.ones_like(x), x, y, x * x, y * y, x * y, x ** 3, y ** 3], axis=-1)   # h,w,8
    A = basis[ring]
    est = np.empty_like(lab)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A, lab[..., c][ring], rcond=None)
        est[..., c] = basis @ coef
    return est


def cutout(rgb, iters=6, expect="fullbody"):
    h, w = rgb.shape[:2]
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    b = max(4, int(0.03 * min(h, w)))
    ring = np.zeros((h, w), bool)
    ring[:b], ring[-b:], ring[:, :b], ring[:, -b:] = True, True, True, True
    est = _backdrop_model(lab, ring)
    dist = np.linalg.norm(lab - est, axis=2)
    rd = dist[ring]
    t_bg = float(np.median(rd) + 3.0 * 1.4826 * np.median(np.abs(rd - np.median(rd)))) + 3.0
    med = np.median(lab[ring], axis=0)

    mask = np.full((h, w), cv2.GC_PR_FGD, np.uint8)
    mask[dist < t_bg] = cv2.GC_PR_BGD
    mask[ring] = cv2.GC_BGD
    # prior: the figure is a roughly central column; do not let near-backdrop colours there default to background
    band = (slice(int(h * 0.08), int(h * 0.97)), slice(int(w * 0.34), int(w * 0.66)))
    sub = mask[band]
    sub[sub == cv2.GC_PR_BGD] = cv2.GC_PR_FGD
    core = dist[band] > t_bg * 2.0
    sub[core] = cv2.GC_FGD

    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    cv2.grabCut(bgr, mask, None, bgd, fgd, iters, cv2.GC_INIT_WITH_MASK)
    binary = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    binary = cv2.morphologyEx(binary, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    binary = _largest_components(binary)
    binary = _fill_holes(binary)
    binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    core_m = cv2.erode(binary, np.ones((3, 3), np.uint8))
    alpha = cv2.GaussianBlur(core_m, (0, 0), 1.1)
    interior = cv2.erode(binary, np.ones((7, 7), np.uint8))
    band_px = ((alpha > 0) & (interior == 0)).astype(np.uint8) * 255
    fg = cv2.inpaint(bgr, band_px, 3, cv2.INPAINT_TELEA)
    rgba = np.dstack([cv2.cvtColor(fg, cv2.COLOR_BGR2RGB), alpha])

    ys, xs = np.where(binary > 0)
    warns = []
    cov = float((binary > 0).mean())
    if cov < 0.05: warns.append("figure covers <5% of frame: backdrop model probably failed")
    if cov > 0.85: warns.append("figure covers >85% of frame: backdrop model probably failed")
    if len(ys):
        fig_h = (ys.max() - ys.min() + 1) / h
        if expect == "fullbody" and fig_h < 0.75:
            warns.append("figure is only %d%% of frame height for a full-body render: legs/feet likely lost" % round(fig_h * 100))
        if ys.max() >= h - 2: warns.append("figure touches bottom edge: feet may be cropped")
        if ys.min() <= 1: warns.append("figure touches top edge: head/hair may be cropped")
        if xs.min() <= 1 or xs.max() >= w - 1: warns.append("figure touches a side edge")
    rep = {"coverage": round(cov, 3), "backdrop_lab_median": [round(float(v), 1) for v in med],
           "backdrop_tolerance": round(t_bg, 1), "warnings": warns,
           "bbox_xyxy": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(ys) else None}
    return rgba, rep


def cut_file(src, dst, plain_hex=None, expect="fullbody"):
    rgb = np.array(Image.open(src).convert("RGB"))
    rgba, rep = cutout(rgb, expect=expect)
    Image.fromarray(rgba, "RGBA").save(dst)
    if plain_hex:
        col = tuple(int(plain_hex.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
        a = rgba[..., 3:4].astype(np.float32) / 255.0
        flat = (rgba[..., :3] * a + np.array(col, np.float32) * (1 - a)).astype(np.uint8)
        pth = Path(dst).with_name(Path(dst).stem + "_plain.png")
        Image.fromarray(flat).save(pth)
        rep["plain_png"] = str(pth)
    return rep


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="src", required=True)
    ap.add_argument("--out", dest="dst", required=True)
    ap.add_argument("--also-plain", default=None, help='also write <out>_plain.png flattened on this colour, e.g. "#808080"')
    ap.add_argument("--expect", choices=["fullbody", "portrait"], default="fullbody")
    a = ap.parse_args()
    Path(a.dst).parent.mkdir(parents=True, exist_ok=True)
    print(json.dumps(cut_file(a.src, a.dst, a.also_plain, a.expect), indent=2))
