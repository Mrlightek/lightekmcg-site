#!/usr/bin/env python3
"""photo_prep.py - prepare a png/jpg for IP-Adapter identity conditioning. CPU-only, no model downloads.

  python photo_prep.py --photo me.jpg --out work/me
  -> work/me/ref_face.png (512x512 face-centred crop), work/me/palette.json (suggested skin/hair vocabulary)

Face detection uses OpenCV's bundled Haar cascade (ships inside opencv-python-headless). If no face is found it
falls back to an upper-centre square crop and says so in palette.json ("face_found": false).
"""
from __future__ import annotations
import argparse, json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps


def load_rgb(path):
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    return np.array(im)


def detect_face(rgb):
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    gray = cv2.equalizeHist(gray)
    casc = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    h, w = gray.shape
    min_side = max(48, int(min(h, w) * 0.08))
    faces = casc.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(min_side, min_side))
    if len(faces) == 0:
        faces = casc.detectMultiScale(gray, scaleFactor=1.05, minNeighbors=3, minSize=(min_side, min_side))
    if len(faces) == 0:
        return None
    x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
    return int(x), int(y), int(fw), int(fh)


def square_crop(rgb, box, pad=0.55, size=512):
    h, w = rgb.shape[:2]
    if box is None:
        s = min(h, w)
        cx, cy = w // 2, int(h * 0.38)
        half = s // 2
    else:
        x, y, fw, fh = box
        cx, cy = x + fw // 2, y + fh // 2
        half = int(max(fw, fh) * (0.5 + pad))
    x0, y0 = max(0, cx - half), max(0, cy - half)
    x1, y1 = min(w, cx + half), min(h, cy + half)
    # keep it square after clamping
    s = min(x1 - x0, y1 - y0)
    x0, y0 = min(x0, w - s), min(y0, h - s)
    crop = rgb[y0:y0 + s, x0:x0 + s]
    return np.array(Image.fromarray(crop).resize((size, size), Image.LANCZOS))


def lstar(rgb_pixels):
    """Median CIE L* (0-100) of an Nx3 uint8 RGB array."""
    lab = cv2.cvtColor(rgb_pixels.reshape(-1, 1, 3).astype(np.uint8), cv2.COLOR_RGB2LAB).reshape(-1, 3)
    return float(np.median(lab[:, 0]) * 100.0 / 255.0)


def skin_key(L):
    if L >= 72: return "light"
    if L >= 58: return "tan"
    if L >= 45: return "medium_brown"
    if L >= 32: return "brown"
    return "deep_brown"


HAIR_NAMES = [("black", (20, 18, 18)), ("dark brown", (60, 40, 30)), ("chestnut brown", (110, 70, 40)),
              ("auburn", (120, 50, 30)), ("honey blonde", (190, 140, 70)), ("blonde", (220, 190, 120)),
              ("gray", (150, 150, 150))]


def nearest_name(rgb, table):
    return min(table, key=lambda t: sum((int(a) - b) ** 2 for a, b in zip(rgb, t[1])))[0]


def palette(rgb, box):
    out = {"face_found": box is not None}
    if box is None:
        return out
    x, y, fw, fh = box
    # cheeks/forehead patch: central band of the box, away from eyes/mouth edges
    patch = rgb[y + int(fh * 0.30): y + int(fh * 0.62), x + int(fw * 0.22): x + int(fw * 0.78)]
    if patch.size:
        px = patch.reshape(-1, 3)
        med = np.median(px, axis=0).astype(int)
        L = lstar(px)
        out["skin_rgb"] = [int(v) for v in med]
        out["skin_Lstar"] = round(L, 1)
        out["suggest_skin"] = skin_key(L)
    hy0, hy1 = max(0, y - int(fh * 0.35)), max(0, y + int(fh * 0.05))
    hair = rgb[hy0:hy1, x + int(fw * 0.15): x + int(fw * 0.85)]
    if hair.size:
        hmed = np.median(hair.reshape(-1, 3), axis=0).astype(int)
        out["hair_rgb"] = [int(v) for v in hmed]
        out["suggest_hair_color"] = nearest_name(hmed, HAIR_NAMES)
    out["note"] = "Suggestions are sampled pixel statistics, not judgements; override with --skin/--hair in still.py."
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--photo", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--size", type=int, default=512)
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    rgb = load_rgb(a.photo)
    box = detect_face(rgb)
    Image.fromarray(square_crop(rgb, box, size=a.size)).save(out / "ref_face.png")
    pal = palette(rgb, box)
    (out / "palette.json").write_text(json.dumps(pal, indent=2))
    print(json.dumps(pal, indent=2))
    print("wrote", out / "ref_face.png")


if __name__ == "__main__":
    main()
