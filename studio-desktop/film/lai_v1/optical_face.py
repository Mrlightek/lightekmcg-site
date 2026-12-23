"""Upgrade an editable Artistry tissue rig while keeping existing part indices stable."""

import numpy as np
from film_scene import req


def fit(doc, actor_id):
    obj = next((a for a in doc["stage3d"]["objects"] if a["id"] == actor_id), None)
    req(
        obj and obj.get("rig", {}).get("anatomyVersion") == "artistry-tissue/3",
        "Choose a tissue study first.",
    )
    rig = obj["rig"]
    parts = {p["name"]: p for p in rig["parts"]}

    def mat(name, rgb, roughness, **extra):
        rig["materials"].append(
            dict(name=name, base=[*rgb, 1], roughness=roughness, metallic=0, **extra)
        )
        return len(rig["materials"]) - 1

    def build(name, base, slot, points, indices, controls, replace=None):
        src = np.asarray(base["points"])
        mapped = [int(np.argmin(np.sum((src - v) ** 2, axis=1))) for v in points]
        p = dict(
            name=name,
            node=base["node"],
            material=slot,
            points=np.round(points, 7).tolist(),
            indices=indices,
            morphs=[
                dict(name=k, deltas=np.round(v, 7).tolist())
                for k, v in controls.items()
            ],
        )
        if "skin" in base:
            p.update(
                skin=base["skin"],
                weights=[base["weights"][i] for i in mapped],
                joints=[base["joints"][i] for i in mapped],
            )
        if replace is None:
            rig["parts"].append(p)
        else:
            replace.clear()
            replace.update(p)

    def bridge(idx, n, j):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            idx.extend([a, b, b + n, a, b + n, a + n])

    glass = mat("Corneal interface", [1, 1, 1], 0.027, optics="cornea/1")
    for side in "lr":
        sclera = parts["Sclera " + side]
        white = np.array(sclera["points"])
        pupil = np.asarray(parts["Pupil " + side]["points"])
        center = pupil.mean(0)
        w = np.ptp(white[:, 0]) / 0.864
        req(w > 1e-5, "Degenerate ocular aperture")
        profile = np.polyfit((white[:, 0] - center[0]) / w, white[:, 2], 2)
        v = []
        idx = []
        n = 16
        # Front, limbal edge and posterior curvature. The iris stays behind the shell.
        for j, (radius, lift) in enumerate(
            ((0.48, 0.057), (1, 0.03), (0.98, 0.026), (0.48, 0.037))
        ):
            for k in range(n):
                a = k * 2 * np.pi / n
                x = 0.154 * radius * np.cos(a)
                y = 0.073 * radius * np.sin(a)
                v.append(
                    [
                        center[0] + w * x,
                        center[1] + w * y,
                        np.polyval(profile, x) + w * lift,
                    ]
                )
            if j:
                bridge(idx, n, j - 1)
        for front in (True, False):
            pole = len(v)
            v.append([*center[:2], profile[2] + w * (0.067 if front else 0.042)])
            for i in range(n):
                k = (i + 1) % n
                idx.extend([pole, i, k] if front else [pole, 3 * n + k, 3 * n + i])
        # Ring winding is opposite the caps when traversing from front to back.
        idx[: 18 * n] = np.array(idx[: 18 * n]).reshape(-1, 3)[:, ::-1].ravel().tolist()
        # The shell remains closed through a blink. Follow the pupil's curved
        # gaze path, extending the same depth gradient over the limbal edge.
        controls = {"Blink " + side.upper(): np.tile([0, 0, -0.16 * w], (len(v), 1))}
        for m in parts["Pupil " + side]["morphs"]:
            if m["name"] in ("Look Left", "Look Right"):
                displacements = np.asarray(m["deltas"])
                slope = np.polyfit(pupil[:, 0] - center[0], displacements[:, 2], 1)
                controls[m["name"]] = [
                    [displacements[:, 0].mean(), 0, np.polyval(slope, x - center[0])]
                    for x, y, z in v
                ]
        build(
            "Cornea " + side,
            sclera,
            glass,
            v,
            idx,
            controls,
            parts["Corneal reflection " + side],
        )
        eye = parts["eye_" + side]
        a = np.asarray(eye["points"])
        # Tuck the cut edge of the old lid into the orbit.
        u = (a[:, 0] - white[:, 0].mean()) / w
        h = (a[:, 1] - center[1]) / w
        a[:, 2] -= w * 0.107 * np.clip((np.hypot(u, h * 1.92) - 0.34) / 0.22, 0, 1) ** 2
        eye["points"] = a.round(7).tolist()
    mouth = parts["mouth"]
    arch = np.array(parts["Oral recess"]["points"])[:17]
    size = np.ptp(arch[:, 0])
    req(size > 1e-6, "Missing mouth span")
    gum = mat("Gingiva", [0.29, 0.075, 0.061], 0.35)
    shades = [
        mat("Enamel " + str(i + 1), rgb, 0.23 + i * 0.025, optics="enamel/1")
        for i, rgb in enumerate(
            ([0.62, 0.511, 0.376], [0.58, 0.469, 0.335], [0.52, 0.392, 0.257])
        )
    ]
    for lower in (False, True):
        label = "Lower" if lower else "Upper"
        sign = -1 if lower else 1
        # Bilateral quadrants from central incisor to second molar.
        row = []
        for i in range(14):
            rank = int(abs(i - 6.5))
            side = np.sign(i - 6.5)
            u = side * [0.057, 0.16, 0.25, 0.325, 0.386, 0.431, 0.459][rank]
            x, y, z = [
                np.interp(0.5 + u, np.linspace(0, 1, 17), axis) for axis in arch.T
            ]
            x += size * (0.005 if lower else -0.003)
            y -= size * (0.114 if lower else 0.060)
            z -= size * (0.078 + 0.050 * lower + max(0, rank - 2) ** 1.55 * 0.045)
            row.append([x, y, z])
            n = 8 if rank < 3 else 6
            rings = (
                [(0.71, -1), (0.99, -0.59), (1, 0.63), (0.78, 1)]
                if rank < 3
                else [(0.93, -1), (0.83, 1)]
            )
            pts = []
            idx = []
            for j, (scale, level) in enumerate(rings):
                if j:
                    bridge(idx, n, j - 1)
                for k in range(n):
                    a = 2 * np.pi * k / n
                    dx, dz = (
                        np.sign([np.sin(a), np.cos(a)])
                        * np.abs([np.sin(a), np.cos(a)]) ** 0.62
                    )
                    half = [0.058, 0.046, 0.042, 0.036, 0.032, 0.03, 0.028][rank] * (
                        0.94 if lower else 1
                    )
                    tx = dx * half * scale
                    height = [0.039, 0.034, 0.036, 0.033, 0.032, 0.031, 0.03][rank] * (
                        0.76 if lower else 1
                    )
                    cusp = (
                        (1 - abs(dx)) * 0.012
                        if rank == 2
                        else (0.004 * np.cos(3 * a) if rank >= 3 else 0.002 * abs(dx))
                    )
                    ty = height * level + (
                        0.006 * side * dx if rank == 1 else 0.002 * side * dx
                    )
                    if level * sign < 0:
                        ty -= sign * cusp
                    tz = scale * dz * (0.029 + 0.004 * rank) - side * tx * (
                        0.16 + 0.12 * rank
                    )
                    pts.append([x + size * tx, y + size * ty, z + size * tz])
            last = (len(rings) - 1) * n
            for k in range(1, n - 1):
                idx.extend([0, k + 1, k, last, last + k, last + k + 1])
            # Rigid teeth follow the two dental arches without stretching enamel.
            movement = np.tile(
                [
                    0,
                    -size * (0.189 if lower else 0.036),
                    size * (0.142 if lower else 0.18),
                ],
                (len(pts), 1),
            )
            old = parts[label + " crown " + str(i - 2)] if 3 <= i <= 10 else None
            build(
                label + " crown " + str(i + 1),
                mouth,
                shades[min(2, rank)],
                pts,
                idx,
                {"Jaw open": movement},
                old,
            )
        pts = []
        idx = []
        for i, (x, y, z) in enumerate(row):
            for h in (0.036, 0.087):
                pts.append([x, y + sign * size * h, z + size * 0.009])
            if i:
                a = 2 * i
                idx.extend([a - 2, a, a + 1, a - 2, a + 1, a - 1])
        build(
            label + " gingiva",
            mouth,
            gum,
            pts,
            idx,
            {
                "Jaw open": np.tile(
                    [
                        0,
                        -size * (0.189 if lower else 0.036),
                        size * (0.14 if lower else 0.17),
                    ],
                    (len(pts), 1),
                )
            },
        )
    for m in rig["materials"]:
        if m.get("skinLayers") == "epidermis-dermis/1":
            m["skinLayers"] = "pigment-perfusion/2"
    rig.update(anatomyVersion="artistry-optical/4", tissueSolver="tetrahedral/1")


def skin_maps(source, out, ident, linear):
    """RGB absorption approximation from the authored pigment. No biometric inference."""
    import OpenImageIO as oiio

    buf = oiio.ImageBuf(str(source))
    spec = buf.spec()
    req(
        0 < spec.width * spec.height <= 4194304 and spec.nchannels in (3, 4),
        "Invalid pigment map",
    )
    raw = buf.get_pixels(oiio.FLOAT)
    alpha = raw[:, :, 3:4] if spec.nchannels == 4 else 1
    rgb = np.clip(raw[:, :, :3] / np.maximum(alpha, 1e-6), 0, 1)
    if not linear:
        rgb = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    value = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    density = np.clip(-np.log(np.maximum(value, 0.003)) / 5, 0, 1)[:, :, None]
    blood = np.clip((rgb[:, :, 0:1] - rgb[:, :, 1:2]) / (0.05 + rgb[:, :, 0:1]), 0, 1)
    # Effective optical depths in RGB. The artwork sets local hue and density.
    pigment = density * np.array([0.12, 0.22, 0.39], dtype=np.float32)
    perfusion = blood * np.array([0.09, 0.58, 0.46], dtype=np.float32)
    result = {}
    for key, light in [
        ("epidermis", rgb * np.exp(-pigment * 0.32)),
        ("dermis", rgb * np.exp(pigment - perfusion) * 1.25),
        ("hypodermis", np.sqrt(rgb) * [0.71, 0.53, 0.31]),
    ]:
        path = out / (ident + "-" + key + ".exr")
        raw[:, :, :3] = light * alpha
        req(
            oiio.ImageBuf(np.ascontiguousarray(raw)).write(str(path)),
            "Skin layer write failed.",
        )
        result[key] = str(path.resolve())
    return result
