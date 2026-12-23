"""LAI revision adapter. The enclosing LOM transaction owns persistence and undo."""

import base64, hashlib, json, math, tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen
from film_scene import req, num
from .lai import schema

ROOT = Path(__file__).resolve().parent
PHOTOS = json.loads((ROOT / "photos.json").read_text())
CACHE = Path.home() / ".lightek-studio" / "surfaces-v1"
sha = lambda data: hashlib.sha256(data).hexdigest()


# ---- identity and hashing
def _canon(v):
    if isinstance(v, float):
        req(math.isfinite(v), "non-finite number")
        return int(v) if v.is_integer() else v
    if isinstance(v, dict):
        return {k: _canon(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_canon(x) for x in v]
    return v


def canonical(v):
    return json.dumps(
        _canon(v),
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    ).encode("utf-8")


def digest(record):
    return hashlib.sha256(
        canonical({k: v for k, v in record.items() if k not in ("digest", "createdAt")})
    ).hexdigest()


def pin(rev):
    return {
        "assetId": rev["assetId"],
        "revision": rev["revision"],
        "digest": rev["digest"],
    }


def record(scene, kind, payload, creator="Studio", deps=()):
    ident = "lai:asset/" + kind + "." + sha(canonical(payload))[:32]
    rev = dict(
        assetId=ident,
        revision=1,
        type=kind,
        schemaVersion="1.0.0",
        payload=payload,
        parents=[],
        dependencies=list(deps),
        representations=[],
        createdAt=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        createdBy=creator,
    )
    rev["digest"] = digest(rev)
    validate_record(rev)
    data = scene.setdefault("laiRevisions", {})
    data.setdefault(ident, rev)
    req(data[ident]["digest"] == rev["digest"], "Inconsistent LAI revision")
    return pin(rev)


def validate_record(rev):
    errors = schema.validate(rev, "lai-asset#revision")
    req(not errors, "Invalid LAI revision " + str(errors[:2]))
    req(rev["digest"] == digest(rev), "LAI revision digest mismatch")


def validate(scene):
    revisions = scene.get("laiRevisions", {})
    req(
        isinstance(revisions, dict) and len(revisions) <= 512,
        "Invalid LAI revision set",
    )
    assets = {a["sha256"] for a in scene["filmAssets"]}
    for k, r in revisions.items():
        validate_record(r)
        req(r["assetId"] == k, "Wrong LAI identity")
        if r["type"] == "texture":
            req(r["payload"]["binding"]["blob"] in assets, "Missing LAI image")
        for link in r["dependencies"]:
            resolve(revisions, link)
    for m in scene["filmMaterials"]:
        if "laiPin" in m:
            req(
                resolve(revisions, m["laiPin"])["type"] == "material",
                "Missing source material",
            )
    for a in scene["filmAssets"]:
        if "laiPin" in a:
            rev = resolve(revisions, a["laiPin"])
            req(
                rev["type"] == "texture"
                and rev["payload"]["binding"]["blob"] == a["sha256"],
                "Mismatched texture pin",
            )
    for design in scene.get("laiDesigns", []):
        req(
            resolve(revisions, design["laiPin"])["type"] == "object3d",
            "Missing source geometry",
        )


def resolve(revisions, link):
    req(
        isinstance(link, dict)
        and link.get("assetId") in revisions
        and pin(revisions[link["assetId"]]) == link,
        "Unresolved LAI pin",
    )
    return revisions[link["assetId"]]


def fetch(meta):
    path = CACHE / (meta["sha256"] + ".jpg")
    if path.is_file() and path.stat().st_size == meta["size"]:
        data = path.read_bytes()
        if sha(data) == meta["sha256"]:
            return data
    req(
        meta["url"].startswith("https://dl.polyhaven.org/file/ph-assets/Textures/"),
        "Unknown photographic source",
    )
    with urlopen(meta["url"], timeout=35) as response:
        data = response.read(meta["size"] + 1)
    req(
        len(data) == meta["size"] and sha(data) == meta["sha256"],
        "Photograph failed integrity check",
    )
    CACHE.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(dir=CACHE, delete=False) as f:
        f.write(data)
    Path(f.name).replace(path)
    return data


def photo(scene, key):
    from concurrent.futures import ThreadPoolExecutor

    req(key in PHOTOS["sets"], "Unknown photo")
    license_hash = sha((ROOT / "CC0.txt").read_bytes())
    req(license_hash == PHOTOS["licenseSHA256"], "Licence evidence mismatch")
    item = PHOTOS["sets"][key]
    ident = "photo_" + key
    existing = next((m for m in scene["filmMaterials"] if m["id"] == ident), None)
    if existing:
        req(
            all(
                next(
                    (
                        a["sha256"]
                        for a in scene["filmAssets"]
                        if a["id"] == existing.get(field)
                    ),
                    None,
                )
                == meta["sha256"]
                for field, meta in item["maps"].items()
            ),
            "Photo ID is already in use",
        )
        return existing
    name = key.replace("_", " ").title()
    m = dict(
        id=ident,
        name=name,
        color=[1, 1, 1],
        metalness=0,
        roughness=0.55,
        repeat=1,
        openPBR=dict(
            specular_ior=1.46,
            coat_weight=0,
            coat_roughness=0.24,
            fuzz_weight=0.2 if "fabric" in key else 0,
            transmission_weight=0,
        ),
    )
    values = dict(
        color=m["color"],
        metalness=0,
        roughness=0.55,
        repeat=1,
        colorSpaceOfColor="lin_rec709",
    )
    bindings = []
    with ThreadPoolExecutor(3) as pool:
        files = list(pool.map(fetch, item["maps"].values()))
    for (field, meta), data in zip(item["maps"].items(), files):
        role = {
            "texture": "base_color",
            "normalTexture": "normal",
            "roughTexture": "roughness",
        }[field]
        a = dict(
            id="ph_" + meta["sha256"][:20],
            name=name + " · " + role,
            data="data:image/jpeg;base64," + base64.b64encode(data).decode(),
            sha256=sha(data),
            source=item["source"],
            license="CC0-1.0",
            licenseTextSHA256=license_hash,
            sourceURL=meta["url"],
        )
        b = dict(
            role=role,
            blob=a["sha256"],
            channels="r" if role == "roughness" else "rgb",
            colorSpace="srgb_texture" if field == "texture" else "raw",
            uvSet="uv0",
            imageOrigin="top_left",
            width=meta["width"],
            height=meta["height"],
            bitDepth=8,
            alpha="none",
        )
        if role == "normal":
            b.update(normalConvention="opengl_y_plus", tangentBasis="unknown")
        a["laiPin"] = record(scene, "texture", dict(binding=b))
        scene["filmAssets"].append(a)
        bindings.append(b)
        m[field] = a["id"]
        values[field] = a["sha256"]
    m["laiPin"] = record(
        scene,
        "material",
        dict(
            domain="surface",
            family="image",
            textures=bindings,
            source=dict(model="lightek.film-material", values=values),
        ),
    )
    scene["filmMaterials"].append(m)
    return m


# The table describes physical dimensions in metres, in viewing order.
SHAPES = {
    "bridge": ("Face", "Nose bridge", [0.046, 0.068, 0.027]),
    "lip": ("Face", "Lip contour", [0.063, 0.017, 0.016]),
    "eye": ("Eyes", "Eyeball", [0.025, 0.024, 0.024]),
    "lid": ("Eyes", "Upper eyelid", [0.032, 0.012, 0.009]),
    "curl": ("Hair", "Temple curls", [0.023, 0.057, 0.019]),
    "braid": ("Hair", "Three strand braid", [0.035, 0.22, 0.023]),
    "collar": ("Wardrobe", "Pleated collar", [0.36, 0.11, 0.24]),
    "skirt": ("Wardrobe", "Flared skirt", [0.68, 0.63, 0.52]),
    "hoop": ("Jewelry", "Hoop earring", [0.055, 0.062, 0.007]),
    "beads": ("Jewelry", "Beaded necklace", [0.25, 0.085, 0.17]),
    "palm": ("Environment", "Palm frond", [0.8, 1.15, 0.24]),
    "vase": ("Environment", "Turned vase", [0.22, 0.36, 0.22]),
    "ear": ("Face", "Ear · helix and concha", [0.033, 0.065, 0.02]),
    "chin": ("Face", "Chin · mental crease", [0.078, 0.044, 0.028]),
    "cheek": ("Face", "Malar pad", [0.058, 0.046, 0.022]),
    "cornea": ("Eyes", "Corneal dome", [0.012, 0.011, 0.003]),
    "iris": ("Eyes", "Iris · radial folds", [0.011, 0.011, 0.0011]),
    "dental": ("Face", "Upper dental arch", [0.061, 0.011, 0.05]),
}


def mesh(key, dimensions, detail):
    import numpy as np

    req(
        key in SHAPES and type(detail) is int and 1 <= detail <= 4,
        "Invalid geometry recipe",
    )
    req(
        type(dimensions) is list
        and len(dimensions) == 3
        and all(num(x, 0.001, 6) for x in dimensions),
        "Invalid dimensions",
    )
    points = []
    uv = []
    indices = []
    sin, cos, pi = math.sin, math.cos, math.pi

    def patch(rows, cols, fn, flip=False):
        start = len(points)
        for j in range(rows + 1):
            for i in range(cols + 1):
                u, v = i / cols, j / rows
                points.append(fn(u, v))
                uv.append([u, v])
                if i * j:
                    c = start + j * (cols + 1) + i
                    a = c - cols - 2
                    tris = [a, a + 1, c, a, c, c - 1]
                    indices.extend(tris[::-1] if flip else tris)

    def ball(center, r):
        def at(u, v):
            theta = 2 * pi * u
            phi = (v - 0.5) * 3.14
            return (
                center
                + np.array([sin(theta) * cos(phi), sin(phi), cos(theta) * cos(phi)]) * r
            )

        patch(6 * detail, 12 * detail, at)

    def strand(fn, r, steps=18):
        def at(u, v):
            a = np.array(fn(v))
            d = np.subtract(fn(v + 0.0001), fn(v - 0.0001))
            d /= np.linalg.norm(d)
            x = np.cross(d, [0, 0, 1])
            x /= np.linalg.norm(x)
            y = np.cross(d, x)
            return a + r * (x * cos(u * 2 * pi) + y * sin(u * 2 * pi))

        patch(steps * detail, 6 * detail, at)

    if key == "eye":
        ball([0, 0, 0], 1)
        # A planar projection on the forward hemisphere gives a centred iris.
        uv[:] = [[0.5 + 0.49 * float(v[0]), 0.5 + 0.49 * float(v[1])] for v in points]
    elif key in ("ear", "chin", "cheek"):

        def relief(u, v):
            t, phi = 2 * pi * u, (v - 0.5) * 3.14
            x, y, z = sin(t) * cos(phi), sin(phi), cos(t) * cos(phi)

            def ridge(a, b, rx, ry):
                return math.exp(-(((x - a) / rx) ** 2) - ((y - b) / ry) ** 2)

            if key == "ear":
                r = math.hypot(x, y)
                h = (
                    0.57 * math.exp(-(((r - 0.84) / 0.1) ** 2))
                    + 0.39 * ridge(0.29, 0.18, 0.2, 0.55)
                    - 0.64 * ridge(-0.15, 0.04, 0.42, 0.47)
                    + 0.4 * ridge(-0.65, -0.14, 0.19, 0.17)
                )
                return [x * (1 + 0.23 * y) + 0.16 * y, y, z + max(z, 0) * h]
            if key == "chin":
                return [
                    x,
                    y,
                    z
                    - max(z, 0)
                    * (
                        0.21 * ridge(0, 0.57, 0.85, 0.12)
                        + 0.09 * ridge(0, -0.08, 0.15, 0.31)
                    ),
                ]
            return [
                x,
                y + 0.25 * x,
                z + max(z, 0) * 0.45 * ridge(0.22, 0.12, 0.54, 0.48),
            ]

        patch(20 * detail, 32 * detail, relief)
    elif key in ("iris", "cornea"):

        def optic(u, v):
            t = 2 * pi * u
            r = 1 - v * (0.68 if key == "iris" else 0.999)
            z = math.sqrt(1 - 0.65 * r * r)
            if key == "iris":
                z = (
                    0.12 * sin(37 * t + 3 * r)
                    + 0.06 * cos(71 * t - 2 * r)
                    + 0.3 * math.exp(-(((r - 0.49) / 0.09) ** 2))
                )
            return [r * cos(t), r * sin(t), z]

        patch(10 * detail, (160 if key == "iris" else 32) * detail, optic)
    elif key == "dental":

        def rounded(a):
            return math.copysign(abs(a) ** 0.51, a)

        for i in range(14):
            angle = (i - 6.5) * 0.218

            def crown(u, v):
                t, phi = 2 * pi * u, (v - 0.5) * 3.14
                x = 0.104 * rounded(sin(t) * cos(phi))
                z = (0.1 + 0.075 * abs(angle)) * rounded(cos(t) * cos(phi))
                y = rounded(sin(phi))
                return [
                    sin(angle) * (1 + z) + cos(angle) * x,
                    0.22 * y + 0.035 * angle**2,
                    1.56 * cos(angle) + z * cos(angle) - x * sin(angle),
                ]

            patch(6 * detail, 10 * detail, crown)
    elif key == "hoop":
        strand(
            lambda t: [sin(t * 2 * pi), cos(t * 2 * pi), 0.06 * sin(t * 2 * pi)],
            0.083,
            32,
        )
    elif key == "beads":
        for t in np.linspace(-1.43, 1.43, 19):
            ball([sin(t), -0.55 * cos(t), cos(t)], 0.084)
    elif key in ("curl", "braid"):
        for i in range(3):

            def path(t):
                a = t * pi * 7 + i * 2 * pi / 3
                return [
                    cos(a) + (0.94 * i if key == "curl" else 0),
                    -10 * t,
                    sin(a * (2 if key == "braid" else 1)),
                ]

            strand(path, 0.34 if key == "braid" else 0.115, 42)
    elif key in ("skirt", "collar", "vase"):

        def lathe(u, v):
            a = 2 * pi * u
            r = (
                0.63 + 0.25 * sin(1.8 * pi * v) + 0.16 * cos(2 * pi * v)
                if key == "vase"
                else (1 - 0.49 * v) * (1 + 0.07 * cos(14 * a))
            )
            return [r * sin(a), v + 0.11 * cos(a) * (key == "collar"), r * cos(a)]

        patch(12 * detail, 32 * detail, lathe)
    elif key == "lid":
        strand(lambda t: [t, sin(pi * t) * 0.28, sin(pi * t) * 0.2], 0.05)
    elif key == "palm":
        for i in range(10):
            for sign in (-1, 1):
                patch(
                    6 * detail,
                    3,
                    lambda u, v: [
                        sign * (1 - 0.048 * i) * v,
                        i * 0.14 + 0.53 * v + 0.145 * (u - 0.5) * (1 - 0.96 * v),
                        0.28 * (v - v * v) + 0.012 * cos(u * 2 * pi) + 0.04 * i,
                    ],
                    sign == 1,
                )
        strand(lambda t: [0.001 * t, 1.7 * t, 0.4 * t], 0.016)
    else:

        def face(u, v):
            x, y = 2 * u - 1, 2 * v - 1
            z = (
                math.exp(-4 * x * x) * (0.6 + 0.5 * math.exp(-5 * (y + 0.48) ** 2))
                if key == "bridge"
                else (1 - x * x)
                * math.sqrt(max(0, 1 - y * y))
                * (1 + 0.18 * cos(7 * x))
            )
            if key == "lip":
                cupid = 0.14 * math.exp(
                    -(((abs(x) - 0.29) / 0.23) ** 2)
                ) - 0.05 * math.exp(-((x / 0.11) ** 2))
                arch = max(0.0001, 1 - x * x) ** 0.65
                z *= 1 - 0.45 * math.exp(-((y / 0.18) ** 2))
                return [x, arch * (y + cupid) + 0.19 * x * x, z]
            width = 0.49 + 0.45 * math.exp(-(((y + 0.56) / 0.41) ** 2))
            wing = 0.38 * math.exp(
                -(((abs(x) - 0.6) / 0.28) ** 2) - ((y + 0.57) / 0.29) ** 2
            )
            return [x * width, y + 0.12 * x * x, z + wing]

        patch(12 * detail, 18 * detail, face)
    a = np.array(points)
    a = (a - a.min(0)) / np.ptp(a, axis=0) - 0.5
    return dict(points=(a * dimensions).round(7).tolist(), indices=indices, uv=uv)


def catalog():
    return dict(
        shapes=[
            dict(key=k, group=g, name=n, size=size)
            for k, (g, n, size) in SHAPES.items()
        ],
        photos=[
            dict(
                key=k,
                name=k.replace("_", " ").title(),
                preview=a["preview"],
                source=a["source"],
            )
            for k, a in PHOTOS["sets"].items()
        ],
    )


def build(q):
    key = q["key"]
    size = q["size"]
    level = q["detail"]
    g = mesh(key, size, level)
    return dict(geometry=g, triangles=len(g["indices"]) // 3)


def install(doc, q, creator="Studio"):
    """Attach in a rest frame or place in world space. Authored sizes are metres."""
    import numpy as np, uuid

    s = doc["filmScene"]
    req(s.get("stageBinding"), "Bind the scene to a 3D stage first.")
    key = q["key"]
    name = q["name"].strip()
    req(0 < len(name) <= 60, "Name this asset.")
    pos = q["position"]
    req(
        type(pos) is list and len(pos) == 3 and all(num(x, -12, 12) for x in pos),
        "Invalid offset",
    )
    mat = next(
        (
            m
            for m in s["filmMaterials"]
            if m["id"] == q["material"] and "cutout" not in m
        ),
        None,
    )
    req(mat, "Select a solid material.")
    data = build(q)
    g = data["geometry"]
    link = record(
        s,
        "object3d",
        dict(
            meshDigest=sha(canonical(g)),
            units="m",
            upAxis="Y",
            frontAxis="+Z",
            triangles=data["triangles"],
        ),
        creator,
    )
    objid = q.get("actor")
    objects = doc["stage3d"]["objects"]
    if objid:
        obj = next((o for o in objects if o["id"] == objid and o.get("rig")), None)
        req(obj, "Missing target character.")
        rig = obj["rig"]
        index = q["part"]
        req(
            type(index) is int and 0 <= index < len(rig["parts"]),
            "Choose an attachment.",
        )
        source = rig["parts"][index]
        pts = np.asarray(source["points"])
        center = (pts.min(0) + pts.max(0)) * 0.5
        scale = rig["fit"]["size"] / np.array(
            [obj["width"], obj["height"], obj["depth"]]
        )
        req(np.all(scale > 0), "Invalid character scale.")
        g["points"] = ((np.array(g["points"]) + pos) * scale + center).round(7).tolist()
        g["node"] = source["node"]
        if "skin" in source:
            closest = np.argmin(np.sum((pts - center) ** 2, axis=1))
            g["skin"] = source["skin"]
            for channel in ("weights", "joints"):
                g[channel] = [source[channel][closest]] * len(g["points"])
    else:
        objid = "lai_" + uuid.uuid4().hex[:16]
        rig = dict(
            nodes=[dict(name="Root", parent=-1)],
            parts=[],
            materials=[],
            skins=[],
            clips=[],
            fit=dict(center=[0, 0, 0], size=1, bottom=0),
        )
        objects.append(
            dict(
                id=objid,
                name=name,
                kind="character",
                color="#ffffff",
                roughness=mat["roughness"],
                metallic=mat["metalness"],
                x=pos[0],
                y=pos[1],
                z=pos[2],
                width=1,
                height=1,
                depth=1,
                rotation=0,
                clip=-1,
                rig=rig,
            )
        )
        g["node"] = 0
    slot = len(rig["materials"])
    rig["materials"].append(
        dict(
            name=name,
            base=mat["color"] + [1],
            roughness=mat["roughness"],
            metallic=mat["metalness"],
        )
    )
    g.update(name=name, material=slot)
    if creator == "Nevaeh" and q.get("replace") and objid == q.get("actor"):
        req(
            not source.get("morphs"),
            "Replacement would discard facial animation. Attach instead.",
        )
        rig["parts"][index] = g
        if not any(p.get("material") == source.get("material") for p in rig["parts"]):
            s["materialBindings"] = [
                b
                for b in s.get("materialBindings", [])
                if (b["object"], b["slot"]) != (objid, source.get("material"))
            ]
    else:
        index = len(rig["parts"])
        rig["parts"].append(g)
    s.setdefault("materialBindings", []).append(
        dict(object=objid, slot=slot, material=mat["id"])
    )
    s.setdefault("laiDesigns", []).append(
        dict(
            name=name,
            key=key,
            size=q["size"],
            detail=q["detail"],
            position=pos,
            material=mat["id"],
            actor=objid,
            part=index,
            laiPin=link,
            placement=q.get("actor") or "",
            anchor=q.get("part", 0),
        )
    )
    return link


def style(doc, actor_id):
    """Conservative Artistry styling. Use authored semantic roles and the live rig bounds."""
    import numpy as np

    s = doc["filmScene"]
    actor = next(
        (o for o in doc["stage3d"]["objects"] if o["id"] == actor_id and o.get("rig")),
        None,
    )
    req(actor, "Select a rigged performer.")
    rig = actor["rig"]
    req(
        not any(
            d["actor"] == actor_id and d.get("automatic")
            for d in s.get("laiDesigns", [])
        ),
        "Already styled. Open the earlier revision to repeat.",
    )
    if not any(b["object"] == actor_id for b in s.get("materialBindings", [])):
        from film.surface_library import dress

        s = doc["filmScene"] = dress(doc, actor_id)
    parts = {p.get("name"): i for i, p in enumerate(rig["parts"])}
    req(
        "earring" in parts
        and "head" in parts
        and rig["materials"][rig["parts"][parts["head"]]["material"]].get("traceUnlit"),
        "Choose an Artistry character with a head and hoop earring.",
    )

    def bounds(role):
        p = np.asarray(rig["parts"][parts[role]]["points"])
        return (p.min(0) + p.max(0)) * 0.5, np.ptp(p, axis=0)

    center, extent = bounds("earring")
    head, span = bounds("head")
    unit = actor["height"] / rig["fit"]["size"]

    def solid(key, color, metal, rough):
        ident = "atelier_" + key
        if not any(m["id"] == ident for m in s["filmMaterials"]):
            s["filmMaterials"].append(
                dict(
                    id=ident,
                    name=key.title(),
                    color=color,
                    metalness=metal,
                    roughness=rough,
                    openPBR=dict(
                        specular_ior=1.46,
                        coat_weight=0.12,
                        coat_roughness=0.18,
                        fuzz_weight=0.18 if not metal else 0,
                        transmission_weight=0,
                    ),
                )
            )
        return ident

    gold = solid("gold", [1, 0.61, 0.19], 1, 0.225)

    def attach(k, role, dims, shift, material, replace=False):
        install(
            doc,
            dict(
                key=k,
                name=SHAPES[k][1],
                actor=actor_id,
                part=parts[role],
                size=[round(float(x * unit), 6) for x in dims],
                detail=2,
                position=[round(float(x * unit), 6) for x in shift],
                material=material,
                replace=replace,
            ),
            "Nevaeh",
        )
        s["laiDesigns"][-1]["automatic"] = True

    attach(
        "hoop",
        "earring",
        [extent[0], extent[1], extent[0] * 0.105],
        [0, 0, head[2] + 0.44 * span[2] - center[2]],
        gold,
        True,
    )
    if "hair" in parts:
        hair, _ = bounds("hair")
        side = 1 if center[0] > head[0] else -1
        attach(
            "curl",
            "hair",
            span * [0.07, 0.14, 0.09],
            head + span * [side * 0.46, 0.115, 0.31] - hair,
            solid("pewter", [0.46, 0.43, 0.41], 0.04, 0.46),
        )
    if "neck" in parts:
        neck, ns = bounds("neck")
        attach(
            "beads",
            "neck",
            ns * [1.03, 0.35, 0.62],
            [0, -0.15 * ns[1], 0.89 * ns[2]],
            gold,
        )
    # Retain the authored wrap colour and borrow only measured surface detail.
    if "headwrap" in parts:
        slot = rig["parts"][parts["headwrap"]]["material"]
        match = next(
            (
                b["material"]
                for b in s.get("materialBindings", [])
                if b["object"] == actor_id and b["slot"] == slot
            ),
            None,
        )
        wrap = next(
            (
                m
                for m in s["filmMaterials"]
                if m["id"] == match and m["id"].startswith("v1_sea_glass_madras_")
            ),
            None,
        )
        if wrap:
            fabric = photo(s, "fabric_pattern_07")
            wrap.update(
                normalTexture=fabric["normalTexture"],
                roughTexture=fabric["roughTexture"],
            )


def operate(doc, request):
    import film_binding, film_scene

    op = request["mode"]
    s = doc["filmScene"]
    if op == "anatomy":
        from .anatomy import anatomy

        anatomy(doc, request["actor"])
    elif op == "optical":
        from .optical_face import fit
        fit(doc, request["actor"])
    elif op == "tissue":
        from .living_face import fit
        fit(doc, request["actor"])
    elif op == "volumes":
        from .facial_volume import fit
        fit(doc, request["actor"])
    elif op == "install":
        install(doc, request)
    elif op == "photo":
        photo(s, request["key"])
    elif op == "style":
        style(doc, request["actor"])
    else:
        raise ValueError("Unknown asset operation")
    film_scene.validate(s, doc["shots"], doc["duration"])
    film_binding.validate(doc)
    return doc


def prepare_cast(doc):
    """Supply minimal lighting and ground for an in-memory casting study."""
    from film_scene import embedded, SCHEMA

    if "filmScene" not in doc:
        hdr = ROOT.parents[1] / "assets/film/lenong-sunrise.hdr"
        doc["filmScene"] = dict(
            schema=SCHEMA,
            renderer="cycles",
            shot=doc["shots"][0]["id"],
            stageBinding=True,
            filmAssets=[
                embedded(
                    "sky",
                    hdr,
                    "application/x-radiance",
                    "https://polyhaven.com/a/lenong_2",
                    "CC0-1.0",
                )
            ],
            filmMaterials=[
                dict(
                    id="slate",
                    name="Slate",
                    color=[0.02, 0.045, 0.08],
                    roughness=0.65,
                    metalness=0,
                )
            ],
            filmObjects=[
                dict(
                    id="floor",
                    name="Studio floor",
                    shape="cube",
                    position=[0, -0.05, 0],
                    rotation=[0, 0, 0],
                    size=[5, 0.1, 5],
                    material="slate",
                )
            ],
            filmLights=[
                dict(
                    id="key",
                    name="Key",
                    position=[-1, 2, 1.8],
                    target=[0, 1, 0],
                    size=1.5,
                    power=7,
                    color=[1, 0.9, 0.82],
                )
            ],
            filmCamera=dict(
                id="camera", start=[0, 1, 4], end=[0, 1, 4], target=[0, 1, 0], fstop=8
            ),
            filmGrade=dict(id="grade", exposure=0),
            filmEnvironment=dict(id="env", asset="sky", strength=0.2, rotation=15),
        )
    return doc
