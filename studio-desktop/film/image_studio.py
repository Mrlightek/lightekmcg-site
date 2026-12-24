"""Project-scoped Studio adapter for the LII 1.0 operation contracts."""

import base64
import fcntl
from io import BytesIO
import json
import os
import platform
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import closing
from datetime import datetime, timezone, timedelta
from pathlib import Path
from uuid import uuid4

import lom
from film import lii, lii_setup, lii_library
from film.lii_v1.lii import core, ops, store, schema
from film.lii_v1.lii.service import Service
from film.lii_v1.lii.core import need, LIIError
from png_verify import verify_png

HERE = Path(__file__).resolve().parent
LOCK = threading.Lock()
WORK = threading.Lock()
DEPTH = "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d"
MACHINE = (platform.system(), platform.machine(), platform.release())


def now():
    return datetime.now(timezone.utc).isoformat()


def open_project(project):
    engine = lom.Engine()
    db = store.open_db(engine.path, upstream=False)
    try:
        with LOCK:
            need(
                db.execute("SELECT 1 FROM projects WHERE id=?", (project,)).fetchone(),
                "LII_NOT_FOUND",
                "Unknown project",
            )
            db.execute("PRAGMA secure_delete=ON")
            if not db.execute(
                "SELECT 1 FROM sqlite_master WHERE name='lii_migration'"
            ).fetchone():
                store.script(db, "001_up")
            if not db.execute("SELECT 1 FROM lii_migration WHERE version=2").fetchone():
                store.script(db, "002_up")
            db.execute(
                "INSERT OR IGNORE INTO lii_worker VALUES(?,?,?,1)",
                (
                    project,
                    "desktop",
                    "apple_silicon" if platform.machine() == "arm64" else "local_intel",
                ),
            )
        return db
    except BaseException:
        db.close()
        raise


def read_png(url):
    need(
        isinstance(url, str) and url.startswith(lii.PREFIX) and len(url) < 6200000,
        "LII_INPUT",
        "Choose a PNG under 4 MB",
    )
    raw = base64.b64decode(url[len(lii.PREFIX) :], validate=True)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "source.png"
        path.write_bytes(raw)
        core.png_header(raw, 4194304)
        verify_png(path)
    return raw


def url(data):
    return lii.PREFIX + base64.b64encode(data).decode()


def pixels(data, spec):
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        (root / "spec.json").write_text(json.dumps(spec))
        (root / "image.png").write_bytes(data)
        if spec["kind"] == "depth":
            weights = lii.ROOT / "depth.onnx"
            need(
                weights.is_file() and lii.digest(weights) == DEPTH,
                "LII_NO_WEIGHTS",
                "Install the optional depth model first",
            )
            (root / "depth.onnx").symlink_to(weights)
        for py in dict.fromkeys(
            [sys.executable, str(lii.ROOT.parent / "film-managed/current/bin/python")]
        ):
            try:
                subprocess.run(
                    [py, str(HERE / "image_ops.py"), folder],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=120,
                )
                f = root / "result.png"
                verify_png(f)
                return f.read_bytes()
            except (OSError, subprocess.SubprocessError):
                continue
        raise LIIError(
            "LII_RENDER", "Check film Python dependencies, image and settings"
        )


def current(db, p):
    row = db.execute(
        "SELECT id,revision,digest FROM lii_record WHERE tenant=? AND type='modelSet' ORDER BY revision DESC LIMIT 1",
        (p,),
    ).fetchone()
    return dict(zip(("id", "revision", "digest"), row)) if row else None


def runtime():
    folder = (lii.ROOT / "current").resolve()
    need((folder / "install.json").is_file(), "LII_NO_WEIGHTS", "Build LII first")
    config = json.loads((folder / "install.json").read_text())
    need(
        config.get("revision") == lii_setup.REVISION
        and config["model"] == lii.DEFAULT_MODEL,
        "LII_UNSUPPORTED",
        "Project queue requires the pinned SD 1.5 build",
    )
    return folder, config


def manual_preview(request):
    """One human-approved local preview, with no implicit saved project.

    Only the existing Studio loopback handler calls this adapter. Private
    inputs and output are stored in the existing LII vault tables in memory
    for this request; no raw input or provisional project is committed to LOM.
    """
    from film.maintenance import Gatekeeper
    from film.managed import acquire_production
    from nevaeh_lpi import vault_digest

    binding = Gatekeeper.lii_preview_request(request)
    need(lii.ROOT.is_dir(), "BLOCKED_MISSING_WEIGHTS", "Install the local SD 1.5 runtime")
    # Same installer lock as lii_setup.ensure; do not change a pinned runtime
    # during approval/dispatch. Acquire production only after human consent.
    with (lii.ROOT / "setup.lock").open("a") as setup:
        try:
            fcntl.flock(setup, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise LIIError("LII_RESOURCE", "Local model verification or installation is active") from None
        folder, config = runtime()
        evidence = Gatekeeper.lii_preview_runtime(request, folder, config)
        Gatekeeper.confirm_lii_preview(request)
        with acquire_production() as production:
            need(Gatekeeper.lii_preview_request(request) == binding,
                 "LII_PERMISSION", "Preview permission or approved inputs changed")
            need(Gatekeeper.lii_preview_runtime(request, folder, config) == evidence,
                 "LII_NO_EVIDENCE", "Local model evidence changed; approve again")
            with closing(store.open_db(upstream=False)) as db:
                # Reuse the exact supplied schema, not a new table or project.
                db.execute("PRAGMA temp_store=MEMORY")
                db.execute("PRAGMA secure_delete=ON")
                store.migrate(db)
                tenant = "preview-" + uuid4().hex
                consent = "local-review-once"
                timestamp = now()
                with store.tx(db):
                    db.execute("INSERT INTO lii_consent VALUES(?,?,?,?,NULL,NULL)",
                               (tenant, consent, json.dumps(["storage"]), timestamp))
                    prompt = store.put_blob(db, tenant, request["prompt"].encode(),
                                            private=True, consent=consent)
                    ref = None
                    if "reference" in request:
                        raw = base64.b64decode(request["reference"][len(lii.PREFIX):], validate=True)
                        # Validate in memory; only the native worker gets an
                        # ephemeral private scratch file for its CLI input.
                        _verify_preview_png(raw, request["size"])
                        ref = store.put_blob(db, tenant, raw, private=True, consent=consent)
                def read(h):
                    store.consent_ok(db, tenant, consent, "storage", now())
                    vault_digest(db, tenant, h)
                    return db.execute("SELECT content FROM lii_vault WHERE tenant=? AND digest=?",
                                      (tenant, h)).fetchone()[0]
                req = {k: v for k, v in request.items()
                       if k not in ("mode", "confirmed", "consent", "prompt", "reference")}
                req["prompt"] = read(prompt).decode()
                if ref:
                    req["reference"] = url(read(ref))
                measured = {}
                # Use exactly the CPU profile that produced both verified
                # synthetic receipts. Never let a caller choose or retry it.
                profile = json.loads((folder / "probe.json").read_text())["execution"][0]["cpuProfile"]
                need(profile in lii.CPU_PROFILES, "LII_NO_EVIDENCE", "Verified CPU profile missing")
                # Production lock is inherited by the bounded native worker.
                result = lii.generate(req, root=folder, _production_lease=production,
                                      _measurement=measured, _cpu_profile=profile)
                receipt = result["receipt"]
                need(result["art"].startswith(lii.PREFIX),
                     "LII_INTEGRITY", "Provider did not return a PNG")
                raw = base64.b64decode(result["art"][len(lii.PREFIX):], validate=True)
                _verify_preview_png(raw, request["size"])
                with store.tx(db):
                    output = store.put_blob(db, tenant, raw, private=True, consent=consent)
                need(receipt["schema"] == "lii.preview/1" and receipt["sha256"] == output
                     and receipt["engine"] == config["engine"] and receipt["model"] == config["model"]
                     and receipt["size"] == request["size"] and receipt["steps"] == request["steps"]
                     and receipt["seed"] == request["seed"]
                     and receipt["mode"] == ("img2img" if ref else "txt2img")
                     and receipt["referenceSHA256"] == ref
                     and receipt["finish"] == request.get("finish", "plain")
                     and receipt["redraw"] == (request.get("redraw", 46 if request.get("finish") == "shelly" else 55) if ref else None)
                     and measured.get("cpuProfile") == profile
                     and 0 < measured.get("peakRSSBytes", 0) <= lii.CPU_CAP_BYTES
                     and measured.get("addressSpaceCeilingBytes") == lii.CPU_CAP_BYTES,
                     "LII_INTEGRITY", "Local provider receipt or measured execution did not match")
                art = url(read(output))
                # Recheck permission and intact evidence before returning the
                # actual verified bytes. No publication/likeness approval.
                need(Gatekeeper.lii_preview_request(request) == binding
                     and lii.digest(folder / "probe.json") == evidence,
                     "LII_PERMISSION", "Approval or local evidence changed")
                store.revoke_and_erase(db, tenant, consent, now())
                need(not db.execute("SELECT 1 FROM lii_vault WHERE tenant=?", (tenant,)).fetchone(),
                     "LII_PRIVATE", "Temporary preview vault could not be erased")
                return dict(art=art, receipt=receipt,
                            verification=dict(status="artifact_verified", visualApproval="unverified",
                                              peakRSSBytes=measured["peakRSSBytes"],
                                              probeDigest=evidence))


def _verify_preview_png(data, size):
    need(0 < len(data) <= 4_000_000, "LII_INPUT", "PNG exceeds local preview budget")
    class MemoryPNG:
        name = "private-preview"
        def open(self, mode):
            return BytesIO(data)
    verify_png(MemoryPNG(), lii.SIZES[size])


def register(db, p, repair=False):
    folder, c = runtime()
    need(
        lii_setup.tested(folder, c)
        and lii.digest(folder / "sd-cli") == c["engine"]
        and lii.digest(folder / "model.safetensors") == c["model"],
        "LII_NO_EVIDENCE",
        "Run the Studio model probes",
    )
    log = folder / "probe.json"
    observed = datetime.fromtimestamp(log.stat().st_mtime, timezone.utc)
    expires = observed + timedelta(days=30)
    need(
        observed <= datetime.now(timezone.utc) < expires,
        "LII_STALE_EVIDENCE",
        "Refresh local probes",
    )
    artifact = dict(
        digest=c["model"],
        licenseTextDigest=lii.digest(HERE / "lii_v1/SD15-LICENSE.txt"),
        licenseId="CreativeML OpenRAIL-M",
        bytes=(folder / "model.safetensors").stat().st_size,
    )
    components = [
        dict(role=r, digest=c["model"])
        for r in ("denoiser", "text_encoder", "vae", "tokenizer")
    ]
    body = dict(
        family="sd15",
        components=components,
        capabilities=["text_to_image", "image_to_image"],
        samplers=["euler_a"],
        schedulers=["discrete"],
        rng=["cpu"],
        runtimeAbi=c["engine"],
    )
    with store.tx(db):
        db.execute(
            "INSERT OR IGNORE INTO lii_model_artifact VALUES(?,?)",
            (c["model"], json.dumps(artifact)),
        )
        pin = current(db, p)
        if not pin or pin["digest"] != core.digest(body):
            pin = store.commit_record(
                db,
                p,
                p,
                "lii:modelSet/sd15",
                "modelSet",
                body,
                pin["revision"] if pin else 0,
                now=now(),
            )
            for item in components:
                db.execute(
                    "INSERT INTO lii_set_member VALUES(?,?,?,?,?)",
                    (p, pin["id"], pin["revision"], item["role"], c["model"]),
                )
        ev = dict(
            subject=pin["digest"],
            system=MACHINE[0],
            arch=MACHINE[1],
            osVersion=MACHINE[2],
            observedAt=observed.isoformat(),
            expiresAt=expires.isoformat(),
            outcome="pass",
            logDigest=lii.digest(log),
        )
        db.execute(
            "INSERT OR IGNORE INTO lii_evidence VALUES(?,?,?,?,?,?,?,?,?)",
            (
                "ev-" + core.digest(ev),
                ev["subject"],
                *MACHINE,
                "pass",
                ev["observedAt"],
                ev["expiresAt"],
                json.dumps(ev),
            ),
        )
        if repair:
            Studio(db, p)._set_state(pin, "verified")
        Studio(db, p)._activate(pin)
    return pin


class Studio(Service):
    def __init__(self, db, p, role="artist"):
        super().__init__(
            db, p, p, "desktop-" + str(os.getuid()), role, None, MACHINE, now()
        )

    def save(self, ident, type_, body, edges=(), expected=None):
        prior = self.db.execute(
            "SELECT type FROM lii_record WHERE tenant=? AND id=? LIMIT 1",
            (self.p, ident),
        ).fetchone()
        need(
            not prior or prior[0] == type_, "LII_CONFLICT", "Record type cannot change"
        )
        return super().save(ident, type_, body, edges, expected)

    def edit_rollback(self, a):
        self.visible(a["target"])
        self.rec(
            a["target"],
            "reference",
            "style",
            "identity",
            "view",
            "look",
            "environment",
            "textureSet",
            "artwork",
        )
        return super().edit_rollback(a)

    def reference_ingest(self, a):
        need(getattr(self, "consented", False), "LII_CONSENT", "Confirm local storage")
        self.db.execute(
            "INSERT INTO lii_consent VALUES(?,?,?, ?,NULL,NULL)",
            (self.t, a["consent"], json.dumps(["storage"]), now()),
        )
        result = super().reference_ingest(a)
        ref = result["record"]
        body = self.rec(ref)
        w, h = body["size"]
        art = dict(
            width=w,
            height=h,
            blob=body["blob"],
            alpha="opaque" if self.attachment[25] in (0, 2) else "straight",
            origin="reference",
            matteReview="pending",
        )
        return dict(
            result,
            consent=a["consent"],
            artwork=self.save(
                "lii:artwork/" + a["consent"],
                "artwork",
                art,
                [("derived_from", ref)],
                expected=0,
            ),
        )

    def generate_create(self, a):
        if getattr(self, "prompt", None):
            store.put_blob(self.db, self.t, self.prompt.encode(), private=True)
        return super().generate_create(a)

    def edit_inpaint(self, a):
        if getattr(self, "mask", None):
            store.put_blob(self.db, self.t, self.mask, private=True)
        return super().edit_inpaint(a)

    def dimensional_handoff(self, a):
        h = a["handoff"]
        camera = self.rec(h["camera"], "camera")
        refs = [("uses", h["camera"])]
        need(
            h["shotContract"] == "v2" or h["fps"] == dict(num=24, den=1),
            "LII_INPUT",
            "Use v2 for other frame rates",
        )
        need(h["occlusion"] is None, "LII_UNSUPPORTED", "Occlusion import pending")
        if h["depth"]:
            need(h["depthBasis"] == "derived", "LII_INPUT", "Relative depth is derived")
            row = self.db.execute(
                "SELECT id,revision,digest FROM lii_record WHERE tenant=? AND type='artwork' AND instr(body,?)>0 AND instr(body,'relative_depth')>0 LIMIT 1",
                (self.p, h["depth"]),
            ).fetchone()
            need(row, "LII_NOT_FOUND", "Use a project depth map")
            pin = dict(zip(("id", "revision", "digest"), row))
            self.visible(pin)
            art = self.rec(pin)
            need(
                art["blob"] == h["depth"]
                and camera["imageSize"] == [art["width"], art["height"]],
                "LII_INPUT",
                "Check depth dimensions",
            )
            refs.append(("uses", pin))
        return dict(record=self.save(a["id"], "handoff", h, refs))

    def visible(self, pin):
        self.rec(pin)
        for ref in self.references_in([pin]):
            store.consent_ok(self.db, self.t, ref["consent"], "storage", now())

    def _generate(self, spec):
        need(
            (spec["width"], spec["height"]) in {(384, 512), (512, 512)}
            and 4 <= spec["steps"] <= 40
            and spec["seed"] <= 2147483647
            and spec["batch"] == 1,
            "LII_RESOURCE",
            "Unsupported CPU profile",
        )
        need(
            "mask" not in spec
            and spec["guidance"] in (1, 7)
            and not spec.get("negativePromptRef")
            and not spec.get("style")
            and not spec.get("controls")
            and 25 <= round(spec.get("strength", 0.5) * 100) <= 75
            and round(spec.get("strength", 0.5), 2) == spec.get("strength", 0.5),
            "LII_UNSUPPORTED",
            "Unsupported conditioning or settings",
        )
        need(
            self.blob(spec["promptRef"]).decode().strip()
            and len(self.blob(spec["promptRef"])) <= 4800,
            "LII_INPUT",
            "Invalid prompt",
        )
        if "initImage" in spec:
            self.rec(spec["initImage"], "reference", "artwork")
        if spec.get("ext"):
            need(
                spec["ext"] == {"lii.lcm": lii_library.CATALOG["fast"][5]}
                and spec["kind"] == "text_to_image"
                and spec["steps"] <= 8
                and spec["guidance"] == 1
                and spec["sampler"] == spec["scheduler"] == "lcm"
                and lii_library.ready("fast"),
                "LII_NO_EVIDENCE",
                "Verify LCM before selecting fast drafts",
            )
            self.check_set(spec["modelSet"])
            return self.queue(spec, [], "generate")
        need(spec["guidance"] == 7, "LII_INPUT", "Unsupported guidance")
        return super()._generate(spec)

    def _edit(self, kind, a, extra=None):
        pin = a["source"]
        self.rec(pin, "artwork")
        self.visible(pin)
        need(
            a["modelSet"] == processor(),
            "LII_INPUT",
            "Select the installed CPU processor",
        )
        return self.queue(
            dict(kind=kind, source=pin, processor=processor(), **(extra or {})),
            [pin],
            "edit." + kind,
        )

    def edit_relight(self, a):
        need(
            a["lighting"] in ("left", "right", "top", "bottom"),
            "LII_INPUT",
            "Choose a light direction",
        )
        return super().edit_relight(a)

    def edit_outpaint(self, a):
        need(max(a["expand"]) <= 1024, "LII_RESOURCE", "Preview cap")
        return super().edit_outpaint(a)

    def edit_upscale(self, a):
        need(max(a["tiles"]["output"]) <= 1024, "LII_RESOURCE", "Preview cap")
        return super().edit_upscale(a)

    def evaluation_run(self, a):
        need(
            a["technical"] == "not_run" and not a["measurements"],
            "LII_INPUT",
            "Only Studio can measure results",
        )
        self.visible(a["target"])
        body = self.rec(a["target"], "artwork")
        raw = self.blob(body["blob"])
        read_png(url(raw))
        need(core.sha(raw) == body["blob"], "LII_INTEGRITY", "Stored image changed")
        return super().evaluation_run(dict(a, technical="pass"))

    def evaluation_correct(self, a):
        need(
            all(set(c) == {"pin"} for c in a["candidates"]),
            "LII_INPUT",
            "Provide artwork pins without scores",
        )
        candidates = []
        for c in a["candidates"][: min(a["iterations"], a["cost"], 4)]:
            pin = c["pin"]
            self.visible(pin)
            art = self.rec(pin, "artwork")
            refs = self.references_in([pin])
            need(len(refs) == 1, "LII_INPUT", "One aligned reference required")
            raw = self.blob(art["blob"])
            source = pixels(
                self.blob(refs[0]["blob"]),
                dict(kind="fit", size=[art["width"], art["height"]]),
            )
            result = lii.correct_portrait(
                dict(
                    consent="local-review-once",
                    reference=url(source),
                    candidate=url(raw),
                )
            )
            candidates.append((result["evaluation"]["after"], result, pin))
        need(candidates, "LII_INPUT", "No artwork selected")
        _, result, pin = min(candidates, key=lambda c: c[0])
        blob = store.put_blob(self.db, self.t, read_png(result["art"]), private=True)
        body = dict(self.rec(pin), blob=blob)
        return dict(
            record=self.save(
                "lii:artwork/" + uuid4().hex, "artwork", body, [("derived_from", pin)]
            ),
            evaluation=result["evaluation"],
        )


def run_one(db, p, job, fence, production=None):
    s = Studio(db, p)
    spec, op = s.job_spec(job)
    _queued_generation_guard(op)

    def guard():
        s.now = now()
        for key in ("source", "initImage"):
            if key in spec:
                s.visible(spec[key])
        if op == "generate":
            return s.check_set(spec["modelSet"])

    model = guard()
    if op == "generate":
        folder, c = runtime()
        need(
            model["runtimeAbi"] == c["engine"]
            and lii_setup.tested(folder, c)
            and lii.digest(folder / "sd-cli") == c["engine"]
            and lii.digest(folder / "model.safetensors") == c["model"],
            "LII_NO_EVIDENCE",
            "Runtime changed",
        )
        size = [spec["width"], spec["height"]]
        req = dict(
            prompt=s.blob(spec["promptRef"]).decode(),
            steps=spec["steps"],
            seed=spec["seed"],
            size="%dx%d" % tuple(size),
        )
        if "initImage" in spec:
            source = s.blob(s.rec(spec["initImage"])["blob"])
            req.update(
                reference=url(pixels(source, dict(kind="fit", size=size))),
                redraw=round(spec["strength"] * 100),
            )
        if spec.get("ext", {}).get("lii.lcm"):
            need(
                lii_library.ready("fast")
                and spec["ext"]["lii.lcm"] == lii_library.CATALOG["fast"][5],
                "LII_NO_EVIDENCE",
                "Adapter changed",
            )
            data = lii_library.fast(
                folder,
                req["prompt"],
                req["seed"],
                *size,
                req["steps"],
                lii.ROOT / "fast.safetensors"
            )
        else:
            data = read_png(lii.generate(req, root=folder, recipe=True, _production_lease=production)["art"])
    else:
        need(
            spec.get("processor") == processor(),
            "LII_CONFLICT",
            "CPU processor changed",
        )
        if "mask" in spec:
            spec["values"] = json.loads(s.blob(spec["mask"]))[2]
        data = pixels(s.blob(s.rec(spec["source"], "artwork")["blob"]), spec)
    store.complete(db, p, job, fence, [data], time.time(), guard=guard, stamp=now())


def _queued_generation_guard(operation):
    need(operation != "generate", "GATEKEEPER_LII_BINDING_UNVERIFIED",
         "Saved-project generation needs a separate approved authorization binding")


def drain(p):
    from film.managed import acquire_production

    with WORK:
        try:
            production = acquire_production()
        except ValueError:
            # Queued jobs are not leased, interrupted or failed by lock contention.
            # The existing gallery poll schedules another drain.
            return
        with production, closing(open_project(p)) as db:
            store.recover(db, time.time())
            while True:
                item = store.lease(db, p, "desktop", time.time(), ttl=2400, guard=_queued_generation_guard)
                if not item:
                    return
                try:
                    run_one(db, p, *item, production=production)
                except Exception as exc:
                    with store.tx(db):
                        code = exc.code if isinstance(exc, LIIError) else "LII_RENDER"
                        changed = db.execute(
                            """UPDATE lii_job SET state=CASE WHEN state='cancel_requested' THEN 'cancelled' ELSE 'interrupted' END,
                        error_class=?,lease_owner=NULL,lease_expires=NULL WHERE tenant=? AND id=? AND fence=? AND state IN ('running','cancel_requested')""",
                            (code, p, *item),
                        )
                        if changed.rowcount:
                            store.event(db, p, item[0], code)
                        store.ticket(db, p, item[0], exc)


def draft_preference(s, request=None):
    """Learn a project preference only from approved, unreferenced local drafts."""
    db = s.db
    db.execute(
        "CREATE TABLE IF NOT EXISTS lii_draft_choices(project TEXT, digest TEXT, sampler TEXT, PRIMARY KEY(project,digest))"
    )
    if request is not None:
        need(
            s.role in ("artist", "librarian")
            and request.get("mode") == "manual"
            and request.get("confirmed") is True
            and not request.get("dryRun"),
            "LII_PERMISSION",
            "Manual approval required",
        )
        pin = request["pin"]
        s.visible(pin)
        art = s.rec(pin, "artwork")
        need(
            art["origin"] == "local_generation" and not s.references_in([pin]),
            "LII_PRIVATE",
            "Choose an original local generation",
        )
        job = pin["id"].removeprefix("lii:artwork/").removesuffix("-0")
        spec, operation = s.job_spec(job)
        need(
            operation == "generate"
            and spec["kind"] == "text_to_image"
            and spec["steps"] <= 8,
            "LII_INPUT",
            "Only 4–8 step text drafts qualify",
        )
        if request["operation"] == "library.prefer":
            db.execute(
                "INSERT OR IGNORE INTO lii_draft_choices VALUES(?,?,?)",
                (s.p, art["blob"], spec["sampler"]),
            )
        else:
            db.execute(
                "DELETE FROM lii_draft_choices WHERE project=? AND digest=?",
                (s.p, art["blob"]),
            )
    counts = dict(
        db.execute(
            "SELECT sampler,count(*) FROM lii_draft_choices WHERE project=? GROUP BY sampler",
            (s.p,),
        )
    )
    return dict(
        approved=counts,
        preferred=(
            "euler_a" if counts.get("euler_a", 0) > counts.get("lcm", 0) else "lcm"
        ),
    )


def recipe(s, b):
    prompt = b["prompt"]
    need(
        isinstance(prompt, str)
        and 0 < len(prompt.strip()) <= 1200
        and not any(c in prompt for c in "<>\0"),
        "LII_INPUT",
        "Enter a plain text prompt",
    )
    row = s.db.execute(
        "SELECT r.id,r.revision,r.digest FROM lii_record r JOIN lii_activation a ON r.tenant=a.tenant AND r.id=a.set_id AND r.revision=a.set_rev WHERE a.tenant=? AND a.state='active'",
        (s.p,),
    ).fetchone()
    pin = dict(zip(("id", "revision", "digest"), row)) if row else None
    need(pin, "LII_NO_WEIGHTS", "Register verified Studio weights first")
    spec = dict(
        kind="text_to_image",
        modelSet=pin,
        promptRef=core.sha(prompt.encode()),
        negativePromptRef=None,
        seed=b.get("seed", 42),
        steps=b.get("steps", 12),
        width=b.get("width", 512),
        height=512,
        sampler="euler_a",
        scheduler="discrete",
        rng="cpu",
        guidance=7,
        batch=1,
    )
    if (
        not b.get("reference")
        and type(spec["steps"]) is int
        and spec["steps"] <= 8
        and b.get("autoModel", True)
        and draft_preference(s)["preferred"] == "lcm"
        and lii_library.ready("fast")
    ):
        spec.update(
            ext={"lii.lcm": lii_library.CATALOG["fast"][5]},
            guidance=1,
            sampler="lcm",
            scheduler="lcm",
        )
    if b.get("reference"):
        spec.update(
            kind="image_to_image",
            initImage=b["reference"],
            strength=b.get("strength", 0.45),
        )
    return dict(spec=spec)


def processor():
    return dict(
        id="lii:processor/cpu", revision=1, digest=lii.digest(HERE / "image_ops.py")
    )


def gallery(s):
    records = []
    for i, r, d, t in s.db.execute(
        "SELECT id,revision,digest,type FROM lii_record WHERE tenant=? ORDER BY rowid DESC LIMIT 200",
        (s.p,),
    ):
        pin = dict(id=i, revision=r, digest=d)
        try:
            s.visible(pin)
        except LIIError:
            continue
        row = dict(pin=pin, type=t)
        if t == "artwork":
            row["blob"] = s.rec(pin)["blob"]
        if t == "reference":
            row["consent"] = s.rec(pin)["consent"]
        records.append(row)
    jobs = [
        dict(id=i, operation=o, state=x, error=e)
        for i, o, x, e in s.db.execute(
            "SELECT id,operation,state,error_class FROM lii_job WHERE tenant=? ORDER BY rowid DESC LIMIT 40",
            (s.p,),
        )
    ]
    return dict(
        records=records,
        jobs=jobs,
        processor=processor(),
        model=current(s.db, s.p),
        depth=(lii.ROOT / "depth.onnx").is_file(),
    )


PENDING = set()


def start(p):
    def work():
        try:
            drain(p)
        finally:
            with LOCK:
                PENDING.discard(p)

    with LOCK:
        if p not in PENDING:
            PENDING.add(p)
            threading.Thread(target=work, daemon=True).start()


def dispatch(b):
    name = b["operation"]
    if name == "catalog":
        return dict(
            operations={
                k: dict(
                    ui=v["ui"],
                    args=list(v["req"]),
                    inputs=v["req"],
                    optional=v["opt"],
                    queued=v["job"],
                    automatic=["modelSet"] if k.startswith("edit.") and "modelSet" in v["req"] else [],
                    permission=v["perm"],
                    kaiso=ops.kaiso(k),
                )
                for k, v in ops.OPS.items()
            },
            projects=[
                dict(id=x["id"], title=x["title"])
                for x in lom.Engine().action(dict(action="list"))["projects"]
            ],
        )
    p = b["project"]
    need(isinstance(p, str) and p, "LII_INPUT", "Select a saved project")
    with closing(open_project(p)) as db:
        role = os.getenv("LIGHTEK_LII_ROLE", "artist")
        s = Studio(db, p, role)
        if name == "library.sync":
            need(
                role in ("artist", "librarian")
                and b.get("mode") == "manual"
                and b.get("confirmed") is True
                and not b.get("dryRun"),
                "LII_PERMISSION",
                "Confirm the local model download",
            )
            lii_library.launch(p)
            return lii_library.status(p)
        if name in ("library.prefer", "library.unprefer"):
            return draft_preference(s, b)
        if name == "library.status":
            status = lii_library.status(p)
            if not status["running"]:
                try:
                    pin = current(db, p)
                    if pin:
                        s.check_set(pin)
                        status["states"].setdefault("sd15", "Registered")
                except LIIError:
                    status["states"]["sd15"] = "Check activation"
            return dict(status, preference=draft_preference(s))
        if name in ("library.clip", "library.learn", "library.forget", "library.grade"):
            need(
                role in ("artist", "librarian") and not b.get("dryRun"),
                "LII_PERMISSION",
                "Artist or librarian required",
            )
            with WORK:
                return lii_library.media(s, b)
        if name == "gallery":
            if db.execute(
                "SELECT 1 FROM lii_job WHERE tenant=? AND (state='queued' OR lease_expires<?)",
                (p, time.time()),
            ).fetchone():
                start(p)
            return gallery(s)
        if name == "preview":
            pin = b["pin"]
            s.visible(pin)
            return dict(image=url(s.blob(s.rec(pin, "artwork", "reference")["blob"])))
        if name == "installDepth":
            need(
                b.get("confirmed") is True
                and b.get("mode") == "manual"
                and not b.get("dryRun"),
                "LII_PERMISSION",
                "Confirm download",
            )
            with WORK:
                subprocess.run(
                    ["bash", str(HERE / "install-depth.sh")], check=True, timeout=600
                )
            return dict(status="ok")
        if name == "camera":
            camera = b["camera"]
            need(
                not schema.validate(camera, "lii-dimensional#camera"),
                "LII_INPUT",
                "Invalid camera calibration",
            )
            with store.tx(db):
                return dict(
                    record=store.commit_record(
                        db,
                        p,
                        p,
                        "lii:camera/" + uuid4().hex,
                        "camera",
                        camera,
                        0,
                        now=now(),
                    )
                )
        if name == "depth":
            pin = b["pin"]
            s.visible(pin)
            data = pixels(s.blob(s.rec(pin, "artwork")["blob"]), dict(kind="depth"))
            with store.tx(db):
                s.visible(pin)
                blob = store.put_blob(db, p, data, private=True)
                w, h, _, _ = core.png_header(data)
                body = dict(
                    blob=blob,
                    width=w,
                    height=h,
                    alpha="opaque",
                    origin="relative_depth",
                    weights=DEPTH,
                )
                return dict(
                    record=store.commit_record(
                        db,
                        p,
                        p,
                        "lii:artwork/" + uuid4().hex,
                        "artwork",
                        body,
                        0,
                        [("derived_from", pin)],
                        now(),
                    )
                )
        name = next((k for k in ops.OPS if ops.kaiso(k) == name), name)
        need(
            name in ops.OPS or name == "register",
            "LII_UNSUPPORTED",
            "Unknown operation",
        )
        mode = b.get("mode", "manual")
        dry = b.get("dryRun", False)
        if name in ("generate.create", "generate.vary", "generate.replay", "generate.resume") and dry is not True:
            _queued_generation_guard("generate")
        if name in ("model.install", "model.verify", "model.repair", "register"):
            need(
                mode == "manual"
                and b.get("confirmed") is True
                and dry is False
                and not b.get("args"),
                "LII_PERMISSION",
                "Confirm local setup without supplying evidence",
            )
            with WORK:
                if name == "register":
                    need(
                        role in ("artist", "librarian") and current(db, p) is None,
                        "LII_PERMISSION",
                        "Already connected or role cannot connect",
                    )
                else:
                    need(
                        "models" in ops.ROLES.get(role, []),
                        "LII_PERMISSION",
                        "Librarian required",
                    )
                    lii_setup.ensure(lii.ROOT, strict=True)
                return dict(
                    status="ok",
                    result=dict(record=register(db, p, repair=name == "model.repair")),
                )
        rid = b.get("requestId", uuid4().hex)
        args = b.get("args", {})
        data = None
        if name == "reference.ingest":
            data = read_png(b["image"])
            s.consented = b.get("consent") == "local-storage"
            args = dict(
                args, consent="ref-" + core.digest([p, rid])[:32], synthetic=False
            )
        if name == "generate.create" and "prompt" in b:
            s.prompt = b["prompt"]
            args = recipe(s, b)
        if name.startswith("edit.") and name != "edit.rollback":
            args = dict(args)
            args.setdefault("modelSet", processor())
            if name == "edit.inpaint" and "maskValues" in b:
                art = s.rec(args["source"], "artwork")
                s.mask = json.dumps(
                    [art["width"], art["height"], b["maskValues"]]
                ).encode()
                args["mask"] = core.sha(s.mask)
        q = dict(
            operation=name,
            actor=s.actor,
            requestId=rid,
            idempotencyKey=rid,
            mode=mode,
            dryRun=dry,
            confirmed=b.get("confirmed", False),
            expectedRevision=b.get("expectedRevision", 0),
            args=args,
        )
        result = s.call(q, data)
        if result["status"] == "accepted":
            start(p)
        return result


def act(b):
    try:
        return dispatch(b)
    except LIIError as exc:
        return dict(status="blocked", error=dict(code=exc.code, message=str(exc)[:250]))
    except (
        TypeError,
        KeyError,
        IndexError,
        ValueError,
        AttributeError,
        sqlite3.Error,
        OSError,
        subprocess.SubprocessError,
    ):
        return dict(
            status="blocked",
            error=dict(
                code="LII_INPUT",
                message="Check the project, local installation and request fields",
            ),
        )

