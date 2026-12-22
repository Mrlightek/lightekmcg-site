"""Studio's offline, versioned surface recipes. No dependency on the pending LAI schema."""

import base64, hashlib, io, re
from film_scene import req

# sRGB swatch, roughness, metalness, coat, fuzz, pattern
GROUPS = {
    "Skin": [
        ("Deep umber", "583328", 0.54, 0, 0.04, 0, "pores"),
        ("Warm mahogany", "874d36", 0.49, 0, 0.06, 0, "pores"),
        ("Mature sienna", "a96143", 0.61, 0, 0.02, 0, "creases"),
        ("Rosewood lip", "914a48", 0.39, 0, 0.18, 0, "creases"),
    ],
    "Eyes": [
        ("Espresso iris", "60331e", 0.25, 0, 0.45, 0, "iris"),
        ("Amber iris", "a86928", 0.26, 0, 0.5, 0, "iris"),
        ("Sclera", "e5d6c7", 0.32, 0, 0.28, 0, "veins"),
        ("Clear cornea", "ffffff", 0.04, 0, 0.12, 0, "clear"),
    ],
    "Hair": [
        ("Silver coils", "bdb9b4", 0.48, 0, 0.06, 0.37, "coils"),
        ("Salt and pepper", "676568", 0.5, 0, 0.04, 0.3, "coils"),
        ("Midnight curl", "251f21", 0.42, 0, 0.08, 0.23, "coils"),
        ("Fine brow", "422d27", 0.6, 0, 0, 0.28, "strands"),
    ],
    "Fabrics": [
        ("Sea glass madras", "15767a", 0.65, 0, 0, 0.24, "madras"),
        ("Indigo cotton", "28456a", 0.71, 0, 0, 0.32, "weave"),
        ("Champagne satin", "ddb688", 0.28, 0, 0.12, 0.2, "satin"),
        ("Teal brocade", "116861", 0.53, 0, 0.04, 0.25, "brocade"),
    ],
    "Jewelry": [
        ("Polished gold", "ffd37d", 0.18, 1, 0.05, 0, "polish"),
        ("Brushed silver", "ecebea", 0.32, 1, 0, 0, "brush"),
        ("Sea pearl", "f4ead7", 0.24, 0.07, 0.53, 0, "pearl"),
        ("Emerald glass", "218865", 0.12, 0, 0.23, 0, "glass"),
    ],
    "Environments": [
        ("Oiled teak", "884b28", 0.42, 0, 0.18, 0, "grain"),
        ("Limewashed concrete", "b4ac99", 0.83, 0, 0, 0, "stone"),
        ("Palm leaf", "417448", 0.44, 0, 0.13, 0, "leaf"),
        ("Coral render", "d48665", 0.79, 0, 0, 0, "stone"),
    ],
}
RECIPES = {
    row[0].lower().replace(" ", "_"): (group, *row)
    for group, rows in GROUPS.items()
    for row in rows
}


def catalog():
    return [
        dict(id=k, group=v[0], name=v[1], color="#" + v[2]) for k, v in RECIPES.items()
    ]


def maps(key, n=512):
    import numpy as np
    from PIL import Image

    _, _, hexcode, rough, _, _, _, pattern = RECIPES[key]
    rng = np.random.default_rng(117)
    y, x = np.mgrid[0:n, 0:n] / n
    s = lambda v: np.sin(2 * np.pi * v)

    def noise(k):
        a = rng.standard_normal((k, k))
        # Periodic bilinear interpolation keeps tile boundaries continuous.
        i, j = (x * k).astype(int), (y * k).astype(int)
        u, v = x * k - i, y * k - j
        return sum(
            a[(j + b) % k, (i + c) % k] * (v if b else 1 - v) * (u if c else 1 - u)
            for b in range(2)
            for c in range(2)
        )

    fine = noise(n)
    cloud = noise(8) + noise(32) * 0.5
    h = 0.03 * fine
    rgb = np.broadcast_to(
        np.array(list(bytes.fromhex(hexcode)), float), (n, n, 3)
    ).copy()
    if pattern in ("pores", "creases"):
        h = 0.12 * noise(180) - 0.21 * (noise(110) > 1.3) + 0.03 * cloud
        if pattern == "creases":
            h -= 0.18 * np.maximum(0, s(12 * y + 0.35 * s(2 * x) + 0.1 * cloud)) ** 8
        rgb += cloud[:, :, None] * [4, 2, 1]
    elif pattern == "iris":
        r = np.hypot(x - 0.5, y - 0.5)
        a = np.arctan2(y - 0.5, x - 0.5) / (2 * np.pi)
        h = 0.1 * s(a * 83 + 0.7 * s(9 * r) + 0.4 * cloud) + 0.06 * s(a * 131)
        rgb *= np.clip(0.9 + 2 * h + 0.22 * s(r * 7), 0.4, 1.55)[:, :, None]
        rgb[r > 0.45] *= 0.36
        rgb[r < 0.175] = [10, 7, 6]
    elif pattern == "veins":
        rgb[:, :, 0] += 18 * np.maximum(0, s(4 * x + 0.28 * cloud + 2 * y)) ** 30
    elif pattern in ("coils", "strands"):
        t = (
            110 * x
            + (4 * s(4 * y + s(x)) if pattern == "coils" else 0.6 * s(2 * y))
            + 0.22 * cloud
        )
        h = 0.35 * s(t) + 0.14 * s(t * 2 + 0.5 * s(6 * y))
        rgb *= (1 + 0.64 * h + 0.14 * cloud)[:, :, None]
    elif pattern in ("weave", "madras", "brocade", "satin"):
        h = 0.23 * s(80 * x) * s(80 * y) + 0.04 * fine
        if pattern == "madras":
            for t in (x, y):
                rgb[(t * 4) % 1 < 0.32] *= 0.58
                rgb[(t * 4) % 1 < 0.08] += 85
                rgb[abs((t * 4) % 1 - 0.48) < 0.025] = [231, 177, 83]
        if pattern == "brocade":
            gold = np.abs(s(4 * x) + s(4 * y) + 0.3 * s(8 * x) * s(8 * y)) < 0.12
            rgb[gold] = [216, 163, 77]
            h[gold] += 0.37
        if pattern == "satin":
            h = 0.17 * s(125 * x + 3 * y)
    elif pattern in ("brush", "polish"):
        h = 0.02 * fine + (0.12 if pattern == "brush" else 0.015) * rng.normal(
            size=(n, 1)
        )
    elif pattern == "grain":
        h = (
            0.28 * s(17 * y + 0.42 * cloud + 1.3 * s(x))
            + 0.14 * s(67 * y + 0.8 * cloud)
            + 0.05 * fine
        )
        rgb *= (1 + 0.52 * h)[:, :, None]
    elif pattern == "leaf":
        h = 0.24 * s(28 * y + 12 * abs(x - 0.5))
        h[abs(x - 0.5) < 0.012] = 0.8
        rgb *= (1 + 0.5 * h)[:, :, None]
    elif pattern == "stone":
        h = 0.22 * fine + 0.19 * noise(85) + 0.13 * cloud
        rgb += cloud[:, :, None] * 10
    elif pattern == "pearl":
        rgb += cloud[:, :, None] * [1, 2, 4]
    else:
        h *= 0
    dx, dy = [(np.roll(h, 1, i) - np.roll(h, -1, i)) * 0.35 for i in (1, 0)]
    normal = np.stack([dx, -dy, np.ones_like(h)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)

    def encode(a):
        buf = io.BytesIO()
        Image.fromarray(np.clip(a, 0, 255).round().astype("uint8")).save(
            buf, format="PNG"
        )
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

    return dict(
        texture=encode(rgb * (1 + 0.09 * h[:, :, None])),
        normalTexture=encode((normal + 1) * 127.5),
        roughTexture=encode(np.clip(rough + 0.12 * h, 0.03, 1) * 255),
    )


def asset(scene, url):
    digest = hashlib.sha256(
        base64.b64decode(url.split(",")[1], validate=True)
    ).hexdigest()
    for a in scene["filmAssets"]:
        if a["sha256"] == digest:
            return a["id"]
    ident = "surf_" + digest[:20]
    scene["filmAssets"].append(
        dict(
            id=ident,
            name=ident + ".png",
            data=url,
            sha256=digest,
            source="Studio surface recipe v1 or embedded character art",
            license="Retain project source rights",
        )
    )
    return ident


def add(scene, key, channels, slot=None):
    group, name, _, rough, metal, coat, fuzz, pattern = RECIPES[key]
    ident = "v1_" + key + ("" if slot is None else "_" + str(slot))
    mats = scene["filmMaterials"]
    if slot is not None:
        base = ident
        index = 1
        while any(m["id"] == ident for m in mats):
            index += 1
            ident = f"{base}_{index}"
    req(
        not any(m["id"] == ident for m in mats), "This surface is already in the scene."
    )
    op = dict(
        specular_ior=1.376 if pattern == "clear" else 1.46,
        coat_weight=coat,
        coat_roughness=max(0.05, rough * 0.55),
        fuzz_weight=fuzz,
        transmission_weight={"glass": 0.78, "clear": 1}.get(pattern, 0),
    )
    m = dict(
        id=ident,
        name=name if slot is None else f"{name} · {slot}",
        color=[1, 1, 1],
        roughness=rough,
        metalness=metal,
        openPBR=op,
    )
    for field, url in channels.items():
        m[field] = asset(scene, url)
    mats.append(m)
    req(
        len(mats) <= 32 and len(scene["filmAssets"]) <= 96,
        "Scene map or material capacity exceeded. Free space and retry.",
    )
    return ident


def match(name):
    words = set(re.findall("[a-z]+", name.lower()))
    for roles, key in [
        ("earring gold necklace jewelry", "polished_gold"),
        ("brow eyebrow lashes", "fine_brow"),
        ("hair curls", "silver_coils"),
        ("eye iris", "espresso_iris"),
        ("lip lips mouth", "rosewood_lip"),
        ("headwrap scarf", "sea_glass_madras"),
        ("shirt body skirt dress top", "teal_brocade"),
        (
            "skin face head ear neck nose hand arm forearm leg thigh foot shin",
            "mature_sienna",
        ),
    ]:
        if words.intersection(roles.split()):
            return key


def dress(doc, object_id):
    import film_binding
    from copy import deepcopy

    scene = deepcopy(doc["filmScene"])
    actor = next(
        (o for o in doc["stage3d"]["objects"] if o["id"] == object_id and o.get("rig")),
        None,
    )
    req(actor, "Select a rigged character.")
    rows = scene.setdefault("materialBindings", [])
    used = {r["slot"] for r in rows if r["object"] == object_id}
    rig = actor["rig"]
    added = []
    cache = {}
    for slot, m in enumerate(rig["materials"]):
        key = match(m.get("name", ""))
        parts = [p for p in rig["parts"] if p.get("material") == slot]
        if (
            slot in used
            or not key
            or not parts
            or not all(p.get("uv") for p in parts)
            or not m.get("baseMap", "").startswith("data:image/png;base64,")
        ):
            continue
        channels = {"texture": m["baseMap"]}
        if key in ("mature_sienna", "sea_glass_madras", "silver_coils", "teal_brocade"):
            if key not in cache:
                cache[key] = maps(key, 256)["normalTexture"]
            channels["normalTexture"] = cache[key]
        ident = add(scene, key, channels, slot)
        rows.append(dict(object=object_id, slot=slot, material=ident))
        added.append(ident)
    req(added, "No unassigned textured character surfaces matched.")
    film_binding.validate(dict(doc, filmScene=scene))
    return scene
