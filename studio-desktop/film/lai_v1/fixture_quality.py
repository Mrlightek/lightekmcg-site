"""Offline, CPU-only LAI fixture verifier. No dispatcher, LOM writes or auth claims."""
import hashlib
import json
import math
import platform
import resource
import struct
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from .lai import core, schema

ROOT = Path(__file__).resolve().parent
PROFILE = "lpi:lpi.hardware.mbp2013_bigsur"
AP1 = (0.713, 0.293, 0.165, 0.830, 0.128, 0.044, 0.32168, 0.33767)
CHANNELS = b"".join(n + b"\0" + struct.pack("<iB3xii", 2, 1, 1, 1)
                    for n in (b"B", b"G", b"R")) + b"\0"
TASKS = [
    "GIMP: manually review silhouette, occlusion, hair edges and separate editable layers; retain private references outside LOM.",
    "EXR: confirm AP1/D60, linear values and matching camera/seed/samples; inspect display-mapped contact sheets separately.",
    "Render actual lighting/object matrix with verified local provider; synthetic fixtures are not material or likeness evidence.",
    "Before rigging: verify MaterialX bindings, Ozz skeleton/rest pose, topology, joints, weights and human likeness sign-off.",
]
BLOCKERS = ["GATEKEEPER_LII_BINDING_UNVERIFIED", "BOUNDED_EXECUTOR_UNVERIFIED",
            "FAILED_LOCAL_PROVIDER_PROBE", "UNVERIFIED_ON_MAC"]


def load_registry(name):
    return json.loads((ROOT / "registry" / (name + ".json")).read_text())


def sha(data):
    return hashlib.sha256(data).hexdigest()


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_exr(path, expected, edge):
    """Restricted genuine EXR v2 reader: uncompressed scanline FLOAT RGB only.

    No conversion, resampling, display transform or arbitrary metadata fallback.
    Other EXR encodings are explicitly unsupported in this fixture slice.
    """
    import numpy as np
    path = Path(path)
    require(not path.is_symlink() and path.is_file(), "missing fixture EXR")
    with path.open("rb") as f:
        limit = edge * edge * 12 + 65536
        b = f.read(limit + 1)
    require(len(b) <= limit and b[:8] == struct.pack("<II", 20000630, 2),
            "unsupported EXR format or size")
    pos, attrs = 8, {}

    def cstring():
        nonlocal pos
        end = b.index(0, pos, min(len(b), pos + 256))
        value = b[pos:end]
        pos = end + 1
        return value

    while True:
        name = cstring()
        if not name:
            break
        typ = cstring()
        size, = struct.unpack_from("<I", b, pos)
        pos += 4
        require(name not in attrs and size <= 8192 and pos + size <= len(b),
                "invalid EXR attribute")
        attrs[name] = (typ, b[pos:pos + size])
        pos += size

    def attr(name, typ):
        value = attrs.get(name.encode())
        require(value is not None and value[0] == typ.encode(), "missing or invalid EXR metadata: " + name)
        return value[1]

    require(attr("channels", "chlist") == CHANNELS, "unsupported RGB channel layout")
    require(attr("compression", "compression") == b"\0" and
            attr("lineOrder", "lineOrder") == b"\0", "unsupported EXR encoding")
    window = attr("dataWindow", "box2i")
    require(window == attr("displayWindow", "box2i"), "window mismatch")
    x, y, x2, y2 = struct.unpack("<4i", window)
    w, h = x2 + 1, y2 + 1
    require(x == y == 0 and 0 < w <= edge and 0 < h <= edge, "fixture resolution outside budget")
    chroma = struct.unpack("<8f", attr("chromaticities", "chromaticities"))
    require(all(abs(a-b) < 1e-6 for a,b in zip(chroma, AP1)), "not ACEScg AP1/D60")
    for name, value in expected.items():
        require(attr(name, "string") == str(value).encode(), "fixture metadata mismatch: " + name)
    start = pos + 8*h
    require(len(b) == start + h*(8 + 12*w), "EXR size mismatch")
    pixels = np.empty((h, w, 3), dtype=np.float64)
    for row in range(h):
        offset, = struct.unpack_from("<Q", b, pos + row*8)
        require(offset == start + row*(8+12*w), "EXR scanline offset mismatch")
        require(struct.unpack_from("<ii", b, offset) == (row, 12*w), "EXR scanline mismatch")
        pixels[row] = np.frombuffer(b, dtype="<f4", count=3*w, offset=offset+8).reshape(3,w).T
    return pixels, sha(b)


def metrics_for(a, b):
    import numpy as np
    require(a.shape == b.shape, "reference/candidate resolution mismatch")
    bad = ~(np.isfinite(a).all(axis=2) & np.isfinite(b).all(axis=2))
    count = int(bad.sum())
    if count:
        return None, None, count
    values = (np.abs(b-a) / np.maximum(np.abs(a), 1e-6)).ravel()
    # Nearest-rank percentile; worst-case aggregation across registry cases.
    rank = math.ceil(.99 * values.size) - 1
    return float(values.mean()), float(np.partition(values, rank)[rank]), 0


def verify(revision, preset, pairs, receipt_path):
    """Compile a fixture-only validation receipt from measured files, never a live asset."""
    from jsonschema import Draft202012Validator
    from film.managed import acquire_production
    core.check_revision(revision)
    require(revision["type"] == "character" and revision["assetId"].startswith("lai:asset/fixture"),
            "fixture character revisions only")
    require(not preset.get("source_intake"), "private or sourced inputs not accepted by fixture verifier")
    Draft202012Validator(json.loads((ROOT.parent / "photo_template" /
                                     "character-preset.schema.json").read_text())).validate(preset)
    require(preset["color_management"]["working_space"] == "ACEScg", "preset must use ACEScg")
    quality = load_registry("quality-profiles")
    operations = load_registry("operations")
    # Accept only the source registry operation; its proposed status is retained.
    ops = operations
    operation = next(o for o in ops if o["operation"] == "validate")
    budget = next(b for b in quality["budgets"] if b["hardware"] == PROFILE)
    cap = budget["admissionCeilingMiB"] * 1024**2
    require(cap == 5120 * 1024**2, "hardware ceiling drift")
    soft, hard = resource.getrlimit(resource.RLIMIT_AS)
    require(0 < soft <= hard <= cap, "BLOCKED_RUNTIME: address-space cap not enforced")
    matrix = [(l["id"], o) for l in quality["lighting"] for o in quality["objects"]]
    require(set(pairs) <= set(matrix), "unknown quality fixture case")
    start, clock = now(), time.monotonic()
    pins, cases, values, observations = [], [], [], []
    preset_digest = sha(core.canonical(preset))
    lease = acquire_production()
    try:
        for lighting, obj in matrix:
            pair = pairs.get((lighting, obj))
            try:
                require(pair is not None, "missing fixture case")
                ref, candidate, camera, seed, samples = pair
                metadata = {"oiio:ColorSpace": "ACEScg", "lightekViewTransform": "none",
                            "lightekCamera": camera, "lightekSeed": seed, "lightekSamples": samples,
                            "lightekLighting": lighting, "lightekObject": obj,
                            "lightekRevision": revision["digest"], "lightekPreset": preset_digest}
                a, da = read_exr(ref, metadata, budget["previewMaxEdgePx"])
                b, db = read_exr(candidate, metadata, budget["previewMaxEdgePx"])
                vals = metrics_for(a,b)
                pins.extend([da,db])
                values.append(vals)
                cases.append({"lighting":lighting, "object":obj, "reference":da, "candidate":db,
                              "camera":camera, "seed":seed, "samples":samples,
                              "resolution":[a.shape[1],a.shape[0]], "values":list(vals)})
            except (OSError, ValueError, struct.error, MemoryError):
                # Do not publish source paths or arbitrary exception text.
                observations.append("Fixture case missing, invalid, unsupported or resource blocked: " + lighting + " / " + obj)
                cases.append({"lighting":lighting, "object":obj, "result":"not_run"})
        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024**2 if platform.system()=="Darwin" else 1024)
        complete = len(values) == len(matrix)
        measured = [max(v[i] for v in values) if complete and all(v[i] is not None for v in values)
                    else None for i in (0,1)]
        measured += [sum(v[2] for v in values) if complete else None, peak]
        metrics = [{"name":m["name"], "value":v, "unit":m["unit"], "tolerance":m["maxProposed"],
                    "result":"not_run" if v is None else "pass" if v <= m["maxProposed"] else "fail"}
                   for m,v in zip(quality["metrics"], measured)]
        success = complete and all(m["result"] == "pass" for m in metrics)
        receipt = {"id":str(uuid.uuid4()), "target":core.pin(revision), "operation":"validate",
                   "outcome":"succeeded" if success else "failed", "startedAt":start,
                   "hardware":{"profileRef":PROFILE,"fingerprint":platform.system()+" "+platform.machine()},
                   "software":{"python":platform.python_version()}, "implementationRevision":sha(Path(__file__).read_bytes()),
                   "settings":{"fixtureOnly":True,"presetDigest":preset_digest,"qualityStatus":quality["status"],
                               "operationStatus":operation["status"],"hardwareVerified":budget["verified"],
                               "registryDigests":{name:sha((ROOT/"registry"/(name+".json")).read_bytes())
                                                  for name in ("quality-profiles","operations","lifecycle","permissions")},
                               "presetSchemaDigest":sha((ROOT.parent/"photo_template"/"character-preset.schema.json").read_bytes()),
                               "addressSpaceSoftBytes":soft,"addressSpaceHardBytes":hard,
                               "relativeError":"abs(candidate-reference)/max(abs(reference),1e-6)",
                               "aggregation":"worst case mean/p99; sum of nonfinite pixels; process peak RSS",
                               "cases":cases},
                   "outputs":pins, "metrics":metrics,"resources":{"peakMiB":peak,"seconds":time.monotonic()-clock},
                   "reproducibility":"untested","observations":observations,
                   "ext":{"studio.fixture":{"dispatchBlocked":True,"blockers":BLOCKERS,"manualTasks":TASKS}}}
        errors = schema.validate(receipt,"lai-evidence#receipt")
        require(not errors, "invalid receipt: " + "; ".join(errors))
        path = Path(receipt_path)
        with path.open("xb") as f:
            f.write(core.canonical(receipt))
        # Verify the actual artifact bytes, not an in-memory success row.
        require(path.read_bytes() == core.canonical(receipt), "receipt write verification failed")
        return receipt
    finally:
        lease.close()


def _fixture_transition(revision, state, to, role, actor, receipt, *, accepted=False,
                       scoped=False, visual_signoff=False):
    """Simulate lifecycle policy only; never authorizes a real actor or production mutation."""
    core.check_revision(revision)
    require(revision["assetId"].startswith("lai:asset/fixture"), "fixture only")
    require(not schema.validate(receipt,"lai-evidence#receipt") and
            receipt["target"] == core.pin(revision) and receipt["settings"]["fixtureOnly"] is True,
            "receipt target mismatch")
    # Only non-authoritative events for policy testing. Check role before dry-run.
    lifecycle = load_registry("lifecycle")
    rule = next((r for r in lifecycle["transitions"] if r["from"]==state and r["to"]==to),None)
    if not rule or role not in rule["roles"]:
        raise core.LAIError("LAI_PERMISSION","fixture transition not permitted")
    permission = {"approved":"review","rejected":"review","quarantined":"curate",
                  "retired":"curate"}.get(to,"local_edit")
    # tested -> draft also explicitly allows reviewer in lifecycle.
    if to != "draft" or role != "reviewer":
        require(permission in load_registry("permissions")["roles"].get(role,[]),
                "role permission missing")
    if role == "nevaeh_assisted" and not accepted:
        return {"dryRun":True,"from":state,"to":to}
    if role == "nevaeh_autonomous":
        require(scoped, "fixture scope/budget/checkpoint missing")
    if to in ("tested","approved"):
        require(receipt["outcome"] == "succeeded" and
                all(m["result"] == "pass" for m in receipt["metrics"]), "quality gate not passed")
    core.transition(lifecycle,state,to,role,revision_author=revision["createdBy"],
                    actor=actor,visual_signoff=visual_signoff,metrics=receipt["metrics"],identity=True)
    event = {"id":str(uuid.uuid4()),"target":core.pin(revision),"from":state,"to":to,
             "actor":actor,"actorRole":role,"at":now(),"visualSignoff":visual_signoff,
             "ext":{"studio.fixture":{"simulated":True,"receiptDigest":sha(core.canonical(receipt))}}}
    require(not schema.validate(event,"lai-evidence#event"), "invalid fixture event")
    return event


def compile_lifecycle(revision, preset, pairs, receipt_path, event_path, steps):
    """Measure fresh local inputs and persist a simulated fixture lifecycle.

    No preexisting/caller-authored receipt is accepted. All states and principals
    are simulations, including visual signoff. No LOM or live authorization.
    """
    receipt = verify(revision, preset, pairs, receipt_path)
    artifact = Path(receipt_path).read_bytes()
    require(artifact == core.canonical(receipt), "receipt artifact drift")
    state, events = "draft", []
    for to, role, actor, options in steps:
        event = _fixture_transition(revision,state,to,role,actor,receipt,**options)
        events.append(event)
        if not event.get("dryRun"):
            state = event["to"]
    ledger = {"fixtureOnly":True,"actualHumanSignoff":False,"riggingBlocked":True,
              "target":core.pin(revision),"receiptDigest":sha(artifact),
              "state":state,"events":events}
    with Path(event_path).open("xb") as f:
        f.write(core.canonical(ledger))
    require(Path(event_path).read_bytes()==core.canonical(ledger),"ledger artifact drift")
    return receipt, ledger
