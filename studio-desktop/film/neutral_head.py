"""Single-view external head study. Dimensions in interocular distances.
The axial profile and occluded structures are anatomical priors, not scan data.
"""

from base64 import b64decode
from io import BytesIO
import numpy as np
from PIL import Image
from film.portrait_auto import analyse


def measure(url, fit):
    if len(url) > 3000000 or not url.startswith("data:image/png;base64,"):
        raise ValueError("Choose a PNG portrait.")
    im = Image.open(
        BytesIO(b64decode(url.split(",")[1], validate=True)), formats=["PNG"]
    )
    if min(im.size) < 64 or max(im.size) > 1600:
        raise ValueError("Check portrait resolution.")
    if not fit.get("points") or fit.get("method") == "local-photo/1":
        fit = analyse(im)
    p = np.asarray(fit["points"], float)
    if p.shape != (8, 2) or not np.isfinite(p).all() or p.min() < 0 or p.max() > 1:
        raise ValueError("Invalid face points.")
    p = p * im.size
    p[:2] = p[:2][p[:2, 0].argsort()]
    origin = p[:2].mean(0)
    v = p[1] - p[0]
    gap = np.linalg.norm(v)
    if v[0] < 0.07 * im.width:
        raise ValueError("Check eye separation.")
    axes = np.array([[v[0], v[1]], [-v[1], v[0]]]) / gap
    q = (p - origin) @ axes.T / gap
    nose = q[6:].mean(0)
    if not 0.18 < nose[1] < 1.12 or q[4:6, 1].mean() <= nose[1]:
        raise ValueError("Check nose and jaw points.")

    def bound(x, a, b):
        return float(np.clip(x, a, b))

    # Sample luminance in a pose-normalised face frame. Retain only distances.
    gray = np.asarray(im.convert("L"), float)

    def patch(x, y):
        xx, yy = np.meshgrid(x, y)
        pos = np.stack([xx, yy], -1) @ axes * gap + origin
        a, b = np.rint(pos).astype(int).transpose(2, 0, 1)
        return gray[b.clip(0, im.height - 1), a.clip(0, im.width - 1)]

    chin = 1.65
    rows = fit.get("portrait", {}).get("head")
    if rows is not None:
        if not isinstance(rows, list) or not 3 <= len(rows) <= 128:
            raise ValueError("Invalid portrait outline.")
        end = np.array(rows[-1], float)
        if end.shape != (3,) or not np.isfinite(end).all():
            raise ValueError("Invalid chin contour.")
        chin = bound(
            ((np.array([end[1:].mean(), end[0]]) * im.size - origin) @ axes[1]) / gap,
            1.45,
            1.89,
        )
    base = bound(nose[1] + 0.10, 0.6, 0.88)
    ys = np.linspace(base + 0.16, min(chin - 0.28, base + 0.58), 51)
    xs = np.linspace(-0.48, 0.48, 97)
    lip = patch(xs + nose[0], ys)
    ridge = (np.roll(lip, 4, 0) + np.roll(lip, -4, 0)) * 0.5 - lip
    row = 4 + np.argmax(ridge[4:-4, 30:67].mean(1))
    seam = bound(ys[row], base + 0.19, min(base + 0.45, chin - 0.39))
    peaks = abs(xs)[ridge[row] > np.percentile(ridge[row], 65)]
    width = bound(np.mean(peaks) * 1.7 if peaks.size else 0.39, 0.385, 0.48)
    apertures = []
    for x in (-0.5, 0.5):
        eye = patch(np.linspace(x - 0.19, x + 0.19, 41), np.linspace(-0.15, 0.15, 41))
        signal = np.ptp(eye, axis=1)
        apertures.append(
            bound(np.sum(signal > signal.max() * 0.58) * 0.0085, 0.145, 0.196)
        )
    # Widths along the traced silhouette. Horizontal rows are foreshortened
    # by camera roll, so blend with independently located cheek and jaw pairs.
    breadth = abs(q[3, 0] - q[2, 0]) / 2
    mandible = abs(q[5, 0] - q[4, 0]) / 2
    if rows is not None:
        contour = np.asarray(rows, float)
        if (
            contour.shape != (len(rows), 3)
            or not np.isfinite(contour).all()
            or (np.diff(contour[:, 0]) <= 0).any()
            or (contour[:, 1] >= contour[:, 2]).any()
            or contour.min() < 0
            or contour.max() > 1
        ):
            raise ValueError("Invalid contour.")

        def span(level):
            return (
                np.interp(
                    origin[1] + level * v[0],
                    contour[:, 0] * im.height,
                    (contour[:, 2] - contour[:, 1]) * im.width,
                )
                * axes[0, 0]
                / (2 * gap)
            )

        breadth = 0.6 * breadth + 0.4 * span(0.43)
        mandible = 0.5 * mandible + 0.5 * span(seam)
    shape = dict(
        cheek=bound(breadth, 1, 1.21),
        jaw=bound(mandible, 0.72, 1.04),
        ala=bound(abs(q[7, 0] - q[6, 0]) / 2, 0.21, 0.375),
        base=base,
        chin=chin,
        seam=seam,
        mouth=width,
        eyes=apertures,
    )
    return dict(
        mode="neutral-head",
        method=fit.get("method", "guided"),
        points=fit["points"],
        shape=shape,
    )


def build(url, fit):
    fit = measure(url, fit)
    s = fit["shape"]
    cheek, jaw, chin, nose, ala, lip, mouth = [
        s[k] for k in ("cheek", "jaw", "chin", "base", "ala", "seam", "mouth")
    ]
    parts = []

    def solid(name, x, y, z):
        x, y, z = np.broadcast_arrays(x, y, z)
        m, n = x.shape
        pts = np.stack([x, y, z], -1).reshape(-1, 3)
        faces = []
        for j in range(m - 1):
            for i in range(n):
                a = j * n + i
                b = j * n + (i + 1) % n
                faces.extend([a, b, a + n, b, b + n, a + n])
        k = (m - 1) * n
        # A central fan keeps smooth boundary normals independent of the seam.
        bot = len(pts)
        pts = np.vstack((pts, pts[:n].mean(0), pts[k:].mean(0)))
        for i in range(n):
            j = (i + 1) % n
            faces.extend([bot, j, i, bot + 1, k + i, k + j])
        parts.append(
            dict(
                name=name,
                node=0,
                material=0,
                points=pts.round(6).tolist(),
                indices=faces,
            )
        )

    def ring(n):
        t = np.arange(n) * 2 * np.pi / n
        return np.sin(t), np.cos(t)

    def bell(x, w):
        return np.exp(-((x / w) ** 2))

    # Cross sections describe half width, anterior and posterior limits.
    jaw = 0.44 * jaw + 0.56 * cheek
    section = np.array(
        [
            [-chin, 0.06, 0.74, 0.59],
            [-chin + 0.028, 0.29, 0.85, 0.42],
            [-chin + 0.1, 0.55, 0.96, 0.05],
            [-chin + min(0.23, 0.65 * (chin - lip)), jaw * 0.795, 1.005, -0.42],
            [-lip, jaw, 1.036, -0.83],
            [-nose, cheek * 0.95, 1, -1.12],
            [-0.39, cheek, 0.982, -1.40],
            [0, cheek * 0.955, 0.96, -1.54],
            [0.32, cheek * 0.912, 1.01, -1.56],
            [0.71, cheek * 0.888, 0.946, -1.46],
            [1.08, cheek * 0.78, 0.77, -1.30],
            [1.36, cheek * 0.65, 0.50, -1.04],
            [1.55, 0.46, 0.2, -0.70],
            [1.61, 0.24, -0.03, -0.45],
            [1.63, 0.055, -0.19, -0.29],
        ]
    )
    # Concentrate samples along the eyelids, nose and lip seam.
    t = np.linspace(-np.pi, np.pi, 153, endpoint=False)
    t = t - 0.61 * np.sin(t)
    y = np.concatenate(
        [
            np.linspace(-chin, -lip - 0.16, 15, endpoint=False),
            np.linspace(-lip - 0.16, 0.30, 112, endpoint=False),
            1.63 - 1.33 * np.linspace(1, 0, 24) ** 1.35,
        ]
    )[:, None]

    def curve(values):
        axis = section[:, 0]
        delta = np.diff(values) / np.diff(axis)
        slopes = np.r_[
            delta[0],
            np.where(
                delta[1:] * delta[:-1] > 0,
                np.sign(delta[1:]) * np.minimum(np.abs(delta[1:]), np.abs(delta[:-1])),
                0,
            ),
            delta[-1],
        ]
        i = np.searchsorted(axis, y).clip(1, len(axis) - 1)
        h = axis[i] - axis[i - 1]
        t = (y - axis[i - 1]) / h
        return (
            values[i - 1]
            + (values[i] - values[i - 1]) * t * t * (3 - 2 * t)
            + h * t * (1 - t) * ((1 - t) * slopes[i - 1] - t * slopes[i])
        )

    w, f, b = map(curve, section.T[1:])
    # Diffuse nonuniform row spacing alongside the widths to avoid a ledge
    # where the high-density perioral rows join the chin.
    y = y.copy()
    for _ in range(20):
        for field in (y, f, b):
            field[1:-1] += 0.23 * (field[:-2] - 2 * field[1:-1] + field[2:])
    # Smooth the mandible through the gonial angle and round the vertex.
    for _ in range(20):
        w[1:-1] += 0.23 * (w[:-2] - 2 * w[1:-1] + w[2:])
    crown = np.clip((y - 0.93) / 0.45, 0, 1)
    w = w * (1 - crown) + crown * cheek * 0.86 * np.sqrt(
        np.maximum(0.001, 1 - ((y - 0.73) / 0.90) ** 2)
    )
    x = w * np.sin(t)
    u = abs(x)
    c = np.cos(t)
    z = (f + b) / 2 + (f - b) / 2 * c

    def mound(cx, cy, rx, ry):
        return bell(u - cx, rx) * bell(y - cy, ry)

    d = 0.14 * mound(0.65, -0.455, 0.44, 0.417) + 0.159 * mound(
        0.72, -0.87, 0.342, 0.465
    )
    d += 0.12 * mound(0.49, -lip + 0.032, 0.34, 0.36) + 0.035 * mound(
        0.78, -lip + 0.165, 0.18, 0.215
    )
    d += 0.066 * mound(0.46, 0.215, 0.45, 0.164) - 0.063 * mound(
        0.53, 0.012, 0.34, 0.19
    )
    d += 0.028 * mound(0.0, 0.16, 0.17, 0.22)
    # Dorsum, tip, paired alae, nostril recesses and columella.
    h = y + nose
    d += 0.164 * bell(x, 0.216 + 0.056 * bell(h, 0.28)) * bell(h - 0.39, 0.425)
    d += 0.316 * bell(x, ala * 0.754) * bell(h - 0.156, 0.236)
    d += 0.22 * bell(u - ala * 0.87, ala * 0.446) * bell(h - 0.115, 0.157)
    d -= (
        0.045
        * bell(u - ala * 0.62, ala * 0.245)
        * bell(h - 0.04 - 0.23 * (u - ala * 0.55), 0.044)
    )
    d += 0.068 * bell(x, 0.113) * bell(h, 0.102) - 0.05 * bell(
        u - ala * 1.29, 0.045
    ) * bell(h - 0.09, 0.095)
    # Muzzle, philtrum, vermilion, oral fissure and mentolabial fold.
    d += 0.091 * mound(0.09, -lip + 0.16, 0.438, 0.37)
    d += 0.024 * bell(u - 0.067, 0.036) * bell(h + 0.088, 0.091)
    a = u / mouth
    line = y + lip + 0.021 * a * a - 0.013 * bell(x, 0.075)
    taper = np.exp(-(a**4))
    d += taper * (
        0.057 * bell(line - 0.043 - 0.014 * bell(u - 0.10, 0.068), 0.056)
        + 0.064 * bell(line + 0.06, 0.07)
        - 0.031 * bell(line, 0.02)
    )
    d -= 0.032 * bell(u - mouth, 0.052) * bell(line, 0.058)
    d += 0.115 * mound(0, -chin + 0.21, 0.411, 0.195) - 0.019 * mound(
        0, -lip - 0.185, 0.26, 0.05
    )
    fold = u - (ala + 0.207 * np.tanh(-h * 3.8) + 0.056)
    d -= 0.034 * bell(fold, 0.055) * bell(h + 0.24, 0.31)
    d += 0.082 * bell(fold - 0.118, 0.168) * bell(h + 0.26, 0.31)
    d -= (
        0.027
        * bell(u - mouth - 0.055 + 0.14 * (y + lip), 0.045)
        * bell(y + lip + 0.14, 0.16)
    )
    # Orbital rims follow the curvature of separate globes.
    dx = u - 0.5
    opening = np.maximum(0, 1 - (dx / 0.232) ** 2)
    aperture = np.where(x < 0, *s["eyes"]) + 0.021
    mid = y + 0.012 + 0.045 * dx
    upper = mid - aperture * 0.55 * opening
    lower = mid + aperture * 0.45 * opening
    d += 0.001 * bell(u - 0.085, 0.044) * bell(y - 0.26, 0.16)
    d -= 0.001 * bell(x, 0.051) * bell(y - 0.29, 0.119)
    d += 0.038 * bell(dx, 0.29) * bell(upper - 0.065, 0.047)
    d += 0.059 * bell(dx, 0.244) * bell(mid + 0.154, 0.075) - 0.028 * bell(
        dx, 0.235
    ) * bell(lower + 0.106, 0.032)
    d -= 0.034 * bell(dx, 0.24) * bell(upper - 0.084, 0.028)
    d -= 0.011 * bell(dx, 0.305) * bell(mid + 0.236 + 0.15 * dx - 0.55 * dx**2, 0.029)
    d += 0.014 * bell(dx, 0.28) * bell(mid + 0.187 + 0.18 * dx - 0.63 * dx**2, 0.044)
    d -= 0.005 * bell(dx, 0.24) * bell(mid + 0.269 + 0.18 * dx - 0.71 * dx**2, 0.012)
    d += 0.042 * bell(dx, 0.33) * bell(mid - 0.192 + 0.37 * dx**2, 0.083)
    for i in range(3):
        d -= (
            0.012
            * bell(dx - 0.307, 0.119)
            * bell(mid + 0.05 + (i - 1) * (0.047 + 0.31 * (dx - 0.3)), 0.014)
        )
    front = np.maximum(c, 0)
    z += d * front
    globe = 0.635 + np.sqrt(np.maximum(0.01, 0.29**2 - dx**2 - (y + 0.012) ** 2))
    lid = (
        0.021
        + 0.009 * bell(upper, 0.025)
        - 0.069 * np.clip(np.minimum(-upper, lower) / 0.018 + 0.5, 0, 1)
    )
    weight = np.clip((0.268 - np.hypot(dx, mid * 1.34)) / 0.11, 0, 1) * np.clip(
        front * 2, 0, 1
    )
    weight = weight**2 * (3 - 2 * weight)
    # Blend into the malar plane outside the aperture without sinking the rim.
    border = np.maximum(0, np.maximum(upper, -lower))
    rim = globe + lid
    rim += np.maximum(z - rim, 0) * (1 - np.exp(-((border / 0.047) ** 2)))
    z += weight * (rim - z)
    # Smooth axial junctions away from the measured facial features.
    blend = np.clip((y - 0.315) * 4, 0, 1) + np.clip((-y - lip - 0.11) * 5, 0, 1)
    for _ in range(3):
        for values in (x, z):
            values[1:-1] += (
                blend[1:-1] * (values[:-2] - 2 * values[1:-1] + values[2:]) * 0.24
            )
    # Keep the lips and eyelids crisp while blending into the cheeks.
    soft = np.clip((u - 0.36) * 4, 0, 1) * np.clip((-y - 0.2) * 5, 0, 1)
    for _ in range(5):
        z[1:-1] += soft[1:-1] * (z[:-2] - 2 * z[1:-1] + z[2:]) * 0.24
    # Diffuse abrupt changes around the sockets while retaining the lid boundary.
    smooth = (
        np.clip((abs(mid) - 0.05) * 12, 0, 1) * bell(dx, 0.35) * bell(mid, 0.29) * front
    )
    for _ in range(7):
        z[1:-1] += (
            0.18
            * smooth[1:-1]
            * (
                z[2:]
                + z[:-2]
                + np.roll(z, 1, 1)[1:-1]
                + np.roll(z, -1, 1)[1:-1]
                - 4 * z[1:-1]
            )
        )
    # Blend the transition from orbital bone into cheek.
    outer = bell(dx - 0.275, 0.122) * bell(mid, 0.205) * front
    for _ in range(11):
        z += 0.23 * outer * (np.roll(z, 1, 1) + np.roll(z, -1, 1) - 2 * z)
    # Keep a continuous lid over the lateral globe, including at the canthi.
    # Use a smooth lower envelope to keep the sclera inside its aperture.
    radius2 = dx**2 + (y + 0.012) ** 2
    sphere = 0.635 + np.sqrt(np.maximum(0.00001, 0.29**2 - radius2))
    distance = np.maximum.reduce((upper, -lower, (abs(dx) - 0.218) * 0.7))
    layer = (
        0.026
        + 0.014 * bell(distance - 0.026, 0.023)
        + 0.021 * bell(distance - 0.069, 0.041)
    )
    layer -= 0.074 * np.clip(0.5 - distance / 0.024, 0, 1)
    floor = sphere + layer
    junction = np.clip((0.29 - np.sqrt(radius2)) / 0.043, 0, 1) * np.clip(
        front * 2, 0, 1
    )
    softmax = 0.5 * (floor - z + np.sqrt((floor - z) ** 2 + 0.0005))
    z += junction * softmax
    z += (
        front
        * bell(dx, 0.21)
        * (-0.022 * bell(upper - 0.082, 0.019) + 0.013 * bell(upper - 0.114, 0.029))
    )
    solid("head", x, y, z)
    for sign, side in [(-1, "L"), (1, "R")]:
        a = np.linspace(-np.pi, np.pi, 48, endpoint=False)
        a -= 0.68 * np.sin(a)
        sn, cs = np.sin(a), np.cos(a)
        ang = np.sinh(np.linspace(-1.8, 1.8, 32))[:, None] * 0.522
        radius = 0.29 * np.cos(ang)
        radial = np.hypot(radius * sn, 0.29 * np.sin(ang))
        engraving = (
            0.021 * bell(radial - 0.093, 0.017) + 0.038 * bell(radial, 0.041)
        ) * np.maximum(cs, 0)
        solid(
            "Globe " + side,
            sign * 0.5 + radius * sn,
            -0.012 + 0.29 * np.sin(ang),
            0.635 + radius * cs - engraving,
        )
        sn, cs = ring(32)
        ang = np.linspace(-1.52, 1.52, 28)[:, None]
        r = np.cos(ang)
        v = np.sin(ang)
        # Oblique auricle with rolled helix and conchal depression.
        ear = cheek * 0.994 + 0.056 * v
        lateral = sn * r * (0.191 + 0.035 * v)
        rho = np.hypot(v, sn * r)
        relief = 0.098 * r * cs + np.maximum(cs, 0) * (
            0.09 * bell(rho - 0.79, 0.145)
            + 0.044 * bell(rho - 0.46, 0.115)
            - 0.081 * bell(rho, 0.31)
        )
        solid(
            "Pinna " + side,
            sign * ear + 0.56 * lateral + sign * 0.83 * relief,
            -0.295 + 0.447 * v,
            -0.18 + 0.56 * relief - 0.83 * sign * lateral - 0.055 * v,
        )
    sn, cs = ring(56)
    y = np.linspace(-2.32, -0.78, 24)[:, None]
    solid(
        "Neck",
        (0.766 + 0.36 * bell(y + 2.4, 0.37)) * sn,
        y,
        -0.26
        + 0.854 * cs
        + 0.076 * bell(y + 1.5, 0.45)
        + 0.052
        * bell(abs(sn) - 0.62 - 0.28 * (y + 1.6), 0.14)
        * np.maximum(0, cs)
        * np.clip((y + 2.32) * 4, 0, 1),
    )
    return dict(
        nodes=[dict(name="root", parent=-1)],
        skins=[],
        clips=[],
        parts=parts,
        materials=[
            dict(
                name="Neutral matte",
                base=[0.34, 0.34, 0.34, 1],
                roughness=0.76,
                metallic=0,
            )
        ],
        fit=dict(center=[0, 0, 0], bottom=2.32 / 3.95 * -1, size=3.95),
    ), fit
