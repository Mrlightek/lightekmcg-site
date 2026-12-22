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
    return result


def measure(stage, folder, goal):
    values = {}
    with np.load(folder / "cycles-poses.npz", allow_pickle=False) as poses:
        eyes = []
        for i, p in enumerate(stage["stage3d"]["objects"][0]["rig"]["parts"]):
            name = p.get("name", "")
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
    if not widths or not all(np.isfinite(x) and x > 0 for x in widths.values()):
        raise ValueError("Invalid projected landmarks")
    return dict(
        ratios=widths,
        error=float(np.mean([abs(x / goal[k] - 1) for k, x in widths.items()])),
    )


def adjust(stage, goal, measurement):
    rig = stage["stage3d"]["objects"][0]["rig"]
    _, mid, span = geometry(rig)
    factors = {
        k: np.clip(goal[k] / x, 0.58 if k == "Filigree hoop" else 0.9, 1.22)
        for k, x in measurement["ratios"].items()
    }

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
        return np.column_stack([x + delta * weight * gain, y, z])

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
    if "headwrap" not in layers or obj["characterDesign"]["hair"] != "wrap":
        return
    for c in obj["realism"]["components"]:
        if c["component"] == "HairGroom":
            c["children_per_guide"] = min(3, c["children_per_guide"])
    for p in obj["rig"]["parts"]:
        if p["name"] == "Temple curls":
            v = np.array(p["points"])
            v[:, 1] = 0.78 + (v[:, 1] - 0.78) * 0.72
            v[:, 0] *= 0.90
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
