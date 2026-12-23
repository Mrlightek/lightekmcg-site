"""Compile Artistry surfaces and their authored pivot hierarchy into skinned solids."""

from base64 import b64decode
from io import BytesIO
from math import sqrt, cos, sin, radians, ceil
import numpy as np
from PIL import Image


def distance(mask):
    # Two chamfer passes. No platform-specific wheel required.
    d = np.pad(mask.astype(float) * 1e5, 1)
    for a in (d, d[::-1, ::-1]):
        for y in range(1, len(a) - 1):
            prev = a[y - 1]
            row = a[y]
            row[1:-1] = np.minimum.reduce(
                [row[1:-1], prev[1:-1] + 1, prev[:-2] + sqrt(2), prev[2:] + sqrt(2)]
            )
            x = np.arange(len(row))
            row[:] = np.minimum.accumulate(row - x) + x
    return d[1:-1, 1:-1]


def shell(plate, step, height, front, slot):
    image = Image.open(BytesIO(b64decode(plate["art"].split(",")[1])))
    w, h = image.size
    nx, ny = max(3, ceil(w / step)), max(3, ceil(h / step))
    alpha = np.asarray(image.getchannel("A").resize((nx, ny), Image.Resampling.BOX))
    mask = alpha >= min(76, max(1, int(alpha.max())))
    if not mask.any():
        raise ValueError("Empty surface")
    # Join diagonal contacts to avoid non-manifold edges.
    cross = mask[:-1, :-1] & mask[1:, 1:] | mask[1:, :-1] & mask[:-1, 1:]
    mask[:-1, :-1] |= cross
    mask[:-1, 1:] |= cross
    mask[1:, :-1] |= cross
    mask[1:, 1:] |= cross
    d = distance(mask)
    grid = np.pad(d, 1)
    depth = (grid[:-1, :-1] + grid[:-1, 1:] + grid[1:, :-1] + grid[1:, 1:]) / 4
    radius = max(1, float(depth.max()))
    bulge = np.sqrt(np.maximum(0, depth * (2 * radius - depth))) * min(w / nx, h / ny)
    x0, y0 = plate["x"], plate["y"]
    xs = np.rint(np.linspace(x0, x0 + w, nx + 1)).astype(int)
    ys = np.rint(np.linspace(y0, y0 + h, ny + 1)).astype(int)
    # Conform attached details to the visible surface under them.
    support = front[np.ix_(ys, xs)]
    base = np.zeros_like(support)
    if plate["bone"] != plate.get("parent") and plate.get("parent") != "root":
        base = support.copy()
        for _ in range(3):
            pad = np.pad(base, 1, mode="edge")
            base = np.maximum(
                base,
                np.maximum.reduce(
                    [pad[1:-1, :-2], pad[1:-1, 2:], pad[:-2, 1:-1], pad[2:, 1:-1]]
                )
                - step * 1.5,
            )
    top = np.maximum(base + 0.68 * bulge, support) + 1.1
    # Smooth grid stair steps while retaining the authored silhouette.
    for _ in range(5):
        pad = np.pad(top, 1, mode="edge")
        top = np.maximum(
            support + 1.1,
            0.5 * top
            + 0.125 * (pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]),
        )
    # Pigment plates follow the face instead of stacking a second solid cheek.
    if plate["name"] in ("nose", "mouth", "brow_l", "brow_r", "eye_l", "eye_r"):
        relief = {"nose": 0.22, "mouth": 0.085}.get(plate["name"], 0.04)
        top = support + 1.45 + relief * bulge * np.clip(depth / 3.0, 0, 1)
        if plate["name"] in ("nose", "mouth"):
            # Taper toward the bridge and philtrum in local coordinates. Keep the
            # highest curvature around the lower nose and the lip line.
            t = np.linspace(0, 1, ny + 1)[:, None]
            fade = np.clip((t - 0.06) / 0.57, 0, 1)
            fade = fade * fade * (3 - 2 * fade)
            top = (
                support + 0.7 + fade * (0.6 + relief * bulge * np.clip(depth / 4, 0, 1))
            )
    bottom = top - 1.45 * bulge - 1.2
    if plate["name"] in ("nose", "mouth", "brow_l", "brow_r", "eye_l", "eye_r"):
        bottom = top - 1.8
    layer = Image.fromarray(np.where(depth > 0, top, 0).astype("float32")).resize(
        (w + 1, h + 1), Image.Resampling.BILINEAR
    )
    region = front[y0 : y0 + h + 1, x0 : x0 + w + 1]
    np.maximum(region, np.asarray(layer), out=region)
    points = []
    uv = []
    indices = []
    lookup = {}

    def vertex(i, j, side):
        key = (i, j, side)
        if key not in lookup:
            lookup[key] = len(points)
            z = (top if side else bottom)[j, i]
            points.append(
                [
                    round((x0 + i * w / nx) / height, 6),
                    round(1 - (y0 + j * h / ny) / height, 6),
                    round(float(z) / height, 6),
                ]
            )
            # Native film providers convert from top-left artwork coordinates.
            uv.append([round(i / nx, 6), round(j / ny, 6)])
        return lookup[key]

    def quad(a, b, c, d):
        indices.extend((a, b, c, a, c, d))

    for j, i in zip(*np.nonzero(mask)):
        i = int(i)
        j = int(j)
        ring = ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))
        f = [vertex(x, y, 1) for x, y in ring]
        b = [vertex(x, y, 0) for x, y in ring]
        quad(*f)
        quad(*reversed(b))
        for k, (x, y) in enumerate(((i - 1, j), (i, j + 1), (i + 1, j), (i, j - 1))):
            if not (0 <= x < nx and 0 <= y < ny and mask[y, x]):
                n = (k + 1) % 4
                quad(f[k], b[k], b[n], f[n])
    return dict(
        name=plate["name"],
        node=0,
        material=slot,
        skin=0,
        points=points,
        indices=indices,
        uv=uv,
    )


def expressions(part):
    """Generate the shape channels consumed by Studio's LMMI dialoguePose."""
    name = part["name"]
    p = np.asarray(part["points"])
    width, height, _ = np.ptp(p, axis=0)
    x, y, z = (p - (p.max(axis=0) + p.min(axis=0)) / 2).T

    def target(label, dx=0, dy=0, dz=0):
        delta = np.column_stack([x * 0 + d for d in (dx, dy, dz)])
        part.setdefault("morphs", []).append(
            dict(name=label, deltas=delta.round(6).tolist())
        )

    if name == "mouth":
        bottom = np.clip(0.5 - y / max(height, 0.00001), 0, 1)
        target("Jaw open", -0.04 * x, -bottom * height * 0.53, bottom * height * 0.06)
        target(
            "Smile lift", x * 0.07, height * 0.25 * (2 * x / max(width, 0.0001)) ** 2
        )
        target("Lip round", -x * 0.23, y * 0.07, 0.05 * width)
        target("Lip spread", x * 0.14, -y * 0.08)
        target("Lip seal", 0, -y * 0.29)
    if name == "head":
        scale = max(height, 0.0001)
        lower = np.clip(-y / scale * 2, 0, 1) ** 2
        target("Jaw open", 0, -lower * height * 0.068, lower * height * 0.01)
        cheek = np.exp(
            -((abs(x) / max(width, 0.001) - 0.28) ** 2 + (y / scale + 0.08) ** 2)
            / 0.019
        )
        target("Cheek lift", 0, 0.023 * height * cheek, 0.015 * height * cheek)
    if name in ("brow_l", "brow_r"):
        target("Brow " + name[-1].upper(), 0, height * 0.38)
    if name in ("eye_l", "eye_r"):
        target("Blink " + name[-1].upper(), 0, -0.91 * y)


def reconstruct(character):
    source = character["rig"]
    w, h = source["canvas"]["w"], source["canvas"]["h"]
    bones = source["bones"]
    ids = {b["name"]: i for i, b in enumerate(bones)}
    plates = source["parts"]
    area = sum(p["w"] * p["h"] for p in plates)
    step = max(1, sqrt(area / 20500))
    for attempt in range(4):
        front = np.zeros((h + 1, w + 1), np.float32)
        backing = Image.new("RGBA", (w, h))
        parts = []
        materials = []
        pivots = []
        for bone in bones:
            x, y = bone["pivot"]
            pivots.append([x / h, 1 - y / h, 0])
        for p in plates:
            joint = ids[p["bone"]]
            part = shell(
                dict(p, parent=bones[joint]["parent"]), step, h, front, len(parts)
            )
            count = len(part["points"])
            part.update(
                joints=[[joint, 0, 0, 0]] * count, weights=[[1, 0, 0, 0]] * count
            )
            pivots[joint][2] = float(np.median(np.array(part["points"])[:, 2]))
            expressions(part)
            parts.append(part)
            texture = p["art"]
            if p["name"] in ("nose", "brow_l", "brow_r", "eye_l", "eye_r", "mouth"):
                # Composite partially transparent edge pigments against their
                # underlying skin before the GPU performs its alpha cutoff.
                from artistry.render import png

                image = Image.open(BytesIO(b64decode(texture.split(",")[1])))
                box = (p["x"], p["y"], p["x"] + p["w"], p["y"] + p["h"])
                color = backing.crop(box)
                color.alpha_composite(image)
                alpha = image.getchannel("A")
                if p["name"] in ("nose", "mouth"):
                    # Soft pigment boundaries at the bridge and philtrum.
                    from PIL import ImageFilter

                    feather = alpha.filter(ImageFilter.MinFilter(5)).filter(
                        ImageFilter.GaussianBlur(2)
                    )
                    y = np.linspace(0, 1, image.height)[:, None]
                    edge = np.clip((y - 0.02) / 0.5, 0, 1)
                    if p["name"] == "mouth":
                        edge = np.clip((y - 0.27) / 0.25, 0, 1)
                    color.putalpha(
                        Image.fromarray((np.asarray(feather) * edge).astype("uint8"))
                    )
                else:
                    color.putalpha(alpha.point(lambda v: min(255, v * 4)))
                texture = png(color)
            backing.alpha_composite(
                Image.open(BytesIO(b64decode(p["art"].split(",")[1]))), (p["x"], p["y"])
            )
            materials.append(
                dict(
                    name=p["name"],
                    base=[1, 1, 1, 1],
                    baseMap=texture,
                    traceUnlit=True,
                    metallic=0,
                    roughness=0.65,
                )
            )
        if (
            sum(len(p["indices"]) for p in parts) <= 270000
            and max(len(p["points"]) for p in parts) <= 40000
        ):
            break
        step *= 1.3
    else:
        raise ValueError("Artwork exceeds the stage topology budget")
    nodes = []
    bind = []
    for bone, (x, y, z) in zip(bones, pivots):
        parent = ids.get(bone["parent"], -1)
        anchor = pivots[parent] if parent >= 0 else [0, 0, 0]
        nodes.append(
            dict(
                name=bone["name"],
                parent=parent,
                translation=[a - b for a, b in zip((x, y, z), anchor)],
            )
        )
        bind.append([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1])
    clips = []
    for name, anim in source["animations"].items():
        channels = []
        for bone, tracks in anim["tracks"].items():
            node = ids[bone]
            for key, frames in tracks.items():
                if key == "rotate":
                    path = "rotation"
                    values = [
                        [0, 0, -sin(radians(a) / 2), cos(radians(a) / 2)]
                        for t, a in frames
                    ]
                elif key == "scale":
                    path = "scale"
                    values = [[x, y, 1] for t, x, y in frames]
                elif key == "translate":
                    path = "translation"
                    values = [
                        [
                            a + b
                            for a, b in zip(
                                nodes[node]["translation"], (x / h, -y / h, 0)
                            )
                        ]
                        for t, x, y in frames
                    ]
                elif key == "shape":
                    path = "scale"
                    values = [
                        [1 + 0.04 * min(a, 2), 1 + 0.10 * a, 1] for t, a in frames
                    ]
                else:
                    continue
                channels.append(
                    dict(
                        node=node,
                        path=path,
                        mode="LINEAR",
                        times=[f[0] for f in frames],
                        values=values,
                    )
                )
        if channels:
            clips.append(dict(name=name, channels=channels))
    return dict(
        nodes=nodes,
        skins=[dict(joints=list(range(len(nodes))), bind=bind)],
        parts=parts,
        materials=materials,
        clips=clips,
        fit=dict(center=[w / h / 2, 0.5, 0], size=1, bottom=-0.5),
    )


def raster_character(url, fit):
    """Single view fallback. Infer a bust or standing rig from measured image space."""
    if not url.startswith("data:image/png;base64,"):
        raise ValueError("Choose a PNG portrait")
    img = Image.open(
        BytesIO(b64decode(url.split(",")[1], validate=True)), formats=["PNG"]
    )
    w, h = img.size
    if not (24 <= min(w, h) and max(w, h) <= 1600):
        raise ValueError("Invalid reference dimensions")
    img = img.convert("RGBA")
    points = np.array((fit or {}).get("points"), dtype=float)
    if (
        points.shape != (8, 2)
        or not np.isfinite(points).all()
        or np.any((points < 0) | (points > 1))
    ):
        raise ValueError("Choose a clearer front view or adjust the points first.")
    if fit.get("mode") == "portrait-bust":
        from film.photo_bust import build
        return build(url, fit, w, h)
    points *= [w, h]
    cx, ey = points[:2].mean(axis=0)
    gap = abs(points[0, 0] - points[1, 0])
    mx, my = points[4:6].mean(axis=0)
    if gap < 0.04 * w or my <= ey or my - ey > gap * 2:
        raise ValueError("Check the eye and jaw positions")
    if np.mean(np.asarray(img.getchannel("A")) < 32) < 0.05:
        from portrait_trace import background_mask
        from artistry.render import png

        small = img.copy()
        small.thumbnail((192, 192))
        mask = background_mask(small.tobytes(), *small.size)
        if not mask:
            raise ValueError("Use a transparent cutout for this background.")
        img.putalpha(
            Image.frombytes("L", small.size, bytes(mask)).resize(
                img.size, Image.Resampling.BILINEAR
            )
        )
        url = png(img)
    box = img.getbbox()
    if not box:
        raise ValueError("Reference is empty")
    x0, y0, x1, y1 = box
    neck = min(y1, my + 0.53 * gap)
    full = y1 - neck > 4 * gap
    middle = (x1 + x0) / 2
    width = x1 - x0
    root = neck + (y1 - neck) * (0.41 if full else 0.85)
    bones = [
        ("root", None, middle, y1),
        ("body", "root", middle, root),
        ("neck", "body", cx, neck),
        ("head", "neck", cx, ey + 0.42 * gap),
    ]
    if full:
        for side, sign in [("l", -1), ("r", 1)]:
            parent = "body"
            for name, u, v in [
                ("arm", 0.30, 0.11),
                ("forearm", 0.42, 0.30),
                ("hand", 0.42, 0.48),
                ("thigh", 0.14, 0.43),
                ("shin", 0.14, 0.71),
                ("foot", 0.14, 0.95),
            ]:
                if name == "thigh":
                    parent = "body"
                key = name + "_" + side
                bones.append(
                    (key, parent, middle + sign * width * u, neck + (y1 - neck) * v)
                )
                parent = key
    part = dict(x=0, y=0, w=w, h=h, name="head", bone="head", art=url)
    frame = dict(
        canvas=dict(w=w, h=h),
        parts=[part],
        bones=[dict(name=k, parent=p, pivot=[x, y]) for k, p, x, y in bones],
        animations={
            "idle": dict(tracks={"head": dict(rotate=[[0, 0], [2, 1.6], [4, 0]])})
        },
    )
    rig = reconstruct(dict(rig=frame))
    part = rig["parts"][0]
    part["name"] = "Reference surface"
    part["morphs"] = []
    v = np.array(part["points"])
    x, y = v[:, 0] * h, (1 - v[:, 1]) * h
    # Soft four-joint skin weights. Keep facial detail attached to the skull.
    distances = np.array(
        [
            ((x - bx) / width) ** 2 + ((y - by) / max(1, y1 - y0)) ** 2
            for _, _, bx, by in bones
        ]
    ).T
    distances[:, 0] = 100
    distances[y < neck - 0.16 * gap, 3] = 0
    nearest = np.argsort(distances, axis=1)[:, :4]
    weights = (0.001 + np.take_along_axis(distances, nearest, axis=1)) ** -2
    part.update(
        joints=nearest.tolist(),
        weights=(weights / weights.sum(axis=1, keepdims=True)).tolist(),
    )
    for i, b in enumerate(bones):
        if i != 3 and b[0].startswith(("arm", "forearm", "thigh", "shin")):
            a = 0.13 if b[0].endswith("_l") else -0.13
            if len(rig["clips"]) == 1:
                rig["clips"].append(dict(name="Stride", channels=[]))
            rig["clips"][1]["channels"].append(
                dict(
                    node=i,
                    path="rotation",
                    mode="LINEAR",
                    times=[0, 0.5, 1, 1.5, 2],
                    values=[[sin(t / 2), 0, 0, cos(t / 2)] for t in [0, a, 0, -a, 0]],
                )
            )

    def zone(u, v, s, t):
        return np.exp(-(((x - u) / (s * gap)) ** 2) - ((y - v) / (t * gap)) ** 2)

    nx, ny = points[6:].mean(axis=0)
    v[:, 2] += np.sign(v[:, 2]) * 0.14 * gap / h * zone(nx, ny, 0.23, 0.32)
    part["points"] = v.round(6).tolist()

    def target(name, dx, dy, dz=0):
        delta = np.column_stack([x * 0 + a for a in (dx, dy, dz)]) / h
        part["morphs"].append(dict(name=name, deltas=delta.round(6).tolist()))

    lips = zone(mx, my, 0.38, 0.17)
    target("Jaw open", 0, -0.12 * gap * zone(mx, my + 0.16 * gap, 0.45, 0.21))
    target("Lip round", -0.3 * (x - mx) * lips, 0, 0.05 * gap * lips)
    target("Lip spread", 0.22 * (x - mx) * lips, 0)
    target("Lip seal", 0, (y - my) * 0.48 * lips)
    target(
        "Smile lift",
        0,
        0.06
        * gap
        * (zone(mx - 0.3 * gap, my, 0.13, 0.13) + zone(mx + 0.3 * gap, my, 0.13, 0.13)),
    )
    target("Cheek lift", 0, 0.035 * gap * zone(cx, ey + 0.32 * gap, 0.8, 0.23))
    for (u, v), side in zip(sorted(points[:2].tolist()), "LR"):
        target("Blink " + side, 0, (y - v) * zone(u, v, 0.23, 0.13))
        target("Brow " + side, 0, 0.065 * gap * zone(u, v - 0.19 * gap, 0.28, 0.09))
    return rig
