"""Bounded visual and facial-curve jobs for the managed film Python."""

import base64, io
import numpy as np
from PIL import Image, ImageDraw


def run(q):
    from film.native_contracts import preview_source
    preview_source(q)
    mode = q["operation"]
    if mode == "laiCurves":
        a = q["args"]
        rate = a["rate"]
        times = np.arange(a["frames"]) * rate["den"] / rate["num"]
        curves = {}
        for curve in q["payload"]["curves"]:
            t, v = np.asarray(curve["keys"]).T
            if not np.all(np.diff(t) > 0) or curve["control"] in curves:
                raise ValueError("Invalid facial curve")
            curves[curve["control"]] = np.interp(times, t, v).tolist()
        return dict(rate=rate, frames=len(times), seed=a["seed"], controls=curves)
    n = q["size"]
    if mode == "laiImage":
        image = Image.open(
            io.BytesIO(base64.b64decode(q["data"], validate=True)),
            formats=("PNG", "JPEG"),
        )
        if image.width * image.height > 20000000:
            raise ValueError("Oversized image")
        image.thumbnail((n, n))
        image = image.convert("RGBA")
    else:
        mesh = q["mesh"]
        if len(mesh["indices"]) > 270000 or len(mesh["points"]) > 40000:
            raise ValueError("Mesh exceeds preview budget")
        p = np.asarray(mesh["points"], float)
        i = np.asarray(mesh["indices"], int).reshape(-1, 3)
        if (
            not len(i)
            or p.shape[1] != 3
            or i.min() < 0
            or i.max() >= len(p)
            or not np.isfinite(p).all()
        ):
            raise ValueError("Invalid preview mesh")
        p = (p - (p.min(0) + p.max(0)) / 2) * (
            0.81 * n / max(np.ptp(p, axis=0).max(), 1e-8)
        )
        p = p @ np.array([[0.94, 0, -0.342], [0, 1, 0], [0.342, 0, 0.94]])
        tri = p[i]
        normals = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-10)
        light = {"grazing": [1, 0.15, 0.12], "back": [0, 0.4, -1]}.get(
            q["lighting"], [-0.4, 0.7, 0.8]
        )
        color = np.array(
            {"warm": [255, 190, 110], "cool": [129, 195, 255]}.get(
                q["lighting"], [184, 208, 235]
            )
        )
        rgb = np.clip(
            (0.22 + 0.76 * np.maximum(normals @ light, 0))[:, None] * color, 0, 255
        ).astype(int)
        image = Image.new("RGB", (n, n), "#102035")
        draw = ImageDraw.Draw(image)
        for t in np.argsort(tri[:, :, 2].mean(axis=1)):
            draw.polygon(
                [tuple(v) for v in tri[t, :, :2] * [1, -1] + n / 2], fill=tuple(rgb[t])
            )
    out = io.BytesIO()
    image.save(out, format="PNG")
    return dict(data=base64.b64encode(out.getvalue()).decode())
