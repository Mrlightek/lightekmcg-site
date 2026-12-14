#!/usr/bin/env python3
"""STAND-IN for sd-cli used only by tests/selftest.py. It draws a synthetic figure on a gray backdrop so persistence,
reuse, matte, metadata and export can be tested on a machine with no model weights. It performs NO inference."""
import hashlib, os, sys
import cv2, numpy as np
a = sys.argv[1:]
kv = {}
for i, x in enumerate(a):
    if x == "--dgl-arg":
        k, _, v = a[i + 1].partition("="); kv[k] = v
if os.environ.get("CHIBI_FAKE_COUNT"):
    with open(os.environ["CHIBI_FAKE_COUNT"], "a") as f: f.write("x\n")
if os.environ.get("FAKE_SD_FAIL"):
    print("fake failure"); sys.exit(3)
if "input_path" in kv and not os.path.exists(kv["input_path"]):
    print("reference image missing"); sys.exit(4)
w, h = int(kv["width"]), int(kv["height"])
d = hashlib.sha256((kv["prompt"] + kv["seed"] + kv.get("ip_adapter_path", "")).encode()).digest()
img = np.full((h, w, 3), 190, np.uint8)
cv2.ellipse(img, (w // 2, int(h * .22)), (int(w * .18), int(h * .16)), 0, 0, 360, (90 + d[0] % 60, 130, 190), -1)
cv2.rectangle(img, (int(w * .3), int(h * .36)), (int(w * .7), int(h * .68)), (int(d[1]), int(d[2]), int(d[3])), -1)
cv2.rectangle(img, (int(w * .36), int(h * .68)), (int(w * .64), int(h * .94)), (35, 35, 40), -1)
out = kv["output_path"] % 0 if "%" in kv["output_path"] else kv["output_path"]
os.makedirs(os.path.dirname(out), exist_ok=True); cv2.imwrite(out, img)
print("fake_sd wrote", out)
