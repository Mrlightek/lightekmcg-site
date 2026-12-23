"""LAI calls on LOM snapshots. Authority is supplied by the host, never a project."""

import base64, copy, io, json, uuid, time, zipfile
from datetime import datetime, timezone
from .lai import core as c, schema
from .library import ROOT, sha


def table(name):
    return json.loads((ROOT / "registry" / (name + ".json")).read_text())


ROLES = table("permissions")
OPS = {x["operation"]: x for x in table("operations")}
LIFE = table("lifecycle")
TYPES = schema.DOCS["lai-operations.v1.schema.json"]["$defs"]["author_request"][
    "properties"
]["args"]["properties"]["type"]["enum"]


def now():
    return (
        datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    )


def check(ok, message, code="LAI_VALIDATION"):
    c.need(ok, code, message)


def fail(message, code="LAI_UNSUPPORTED"):
    raise c.LAIError(code, message)


def check_schema(item, name):
    errors = schema.validate(item, name)
    check(not errors, " ".join(errors[:3]))


def index(doc):
    store = {}
    for v in [
        *doc.get("filmScene", {}).get("laiRevisions", {}).values(),
        *doc.get("laiHistory", []),
    ]:
        c.check_revision(v)
        k = c.key(v)
        check(
            k not in store or store[k]["digest"] == v["digest"],
            "Duplicate revision",
            "LAI_CONFLICT",
        )
        store[k] = v
    return store


def dependencies(pins, store):
    for pin in pins:
        check(
            c.key(pin) in store and store[c.key(pin)]["digest"] == pin["digest"],
            "Unresolved pin",
            "LAI_MISSING_DEPENDENCY",
        )
    return c.closure(pins, store)


def artifact(data, media):
    return dict(data=base64.b64encode(data).decode(), mime=media, sha256=sha(data))


def differences(a, b, path=""):
    if a == b:
        return []
    if isinstance(a, dict) and isinstance(b, dict):
        return [
            d
            for k in sorted(a.keys() | b.keys())
            for d in (
                differences(a[k], b[k], path + "/" + k)
                if k in a and k in b
                else [path + "/" + k]
            )
        ]
    return [path[:300] or "/"]


def decode_package(raw, max_bytes):
    check(0 < len(raw) <= min(max_bytes, 32000000), "Package size", "LAI_RESOURCE")
    stream = io.BytesIO(raw)
    names = c.inspect_zip(stream, max_total=max_bytes, max_files=512)
    check("revisions.json" in names, "No revision manifest")
    with zipfile.ZipFile(stream) as z:
        check(
            len(z.infolist()) == len(names),
            "Directory entries are unsupported",
            "LAI_UNSAFE_INPUT",
        )
        rows = json.loads(z.read("revisions.json"))
        check(isinstance(rows, list) and 0 < len(rows) <= 512, "Invalid package")
        for row in rows:
            c.check_revision(row)
        blobs = {}
        for name in names:
            if name == "revisions.json":
                continue
            data = z.read(name)
            h = sha(data)
            check(name == "blobs/" + h, "Invalid blob path or digest", "LAI_INTEGRITY")
            blobs[h] = data
    return rows, blobs


def refs(v):
    if isinstance(v, dict):
        for k, x in v.items():
            if (
                k in ("blob", "texture", "normalTexture", "roughTexture")
                or k.endswith("Digest")
                and k not in ("libraryDigest", "schemaDigest")
            ):
                if isinstance(x, str) and len(x) == 64:
                    yield x
            else:
                yield from refs(x)
    elif isinstance(v, list):
        for x in v:
            yield from refs(x)


class Work:
    def __init__(self, engine, project, doc, control, actor, role, auth):
        self.project = project
        self.doc = doc
        self.actor = actor
        self.role = role
        self.auth = auth
        self.store = index(doc)
        self.ctrl = control
        self.output = None
        self.scene = doc.get("filmScene", {})
        self.latest = {}
        for k in self.store:
            self.latest[k[0]] = max(k[1], self.latest.get(k[0], 0))
        self.available = {a["sha256"]: a for a in self.scene.get("filmAssets", [])}
        self.blobs = doc.setdefault("laiBlobs", {})
        self.samples = {}

    def blob(self, h):
        if h in self.available:
            from film_scene import decode_asset

            return decode_asset(self.available[h])[1]
        if h in self.blobs:
            b = base64.b64decode(self.blobs[h], validate=True)
            check(sha(b) == h, "Invalid blob", "LAI_INTEGRITY")
            return b
        for r in self.scene.get("laiDesigns", []):
            link = r["laiPin"]
            if self.store[c.key(link)]["payload"]["meshDigest"] == h:
                from film_jobs import run_native

                data = c.canonical(
                    run_native(dict(operation="atelier", request=r))["geometry"]
                )
                check(sha(data) == h, "Mesh recipe drift", "LAI_INTEGRITY")
                return data
        fail("Missing source bytes " + h, "LAI_NO_EVIDENCE")

    def get(self, p, allow=False):
        pins = dependencies([p], self.store)
        if not allow:
            for link in pins:
                check(
                    self.state(link) not in ("quarantined", "retired"),
                    "Unavailable asset",
                    "LAI_RIGHTS_BLOCKED",
                )
        return self.store[c.key(p)]

    def state(self, p):
        return self.ctrl.get(p["digest"], {}).get("state", "draft")

    def head(self, ident):
        check(ident in self.latest, "Unknown asset", "LAI_NOT_FOUND")
        return self.store[(ident, self.latest[ident])]

    def append(self, r):
        c.check_revision(r)
        ident = r["assetId"]
        check(
            r["revision"] == self.latest.get(ident, 0) + 1,
            "Non-sequential revision",
            "LAI_CONFLICT",
        )
        if ident in self.latest:
            previous = self.head(ident)
            check(
                previous["type"] == r["type"] and c.pin(previous) in r["parents"],
                "Revision ancestry mismatch",
                "LAI_CONFLICT",
            )
        self.store[c.key(r)] = r
        self.latest[ident] = r["revision"]
        self.doc.setdefault("laiHistory", []).append(r)
        return c.pin(r)

    def create(
        self,
        kind,
        payload,
        ident=None,
        parents=(),
        mode="original",
        ops=None,
        extra=None,
    ):
        ident = ident or "lai:asset/" + uuid.uuid4().hex
        if mode != "revision":
            check(ident not in self.latest, "Asset exists", "LAI_CONFLICT")
        rev = dict(
            assetId=ident,
            revision=self.latest.get(ident, 0) + 1,
            type=kind,
            schemaVersion="1.0.0",
            payload=payload,
            parents=list(parents),
            dependencies=[],
            representations=[],
            createdBy=self.actor,
            createdAt=now(),
            derivation=dict(kind=mode),
        )
        if ops is not None:
            rev["derivation"]["overrides"] = ops
        if extra:
            rev["ext"] = extra
        rev["digest"] = c.digest(rev)
        pin = self.append(rev)
        self.get(pin)
        return pin

    def grant(self, capability, *args):
        provider = getattr(self.auth, capability, None)
        check(
            callable(provider),
            "No verified " + capability + " provider",
            "LAI_NO_EVIDENCE",
        )
        return provider(self.project, self.actor, *args)

    def run(self, q):
        a = q["args"]
        op = q["operation"]
        expected = q["expectedRevision"]
        if op in ("update", "revert", "retire"):
            parent = self.head(a["assetId"])
        elif op == "derive":
            parent = self.get(a["base"])
        else:
            parent = None
        if parent:
            check(
                expected == parent["revision"]
                and self.latest[parent["assetId"]] == expected,
                "Stale asset head",
                "LAI_CONFLICT",
            )
        if "target" in a:
            p = a["target"]
            r = self.get(p, op == "inspect")
            if op in ("approve", "quarantine", "publish") or expected is not None:
                check(expected == p["revision"], "Stale target", "LAI_CONFLICT")
        if op == "discover":
            check(str(a.get("cursor", "0")).isdigit(), "Invalid cursor")
            offset = int(a.get("cursor", 0))
            n = a["limit"]
            items = []
            for ident in sorted(self.latest):
                rev = self.head(ident)
                facets = {
                    "type": rev["type"],
                    "state": self.state(rev),
                    "creator": rev["createdBy"],
                }
                if (
                    a["query"].casefold()
                    not in (
                        ident + " " + rev["type"] + " " + rev["createdBy"]
                    ).casefold()
                ):
                    continue
                if rev["type"] not in a.get("types", TYPES) or any(
                    facets.get(k) != v for k, v in a.get("facets", {}).items()
                ):
                    continue
                items.append(c.pin(rev))
            return dict(
                items=items[offset : offset + n],
                nextCursor=str(offset + n) if offset + n < len(items) else None,
            )
        if op == "inspect":
            record = copy.deepcopy(r)
            if a.get("closure"):
                record["closure"] = dependencies([p], self.store)
            return dict(record=record, state=self.state(p))
        if op == "author":
            check(expected in (None, 0), "Expected a new asset", "LAI_CONFLICT")
            return dict(revision=self.create(a["type"], a["payload"], a.get("assetId")))
        if op == "derive":
            payload = c.apply(
                parent["payload"],
                a["overrides"],
                parent.get("ext", {}).get("studio.locks", []),
            )
            return dict(
                revision=self.create(
                    parent["type"],
                    payload,
                    a.get("newAssetId"),
                    [a["base"]],
                    "variant",
                    a["overrides"],
                )
            )
        if op in ("update", "revert"):
            prev = c.pin(parent)
            self.get(prev)
            payload = a.get("payload")
            if op == "revert":
                prior = self.store.get((a["assetId"], a["toRevision"]))
                check(
                    prior and a["toRevision"] < expected,
                    "No earlier revision",
                    "LAI_NOT_FOUND",
                )
                payload = self.get(c.pin(prior))["payload"]
            return dict(
                revision=self.create(
                    parent["type"], payload, a["assetId"], [prev], "revision"
                )
            )
        if op == "compare":
            left, right = self.get(a["a"]), self.get(a["b"])
            return dict(
                differences=differences([left["type"]], [right["type"]], "/type")
                + differences(left["payload"], right["payload"])[:4095]
            )
        if op == "pin":
            check(
                a["project"] == "lom:" + self.project
                and a["shot"] in ["shot:" + s["id"] for s in self.doc["shots"]],
                "Wrong shot or project",
            )
            for root in a["roots"]:
                self.get(root)
            pins = dependencies(a["roots"], self.store)
            self.doc.setdefault("laiShots", {})[a["shot"]] = dict(
                pins=pins, fps=a["fps"]
            )
            return dict(closure=pins)
        if op == "bind":
            source = self.get(a["material"])
            check(source["type"] == "material", "Expected a material")
            mat = next(
                (
                    m
                    for m in self.scene.get("filmMaterials", [])
                    if m.get("laiPin", m.get("laiSource")) == a["material"]
                ),
                None,
            )
            if not mat:
                src = source["payload"]["source"]
                v = src["values"]
                check(
                    src["model"] == "lightek.film-material",
                    "Requires a film material adapter",
                    "LAI_UNSUPPORTED",
                )
                mat = dict(
                    id="bound_" + source["digest"][:20],
                    name=source["assetId"][-48:],
                    laiSource=a["material"],
                    **{
                        k: v[k]
                        for k in ("color", "metalness", "roughness", "repeat")
                        if k in v
                    },
                )
                for k in ("texture", "roughTexture", "normalTexture", "cutout"):
                    if k in v:
                        mat[k] = self.available[v[k]]["id"]
                self.scene["filmMaterials"].append(mat)
            o = next(
                (
                    o
                    for o in self.scene.get("filmObjects", [])
                    if o["id"] == a["instance"]
                ),
                None,
            )
            if o:
                check(a["slot"] == "material", "Choose material slot")
                o["material"] = mat["id"]
            else:
                actor = next(
                    (
                        o
                        for o in self.doc.get("stage3d", {}).get("objects", [])
                        if o["id"] == a["instance"]
                    ),
                    None,
                )
                check(actor and self.scene.get("stageBinding"), "Unknown actor")
                slot = next(
                    (
                        i
                        for i, m in enumerate(actor["rig"]["materials"])
                        if m.get("name") == a["slot"] or str(i) == a["slot"]
                    ),
                    None,
                )
                check(slot is not None, "Unknown slot")
                rows = self.scene.setdefault("materialBindings", [])
                rows[:] = [
                    v for v in rows if (v["object"], v["slot"]) != (actor["id"], slot)
                ]
                rows.append(dict(object=actor["id"], slot=slot, material=mat["id"]))
            return dict(unsupported=[])
        if op == "retarget":
            actor, motion = self.get(a["character"]), self.get(a["motion"])
            check(
                actor["type"] == "character" and motion["type"] == "mocap",
                "Select a character and mocap clip",
                "LAI_UNSUPPORTED",
            )
            names = motion["payload"]["jointNames"]
            used, missing = c.retarget(actor["payload"]["skeleton"], names, a.get("map", {}))
            check(not missing, "Unmapped joints " + str(missing), "LAI_UNSUPPORTED")
            tracks = json.loads(self.blob(motion["payload"]["dataDigest"]))
            check(set(tracks) == set(names), "Motion track mismatch")
            data = c.canonical(
                {target: tracks[name] for name, target in zip(names, used)}
            )
            h = sha(data)
            self.doc.setdefault("laiBlobs", {})[h] = base64.b64encode(data).decode()
            payload = dict(motion["payload"], jointNames=used, dataDigest=h)
            return dict(
                revision=self.create(
                    "mocap",
                    payload,
                    parents=[a["character"], a["motion"]],
                    mode="variant",
                ),
                unmapped=missing,
            )
        if op == "capture":
            check(
                not q["dryRun"],
                "Capture requires a live consented sample",
                "LAI_NO_EVIDENCE",
            )
            kind, payload, data = self.grant("capture", a["source"], a["consentRef"])
            check(
                sha(data) in set(refs(payload)),
                "Capture digest mismatch",
                "LAI_INTEGRITY",
            )
            self.doc.setdefault("laiBlobs", {})[sha(data)] = base64.b64encode(
                data
            ).decode()
            return dict(
                created=[
                    self.create(
                        kind, payload, extra={"studio.consent": a["consentRef"]}
                    )
                ]
            )
        if op == "import":
            c.safe_path(a["packagePath"])
            check(
                not a.get("resumeJob"),
                "Inline package imports are atomic",
                "LAI_UNSUPPORTED",
            )
            rows, files = decode_package(
                self.samples.get(a["packagePath"], b""), a["maxBytes"]
            )
            created = []
            for row in sorted(rows, key=c.key):
                if c.key(row) in self.store:
                    check(
                        self.store[c.key(row)] == row, "Import conflict", "LAI_CONFLICT"
                    )
                else:
                    created.append(self.append(row))
            for pin in created:
                self.get(pin)
            for key, raw in files.items():
                self.doc.setdefault("laiBlobs", {})[key] = base64.b64encode(
                    raw
                ).decode()
            for row in rows:
                for h in refs(row["payload"]):
                    self.blob(h)
            return dict(created=created, blocked=[])
        if op == "validate":
            check(
                a["profile"] in ("structural", "local"),
                "Unsupported validation profile",
                "LAI_UNSUPPORTED",
            )
            metrics = [dict(name="revision", result="pass")]
            for item in dependencies([p], self.store):
                for h in refs(self.get(item)["payload"]):
                    try:
                        self.blob(h)
                        status = "pass"
                    except c.LAIError:
                        status = "fail"
                    metrics.append(dict(name=h, result=status))
            if not q["dryRun"]:
                info = self.ctrl.setdefault(p["digest"], {})
                info["metrics"] = metrics
                if self.state(p) == "draft" and all(
                    m["result"] == "pass" for m in metrics
                ):
                    info["state"] = "tested"
            return dict(metrics=metrics)
        if op in ("quarantine", "retire", "approve"):
            if op == "retire":
                p = c.pin(parent)
                r = parent
            to = {"retire": "retired", "quarantine": "quarantined"}.get(
                op, a.get("decision")
            )
            state = self.state(p)
            info = self.ctrl.setdefault(p["digest"], {})
            info["state"] = c.transition(
                LIFE,
                state,
                to,
                self.role,
                actor=self.actor,
                revision_author=r["createdBy"],
                identity=r["type"] in ("character", "voiceProfile"),
                metrics=info.get("metrics", []),
                visual_signoff=a.get("visualSignoff"),
            )
            info["reason"] = a.get("reason", a.get("note", ""))
            if op == "approve":
                return dict(state=info["state"])
            return dict(
                affected=[p]
                + [c.pin(self.store[k]) for k in c.dependents(c.key(p), self.store)]
            )
        if op in ("export", "publish"):
            roots = a["roots"] if op == "export" else [p]
            pins = dependencies(roots, self.store)
            rows = [self.get(link) for link in pins]
            check(
                self.grant("rights", op, rows, a.get("territory", "WORLD")) is True,
                "Rights not cleared",
                "LAI_RIGHTS_BLOCKED",
            )
            if op == "publish":
                check(
                    all(self.state(link) == "approved" for link in pins),
                    "Review required",
                    "LAI_APPROVAL_REQUIRED",
                )
                if q["dryRun"]:
                    return {}
                grant = self.grant(
                    "publication_grant",
                    pins,
                    a["channel"],
                    a["territory"],
                    q["idempotencyKey"],
                )
                check(grant, "Gatekeeper denied publication", "LAI_PERMISSION")
                return dict(grantId=grant)
            check(
                a["format"] == "lai_package",
                "Only lossless LAI packages are supported",
                "LAI_UNSUPPORTED",
            )
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w") as z:
                z.writestr("revisions.json", c.canonical(rows))
                for h in sorted(set(refs(rows))):
                    z.writestr("blobs/" + h, self.blob(h))
            self.output = artifact(buf.getvalue(), "application/zip")
            return dict(artifact=self.output["sha256"], losses=[])
        if op in ("simulate", "preview"):
            from film_jobs import run_native

            payload = r["payload"]
            kind = r["type"]
            if op == "simulate":
                check(
                    a["frames"] <= 1200, "Simulation over frame budget", "LAI_RESOURCE"
                )
                check(
                    kind == "facialPerformance",
                    "Choose facial curves for local simulation",
                    "LAI_UNSUPPORTED",
                )
                if q["dryRun"]:
                    return {}
                out = run_native(dict(operation="laiCurves", args=a, payload=payload))
                self.output = artifact(c.canonical(out), "application/json")
                return dict(cache=self.output["sha256"])
            if kind in ("texture", "decal", "plane25d", "brush"):
                h = (
                    payload["binding"]["blob"]
                    if kind == "texture"
                    else payload.get("imageDigest", payload.get("tipDigest"))
                )
                image = self.blob(h)
                if q["dryRun"]:
                    return {}
                out = run_native(
                    dict(
                        operation="laiImage",
                        data=base64.b64encode(image).decode(),
                        size=min(512, a["maxEdgePx"]),
                    )
                )
            elif kind == "object3d":
                digest = payload["meshDigest"]
                if q["dryRun"] and digest not in self.available and digest not in self.blobs:
                    check(any(self.store[c.key(design["laiPin"])]["payload"]["meshDigest"] == digest
                              for design in self.scene.get("laiDesigns", [])),
                          "Missing mesh source", "LAI_NO_EVIDENCE")
                    return {}
                mesh = json.loads(self.blob(digest))
                if q["dryRun"]:
                    return {}
                out = run_native(
                    dict(
                        operation="laiMesh",
                        mesh=mesh,
                        size=min(512, a["maxEdgePx"]),
                        lighting=a.get("lightingProfile", "neutral"),
                    )
                )
            else:
                fail("No local preview for " + kind)
            self.output = artifact(base64.b64decode(out["data"]), "image/png")
            return dict(
                artifact=self.output["sha256"],
                approximations=["Local solid preview, maximum 512 px"],
            )
        fail("Unknown operation")


def action(engine, envelope, *, authority=None):
    """Public callers are local artists. Only the trusted host can supply another identity."""
    actor, role = authority.identity() if authority else ("studio.local", "artist")
    q = envelope.get("request", {})
    check(
        isinstance(q, dict)
        and isinstance(q.get("operation"), str)
        and q["operation"] in OPS,
        "Unknown LAI request",
    )
    op = q["operation"]
    spec = OPS[op]
    check_schema(q, spec["request"])
    started = time.monotonic()
    ident = uuid.uuid4().hex
    result = dict(
        requestId=q["requestId"],
        auditId=ident,
        status="dry_run" if q["dryRun"] else "ok",
    )
    project = envelope["project"]
    key = q["idempotencyKey"]
    fingerprint = sha(c.canonical([q, envelope.get("package")]))
    with engine.connect(True) as db:
        row = engine.project(db, project)
        db.execute(
            "CREATE TABLE IF NOT EXISTS lai_requests(project TEXT,actor TEXT,token TEXT,digest TEXT,operation TEXT,at TEXT,response TEXT,PRIMARY KEY(project,actor,token))"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS lai_quality(project TEXT PRIMARY KEY,controls TEXT)"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS lai_artifacts(project TEXT,actor TEXT,digest TEXT,mime TEXT,content BLOB,PRIMARY KEY(project,actor,digest))"
        )
        previous = db.execute(
            "SELECT digest,response FROM lai_requests WHERE project=? AND actor=? AND token=?",
            (project, actor, key),
        ).fetchone()
        if previous:
            if previous[0] != fingerprint:
                return dict(
                    result,
                    status="blocked",
                    error=dict(
                        code="LAI_CONFLICT",
                        message="Request key already used",
                        recoverable=True,
                        action="Use a fresh key",
                    ),
                )
            return json.loads(previous[1])
        db.execute("SAVEPOINT lai_call")
        try:
            check(
                q["actor"] == actor
                and spec["permission"] in ROLES["roles"].get(role, []),
                "Insufficient permission",
                "LAI_PERMISSION",
            )
            if role.startswith("nevaeh_"):
                check(
                    role != "nevaeh_assisted" or q["dryRun"],
                    "Artist confirmation required",
                    "LAI_APPROVAL_REQUIRED",
                )
                check(
                    q.get("budget") and authority.scoped(project, op),
                    "Missing project scope or budget",
                    "LAI_PERMISSION",
                )
            check(
                row["kind"] == "Studio.Project"
                and envelope.get("revision") == row["revision"],
                "Reopen current project revision",
                "LAI_CONFLICT",
            )
            doc = engine.materialize(db, row)
            ctl = db.execute(
                "SELECT controls FROM lai_quality WHERE project=?", (project,)
            ).fetchone()
            work = Work(
                engine,
                project,
                doc,
                json.loads(ctl[0]) if ctl else {},
                actor,
                role,
                authority,
            )
            budget = q.get("budget", {})
            memory = (
                len(c.canonical(doc)) * 4 / 1048576 + len(c.canonical(q)) / 1048576 + 1
            )
            if op == "preview":
                memory += min(512, q["args"]["maxEdgePx"]) ** 2 * 32 / 1048576
            result["estimate"] = dict(MiB=round(memory, 3), seconds=None)
            check(
                memory <= budget.get("maxMiB", 5120),
                "Memory budget exceeded",
                "LAI_RESOURCE",
            )
            if op == "import":
                data = envelope.get("package", "")
                check(len(data) <= 43000000, "Oversized package", "LAI_RESOURCE")
                work.samples[q["args"]["packagePath"]] = base64.b64decode(
                    data, validate=True
                )
            if q["dryRun"] and op == "capture":
                result["result"] = {}
            else:
                result["result"] = work.run(q)
            check(
                time.monotonic() - started <= budget.get("maxSeconds", 180),
                "Time budget exceeded",
                "LAI_RESOURCE",
            )
            if work.output:
                data = base64.b64decode(work.output["data"])
                check(
                    len(data) <= budget.get("maxOutputBytes", 32000000),
                    "Output budget exceeded",
                    "LAI_RESOURCE",
                )
                if not q["dryRun"]:
                    db.execute(
                        "INSERT OR IGNORE INTO lai_artifacts VALUES(?,?,?,?,?)",
                        (
                            project,
                            actor,
                            work.output["sha256"],
                            work.output["mime"],
                            data,
                        ),
                    )
            if not q["dryRun"]:
                if op in (
                    "author",
                    "capture",
                    "import",
                    "derive",
                    "bind",
                    "retarget",
                    "update",
                    "revert",
                    "pin",
                ):
                    row = engine.save(db, row, doc, "LAI · " + op)
                if op in ("approve", "validate", "quarantine", "retire"):
                    db.execute(
                        "INSERT OR REPLACE INTO lai_quality VALUES(?,?)",
                        (project, json.dumps(work.ctrl)),
                    )
            result["ext"] = {"studio.revision": row["revision"]}
            check_schema(result, spec["response"])
        except (
            c.LAIError,
            KeyError,
            ValueError,
            TypeError,
            IndexError,
            zipfile.BadZipFile,
            RecursionError,
            RuntimeError,
        ) as e:
            db.execute("ROLLBACK TO lai_call")
            result = dict(
                requestId=q["requestId"],
                auditId=ident,
                status="blocked",
                error=dict(
                    code=getattr(e, "code", "LAI_VALIDATION"),
                    message=(str(e) or "Invalid input")[:950],
                    recoverable=True,
                    action="Review inputs, permissions and current revision",
                ),
            )
        db.execute("RELEASE lai_call")
        check_schema(result, spec["response"])
        db.execute(
            "INSERT INTO lai_requests VALUES(?,?,?,?,?,?,?)",
            (project, actor, key, fingerprint, op, now(), json.dumps(result)),
        )
        return result


def read_artifact(engine, envelope, *, authority=None):
    actor = authority.identity()[0] if authority else "studio.local"
    with engine.connect() as db:
        engine.project(db, envelope["project"])
        check(
            db.execute(
                "SELECT 1 FROM sqlite_master WHERE name='lai_artifacts'"
            ).fetchone(),
            "No artifacts",
            "LAI_NOT_FOUND",
        )
        row = db.execute(
            "SELECT content,mime FROM lai_artifacts WHERE project=? AND actor=? AND digest=?",
            (envelope["project"], actor, envelope["digest"]),
        ).fetchone()
        check(
            row and sha(row[0]) == envelope["digest"],
            "Missing artifact",
            "LAI_NOT_FOUND",
        )
        return artifact(*row)


def validate_document(doc):
    """Validate imported and edited project snapshots outside operation dispatch too."""
    try:
        store = index(doc)
        previous = {}
        for k, record in sorted(store.items()):
            prior = previous.get(k[0])
            check(k[1] == (prior["revision"] + 1 if prior else 1), "Revision gap")
            if prior:
                check(
                    prior["type"] == record["type"]
                    and c.pin(prior) in record["parents"],
                    "Broken ancestry",
                )
            previous[k[0]] = record
        links = [c.pin(r) for r in store.values()]
        for shot in doc.get("laiShots", {}).values():
            links.extend(shot["pins"])
        for mat in doc.get("filmScene", {}).get("filmMaterials", []):
            if "laiSource" in mat:
                links.append(mat["laiSource"])
        dependencies(links, store)
        for h, b in doc.get("laiBlobs", {}).items():
            check(
                sha(base64.b64decode(b, validate=True)) == h, "Corrupt LAI source bytes"
            )
    except (c.LAIError, KeyError, TypeError, AttributeError, RecursionError) as e:
        raise ValueError("Invalid LAI project data " + str(e)) from e
