"""Fit low-resolution internal volumes in Artistry rest space, Y up, +Z front."""

import numpy as np
from film_scene import req


def fit(doc, actor_id):
    actor = next((a for a in doc["stage3d"]["objects"] if a["id"] == actor_id), None)
    req(
        actor and actor.get("rig", {}).get("anatomyVersion") == "artistry-contours/1",
        "Fit contours once before adding volumes.",
    )
    rig = actor["rig"]
    parts = {p["name"]: p for p in rig["parts"]}
    req(
        {"head", "mouth", "nose", "eye_l", "eye_r"} <= parts.keys(),
        "Choose a complete Artistry rig.",
    )
    req(
        "uv" in parts["mouth"]
        and any(m["name"] == "Jaw open" for m in parts["mouth"].get("morphs", [])),
        "Requires a UV-mapped, articulated mouth.",
    )
    head = parts["head"]
    v = np.asarray(head["points"])
    size = np.ptp(v, axis=0)
    req(np.all(size > 1e-6), "Head has no volume.")
    center = v.min(0) + size / 2
    mouth = parts["mouth"]
    lips = np.array(mouth["points"])
    w = np.ptp(lips[:, 0])
    mid = lips[:, 0].mean()
    req(w > 1e-6, "Mouth has no width.")
    slots = {}

    def surface(name, base, vertices, triangles, paint, morphs=None):
        if paint not in slots:
            slots[paint] = len(rig["materials"])
            rig["materials"].append(
                dict(name=name, base=[*paint, 1], metallic=0, roughness=0.45)
            )
        src = np.asarray(base["points"])
        sample = [int(np.argmin(np.sum((src - q) ** 2, axis=1))) for q in vertices]
        part = dict(
            name=name,
            node=base["node"],
            material=slots[paint],
            points=np.round(vertices, 7).tolist(),
            indices=triangles,
            morphs=[
                dict(name=k, deltas=np.round(d, 7).tolist())
                for k, d in (morphs or {}).items()
            ],
        )
        if "skin" in base:
            part.update(
                skin=base["skin"],
                joints=[base["joints"][i] for i in sample],
                weights=[base["weights"][i] for i in sample],
            )
        rig["parts"].append(part)

    bone = (0.65, 0.49, 0.34)
    muscle = (0.33, 0.045, 0.036)

    def volume(name, origin, axes, paint, base=head, bend=None, jaw=0, n=12, rings=7):
        # Unique poles and a wrapped seam keep the scaffold watertight.
        pts = [[0, -1, 0]]
        idx = []
        for j in range(1, rings):
            a = np.pi * (j / rings - 0.5)
            for i in range(n):
                b = 2 * np.pi * i / n
                pts.append([np.sin(b) * np.cos(a), np.sin(a), np.cos(b) * np.cos(a)])
                k = 1 + (j - 1) * n + i
                h = 1 + (j - 1) * n + (i + 1) % n
                if j == 1:
                    idx.extend([0, h, k])
                else:
                    idx.extend([k - n, h - n, h, k - n, h, k])
                if j == rings - 1:
                    idx.extend([k, h, 1 + (rings - 1) * n])
        pts.append([0, 1, 0])
        q = np.array(pts, dtype=float)
        if bend:
            bend(q)
        p = origin + q @ np.array(axes)
        delta = np.zeros_like(p)
        delta[:, 1] = -jaw * w * 0.27
        delta[:, 2] = -jaw * w * 0.04
        surface(name, base, p, idx, paint, {"Jaw open": delta} if jaw else {})

    def skull(q):
        x, y, z = q.T
        x *= 0.9 + 0.14 * y
        z -= (
            0.25
            * np.maximum(z, 0)
            * np.exp(-(((np.abs(x) - 0.52) / 0.27) ** 2) - ((y + 0.26) / 0.19) ** 2)
        )

    volume(
        "Cranial vault",
        center + size * [0, 0.074, -0.035],
        np.diag(size * [0.431, 0.357, 0.36]),
        bone,
        bend=skull,
        n=20,
        rings=10,
    )

    def mandibular(q):
        x, y, z = q.T
        y += 1.1 * x * x
        z -= 2 * x * x

    volume(
        "Mandible",
        center + size * [0, -0.336, 0.196],
        np.diag(size * [0.31, 0.079, 0.12]),
        bone,
        bend=mandibular,
        jaw=1,
    )

    def field(p, anchor, radii):
        return np.exp(-np.sum(((p - anchor) / radii) ** 2, axis=1))

    def target(part, name, d):
        m = next((m for m in part.get("morphs", []) if m["name"] == name), None)
        if m:
            m["deltas"] = (np.asarray(m["deltas"]) + d).round(7).tolist()
        else:
            part.setdefault("morphs", []).append(
                dict(name=name, deltas=d.round(7).tolist())
            )

    for side, sign in [("l", -1), ("r", 1)]:
        eye = parts["eye_" + side]
        pts = np.array(eye["points"])
        pivot = (pts.min(0) + pts.max(0)) / 2
        width = np.ptp(pts[:, 0])
        req(width > 1e-6, "Eye has no width.")
        radius = width * 0.415
        normal = np.array([-np.polyfit(pts[:, 0], pts[:, 2], 1)[0], 0, 1])
        normal /= np.linalg.norm(normal)
        origin = pivot - normal * radius * 1.24
        volume(
            "Globe " + side, origin, np.eye(3) * radius, (0.42, 0.31, 0.22), base=eye
        )
        # Dome the textured, blinking lid and iris surfaces together with their trims.
        for p in rig["parts"]:
            if p is eye or (
                p["name"].endswith(" " + side)
                and any(
                    m["name"] == "Blink " + side.upper() for m in p.get("morphs", [])
                )
            ):
                a = np.array(p["points"])
                bulge = field(a, pivot, width * np.array([0.32, 0.15, 0.5]))
                p["points"] = (
                    (a + bulge[:, None] * normal * width * 0.081).round(7).tolist()
                )
        start = pivot + size * [sign * 0.036, -0.119, -0.105]
        end = np.array(
            [mid + sign * 0.36 * w, lips[:, 1].mean(), lips[:, 2].max()]
        ) - size * [0, 0, 0.088]
        axis = start - end
        tangent = np.cross(axis, [0, 0, 1])
        tangent *= w * 0.063 / max(np.linalg.norm(tangent), 1e-8)
        volume(
            "Zygomaticus " + side,
            (start + end) / 2 - size * [0, 0, 0.154],
            [tangent, axis * 0.52, [0, 0, w * 0.048]],
            muscle,
            n=8,
            rings=5,
        )
        muscle_part = rig["parts"][-1]
        along = np.asarray(muscle_part["points"]) @ axis
        target(
            muscle_part,
            "Smile lift",
            ((along.max() - along) / max(np.ptp(along), 1e-8))[:, None] * axis * 0.095,
        )
        for p in [head, mouth]:
            a = np.asarray(p["points"])
            influence = field(
                a, end + size * [0, 0, 0.083], size * [0.135, 0.091, 0.145]
            )
            target(p, "Smile lift", influence[:, None] * axis * 0.095)
        # Broader cheek planes and the fold beside the mouth follow the muscle path.
        cheek = field(
            v, start + size * [-sign * 0.03, -0.005, 0.105], size * [0.167, 0.107, 0.22]
        )
        v[:, 2] += size[2] * 0.046 * cheek
    head["points"] = v.round(7).tolist()
    for p in [head, parts["nose"]]:
        rig["materials"][p["material"]]["subsurface"] = 0.16
    # Separate the lip vermilion around the oral aperture during jaw opening.
    openness = np.asarray(mouth["uv"])[:, 1]
    jaw = next(m for m in mouth["morphs"] if m["name"] == "Jaw open")
    movement = np.asarray(jaw["deltas"])
    movement[:, 1] = -w * (
        0.12 * openness + 0.22 / (1 + np.exp(-52 * (openness - 0.585)))
    )
    jaw["deltas"] = movement.round(7).tolist()
    # Fit a curved mouth seam to the visible edge of the textured lips.
    y0 = lips[:, 1].min() + 0.415 * np.ptp(lips[:, 1])
    samples = lips[np.abs(lips[:, 1] - y0) < 0.13 * np.ptp(lips[:, 1])]
    req(len(samples) >= 3, "Insufficient lip samples.")
    profile = np.polyfit((samples[:, 0] - mid) / w, samples[:, 2], 2)

    def lining(name, paint, lo, hi, width, offset):
        pts = []
        idx = []
        delta = []
        for j in range(2):
            for i in range(17):
                t = i / 8 - 1
                u = t * width
                taper = (1 - t * t) ** 0.7
                pts.append(
                    [
                        mid + w * u,
                        y0 + w * (0.032 * t * t + 0.002 * j),
                        w * offset + np.polyval(profile, u),
                    ]
                )
                delta.append(
                    [0, w * ((lo if j == 0 else hi) * taper - 0.088), w * 0.051 * taper]
                )
                if i and j:
                    k = i - 1
                    idx.extend([k, k + 1, k + 18, k, k + 18, k + 17])
        surface(name, mouth, pts, idx, paint, {"Jaw open": delta})

    lining("Oral recess", (0.035, 0.005, 0.006), -0.168, 0.028, 0.334, 0.005)
    lining("Upper incisors", (0.68, 0.54, 0.4), -0.029, 0.023, 0.225, 0.011)
    lining("Tongue surface", (0.31, 0.053, 0.057), -0.157, -0.119, 0.216, 0.012)
    rig["anatomyVersion"] = "artistry-volumes/2"
    rig["anatomyFit"] = dict(
        depth="estimated", layers=["cranial", "muscle", "ocular", "oral", "skin"]
    )
