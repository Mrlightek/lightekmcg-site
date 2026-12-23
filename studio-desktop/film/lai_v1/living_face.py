"""Artistry ocular, enamel and tissue fitting. All dimensions are in rig rest space."""

import numpy as np
from film_scene import req


def fit(doc, actor_id):
    obj = next((o for o in doc["stage3d"]["objects"] if o["id"] == actor_id), None)
    req(
        obj and obj.get("rig", {}).get("anatomyVersion") == "artistry-volumes/2",
        "Fit facial volumes first.",
    )
    r = obj["rig"]
    parts = {p["name"]: p for p in r["parts"]}
    scene = doc["filmScene"]
    req(
        {"head", "nose", "mouth", "eye_l", "eye_r", "Upper incisors", "Oral recess"}
        <= parts.keys(),
        "Incomplete Artistry volumes.",
    )

    def material(name, rgb, rough):
        slot = len(r["materials"])
        r["materials"].append(
            dict(name=name, base=[*rgb, 1], roughness=rough, metallic=0)
        )
        return slot

    def attach(name, base, slot, v, idx, control, delta):
        src = np.asarray(base["points"])
        near = [np.argmin(np.sum((src - q) ** 2, axis=1)) for q in v]
        p = dict(
            name=name,
            node=base["node"],
            material=slot,
            points=np.round(v, 7).tolist(),
            indices=idx,
            morphs=[dict(name=control, deltas=np.round(delta, 7).tolist())],
        )
        if "skin" in base:
            p.update(
                skin=base["skin"],
                joints=[base["joints"][i] for i in near],
                weights=[base["weights"][i] for i in near],
            )
        r["parts"].append(p)

    sclera = material("Sclera", (0.52, 0.41, 0.31), 0.275)
    limbus = material("Limbal ring", (0.018, 0.008, 0.005), 0.21)
    iris = material("Iris stroma", (0.083, 0.028, 0.009), 0.19)
    pupil = material("Pupil", (0.004, 0.002, 0.002), 0.12)
    glint = material("Corneal highlight", (0.92, 0.83, 0.67), 0.09)
    for side in ("l", "r"):
        eye = parts["eye_" + side]
        slot = eye["material"]
        # Retire the source eye decal. Keep the lid mesh, weights and blink target.
        scene["materialBindings"] = [
            b
            for b in scene.get("materialBindings", [])
            if (b["object"], b["slot"]) != (actor_id, slot)
        ]
        r["materials"][slot] = dict(
            name="Lid skin",
            base=[0.235, 0.095, 0.051, 1],
            roughness=0.52,
            metallic=0,
            subsurface=0.13,
        )
        a = np.asarray(eye["points"])
        width = np.ptp(a[:, 0])
        req(width > 1e-5, "Eye width is missing.")
        x0 = a[:, 0].min() + width * 0.52
        y0 = a[:, 1].min() + np.ptp(a[:, 1]) * 0.27
        z = np.polyfit((a[:, 0] - x0) / width, a[:, 2], 2)
        blink = "Blink " + side.upper()

        def patch(name, mat, center, radius, height, steps, relief):
            v = []
            idx = []
            delta = []
            for j in range(5):
                for i in range(steps + 1):
                    t = (2 * i / steps - 1) * 0.999
                    x = center + radius * t
                    aperture = 0.073 * max(0.001, 1 - (x / 0.432) ** 2) ** 0.78
                    h = min(aperture, height * np.sqrt(1 - t * t))
                    y = (j / 2 - 1) * h
                    if mat == glint:
                        y += 0.036
                    depth = np.polyval(z, x) + width * (
                        0.054 + relief - 0.22 * x * x - 1.85 * y * y
                    )
                    if mat == iris:
                        depth += width * 0.002 * np.cos(61 * t)
                    v.append([x0 + x * width, y0 + width * y, depth])
                    delta.append([0, -width * y * 0.995, -width * (0.091 + relief)])
                    if i and j:
                        k = len(v) - 1
                        idx.extend(
                            [k - steps - 2, k - steps - 1, k, k - steps - 2, k, k - 1]
                        )
            attach(name + " " + side, eye, mat, v, idx, blink, delta)
            if name != "Sclera":
                for direction, shift in [("Left", -0.15), ("Right", 0.095)]:
                    travel = []
                    for vx, vy, vz in v:
                        x = (vx - x0) / width
                        dz = (
                            np.polyval(z, x + shift)
                            - np.polyval(z, x)
                            - 0.22 * width * ((x + shift) ** 2 - x * x)
                        )
                        travel.append([float(shift * width), 0, float(dz)])
                    r["parts"][-1]["morphs"].append(
                        dict(name="Look " + direction, deltas=travel)
                    )

        patch("Sclera", sclera, 0, 0.432, 0.16, 24, 0)
        patch("Limbus", limbus, 0.092, 0.119, 0.127, 16, 0.006)
        patch("Iris", iris, 0.092, 0.103, 0.112, 24, 0.012)
        patch("Pupil", pupil, 0.092, 0.06, 0.069, 14, 0.021)
        patch("Corneal reflection", glint, 0.062, 0.020, 0.018, 8, 0.026)
        # Drape the upper lash line and lower waterline over the new lid aperture.
        for label, sign in [("Upper lashes ", 1), ("Lower lid ", -1)]:
            line = parts.get(label + side)
            if line is None:
                continue
            xyz = np.asarray(line["points"])
            u = (xyz[:, 0] - x0) / width
            y = 0.073 * sign * np.maximum(0.001, 1 - (u / 0.432) ** 2) ** 0.78
            # Preserve each tubular stroke's radial cross-section.
            cross = xyz.reshape(-1, 4, 3)
            relative = xyz - np.repeat(cross.mean(axis=1), 4, axis=0)
            baseline = np.median(xyz[:, 1])
            xyz[:, 1] = (
                y0 + width * y + 0.52 * (xyz[:, 1] - baseline) + relative[:, 1] * 1.28
            )
            xyz[:, 2] = (
                np.polyval(z, u) + width * (0.079 - 0.22 * u * u) + relative[:, 2] * 1.6
            )
            line["points"] = xyz.round(7).tolist()
            for m in line["morphs"]:
                if m["name"] == blink:
                    m["deltas"] = (
                        np.column_stack((0 * u, -width * y, -0.02 * width + 0 * u))
                        .round(7)
                        .tolist()
                    )

    # Construct separate closed crowns along the measured upper and lower arc.
    mouth = parts["mouth"]
    seam = parts["Oral recess"]
    arch = np.asarray(seam["points"])[:17]
    width = np.ptp(arch[:, 0])
    req(width > 1e-5, "Missing dental arch.")
    enamel = material("Enamel", (0.69, 0.589, 0.44), 0.29)
    r["parts"].remove(parts["Upper incisors"])
    for lower in (False, True):
        for i in range(8):
            t = (i - 3.5) / 8
            u = 0.5 + t * 0.78
            x, y, z = [np.interp(u, np.linspace(0, 1, 17), axis) for axis in arch.T]
            half = width * (0.051 if abs(t) < 0.2 else 0.043)
            half *= 0.94 if lower else 1
            taper = 1 - (2 * u - 1) ** 2
            v = []
            idx = []
            delta = []
            for j, (scale, level) in enumerate(
                ((0.72, -1), (0.98, -0.67), (1, 0.67), (0.77, 1))
            ):
                for k in range(8):
                    phi = k * np.pi / 4
                    dx, dz = np.sign([np.sin(phi), np.cos(phi)]) * np.sqrt(
                        np.abs([np.sin(phi), np.cos(phi)])
                    )
                    xx = x + half * scale * dx
                    zz = np.interp(xx, arch[:, 0], arch[:, 2])
                    v.append(
                        [
                            xx,
                            y + width * 0.002 * level,
                            zz + width * (0.022 * scale * dz - 0.051),
                        ]
                    )
                    center = -0.341 if lower else -0.147
                    extent = 0.021 if lower else 0.058
                    delta.append(
                        [
                            0,
                            width * (center + extent * level * taper),
                            width * ((0.127 if lower else 0.151) - 0.04 * abs(t)),
                        ]
                    )
                    if j:
                        b = (j - 1) * 8 + k
                        c = (j - 1) * 8 + (k + 1) % 8
                        idx.extend([b, c, c + 8, b, c + 8, b + 8])
            for k in range(1, 7):
                idx.extend([0, k + 1, k, 24, 24 + k, 25 + k])
            attach(
                ("Lower" if lower else "Upper") + " crown " + str(i + 1),
                mouth,
                enamel,
                v,
                idx,
                "Jaw open",
                delta,
            )
    for name in ("head", "nose", "ear_l", "ear_r", "neck"):
        if name in parts:
            m = r["materials"][parts[name]["material"]]
            m.update(subsurface=0.09, skinLayers="epidermis-dermis/1")
    r.update(anatomyVersion="artistry-tissue/3", tissueSolver="facial-pbd/1")


def relax(part, rest, posed, controls, time):
    """Quasistatic position-based soft tissue with a finite history damping term."""
    if part["name"] != "head" or not part.get("morphs"):
        return posed
    goal = posed.copy()
    # Evaluate the preceding drive independently so out-of-order frames are repeatable.
    for m in part["morphs"]:
        keys = controls.get(m["name"])
        if keys:
            a, b = np.interp(
                [max(0, time - 1 / 24), time],
                [k["time"] for k in keys],
                [k["value"] for k in keys],
            )
            goal += 0.18 * (a - b) * np.asarray(m["deltas"])
    if np.array_equal(goal, rest):
        return posed
    tri = np.asarray(part["indices"]).reshape(-1, 3)
    edges = np.vstack((tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]))
    i, j = np.unique(np.sort(edges, axis=1), axis=0).T
    length = np.linalg.norm(rest[i] - rest[j], axis=1)
    degree = np.maximum(1, np.bincount(np.r_[i, j], minlength=len(rest)))[:, None]
    v = goal.copy()
    for _ in range(7):
        d = v[j] - v[i]
        change = (
            0.46
            * d
            * (1 - length / np.maximum(np.linalg.norm(d, axis=1), 1e-10))[:, None]
        )
        force = np.zeros_like(v)
        np.add.at(force, i, change)
        np.add.at(force, j, -change)
        v += force / degree + 0.2 * (goal - v)
    return v
