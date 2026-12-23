"""Private single-camera portrait fitting. Units are fractions of image height."""

from math import pi
import numpy as np


def build(url, fit, w, h):
    points = np.asarray(fit["points"], float) * [w, h]
    left, right = sorted(points[:2].tolist())
    gap = np.linalg.norm(np.subtract(right, left))
    center, ey = np.mean(points[:2], axis=0)
    mx, my = np.mean(points[4:6], axis=0)
    nx, ny = np.mean(points[6:], axis=0)
    if not (0.045 * w < gap < 0.65 * w and ey < ny < my and my - ey < 2.5 * gap):
        raise ValueError("Check the eyes, nose and jaw in the reference.")
    angle = np.arctan2(right[1] - left[1], right[0] - left[0])
    co, si = np.cos(angle), np.sin(angle)

    def coords(x, y):
        return ((x - center) * co + (y - ey) * si) / gap, (
            (y - ey) * co - (x - center) * si
        ) / gap

    nose = coords(nx, ny)
    lips = coords(mx, my)
    spec = fit.get("portrait", {})
    if not isinstance(spec, dict):
        raise ValueError("Invalid portrait data")

    def section(name, default):
        rows = np.array(spec.get(name, default), float)
        if (
            rows.ndim != 2
            or rows.shape[1] != 3
            or not 3 <= len(rows) <= 128
            or not np.isfinite(rows).all()
            or rows.min() < 0
            or rows.max() > 1
            or np.any(np.diff(rows[:, 0]) <= 0)
            or np.any(rows[:, 2] <= rows[:, 1])
        ):
            raise ValueError("Invalid portrait cross sections.")
        return rows * [h, w, w]

    def bound(y, x, r):
        return [y / h, max(0, (x - r) / w), min(1, (x + r) / w)]

    cheek = points[2:4]
    half = max(0.8 * gap, abs(cheek[1, 0] - cheek[0, 0]) / 2)
    top = max(1, ey - 1.72 * gap)
    chin = min(h - 1, my + 0.49 * gap)
    head = section(
        "head",
        [
            bound(top, center, 0.12 * gap),
            bound(top + 0.13 * (ey - top), center, 0.78 * half),
            bound(top + 0.56 * (ey - top), center, 1.08 * half),
            bound(ey, center, half),
            bound((ey + my) / 2, cheek[:, 0].mean(), half),
            bound(my, mx, abs(points[4, 0] - points[5, 0]) / 2),
            bound(chin, mx, 0.17 * gap),
        ],
    )
    shoulder = section(
        "shoulders",
        [
            bound(my, center, 0.42 * gap),
            bound(my + 0.32 * (h - my), center, 0.9 * gap),
            bound(h - 1, center, 2.3 * gap),
        ],
    )
    color = dict(
        photoPigment=True,
        name="Portrait pigment",
        base=[1, 1, 1, 1],
        metallic=0,
        roughness=0.84,
        baseMap=url,
        traceUnlit=True,
    )
    parts = []

    def solid(rows, name, joint, n, m):
        # Sample circumference more densely over the visible hemisphere.
        theta = np.arange(n) * 2 * pi / n
        y = np.linspace(rows[0, 0], rows[-1, 0], m)
        a, b = [np.interp(y, rows[:, 0], q)[:, None] for q in rows[:, 1:].T]
        for _ in range(3):
            for side in (a, b):
                side[1:-1] = (side[:-2] + 2 * side[1:-1] + side[2:]) / 4
        margin = np.minimum(0.012 * gap, 0.08 * (b - a))
        a, b = a + margin, b - margin
        x = (a + b) / 2 + (b - a) * np.sin(theta) / 2
        y = np.broadcast_to(y[:, None], x.shape)
        u, v = coords(x, y)

        def hill(cx, cy, s, t):
            return np.exp(-(((u - cx) / s) ** 2) - ((v - cy) / t) ** 2)

        front = np.maximum(np.cos(theta), 0)
        if joint == 1:
            width = np.clip(abs(points[7, 0] - points[6, 0]) / gap, 0.24, 0.86)
            shape = 0.29 * hill(*nose, width * 0.42, 0.23) + 0.17 * hill(
                nose[0], nose[1] * 0.52, 0.19, 0.47
            )
            shape += 0.09 * hill(*lips, 0.38, 0.105) + 0.105 * hill(
                lips[0], lips[1] + 0.28, 0.44, 0.21
            )
            for side in (-1, 1):
                shape += 0.115 * hill(0.54 * side, 0.39, 0.41, 0.34) - 0.085 * hill(
                    0.5 * side, 0, 0.28, 0.16
                )
                shape += 0.092 * hill(0.5 * side, 0, 0.14, 0.095) + 0.07 * hill(
                    0.5 * side, -0.17, 0.32, 0.12
                )
            depth = 0.67 * (b - a) / 2 * np.cos(theta) + gap * shape * front
        else:
            depth = -0.39 * gap + np.minimum((b - a) * 0.18, 0.51 * gap) * np.cos(theta)
        # Undo perspective at the calibrated source view. UV stays in photo space.
        scale = 1 - depth / (4 * h)
        xyz = np.stack(
            ((x - w / 2) * scale / h, (h / 2 - y) * scale / h, depth / h), axis=-1
        ).reshape(-1, 3)
        uv = np.stack((x / w, y / h), axis=-1).reshape(-1, 2)
        # A reverse view has no measured colour. Avoid repeating the face behind the head.
        uv.reshape(m, n, 2)[:, front == 0, 0] = np.where(
            np.sin(theta[front == 0]) < 0, a / w, b / w
        )
        idx = []
        for j in range(m - 1):
            for i in range(n):
                k = j * n + i
                l = j * n + (i + 1) % n
                idx.extend([k, k + n, l, l, k + n, l + n])
        for i in range(1, n - 1):
            k = (m - 1) * n
            idx.extend([0, i, i + 1, k, k + i + 1, k + i])
        morphs = []

        def morph(label, dx, dy, dz=0):
            delta = np.stack(
                [np.broadcast_to(q, x.shape) * front * gap / h for q in (dx, dy, dz)],
                axis=-1,
            )
            morphs.append(
                dict(name=label, deltas=delta.reshape(-1, 3).round(7).tolist())
            )

        if joint == 1:
            for side, key in [(-1, "L"), (1, "R")]:
                band = hill(0.5 * side, 0, 0.18, 0.115)
                morph("Blink " + key, -si * v * band, co * v * band, -0.04 * band)
                morph("Brow " + key, 0, 0.05 * hill(0.5 * side, -0.16, 0.31, 0.12))
            lip = hill(*lips, 0.36, 0.15)
            morph("Jaw open", 0, -0.1 * hill(lips[0], lips[1] + 0.24, 0.53, 0.29))
            morph("Lip round", -0.23 * (u - lips[0]) * lip, 0, 0.036 * lip)
            morph("Lip spread", 0.17 * (u - lips[0]) * lip, 0)
            morph("Lip seal", 0, 0.4 * (v - lips[1]) * lip)
            morph("Cheek lift", 0, 0.042 * hill(0, 0.45, 0.88, 0.28))
            morph(
                "Smile lift",
                0,
                0.069
                * (
                    hill(lips[0] - 0.24, lips[1], 0.15, 0.12)
                    + hill(lips[0] + 0.24, lips[1], 0.15, 0.12)
                ),
            )
        parts.append(
            dict(
                name=name,
                node=0,
                skin=0,
                material=0,
                points=xyz.round(7).tolist(),
                uv=uv.round(7).tolist(),
                indices=idx,
                joints=[[joint, 0, 0, 0]] * len(xyz),
                weights=[[1, 0, 0, 0]] * len(xyz),
                morphs=morphs,
            )
        )

    solid(head, "Reference surface", 1, 144, 166)
    solid(shoulder, "Shoulders", 0, 80, 74)
    pivot = [float((mx - w / 2) / h), float(0.5 - my / h), 0]
    bind = np.eye(4)
    bind[3, :3] = -np.array(pivot)
    # Fit the tear film and cornea to the measured ocular surface.
    face = parts[0]
    surface = np.asarray(face["points"])
    panel = np.asarray(face["uv"]) * [w, h]
    for side, eye in zip("LR", (left, right)):
        xx, yy = eye
        close = np.argsort(((panel - eye) ** 2).sum(1))[:160]
        close = close[surface[close, 2] > 0]
        if len(close) < 6:
            raise ValueError("Pupil outside portrait outline.")
        ax, ay = ((panel[close] - eye) / gap).T
        coeff = np.linalg.lstsq(
            np.column_stack((ax, ay, ax * ax, ay * ay, ax * ay, np.ones(len(ax)))),
            surface[close, 2],
            rcond=None,
        )[0]
        pts = []
        tri = []
        n = 24
        for j, (r, lift) in enumerate(
            (
                (0.05, 0.014),
                (0.62, 0.012),
                (1, 0.006),
                (0.99, 0.003),
                (0.56, 0.004),
                (0.05, 0.005),
            )
        ):
            for i in range(n):
                t = 2 * pi * i / n
                a = 0.072 * r * np.cos(t)
                b = 0.063 * r * np.sin(t)
                X = a * co + b * si
                Y = a * si - b * co
                z = float(
                    np.dot(coeff, [X, Y, X * X, Y * Y, X * Y, 1]) + lift * gap / h
                )
                pts.append(
                    [
                        (xx + X * gap - w / 2) * (1 - z / 4) / h,
                        (h / 2 - yy - Y * gap) * (1 - z / 4) / h,
                        z,
                    ]
                )
                if j:
                    k = (j - 1) * n + i
                    l = (j - 1) * n + (i + 1) % n
                    tri.extend([k, l + n, l, k, k + n, l + n])
        for i in range(1, n - 1):
            tri.extend([0, i, i + 1, 5 * n, 5 * n + i + 1, 5 * n + i])
        parts.append(
            dict(
                name="Cornea " + side,
                node=0,
                skin=0,
                material=1,
                points=np.round(pts, 7).tolist(),
                indices=tri,
                joints=[[1, 0, 0, 0]] * len(pts),
                weights=[[1, 0, 0, 0]] * len(pts),
                morphs=[
                    dict(
                        name="Blink " + side,
                        deltas=[[0, 0, float(-0.1 * gap / h)]] * len(pts),
                    )
                ],
            )
        )
    lens = dict(
        name="Corneal interface",
        photoLens=True,
        base=[1, 1, 1, 1],
        metallic=0,
        roughness=0.027,
        optics="cornea/1",
    )
    return dict(
        nodes=[
            dict(name="root", parent=-1),
            dict(name="head", parent=0, translation=pivot),
        ],
        skins=[
            dict(
                joints=[0, 1], bind=[np.eye(4).ravel().tolist(), bind.ravel().tolist()]
            )
        ],
        parts=parts,
        materials=[color, lens],
        clips=[],
        fit=dict(center=[0, 0, 0], bottom=-0.5, size=1),
    )
