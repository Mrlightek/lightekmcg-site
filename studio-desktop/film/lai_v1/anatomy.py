"""Artistry rest-space anatomy. Preserve the painted UVs, weights and existing controls."""

import math
import numpy as np
from film_scene import req


def anatomy(doc, actor_id):
    actor = next(
        (o for o in doc["stage3d"]["objects"] if o["id"] == actor_id and o.get("rig")),
        None,
    )
    req(actor, "Select a performer.")
    rig = actor["rig"]
    req(
        not rig.get("anatomyVersion"),
        "Anatomy already fitted. Reuse the original study for another variation.",
    )
    parts = {p.get("name"): p for p in rig["parts"]}
    req(
        all(k in parts for k in ("head", "eye_l", "eye_r", "mouth", "nose"))
        and rig["materials"][parts["head"]["material"]].get("traceUnlit"),
        "Use an Artistry face with named eyes, nose, mouth and head.",
    )
    scene = doc["filmScene"]

    def box(p):
        v = np.array(p["points"])
        return v.min(0), np.maximum(np.ptp(v, axis=0), 1e-7)

    origin, span = box(parts["head"])
    # Field shared across every facial attachment avoids independent plate offsets.
    anchors = {}
    for k, p in parts.items():
        if k in ("eye_l", "eye_r", "nose", "mouth", "brow_l", "brow_r"):
            a, b = box(p)
            anchors[k] = (a + b * 0.5, b)
    for k in ["head", *anchors]:
        p = parts[k]
        v = np.array(p["points"])
        x, y, z = v.T

        def bell(cx, cy, w, h):
            return np.exp(-(((x - cx) / w) ** 2) - ((y - cy) / h) ** 2)

        delta = np.zeros_like(x)
        for side in ["l", "r"]:
            eye, d = anchors["eye_" + side]
            w = d[0]
            delta += w * (
                0.085 * bell(eye[0], eye[1] - 0.64 * w, 0.84 * w, 0.48 * w)
                - 0.058 * bell(eye[0], eye[1], 0.66 * w, 0.3 * w)
                + 0.048 * bell(eye[0], eye[1] + 0.32 * w, 0.6 * w, 0.19 * w)
            )
        mouth, ms = anchors["mouth"]
        delta += (
            ms[0]
            * 0.073
            * bell(mouth[0], mouth[1] - 0.61 * ms[0], 0.6 * ms[0], 0.31 * ms[0])
        )
        nose, ns = anchors["nose"]
        delta += (
            ns[0]
            * 0.06
            * bell(nose[0], nose[1] - 0.23 * ns[1], 0.36 * ns[0], 0.32 * ns[1])
        )
        if k == "mouth":
            delta += ms[0] * (
                0.033
                * bell(mouth[0], mouth[1] - 0.05 * ms[1], ms[0] * 0.43, 0.08 * ms[1])
                + 0.047
                * bell(mouth[0], mouth[1] - 0.23 * ms[1], 0.33 * ms[0], ms[1] * 0.105)
            )
        v[:, 2] += delta * np.clip((z - origin[2]) / span[2] * 3 - 1.2, 0, 1)
        p["points"] = v.round(7).tolist()
        if k == "head":
            for side in ["l", "r"]:
                eye, d = anchors["eye_" + side]
                cheek = bell(
                    eye[0], eye[1] - 0.55 * d[0], 0.68 * d[0], 0.42 * d[0]
                ) * np.clip((z - origin[2]) / span[2] * 3 - 1.2, 0, 1)
                p["morphs"].append(
                    dict(
                        name="Cheek raise " + side.upper(),
                        deltas=np.column_stack(
                            (0 * x, 0.022 * span[1] * cheek, 0.035 * span[0] * cheek)
                        )
                        .round(7)
                        .tolist(),
                    )
                )

    def solid(key, color, rough, coat=0):
        ident = "detail_" + key
        ids = {m["id"] for m in scene["filmMaterials"]}
        suffix = 1
        while ident in ids:
            ident = f"detail_{key}_{suffix}"
            suffix += 1
        scene["filmMaterials"].append(
            dict(
                id=ident,
                name=key.title(),
                color=color,
                roughness=rough,
                metalness=0,
                openPBR=dict(
                    specular_ior=1.43,
                    coat_weight=coat,
                    coat_roughness=0.08,
                    fuzz_weight=0,
                    transmission_weight=0,
                ),
            )
        )
        return ident

    lash = solid("lash", [0.04, 0.013, 0.008], 0.57)
    silver = solid("brow", [0.39, 0.32, 0.28], 0.49)
    rim = solid("waterline", [0.34, 0.134, 0.076], 0.23, 0.4)

    def strokes(source, label, material, curves):
        base = parts[source]
        p = np.asarray(base["points"])
        uv = np.asarray(base["uv"])
        points = []
        indices = []
        sample = []
        for curve in curves:
            start = len(points)
            for j, (u, v, r, lift) in enumerate(curve):
                # Coincident front/back UVs. Interpolate the visible surface only.
                dist = ((uv - [u, v]) ** 2).sum(1)
                near = np.argsort(dist)[:10]
                near = near[np.argsort(-p[near, 2])[:5]]
                weight = 1 / (dist[near] + 0.001)
                a, b = box(base)
                center = np.average(p[near], 0, weights=weight)
                scale = b[0] / np.ptp(uv[:, 0])
                center[0] = a[0] + (u - uv[:, 0].min()) * scale
                center[1] = a[1] + (uv[:, 1].max() - v) * b[1] / np.ptp(uv[:, 1])
                center[2] += scale * lift
                t = curve[min(j + 1, len(curve) - 1)]
                s = curve[max(0, j - 1)]
                dx = (t[0] - s[0]) * scale
                dy = (s[1] - t[1]) * b[1] / np.ptp(uv[:, 1])
                tangent = np.array([-dy, dx, 0]) / max(math.hypot(dx, dy), 1e-8)
                for i in range(4):
                    angle = i * math.pi / 2
                    points.append(
                        (
                            center
                            + scale
                            * r
                            * (
                                tangent * math.cos(angle)
                                + np.array([0, 0, math.sin(angle)])
                            )
                        )
                        .round(7)
                        .tolist()
                    )
                    sample.append(int(np.argmin(dist)))
                    if j:
                        a0 = start + 4 * (j - 1) + i
                        b0 = start + 4 * (j - 1) + (i + 1) % 4
                        indices.extend([a0, b0, a0 + 4, b0, b0 + 4, a0 + 4])
        slot = len(rig["materials"])
        m = next(m for m in scene["filmMaterials"] if m["id"] == material)
        rig["materials"].append(
            dict(
                name=label, base=m["color"] + [1], roughness=m["roughness"], metallic=0
            )
        )
        detail = dict(
            name=label,
            node=base["node"],
            material=slot,
            points=points,
            indices=indices,
            uv=[base["uv"][i] for i in sample],
        )
        if "skin" in base:
            detail.update(
                skin=base["skin"],
                joints=[base["joints"][i] for i in sample],
                weights=[base["weights"][i] for i in sample],
            )
        detail["morphs"] = [
            dict(name=m["name"], deltas=[m["deltas"][i] for i in sample])
            for m in base.get("morphs", [])
        ]
        rig["parts"].append(detail)
        scene.setdefault("materialBindings", []).append(
            dict(object=actor_id, slot=slot, material=material)
        )

    for side in ["l", "r"]:
        eye = "eye_" + side
        mirror = 1 if side == "r" else -1

        def upper(x):
            return 0.49 - 0.161 * math.sin(math.pi * x)

        curves = [
            [
                (
                    0.09 + 0.82 * t,
                    upper(t),
                    0.007 * math.sin(math.pi * t) + 0.001,
                    0.011,
                )
                for t in np.linspace(0, 1, 23)
            ]
        ]
        for x in np.linspace(0.1, 0.9, 17):
            length = 0.12 + 0.045 * math.cos(x * 35)
            curves.append(
                [
                    (
                        0.09 + 0.82 * x + mirror * 0.048 * t,
                        upper(x) - length * t * t,
                        0.0039 * (1.05 - t),
                        0.011 + 0.047 * t,
                    )
                    for t in np.linspace(0, 1, 4)
                ]
            )
        strokes(eye, "Upper lashes " + side, lash, curves)
        strokes(
            eye,
            "Lower lid " + side,
            rim,
            [
                [
                    (
                        0.12 + 0.76 * t,
                        0.56 + 0.174 * math.sin(math.pi * t),
                        0.0028 * math.sin(math.pi * t) + 0.0004,
                        0.012,
                    )
                    for t in np.linspace(0, 1, 19)
                ]
            ],
        )
        brow = "brow_" + side
        if brow in parts:
            strokes(
                brow,
                "Brow fibres " + side,
                silver,
                [
                    [
                        (
                            0.13 + 0.74 * x + mirror * 0.07 * t,
                            0.65 - 0.24 * math.sin(math.pi * x) - 0.23 * t,
                            0.003 * (1.08 - t),
                            0.009,
                        )
                        for t in (0, 0.6, 1)
                    ]
                    for x in np.linspace(0.02, 0.98, 28)
                ],
            )
    rig["anatomyVersion"] = "artistry-contours/1"
    return doc
