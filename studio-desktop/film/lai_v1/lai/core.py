"""LAI v1 reference checks adapted to Studio’s shared realism schema."""

import copy, hashlib, json, math, stat, zipfile
from pathlib import Path
from . import schema

ROOT = Path(__file__).resolve().parent.parent


class LAIError(Exception):
    def __init__(self, code, message):
        super().__init__(code + ": " + message)
        self.code = code


def need(ok, code, message):
    if not ok:
        raise LAIError(code, message)


# ---- identity and hashing
def _canon(v):
    if isinstance(v, float):
        need(math.isfinite(v), "LAI_VALIDATION", "non-finite number")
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


def key(p):
    return (p["assetId"], p["revision"])


# ---- graphs
def refs(rev):
    out = [d["pin"] for d in rev.get("dependencies", [])]
    return out + rev.get("parents", [])


def closure(roots, store):
    """store: {(assetId,revision): revision}. Deterministic post-order; detects cycles, missing and digest drift."""
    done, path, out = set(), set(), []

    def visit(p):
        k = key(p)
        need(k not in path, "LAI_CYCLE", "%s@%d" % k)
        need(k in store, "LAI_MISSING_DEPENDENCY", "%s@%d" % k)
        r = store[k]
        need(
            r["digest"] == p["digest"] == digest(r), "LAI_INTEGRITY", "%s@%d digest" % k
        )
        if k in done:
            return
        path.add(k)
        optional = {
            key(d["pin"]) for d in r.get("dependencies", []) if d.get("optional")
        }
        for c in sorted(refs(r), key=key):
            if key(c) in optional and key(c) not in store:
                continue
            visit(c)
        path.discard(k)
        done.add(k)
        out.append(pin(r))

    for p in sorted(roots, key=key):
        visit(p)
    return out


def dependents(changed, store):
    """Reverse invalidation: every revision that transitively references `changed`."""
    hit = {changed}
    while True:
        add = {
            k
            for k, r in store.items()
            if k not in hit and any(key(p) in hit for p in refs(r))
        }
        if not add:
            return sorted(hit - {changed})
        hit |= add


# ---- overrides and merge. Paths are JSON pointers into objects; arrays are replaced whole.
def _parts(path):
    need(path.startswith("/") and len(path) > 1, "LAI_VALIDATION", "bad path " + path)
    return [x.replace("~1", "/").replace("~0", "~") for x in path[1:].split("/")]


def apply(payload, ops, locks=()):
    out = copy.deepcopy(payload)
    for op in ops:  # list order is the only order
        need(
            not any(
                op["path"] == l
                or op["path"].startswith(l + "/")
                or l.startswith(op["path"] + "/")
                for l in locks
            ),
            "LAI_PERMISSION",
            "locked " + op["path"],
        )
        *head, last = _parts(op["path"])
        node = out
        for h in head:
            need(
                isinstance(node, dict) and h in node,
                "LAI_VALIDATION",
                "no parent for " + op["path"],
            )
            node = node[h]
        need(
            isinstance(node, dict),
            "LAI_VALIDATION",
            "cannot address inside a list: " + op["path"],
        )
        if op["op"] == "set":
            need("value" in op, "LAI_VALIDATION", "set needs value")
            node[last] = copy.deepcopy(op["value"])
        else:
            need(last in node, "LAI_VALIDATION", "unset absent " + op["path"])
            del node[last]
    return out


_GONE = object()
# ---- rights. Unknown is blocked. Acquisitions never pool permissions.
USES = {
    "redistribution": "redistribution",
    "derivatives": "derivatives",
    "commercialUse": "commercialUse",
    "training": "training",
}


def rights(acquisitions, uses, territory, today, likeness=False, voice=False):
    reasons = []
    if not acquisitions:
        reasons.append("no acquisition record")
    by_blob = {}
    for a in acquisitions:
        l, i = a["license"], a["id"]
        by_blob.setdefault(a["blob"], []).append(l)
        for u in uses:
            if l[USES[u]] != "allowed":
                reasons.append("%s: %s is %s" % (i, u, l[USES[u]]))
        if not l.get("textDigest"):
            reasons.append(i + ": no license text hash")
        if l.get("revokedOn") and l["revokedOn"] <= today:
            reasons.append(i + ": revoked")
        if l.get("expiresOn") and l["expiresOn"] < today:
            reasons.append(i + ": expired")
        t = l.get("territories", [])
        if "WORLD" not in t and territory not in t:
            reasons.append(i + ": territory not granted")
        if likeness and l.get("likenessConsent") != "allowed":
            reasons.append(i + ": likeness consent missing")
        if voice and l.get("voiceConsent") != "allowed":
            reasons.append(i + ": voice consent missing")
    for blob, ls in by_blob.items():
        if len({l["redistribution"] for l in ls}) > 1:
            reasons.append(blob[:12] + ": conflicting redistribution rights")
    return (not reasons), sorted(set(reasons))


def transition(
    registry,
    state,
    to,
    role,
    *,
    revision_author=None,
    actor=None,
    visual_signoff=False,
    metrics=(),
    identity=False,
):
    rule = next(
        (t for t in registry["transitions"] if t["from"] == state and t["to"] == to),
        None,
    )
    need(rule is not None, "LAI_INVALID_TRANSITION", "%s -> %s" % (state, to))
    need(role in rule["roles"], "LAI_PERMISSION", role + " cannot make this transition")
    if to == "approved":
        need(actor != revision_author, "LAI_PERMISSION", "self approval")
        need(
            metrics and all(m["result"] == "pass" for m in metrics),
            "LAI_APPROVAL_REQUIRED",
            "metrics missing or not passing",
        )
        if identity:
            need(
                visual_signoff,
                "LAI_APPROVAL_REQUIRED",
                "identity needs human visual sign-off",
            )
    return to


# ---- files
def safe_path(p):
    need(
        not schema.validate(p, "lai-common#path"),
        "LAI_UNSAFE_INPUT",
        "unsafe path %r" % p,
    )
    need(
        not any(x in (".", "..") for x in p.split("/")), "LAI_UNSAFE_INPUT", "traversal"
    )
    return p


BLOCKED_SUFFIX = (
    ".py",
    ".pyc",
    ".sh",
    ".command",
    ".js",
    ".mjs",
    ".dylib",
    ".so",
    ".exe",
    ".app",
    ".scpt",
    ".blend",
    ".pkl",
)


def inspect_zip(path, max_total=1 << 30, max_files=10000, max_ratio=200):
    with zipfile.ZipFile(path) as z:
        infos = [i for i in z.infolist() if not i.filename.endswith("/")]
        need(len(infos) <= max_files, "LAI_RESOURCE", "too many entries")
        need(
            sum(i.file_size for i in infos) <= max_total,
            "LAI_RESOURCE",
            "expanded size over budget",
        )
        seen = set()
        for i in infos:
            safe_path(i.filename)
            need(
                i.filename.lower() not in seen,
                "LAI_UNSAFE_INPUT",
                "case-colliding names",
            )
            seen.add(i.filename.lower())
            need(not stat.S_ISLNK(i.external_attr >> 16), "LAI_UNSAFE_INPUT", "symlink")
            need(
                not i.filename.lower().endswith(BLOCKED_SUFFIX),
                "LAI_UNSAFE_INPUT",
                "executable content " + i.filename,
            )
            need(
                i.file_size <= max_ratio * max(i.compress_size, 1),
                "LAI_RESOURCE",
                "compression ratio",
            )
        return [i.filename for i in infos]


# ---- semantic checks beyond JSON Schema
REALISM = json.loads(
    (ROOT.parents[1] / "schemas" / "lom_realism_schema.json").read_text(
        encoding="utf-8"
    )
)
REALISM_DIGEST = hashlib.sha256(
    (ROOT.parents[1] / "schemas" / "lom_realism_schema.json").read_bytes()
).hexdigest()
DATA_ROLES = {
    "normal",
    "roughness",
    "metalness",
    "opacity",
    "displacement",
    "bump",
    "thickness",
    "anisotropy",
}


def _lom_values(component, values):
    props = REALISM["objects"][component]["props"]
    for k, v in values.items():
        need(k in props, "LAI_VALIDATION", component + " has no property " + k)
        s = props[k]
        xs = v if isinstance(v, list) else [v]
        if "min" in s:
            need(
                all(s["min"] <= x <= s["max"] for x in xs),
                "LAI_VALIDATION",
                k + " outside LOM range",
            )


def semantics(rev):
    t, p = rev["type"], rev["payload"]
    if t == "material":
        for x in p.get("textures", []):
            if x["role"] in DATA_ROLES:
                need(
                    x["colorSpace"] == "raw",
                    "LAI_VALIDATION",
                    x["role"] + " must be raw data",
                )
            if x["role"] == "normal":
                need(
                    "normalConvention" in x,
                    "LAI_VALIDATION",
                    "normal map needs a convention",
                )
            if x["role"] == "displacement":
                need("rangeM" in x, "LAI_VALIDATION", "displacement needs metres range")
        src = p["source"]
        if src["model"] == "lom.realism":
            need(
                src["schemaDigest"] == REALISM_DIGEST,
                "LAI_INTEGRITY",
                "realism schema digest",
            )
            _lom_values(src["component"], src["values"])
        if src["model"] == "lightek.unlit-artwork":
            need(
                p["domain"] == "unlit_artwork",
                "LAI_VALIDATION",
                "artwork is not physical albedo",
            )
    if t == "character":
        names = [j["name"] for j in p["skeleton"]]
        need(len(set(names)) == len(names), "LAI_VALIDATION", "duplicate joint")
        parent = {j["name"]: j["parent"] for j in p["skeleton"]}
        for n in names:
            seen = set()
            while n is not None:
                need(n in parent, "LAI_MISSING_DEPENDENCY", "joint " + n)
                need(n not in seen, "LAI_CYCLE", "skeleton")
                seen.add(n)
                n = parent[n]
    if t == "garment":
        panels = {x["id"]: len(x["outlineMm"]) for x in p["panels"]}
        for s in p["seams"]:
            for side in (s["a"], s["b"]):
                need(
                    side["panel"] in panels and side["edge"] < panels[side["panel"]],
                    "LAI_VALIDATION",
                    "seam edge",
                )
    if t == "environment":
        ids = {m["id"] for m in p["modules"]}
        need(len(ids) == len(p["modules"]), "LAI_VALIDATION", "duplicate module")
        need(
            all(s["module"] in ids for s in p.get("scatter", [])),
            "LAI_MISSING_DEPENDENCY",
            "scatter module",
        )
    if t == "layeredArtwork":
        parent = {l["id"]: l["parent"] for l in p["layers"]}
        for n in parent:
            seen = set()
            while n != "root":
                need(n in parent and n not in seen, "LAI_CYCLE", "layer hierarchy")
                seen.add(n)
                n = parent[n]
    for x in rev.get("representations", []):
        safe_path(x["path"])


def check_revision(rev):
    e = schema.validate(rev, "lai-asset#revision")
    need(not e, "LAI_VALIDATION", "; ".join(e[:4]))
    semantics(rev)
    need(rev["digest"] == digest(rev), "LAI_INTEGRITY", "revision digest")


def retarget(skeleton, motion_joints, mapping):
    names = {j["name"] for j in skeleton}
    unmapped = sorted(j for j in motion_joints if mapping.get(j, j) not in names)
    used = [mapping.get(j, j) for j in motion_joints if j not in unmapped]
    need(
        len(used) == len(set(used)),
        "LAI_CONFLICT",
        "two source joints map to one target",
    )
    need(
        used,
        "LAI_UNSUPPORTED",
        "no joints matched; supply a map for: " + ", ".join(unmapped),
    )
    return used, unmapped
