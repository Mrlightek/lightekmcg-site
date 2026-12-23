"""Local 2.5D cast portraits. Keep source UVs on an articulated front relief."""

from base64 import b64decode, b64encode
from io import BytesIO
import numpy as np
from PIL import Image
from film import photo_bust, portrait_auto

LOOKS = ("Photorealistic", "Cinematic", "Stylized")


def paint(im, look, fit):
    from scipy.ndimage import gaussian_filter

    rgb = np.asarray(im.convert("RGB"), dtype=np.float32) / 255
    scale = max(im.size) / 900

    def blur(a, r):
        return gaussian_filter(
            a, (scale * r, scale * r) + ((0,) if a.ndim == 3 else ())
        )

    def light(a):
        return a @ np.array([0.25, 0.65, 0.10], dtype=np.float32)

    def smooth(src, r):
        # Local linear edge-preserving brush.
        mean = blur(src, r)
        var = np.maximum(0, blur(src * src, r) - mean * mean)
        weight = var / (var + 0.0038)
        return blur(weight, r) * src + blur((1 - weight) * mean, r)

    base = smooth(rgb, 3)
    if look == "Cinematic":
        a = 0.63 * rgb + 0.37 * base
        y = light(a)[:, :, None]
        a += 0.36 * (y - blur(y, 13))
        a = a * 1.06 + 0.025
        a += (
            np.array([-0.027, 0.012, 0.067]) * (1 - y) ** 3
            + np.array([0.072, 0.012, -0.036]) * y
        )
    else:
        a = 0.37 * base + 0.63 * smooth(base, 3.4)
        y = light(a)
        # Flatten paint regions and retain a narrow contour at eye and lip edges.
        bands = (np.floor(y * 9) + 0.5 + 0.5 * np.tanh(5 * ((y * 9) % 1 - 0.5))) / 9
        detail = light(rgb)
        fine = blur(detail, 1.55)
        edge = np.maximum(0, blur(detail, 3.7) - fine)
        contrast = blur(detail, 7.5) - fine
        edge += 0.45 * np.maximum(0, contrast)
        a -= 0.46 * contrast[:, :, None]
        ink = np.clip((edge - 0.016) * 7, 0, 0.80)[:, :, None]
        a = 1.26 * (a - y[:, :, None]) + (0.22 * y + 0.78 * bands)[:, :, None]
        a = (a * 1.12 + 0.046) * [1.03, 1, 0.99] + [0.01, 0.004, 0.04]
        a = a * (1 - ink) + ink * [0.048, 0.028, 0.085]
    # Follow the fitted hair and jaw silhouette with a cool edge light.
    contour = fit.get("portrait", {}).get("head")
    if contour:
        v, l, r = np.array(contour).T
        rows = np.linspace(0, 1, im.height)
        cols = np.linspace(0, 1, im.width)[None, :]
        right = np.interp(rows, v, r)[:, None]
        left = np.interp(rows, v, l)[:, None]
        width = max(0.02, np.linalg.norm(np.subtract(*fit["points"][:2])))
        edge = np.maximum(0, right - cols) / width
        weight = 0.38 * np.exp(-edge * 18) + 0.12 * np.exp(-edge * 4)
        weight += 0.18 * np.exp(-np.maximum(0, cols - left) / width * 22)
        weight *= np.clip((v[-1] - rows[:, None]) / 0.14, 0, 1)
        a += weight[:, :, None] * [0.29, 0.64, 0.95]
    out = BytesIO()
    Image.fromarray(np.clip(a * 255, 0, 255).astype("uint8")).save(
        out, "JPEG", quality=96, subsampling=0
    )
    return "data:image/jpeg;base64," + b64encode(out.getvalue()).decode()


def build(url, fit):
    look = fit.get("look")
    if look not in LOOKS:
        raise ValueError("Choose a 2.5D treatment.")
    if not url.startswith("data:image/png;base64,") or len(url) > 3000000:
        raise ValueError("Choose a smaller PNG.")
    im = Image.open(
        BytesIO(b64decode(url.split(",")[1], validate=True)), formats=["PNG"]
    )
    w, h = im.size
    if min(w, h) < 64 or max(w, h) > 1600:
        raise ValueError("Check portrait dimensions.")
    if not fit.get("points") or fit.get("method") == "local-photo/1":
        fit = portrait_auto.analyse(im)
    fit = dict(fit, mode="portrait-relief", look=look)
    points = np.asarray(fit["points"], float)
    if (
        points.shape != (8, 2)
        or not np.isfinite(points).all()
        or np.any((points < 0) | (points > 1))
    ):
        raise ValueError("Invalid portrait points.")
    rig = photo_bust.build(url, fit, w, h)
    rig["materials"] = rig["materials"][:1]
    if look != "Photorealistic":
        rig["materials"][0]["baseMap"] = paint(im, look, fit)
    rig["parts"] = rig["parts"][:2]
    eyes = points[:2] * [w, h]
    gap = np.linalg.norm(eyes[0] - eyes[1])
    for i, p in enumerate(rig["parts"]):
        # Cut away the unseen half using winding in source UV space.
        uv = np.array(p["uv"])
        f = np.asarray(p["indices"]).reshape(-1, 3)
        a, b, c = uv[f].transpose(1, 0, 2)
        f = f[
            (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1])
            < (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        ]
        ids, indices = np.unique(f.ravel(), return_inverse=True)
        xy = uv[ids] * [w, h]
        z = np.asarray(p["points"])[ids, 2] * 0.41 + (0.017 if not i else -0.025)
        if not i and look == "Stylized":
            for eye in eyes:
                delta = (xy - eye) / gap
                xy += (
                    gap
                    * delta
                    * 0.40
                    * np.exp(-np.sum((delta / [0.32, 0.23]) ** 2, axis=1))[:, None]
                )
            xy = eyes.mean(0) + (xy - eyes.mean(0)) * [1.045, 0.962]
        xy = (xy - [w / 2, h / 2]) * [1, -1] / h
        p["points"] = np.column_stack([xy * (1 - z[:, None] / 4), z]).round(7).tolist()
        p["indices"] = indices.tolist()
        for k in ("uv", "weights", "joints"):
            p[k] = [p[k][j] for j in ids]
        for m in p["morphs"]:
            m["deltas"] = [m["deltas"][j] for j in ids]
    return rig, fit
