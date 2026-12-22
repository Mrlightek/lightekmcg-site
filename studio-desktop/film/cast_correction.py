"""Measure the posed model in camera space, keeping the original rig editable."""

import numpy as np
from film.artistry_fit import world_layers, curve, geometry
from film.portrait_finish import project


def targets(stage):
    layers = world_layers(stage["artistrySource"])
    span = layers["eye_r"]["pivot"][0] - layers["eye_l"]["pivot"][0]
    result = {}
    for side, part in [("l", "right"), ("r", "left")]:
        eye = next(s for s in layers["eye_" + side]["shapes"] if s["id"] == "almond")
        result["Upper lashes " + part] = float(np.ptp(curve(eye["d"])[:, 0]) / span)
    for shape in layers.get("earring", {}).get("shapes", []):
        if shape["id"] == "hoop" and shape.get("d"):
            result["Filigree hoop"] = float(np.ptp(curve(shape["d"])[:, 1]) / span)
    profile = stage["artistryFit"]["reference"]
    result.update(jaw=profile["jaw"], chin=profile["chin"], smile=profile["smile"])
    return result


def measure(stage, folder, goal):
    values = {}
    with np.load(folder / "cycles-poses.npz", allow_pickle=False) as poses:
        eyes = []
        for i, p in enumerate(stage["stage3d"]["objects"][0]["rig"]["parts"]):
            name = p.get("name", "")
            if name == "Face, ears and neck":
                import hashlib, json
                from pathlib import Path

                topology = hashlib.sha256(
                    json.dumps(p["indices"], separators=(",", ":")).encode()
                ).hexdigest()
                bindings = json.loads(
                    (
                        Path(__file__).resolve().parents[1]
                        / "schemas/portrait-correspondences.json"
                    ).read_text()
                )
                anchors = next(
                    m["anchors"]
                    for m in bindings["meshes"]
                    if m["topology"] == topology
                )
                vertices = poses["rig-0-" + str(i)][0]
                face, _ = project(stage["shots"][0], vertices, 432, 648, 0)
                continue
            if not name.startswith("Eye ") and name not in goal:
                continue
            xy, _ = project(stage["shots"][0], poses["rig-0-" + str(i)][0], 432, 648, 0)
            if name.startswith("Eye "):
                eyes.append(xy.mean(0))
            else:
                values.setdefault(name, []).append(
                    np.ptp(xy[:, int(name == "Filigree hoop")])
                )
    span = abs(eyes[0][0] - eyes[1][0])
    widths = {k: float(np.mean(v) / span) for k, v in values.items() if goal[k] > 0}
    mouth = face[anchors["mouth"], 1].mean()
    chin = face[anchors["chin"], 1].mean()
    for name, y in [("jaw", mouth), ("chin", (mouth + chin) * 0.5)]:
        strip = face[(abs(face[:, 1] - y) < span * 0.045) & (vertices[:, 2] > 0.085), 0]
        if len(strip) > 1:
            widths[name] = float(np.ptp(strip) / span)
    if not widths or not all(np.isfinite(x) and x > 0 for x in widths.values()):
        raise ValueError("Invalid projected landmarks")
    widths["smile"] = float((mouth - face[anchors["lipWidth"], 1].mean()) / span)
    return dict(
        ratios=widths,
        error=float(
            np.mean(
                [abs(x - goal[k]) / max(abs(goal[k]), 0.1) for k, x in widths.items()]
            )
        ),
    )


def adjust(stage, goal, measurement):
    rig = stage["stage3d"]["objects"][0]["rig"]
    _, mid, span = geometry(rig)
    factors = {
        k: np.clip(goal[k] / x, 0.58 if k == "Filigree hoop" else 0.9, 1.22)
        for k, x in measurement["ratios"].items()
        if k != "smile"
    }

    # Offset the initial acting cue, preserving later speech and emotional beats.
    error = goal["smile"] - measurement["ratios"]["smile"]
    for key in stage["stage3d"]["objects"][0]["filmExpressions"]["mouth-corner-puller"]:
        key["value"] = float(
            np.clip(key["value"] + error * 4 * np.exp(-key["time"] / 0.32), 0, 1)
        )
    levels = stage["portraitBrief"]["artistry"]["ratios"]

    def sockets(v):
        x, y, z = v.T
        delta = x - np.sign(x) * span / 2
        gain = (
            np.where(
                x < 0,
                factors.get("Upper lashes right", 1),
                factors.get("Upper lashes left", 1),
            )
            - 1
        )
        weight = (
            np.clip((0.46 - np.abs(delta) / span) / 0.19, 0, 1)
            * np.clip((0.32 - abs(y - mid) / span) / 0.20, 0, 1)
            * np.clip((z - 0.105) / 0.02, 0, 1)
        )
        jaw = np.interp(
            (mid - y) / span,
            [
                levels["nose"],
                levels["mouth"],
                (levels["mouth"] + levels["chin"]) / 2,
                levels["chin"] + 0.05,
            ],
            [0, factors.get("jaw", 1) - 1, factors.get("chin", 1) - 1, 0],
        )
        outer = np.clip((abs(x) / span - 0.39) / 0.2, 0, 1) * np.clip(
            (z - 0.06) / 0.035, 0, 1
        )
        return np.column_stack(
            [x + delta * weight * gain + x * outer * np.clip(jaw, -0.08, 0.08), y, z]
        )

    for p in rig["parts"]:
        name = p.get("name", "")
        v = np.array(p["points"])
        if name.startswith(
            ("Upper lashes", "Eye ", "Face, ears and neck", "Expressive brows")
        ):
            fitted = sockets(v)
            for morph in p.get("morphs", []):
                morph["deltas"] = (
                    (sockets(v + np.array(morph["deltas"])) - fitted).round(6).tolist()
                )
        elif name == "Filigree hoop" and name in factors:
            anchor = v.mean(0)
            anchor[1] = v[:, 1].max()
            fitted = anchor + (v - anchor) * factors[name]
        else:
            continue
        p["points"] = fitted.round(6).tolist()


def refine(stage, out, render):
    from copy import deepcopy

    goal = targets(stage)
    before = measure(stage, out / "still", goal)
    receipt = dict(targets=goal, before=before, accepted=False)
    if before["error"] > 0.025:
        trial = deepcopy(stage)
        adjust(trial, goal, before)
        render(trial, out / "trial")
        after = measure(trial, out / "trial", goal)
        receipt["trial"] = after
        if after["error"] < before["error"] and all(
            abs(x - goal[k]) <= abs(before["ratios"][k] - goal[k]) + 0.002
            for k, x in after["ratios"].items()
        ):
            stage = trial
            receipt["accepted"] = True
    stage["artistryFit"]["projection"] = receipt
    return stage, out / ("trial" if receipt["accepted"] else "still")


def styling(stage):
    """Let the original wrap palette and side locks survive key lighting."""
    layers = world_layers(stage["artistrySource"])
    obj = stage["stage3d"]["objects"][0]
    from film.character_surface import png_map

    body = {s["id"]: s for s in layers.get("body", {}).get("shapes", [])}
    dye = body.get("blouse", {}).get("fill")
    if isinstance(dye, dict) and dye.get("stops"):
        stops = dye["stops"]
        base = np.array(list(bytes.fromhex(stops[len(stops) // 2][1][1:7])), float)
        y, x = np.mgrid[:512, :512]
        fabric = (
            base * [0.65, 0.79, 0.82]
            + (3 * np.sin(x * 2) + 3 * np.cos(y * 3) + 6 * np.cos(x * 0.14 + y * 0.07))[
                ..., None
            ]
        )
        if any(name.startswith("leaf") for name in body):
            u = (x + 128 * (y // 256)) % 256 - 128
            v = y % 256 - 128
            for angle in (-0.68, 0.68):
                a = u * np.cos(angle) - v * np.sin(angle)
                b = u * np.sin(angle) + v * np.cos(angle)
                fabric[((a - 10) / 10) ** 2 + ((b - 7) / 5) ** 2 < 1] = base * 1.4
            fabric[u * u + v * v < 20] = [208, 170, 93]
        # Project the source trim onto the front panel, then keep it in the
        # garment UVs so it follows the skinning animation.
        if "neckbinding" in body:
            binding = body["neckbinding"].get("stroke") or body["neckbinding"].get(
                "fill"
            )
            if isinstance(binding, str) and binding.startswith("#"):
                thread = np.asarray(list(bytes.fromhex(binding[1:7])), float)
                panel = next(p for p in obj["rig"]["parts"] if p["material"] == 1)
                vx, vy, vz = np.asarray(panel["points"]).T
                panel["uv"] = (
                    np.column_stack((0.5 + vx / 0.44, (vy - 0.2) / 0.44))
                    .round(6)
                    .tolist()
                )
                horizontal = abs(x / 512 - 0.5) * 0.44
                altitude = (1 - y / 512) * 0.44 + 0.2
                edge = horizontal - np.interp(
                    altitude,
                    [0.41, 0.47, 0.52, 0.56, 0.6],
                    [0, 0.011, 0.021, 0.035, 0.061],
                )
                line = (
                    (altitude > 0.41)
                    & (altitude < 0.595)
                    & (edge < 0.011)
                    & (edge > -0.002)
                )
                fabric[line] = thread * 0.69
                fabric[line & (edge > 0.009)] = thread
        material = obj["rig"]["materials"][1]
        material["baseMap"] = png_map(np.clip(fabric, 0, 255))
    if "headwrap" not in layers or obj["characterDesign"]["hair"] != "wrap":
        return
    if "necklace" not in layers:
        obj["rig"]["parts"][:] = [
            p for p in obj["rig"]["parts"] if p.get("name") != "Necklace"
        ]
    for c in obj["realism"]["components"]:
        if c["component"] == "HairGroom":
            c["children_per_guide"] = min(2, c["children_per_guide"])
    for p in obj["rig"]["parts"]:
        if p["name"] == "Temple curls":
            v = np.array(p["points"])
            v[:, 1] = 0.78 + (v[:, 1] - 0.78) * 0.72
            v[:, 0] *= 0.90
            # Curl complete guide rings together so the fibre emitter stays coherent.
            if len(v) % 44 == 0:
                strand = v.reshape(-1, 11, 4, 3)
                phase = (
                    np.arange(len(strand))[:, None, None] * 2.4
                    + np.linspace(0, 10, 11)[None, :, None]
                )
                strand[:, :, :, 0] += 0.004 * np.cos(phase)
                strand[:, :, :, 1] += 0.005 * np.sin(phase)
                strand[:, :, :, 2] += 0.002 * np.sin(phase * 0.8)
                strand[:, :, :, 1] -= (
                    0.009 * (np.arange(len(strand)) % 5 == 0)[:, None, None]
                )
            p["points"] = v.round(6).tolist()
        if p["name"].startswith(("Fold ", "Fitted wrap", "Wrap tie", "Madras loop")):
            m = obj["rig"]["materials"][p["material"]]
            fill = layers["headwrap"]["shapes"][0].get("fill")
            if isinstance(fill, dict) and fill.get("stops"):
                rgb = np.array(
                    list(bytes.fromhex(fill["stops"][len(fill["stops"]) // 2][1][1:7])),
                    float,
                )
                m["base"] = (rgb / max(1, rgb.max())).tolist() + [1]
                if p["name"].startswith("Fold "):
                    # Match the sweep of the painted lower edge across the forehead.
                    v = np.asarray(p["points"])
                    v[:, 1] -= v[:, 0] * np.clip((v[:, 2] - 0.08) / 0.08, 0, 1) * 0.17
                    p["points"] = v.round(6).tolist()
                    tx = np.asarray(p["uv"])
                    tx[:, 1] = tx[:, 1] * 0.85
                    # Continuous gold selvedge, independent of the fold's UV seam.
                    if any(s.get("stroke") for s in layers["headwrap"]["shapes"]):
                        yy, xx = np.mgrid[:512, :512]
                        woven = (
                            rgb * 0.8
                            + (4 * np.cos(xx * 2.2) + 5 * np.sin(yy * 0.19))[..., None]
                        )
                        band = (yy + 2 * np.sin(xx * np.pi / 128)) % 64
                        woven[band < 5] = [224, 176, 86]
                        m["baseMap"] = png_map(np.clip(woven, 0, 255))
                        m["base"] = [1, 1, 1, 1]
                    p["uv"] = tx.round(6).tolist()
