"""Camera-aware Artistry constraints for Studio's adult rig. Never infer profile depth as measured."""

import re
from film.portrait_landmarks import world_layers
import numpy as np


def curve(path):
    tokens = iter(re.findall(r"[MLCQZ]|[-+]?(?:\d*\.\d+|\d+\.?\d*)", path))
    pts = []
    for op in tokens:
        if op == "Z":
            pts.append(pts[0])
            continue
        n = {"M": 1, "L": 1, "C": 3, "Q": 2}[op]
        controls = [(float(next(tokens)), float(next(tokens))) for _ in range(n)]
        if op == "M":
            pts.extend(controls)
            continue
        p = np.array([pts[-1], *controls], float)
        t = np.linspace(0, 1, 33)[1:, None, None]
        for _ in range(n):
            p = p[..., 1:, :] * t + p[..., :-1, :] * (1 - t)
        pts.extend(p[:, 0])
    return np.asarray(pts)


def source_profile(raw):
    layers = world_layers(raw)

    def path(layer, key):
        return curve(next(p["d"] for p in layers[layer]["shapes"] if p["id"] == key))

    left, right = [np.array(layers["eye_" + s]["pivot"]) for s in "lr"]
    mid = (left + right) / 2
    span = right[0] - left[0]
    outline = path("head", "silhouette")

    def width(y):
        a, b = outline[:-1], outline[1:]
        mask = (a[:, 1] > y) != (b[:, 1] > y)
        a, b = a[mask], b[mask]
        if len(a) < 2:
            raise ValueError("Face silhouette does not enclose the feature row")
        return float(
            np.ptp(a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1]))
            / span
        )

    mouth = path("mouth", "seam")
    nose = path("nose", "bridge")
    eyes = [path("eye_" + side, "almond") for side in "lr"]
    return dict(
        temple=width(mid[1]),
        cheek=width(nose[:, 1].max()),
        jaw=width(mouth[:, 1].mean()),
        chin=width(0.5 * (mouth[:, 1].mean() + outline[:, 1].max())),
        turn=float((mid[0] - (outline[:, 0].max() + outline[:, 0].min()) / 2) / span),
        eyeWidth=float(np.mean([np.ptp(e[:, 0]) for e in eyes]) / span),
        eyeHeight=float(np.mean([np.ptp(e[:, 1]) for e in eyes]) / span),
        smile=float((mouth[:, 1].mean() - (mouth[0, 1] + mouth[-1, 1]) / 2) / span),
    )


def geometry(rig):
    parts = {p.get("name"): p for p in rig["parts"]}
    eyes = [p for name, p in parts.items() if name and name.startswith("Eye ")]
    if len(eyes) != 2:
        raise ValueError("Expected two independent eyes")
    centers = np.array([np.mean(p["points"], axis=0) for p in eyes])
    return parts, centers.mean(axis=0)[1], float(np.ptp(centers[:, 0]))


def widths(rig, ratios):
    parts, mid, span = geometry(rig)
    p = np.array(parts["Face, ears and neck"]["points"])
    x, y, z = p.T
    result = {}
    for name, level in [
        ("temple", 0),
        ("cheek", ratios["nose"]),
        ("jaw", ratios["mouth"]),
        ("chin", 0.5 * (ratios["mouth"] + ratios["chin"])),
    ]:
        ring = x[(np.abs(y - mid + level * span) < 0.065 * span) & (z > 0.1)]
        if len(ring) < 2:
            raise ValueError("No cross-section at " + name)
        result[name] = float(np.ptp(ring) / span)
    return result


def frame(rig, profile, art):
    parts, mid, span = geometry(rig)
    actual = widths(rig, art["ratios"])
    widen = np.clip(actual["temple"] / profile["temple"], 0.98, 1.17)
    offset = (widen - 1) * span / 2

    def smooth(a):
        a = np.clip(a, 0, 1)
        return a * a * (3 - 2 * a)

    def socket(p):
        x, y, z = p.T
        radius = np.abs(x) / span
        mask = (
            smooth(radius / 0.25)
            * smooth((1.23 - radius) / 0.50)
            * smooth((z - 0.09) / 0.04)
            * smooth((0.66 - np.abs(y - mid) / span) / 0.41)
        )
        return np.column_stack((x + offset * np.sign(x) * mask, y, z))

    for name, part in parts.items():
        if not name:
            continue
        points = np.asarray(part["points"])
        if name.startswith("Eye "):
            points[:, 0] += np.sign(points[:, 0].mean()) * offset
            part["points"] = points.round(6).tolist()
        elif name in ("Face, ears and neck", "Expressive brows") or name.startswith(
            "Upper lashes"
        ):
            fitted = socket(points)
            for m in part.get("morphs", []):
                m["deltas"] = (
                    (socket(points + np.asarray(m["deltas"])) - fitted)
                    .round(6)
                    .tolist()
                )
            part["points"] = fitted.round(6).tolist()
    from film.portrait_landmarks import constrain

    constrain(rig, art)
    ratios = art["ratios"]
    parts, mid, span = geometry(rig)
    actual = widths(rig, ratios)
    keys = ["temple", "cheek", "jaw", "chin"]
    levels = [
        0,
        ratios["nose"],
        ratios["mouth"],
        (ratios["mouth"] + ratios["chin"]) / 2,
    ]
    gains = np.clip([profile[k] / actual[k] for k in keys], 0.86, 1.12)
    face = parts["Face, ears and neck"]

    def taper(p):
        x, y, z = p.T
        t = (mid - y) / span
        outer = smooth((np.abs(x) / span - 0.48) / 0.35) * smooth((z - 0.064) / 0.04)
        scale = np.interp(t, [-0.35, *levels, ratios["chin"] + 0.08], [1, *gains, 1])
        return np.column_stack([x * (1 + outer * (scale - 1)), y, z])

    p = np.asarray(face["points"])
    q = taper(p)
    for m in face["morphs"]:
        m["deltas"] = (taper(p + np.asarray(m["deltas"])) - q).round(6).tolist()
    face["points"] = q.round(6).tolist()
    # Refine the lateral jaw against measured sections. Protect the mouth seam,
    # eye margins and the chin centre from movement.
    for _ in range(4):
        measured = widths(rig, ratios)
        error = np.array([profile[k] / measured[k] - 1 for k in keys])
        if np.max(np.abs(error)) < 0.025:
            break
        p = np.asarray(face["points"])

        def correct(v):
            x, y, z = v.T
            t = (mid - y) / span
            influence = smooth((np.abs(x) / span - 0.395) / 0.175) * smooth(
                (z - 0.065) / 0.035
            )
            gain = np.interp(
                t,
                [-0.3, *levels, ratios["chin"]],
                [0, *np.clip(error, -0.075, 0.075), 0],
            )
            return np.column_stack([x * (1 + influence * gain), y, z])

        q = correct(p)
        for m in face["morphs"]:
            m["deltas"] = (correct(p + np.asarray(m["deltas"])) - q).round(6).tolist()
        face["points"] = q.round(6).tolist()


def correct_expression(rig, profile, *, measure_only=False):
    """Fit the rest lip arc without overriding timed speech or blink keys."""
    import json, hashlib
    from pathlib import Path

    parts, mid, span = geometry(rig)
    face = parts["Face, ears and neck"]
    topology = hashlib.sha256(
        json.dumps(face["indices"], separators=(",", ":")).encode()
    ).hexdigest()
    table = (
        Path(__file__).resolve().parents[1] / "schemas/portrait-correspondences.json"
    )
    binding = next(
        (
            m
            for m in json.loads(table.read_text())["meshes"]
            if m["topology"] == topology
        ),
        None,
    )
    if not binding or span <= 0:
        raise ValueError(
            "Register the face and mouth anchors before expression correction"
        )
    anchors = binding["anchors"]
    p = np.asarray(face["points"])
    target = float(np.clip(profile["smile"], -0.06, 0.08))

    def arc(v):
        return float(
            (v[anchors["lipWidth"], 1].mean() - v[anchors["mouth"], 1].mean()) / span
        )

    start = arc(p)
    if measure_only:
        return dict(
            target=target,
            measured=start,
            error=abs(target - start),
            needsReview=abs(target - start) >= 0.002,
        )
    steps = []
    for _ in range(5):
        error = target - arc(p)
        if abs(error) < 0.002:
            break
        corners = p[anchors["lipWidth"]]
        radius = np.ptp(corners[:, 0]) / 2
        if radius <= 0:
            raise ValueError("Collapsed lip width")
        x, y, z = p.T
        weight = np.exp(
            -(((abs(x) - radius) / (0.24 * span)) ** 2)
            - ((y - corners[:, 1].mean()) / (0.21 * span)) ** 2
        )
        weight *= np.clip(
            (z - corners[:, 2].mean() + 0.024) / 0.018, 0, 1
        ) * np.minimum(1, (x / radius) ** 2)
        q = p.copy()
        q[:, 1] += weight * span * np.clip(error, -0.028, 0.028)
        if abs(target - arc(q)) >= abs(error):
            break
        p = q
        steps.append(arc(p))
    face["points"] = p.round(6).tolist()
    return dict(
        initial=start,
        target=target,
        measured=arc(p),
        accepted=steps,
        needsReview=abs(target - arc(p)) >= 0.002,
    )


def direct(doc, raw):
    obj = doc["stage3d"]["objects"][0]
    profile = source_profile(raw)
    frame(obj["rig"], profile, doc["portraitBrief"]["artistry"])
    correction = correct_expression(obj["rig"], profile)
    shot = doc["shots"][0]["camera3d"]
    shot["distance"] *= 0.90
    shot["targetY"] += 0.035
    shot["azimuth"] = float(np.clip(-profile["turn"] * 155, -32, 32))
    smile = float(np.clip(profile["smile"] * 4, 0, 0.6))
    for key in obj["filmExpressions"]["mouth-corner-puller"]:
        key["value"] = min(key["value"], smile + 0.49 * key["time"] / doc["duration"])
    for side in ("left", "right"):
        for key in obj["filmExpressions"]["eye-" + side + "-slit"]:
            key["value"] *= 0.65
    wardrobe(doc, raw)
    # Use the authored iris gradient instead of a generic light eye.
    layers = world_layers(raw)
    fill = next(
        (s.get("fill") for s in layers["eye_l"]["shapes"] if s["id"] == "iris"), None
    )
    if isinstance(fill, dict) and fill.get("stops"):
        from film.portrait_realism import iris

        eye = next(c for c in obj["realism"]["components"] if c["component"] == "Eye")
        color = fill["stops"][len(fill["stops"]) // 2][1]
        eye["iris_color"] = (
            (np.array(list(bytes.fromhex(color[1:7]))) / 255) ** 2.2
        ).tolist()
        eye["wetness"] = min(eye["wetness"], 0.55)
        mat = obj["rig"]["materials"][8]
        mat.update(baseMap=iris(eye), roughness=0.16)

    return correction


def wardrobe(doc, raw):
    from film.character_surface import png_map

    layers = world_layers(raw)
    obj = doc["stage3d"]["objects"][0]
    rig = obj["rig"]
    if "headwrap" not in layers or obj["characterDesign"]["hair"] != "wrap":
        return
    base = layers["headwrap"]["shapes"][0]
    if not isinstance(base.get("fill"), dict):
        return
    stops = base["fill"]["stops"]

    def rgb(value):
        return np.array(list(bytes.fromhex(value[1:7])), float)

    colors = [rgb(c) for _, c in stops]
    y, x = np.mgrid[:512, :512]
    # Weave the source palette into cloth, with the border running along the bias.
    t = (y + 0.055 * x + 4 * np.sin(x / 110)) % 256
    fabric = colors[1] * 0.40 + colors[-1] * 0.40
    pixels = np.broadcast_to(fabric, (512, 512, 3)).copy()
    pixels += (np.sin(y * 0.55 + x * 0.2) * 2 + np.cos(y * 0.07 - x * 0.014) * 9)[
        ..., None
    ]
    pixels[(t < 3) | ((t > 11) & (t < 12.7))] = [212, 161, 81]
    pixels += np.random.default_rng(22).normal(0, 4, (512, 512, 1))
    rig["materials"][3]["baseMap"] = png_map(np.clip(pixels, 0, 255))
    for p in rig["parts"]:
        name = p.get("name", "")
        if name.startswith(("Fold ", "Madras loop", "Fitted wrap", "Wrap tie")):
            v = np.array(p["points"])
            v[:, 0] *= 0.90
            v[:, 1] += 0.019 - 0.20 * (v[:, 1] - 0.775)
            if name.startswith("Madras loop"):
                v[:, 0] -= 0.013
                v[:, 2] += 0.028
            p["points"] = v.round(6).tolist()
        if name == "Temple curls":
            v = np.array(p["points"])
            v[:, 1] += 0.009
            p["points"] = v.round(6).tolist()
    for p in rig["materials"]:
        if p.get("name") == "Silver curls":
            p["base"] = [0.27, 0.26, 0.24, 1]


class Relief:
    """Transfer the artist's crease paths to the rest face, sampling them on the moving mesh."""

    def __init__(self, doc):
        layers = world_layers(doc["artistrySource"])
        l, r = (np.array(layers["eye_" + s]["pivot"]) for s in "lr")
        self.center = (l + r) / 2
        self.scale = r[0] - l[0]
        _, self.y, self.span = geometry(doc["stage3d"]["objects"][0]["rig"])
        self.mouth = (
            self.y - self.span * doc["portraitBrief"]["artistry"]["ratios"]["mouth"]
        ) * 1000
        self.map = np.zeros((1024, 1024), np.float32)
        for path in layers["head"]["shapes"]:
            if not path["id"].startswith("crease"):
                continue
            pts = (curve(path["d"]) - self.center) * 400 / self.scale + 512
            width = np.clip(path.get("width", 1) * 200 / self.scale, 1, 7)
            for i, (a, b) in enumerate(zip(pts, pts[1:])):
                lo = np.maximum(np.floor(np.minimum(a, b) - 14).astype(int), 0)
                hi = np.minimum(np.ceil(np.maximum(a, b) + 14).astype(int), 1024)
                if np.any(lo >= hi):
                    continue
                sl = np.s_[lo[1] : hi[1], lo[0] : hi[0]]
                y, x = np.mgrid[sl]
                u, v = b - a
                t = np.clip(
                    ((x - a[0]) * u + (y - a[1]) * v) / max(1e-6, u * u + v * v), 0, 1
                )
                dist = (x - a[0] - u * t) ** 2 + (y - a[1] - v * t) ** 2
                weight = np.sin(np.pi * (i + t) / (len(pts) - 1)) ** 0.42
                self.map[sl] = np.maximum(
                    self.map[sl],
                    weight * np.exp(-dist / (width * width)) * path.get("opacity", 1),
                )

    def apply(self, x, y, z, age):
        u = np.clip(np.rint(x * 0.4 / self.span + 512), 0, 1023).astype(int)
        v = np.clip(
            np.rint((self.y * 1000 - y) * 0.4 / self.span + 512), 1, 1022
        ).astype(int)
        relief = (self.map[v + 1, u] - self.map[v - 1, u]) * 32 - self.map[v, u] * 27
        return relief * age * np.clip((z - 99) / 42, 0, 1)


def compare(doc):
    from film.portrait_landmarks import from_bytes

    raw = doc["artistrySource"]
    art = from_bytes(raw.encode())
    if art != doc["portraitBrief"]["artistry"]:
        raise ValueError("Artistry identity changed. Reimport the character.")
    profile = source_profile(raw)
    rig = doc["stage3d"]["objects"][0]["rig"]
    measured = widths(rig, art["ratios"])
    errors = {k: abs(v / profile[k] - 1) for k, v in measured.items()}
    return dict(
        source=art["source"],
        reference=profile,
        measured=measured,
        relativeErrors=errors,
        maxRelativeError=max(errors.values()),
        mouthArc=correct_expression(rig, profile, measure_only=True),
        requiresLikenessReview=True,
        calibrated=False,
    )


def apply(doc):
    from film.portrait_landmarks import from_bytes

    raw = doc["artistrySource"]
    art = from_bytes(raw.encode())
    if art != doc["portraitBrief"]["artistry"]:
        raise ValueError("Rebind the source before fitting")
    if doc.get("artistryFit"):
        if doc["artistryFit"]["source"] != art["source"]:
            raise ValueError("Regenerate from the saved brief")
        current = compare(doc)
        if current["mouthArc"]["needsReview"]:
            correction = correct_expression(
                doc["stage3d"]["objects"][0]["rig"], current["reference"]
            )
            current = compare(doc)
            doc["artistryFit"].update(current, expressionCorrection=correction)
        return current
    before = compare(doc)
    correction = direct(doc, raw)
    report = compare(doc)
    report["expressionCorrection"] = correction
    report["before"] = before["relativeErrors"]
    doc["artistryFit"] = report
    return report


if __name__ == "__main__":
    import json
    import sys

    print(json.dumps(compare(json.load(sys.stdin)), allow_nan=False))
