"""CPU inverse shading for neutral studies. Input pixels never enter the rig."""

from base64 import b64decode
from io import BytesIO
import numpy as np
from PIL import Image, ImageFilter


def reference(url, fit):
    im = Image.open(BytesIO(b64decode(url.split(",")[1])), formats=["PNG"]).convert(
        "RGB"
    )
    p = np.asarray(fit["points"]) * im.size
    left, right = sorted(p[:2].tolist())
    span = np.subtract(right, left)
    gap = np.linalg.norm(span)
    h = span / gap
    axes = np.array([h, [-h[1], h[0]]])
    center = p[:2].mean(0)
    x, y = np.meshgrid(np.linspace(-1.48, 1.48, 120), np.linspace(-0.28, 1.92, 92))
    pixel = np.stack([x, y], -1) @ axes * gap + center
    a, b = np.rint(pixel).astype(int).transpose(2, 0, 1)
    inside = (a >= 0) & (a < im.width) & (b >= 0) & (b < im.height)
    rgb = np.asarray(im.filter(ImageFilter.GaussianBlur(float(0.019 * gap))), float)[
        b.clip(0, im.height - 1), a.clip(0, im.width - 1)
    ]
    r, g, blue = rgb.transpose(2, 0, 1)
    skin = inside & (r > blue * 1.1) & (r > g * 1.035) & (g > 15) & (g > blue * 0.9)
    gray = np.log(12 + 0.25 * r + 0.6 * g + 0.15 * blue)
    mask = skin & (abs(x) < 1.2) & (y < 1.7) & (y > -0.17)
    if mask.sum() < 500 or np.ptp(gray[inside]) < 0.05:
        raise ValueError("Insufficient facial contrast for light fitting.")
    # Include the eye apertures even when sclera and iris are outside skin gamut.
    eye = ((abs(x) - 0.5) / 0.28) ** 2 + (y / 0.18) ** 2 < 1
    mask |= eye & inside
    return x, y, gray, mask, skin, eye


def fields(points, s, loops=None):
    x, y, z = points.T
    u = abs(x)
    front = np.clip((z + 0.1) * 2, 0, 1)

    def g(a, b, w, h):
        return np.exp(-(((u - a) / w) ** 2) - ((y - b) / h) ** 2) * front

    def delta(dx=0, dy=0, dz=0):
        return np.column_stack([v + 0 * x for v in (dx, dy, dz)])

    lip = -s["seam"]
    base = -s["base"]
    cheek = g(0.73, -0.63, 0.47, 0.54)
    jaw = g(0.84, lip, 0.46, 0.425)
    wing = g(0.274, base + 0.14, 0.215, 0.224)
    tip = g(0, base + 0.132, 0.247, 0.22)
    mouth = g(0.12, lip, 0.406, 0.186)
    corner = g(s["mouth"], lip, 0.16, 0.141)
    orbital = g(0.5, 0, 0.28, 0.182)
    lower = g(0.48, -0.172, 0.29, 0.101)
    # Regional depth and soft-tissue modes. Keep corneal geometry fixed.
    rim = g(0.5, 0.076, 0.24, 0.064)
    modes = {
        "nasalBase": delta(0, -0.037 * wing, 0.048 * wing + 0.017 * tip),
        "alarWidth": delta(0.047 * np.tanh(x / 0.153) * wing, 0, 0.012 * wing),
        "nasalTip": delta(
            0, -0.029 * tip, 0.041 * tip + 0.026 * g(0, base + 0.35, 0.21, 0.29)
        ),
        "bridge": delta(dz=0.065 * g(0.14, base + 0.365, 0.153, 0.305)),
        "malar": delta(0.074 * x * cheek, -0.049 * cheek, 0.12 * cheek),
        "cheekFold": delta(
            dz=0.061 * g(0.65, -0.94, 0.316, 0.434)
            - 0.019 * g(0.451, -0.935, 0.098, 0.255)
        ),
        "jowl": delta(
            0.094 * x * g(0.68, lip - 0.085, 0.4, 0.34),
            -0.075 * g(0.64, lip, 0.35, 0.38),
            0.121 * g(0.585, lip, 0.29, 0.3),
        ),
        "jaw": delta(0.074 * x * jaw, -0.045 * jaw, 0.046 * jaw),
        "chin": delta(
            0,
            -0.046 * g(0, -s["chin"] + 0.08, 0.71, 0.24),
            0.048 * g(0, -s["chin"] + 0.18, 0.363, 0.19),
        ),
        "lid": delta(0, 0.16 * y * orbital, 0),
        "lowerLid": delta(0, -0.028 * lower, 0.047 * lower),
        "hood": delta(
            0, -0.006 * rim, 0.016 * rim - 0.012 * g(0.505, 0.147, 0.258, 0.03)
        ),
        "brow": delta(
            dz=0.04 * g(0.51, 0.207, 0.31, 0.126) - 0.037 * g(0.08, 0.21, 0.12, 0.185)
        ),
        "lipVolume": delta(dz=0.026 * mouth - 0.013 * g(0.093, lip, 0.34, 0.028)),
        "mouthWidth": delta(0.115 * x * mouth, 0, 0),
        "lipLine": delta(0, 0.029 * mouth, 0.008 * mouth),
        "corners": delta(0, 0.02 * corner, -0.017 * corner),
    }

    # Keep the globe openings from being occluded by cheek/brow motions.
    boundary = np.clip((np.hypot((u - 0.5) / 0.23, y / 0.11) - 0.8) / 0.85, 0, 1)
    for k in modes:
        if k != "lid":
            modes[k] *= (boundary**2 * (3 - 2 * boundary))[:, None]
    if loops:
        # Each band between two tracked contours has the same perimeter count.
        # Interpolate across that band so the displacement peaks at its center.
        def envelope(region, start, peak, end):
            track = loops[region]
            weight = np.zeros_like(x)
            a, b, c = [track[key][0] for key in (start, peak, end)]
            weight[a:c] = np.interp(np.arange(a, c), [a, b, c], [0, 1, 0])
            return weight

        for side in ("eyeL", "eyeR"):
            pad = envelope(side, "crease", "pad", "margin")
            modes[side + "Fold"] = delta(
                dz=0.016 * pad, dy=-0.009 * pad * np.tanh(15 * (y + 0.012))
            )
        crest = envelope("lips", "border", "crest", "seam")
        upper = 0.5 + 0.5 * np.tanh((y - lip) * 32)
        modes["upperLip"] = delta(dz=0.018 * crest * upper)
        modes["lowerLip"] = delta(dz=0.018 * crest * (1 - upper))
        modes["mouthTilt"] = delta(dy=0.038 * x * mouth)
    return modes


def correct(url, fit, rig):
    import mitsuba as mi
    import drjit as dr

    mi.set_variant("llvm_ad_rgb")
    dr.set_thread_count(min(4, dr.thread_count()))
    X, Y, gray, mask, skin, eye = reference(url, fit)
    head = rig["parts"][0]
    source = np.asarray(head["points"])
    controls = fields(source, fit["shape"], head.get("featureLoops"))
    if "volume" in head:
        from film.craniofacial import fields as volume_fields

        controls.update(volume_fields(source, fit["shape"]))
    parts = [
        p for p in rig["parts"] if p["name"] == "head" or p["name"].startswith("Globe ")
    ]
    vertices = np.vstack([p["points"] for p in parts]).astype("f")
    faces = np.concatenate(
        [
            np.asarray(p["indices"]) + start
            for p, start in zip(
                parts, np.cumsum([0] + [len(p["points"]) for p in parts])
            )
        ]
    ).astype("uint32")
    mesh = mi.Mesh("study", len(vertices), len(faces) // 3, has_vertex_normals=True)
    params = mi.traverse(mesh)
    params["faces"] = faces
    params["vertex_positions"] = vertices.ravel()
    params.update()
    scene = mi.load_dict({"type": "scene", "face": mesh})
    scene_params = mi.traverse(scene)
    key = next(k for k in scene_params.keys() if k.endswith("vertex_positions"))

    def update(v):
        vertices[: len(v)] = v
        scene_params[key] = vertices.flatten()
        scene_params.update()

    # Orthographic camera matched to the line through both pupils.
    def camera(yaw, pitch):
        a, e = np.deg2rad([yaw, pitch])
        axis = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
        right = np.array([1.0, 0, 0]) - axis * axis[0]
        scale = np.linalg.norm(right)
        right /= scale
        down = np.cross(right, axis)
        pos = (
            np.array([0, -0.012, 0.91])
            + axis * 5
            + scale * (X[..., None] * right + Y[..., None] * down)
        )
        ray = mi.Ray3f(
            mi.Point3f(*pos.reshape(-1, 3).T.copy()), mi.Vector3f(*(-axis).tolist())
        )
        return ray, np.stack((right, down, axis))

    # Estimate alar extent from the paired nose-base landmarks, and mouth
    # extent from the detected oral seam. Preserve the visible eye apertures.
    s = fit["shape"]
    anchors = {}
    x, y, z = source.T
    for name, cx, cy in [
        ("ala", s["ala"] * 1.08, -s["base"] + 0.129),
        ("lip", s["mouth"], -s["seam"]),
    ]:
        anchors[name] = [
            np.argmin((x - sign * cx) ** 2 + (y - cy) ** 2 + 10 * (z < 0.4))
            for sign in (-1, 1)
        ]

    def span(name):
        return np.ptp(vertices[anchors[name], 0])

    # Track the mouth crease in the eye-aligned image. Sample the seam
    # between the lip peaks, not pigmentation or teeth inside the mouth.
    col = abs(X) < s["mouth"] * 0.78
    cross = (gray[:-6] + gray[6:]) * 0.5 - gray[3:-3]
    ridge = (cross * col[3:-3]).sum(1)
    band = abs(Y[3:-3, 0] - s["seam"]) < 0.13
    peak = np.argmax(np.where(band, ridge, -np.inf))
    seam_target = Y[3 + peak, 0]
    reliable = ridge[peak] > 0.35
    seam_vertex = np.argmin(x * x + (y + s["seam"]) ** 2 + 10 * (z < 0.5))
    trials = 0

    def evaluate(cam, penalty=0):
        nonlocal trials
        trials += 1
        ray, axes = cam
        hit = scene.ray_intersect(ray)
        normals = np.asarray(hit.sh_frame.n).T @ axes.T
        valid = np.asarray(hit.is_valid()).reshape(X.shape)
        use = valid & mask
        if use.sum() < 350:
            return 1e3
        # Fit diffuse lighting as nuisance variables rather than baking shadows.
        n = normals[use.ravel()]
        mat = np.column_stack([np.ones(len(n)), n, X[use], Y[use]])
        light = np.linalg.solve(mat.T @ mat + np.eye(6) * 0.5, mat.T @ gray[use])
        error = np.abs(gray[use] - mat @ light)
        importance = 1 + eye[use] + (abs(X[use]) < 0.43)
        loss = np.average(np.minimum(error, 0.44), weights=importance)
        missing = (mask & ~valid).sum() / mask.sum()
        outline = (Y > 0.24) & (Y < 1.38) & (abs(X) > 0.77)
        excess = np.mean((valid & ~skin)[outline])
        width_cost = 0.19 * abs(span("ala") - s["ala"] * 2.3) + 0.085 * abs(
            span("lip") - 2 * s["mouth"]
        )
        # Match visible eye openings, excluding shadows on the cheeks.
        seen = np.asarray(hit.prim_index).reshape(X.shape)
        globe = valid & (seen >= len(head["indices"]) // 3)
        aperture_cost = 0
        for side, target in zip((-1, 1), s["eyes"]):
            observed = globe & eye & (X * side > 0)
            aperture_cost += abs(
                observed.sum() * (X[0, 1] - X[0, 0]) * (Y[1, 0] - Y[0, 0])
                - 0.29 * target
            )
        # Foreground occupancy beside the jaw. Limit influence of hair, neck and shirt.
        band = (Y > 0.16) & (Y < 1.19) & (abs(X) > 0.65) & (abs(X) < 1.31)
        outline_error = np.mean((valid != skin)[band])
        projection = (vertices[seam_vertex] - [0, -0.012, 0.91]) @ axes[1] / axes[0, 0]
        lip_error = 0.074 * abs(projection - seam_target) if reliable else 0.0
        return float(
            lip_error
            + penalty
            + loss
            + 0.16 * missing
            + 0.055 * excess
            + width_cost
            + 0.23 * aperture_cost
            + 0.09 * outline_error
        )

    candidates = [
        (evaluate(camera(a, e)), a, e)
        for a in (-30, -15, 0, 15, 30)
        for e in (0, 16, 32)
    ]
    initial, yaw, pitch = min(candidates)
    if not initial < 1:
        raise ValueError("No reliable alignment.")
    initial, yaw, pitch = min(
        (evaluate(camera(yaw + a, pitch + e)), yaw + a, pitch + e)
        for a in (-6, 0, 6)
        for e in (-7, 0, 7)
    )
    cam = camera(yaw, pitch)
    indices = faces[: len(head["indices"])].reshape(-1, 3)

    def areas(v):
        a, b, c = v[indices].transpose(1, 0, 2)
        return np.cross(b - a, c - a)

    base_area = areas(source)

    def safe(v):
        after = areas(v)
        return np.all(
            np.einsum("ij,ij->i", after, base_area)
            > 0.08 * np.einsum("ij,ij->i", base_area, base_area)
        )

    best = initial
    current = source.copy()
    weights = dict.fromkeys(controls, 0.0)
    history = [best]
    # Coarse moves can all fail on a nearly aligned face. Always try the
    # finer scales before declaring a plateau. Bound work on older CPUs.
    reason = "trial budget"
    for step in (0.75, 0.375, 0.1875, 0.09375, 0.09375, 0.046875, 0.046875):
        for name, basis in controls.items():
            saved = current
            start = weights[name]
            for inc in (-step, step):
                if (
                    (name == "lid" and start + inc < -0.2)
                    or (name == "jowl" and start + inc < -0.38)
                    or abs(start + inc) > 1.21
                ):
                    continue
                v = saved + inc * basis
                update(v)
                trial = {**weights, name: start + inc}
                value = evaluate(cam, 0.0015 * sum(w * w for w in trial.values()))
                if value < best - 1.0e-5 and safe(v):
                    best = value
                    weights[name] = start + inc
                    current = v
        history.append(best)
        if step <= 0.09375 and history[-2] - best < 0.00005:
            reason = "plateau"
            break
    current = current.round(6)
    update(current)
    final = evaluate(cam, 0.0015 * sum(w * w for w in weights.values()))
    if final > initial + 1e-6 or not safe(current) or not np.isfinite(current).all():
        raise ValueError("Neutral fit diverged.")
    head["points"] = current.round(6).tolist()
    if "volume" in head:
        head["volume"]["corrections"] = {
            k: weights[k] for k in head["volume"]["initial"]
        }
    return dict(
        provider="Mitsuba",
        objective="masked-log-shading-outline/1",
        yaw=yaw,
        pitch=pitch,
        history=history,
        loss=final,
        trials=trials,
        controls=weights,
        review="required",
        stop=reason,
    )
