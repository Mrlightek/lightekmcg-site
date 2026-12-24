"""Z→A planning and read-back receipts. No network, model downloads or new RPCs.

The LOM and LII stores are authoritative; this module owns only namespaced
entries in the existing LPI journal. Proposed contracts never imply authority.
"""
import hashlib
import json
import re
from graphlib import TopologicalSorter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROFILE = "lpi.hardware.mbp2013_bigsur"
HEX = re.compile(r"[0-9a-f]{64}\Z")
ACTIVE = ("leased", "running", "checkpointed", "cancel_requested")


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False,
                      allow_nan=False).encode()


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def is_digest(value):
    return isinstance(value, str) and HEX.fullmatch(value) is not None


def load_contracts(root=ROOT):
    def read(path):
        return json.loads((root / path).read_text(encoding="utf-8"))

    def indexed(rows, key):
        result = {r[key]: r for r in rows}
        if len(result) != len(rows):
            raise ValueError("duplicate registry identifier")
        return result

    lp = "schemas/lpi/lpi_{}_v1.0.0.json"
    return dict(
        capabilities=indexed(read(lp.format("capability_registry"))["capabilities"], "id"),
        recipes=indexed(read(lp.format("workflow_recipes"))["recipes"], "id"),
        profiles=indexed(read(lp.format("hardware_profiles"))["profiles"], "id"),
        quality=indexed(read(lp.format("quality_standards"))["standards"], "id"),
        lii=indexed(read("film/lii_v1/registry/operations.json"), "operation"),
        lii_permissions=read("film/lii_v1/registry/permissions.json"),
        lai=indexed(read("film/lai_v1/registry/operations.json"), "operation"),
        lai_permissions=read("film/lai_v1/registry/permissions.json"),
    )


def backward_graph(recipe, capabilities, quality):
    """Traverse terminal outcomes first, then bind only exact upstream pins.

    No invented coercions or guessed producer when parallel branches conflict.
    A missing producer is an explicit external prerequisite, not an artifact.
    """
    stages = {s["key"]: s for s in recipe["stages"]}
    if len(stages) != len(recipe["stages"]) or not stages:
        raise ValueError("invalid stage graph")
    graph = {k: tuple(s["after"]) for k, s in stages.items()}
    if any(set(ds) - stages.keys() for ds in graph.values()):
        raise ValueError("unknown dependency")
    order = list(TopologicalSorter(graph).static_order())
    parents = {}
    for k in order:
        parents[k] = set(graph[k])
        for p in graph[k]:
            parents[k].update(parents[p])
    terminals = sorted(stages.keys() - {d for ds in graph.values() for d in ds})
    reverse, seen = [], set()

    def visit(k):
        if k in seen:
            return
        seen.add(k)
        reverse.append(k)
        for p in sorted(graph[k]):
            visit(p)

    for terminal in terminals:
        visit(terminal)
    nodes = {}
    for k in reverse:
        stage = stages[k]
        cap = capabilities[stage["capability"]]
        if set(stage["gates"]) - quality.keys():
            raise ValueError("unknown quality standard")
        bindings, blockers = {}, []
        for pin in cap["inputs"]:
            producers = {p for p in parents[k]
                         if pin in capabilities[stages[p]["capability"]]["outputs"]}
            latest = sorted(p for p in producers
                            if not any(p in parents[q] for q in producers))
            bindings[pin] = latest
            if not latest:
                blockers.append(["INPUT_REQUIRED", pin])
            elif len(latest) != 1:
                blockers.append(["INPUT_AMBIGUOUS", pin])
        # The archive does not establish any execution binding, even if the
        # registry reports that a capability is implemented.
        blockers.append(["PROVIDER_RECEIPT_REQUIRED", cap["id"]])
        if stage["gates"]:
            blockers.extend(["QUALITY_REQUIRED", g] for g in stage["gates"])
        nodes[k] = dict(capability=cap["id"], status=cap["status"], after=list(graph[k]),
                        inputs=bindings, outputs=cap["outputs"], blockers=blockers)
    return dict(recipe=recipe["id"], status=recipe["status"], outcomes=recipe["outputs"],
                requiredInputs=recipe["requiredInputs"], terminalStages=terminals,
                reverseOrder=list(reversed(order)), terminalTraversal=reverse, executionOrder=order, nodes=nodes,
                state="blocked")


def admission(profile, *, device, peak_mib, available_mib, active_heavy, local):
    """Conservative admission, not an operating-system memory limiter.

    Call only with host-measured values, never parameters from an AI request.
    Unknown measurements block; lower existing specialist caps still apply.
    """
    blockers = []
    if profile["id"] != PROFILE or profile["admissionCeilingMiB"] != 5120 or \
            profile["maxConcurrentHeavyJobs"] != 1 or profile["allowedDevices"] != ["cpu"]:
        blockers.append("PROFILE_MISMATCH")
    if device != "cpu" or local is not True:
        blockers.append("LOCAL_CPU_REQUIRED")
    if (type(peak_mib) is not int or type(available_mib) is not int or
            not 0 < peak_mib <= min(5120, available_mib)):
        blockers.append("LPI_RESOURCE")
    if type(active_heavy) is not int or active_heavy != 0:
        blockers.append("HEAVY_JOB_BUSY")
    return blockers


def journal(db, run, kind, payload):
    # Call exclusively inside an already-authorized LOM writer transaction.
    # Callers build payloads from allowlisted identifiers/digests, never requests.
    db.execute("INSERT INTO lpi_journal(run,kind,committed,payload) VALUES(?,?,1,?)",
               (run, "nevaeh.za." + kind, canonical(payload).decode()))


def project_pin(db, project):
    row = db.execute("SELECT head,revision FROM projects WHERE id=?", (project,)).fetchone()
    if row is None:
        raise ValueError("PROJECT_NOT_FOUND")
    return tuple(row)


def vault_digest(db, tenant, h):
    """Validate a private blob without placing its bytes in any receipt."""
    if not is_digest(h):
        raise ValueError("INVALID_DIGEST")
    row = db.execute("""SELECT b.bytes,v.content FROM lii_blob b JOIN lii_vault v
          ON b.tenant=v.tenant AND b.digest=v.digest
          WHERE b.tenant=? AND b.digest=? AND b.store='vault' AND b.erased_at IS NULL""",
                     (tenant, h)).fetchone()
    if not row or len(row[1]) != row[0] or hashlib.sha256(row[1]).hexdigest() != h:
        raise ValueError("VAULT_MISSING_OR_CORRUPT")
    return row[0]


def gatekeeper_blockers(db, project, actor, credential, expected_head, expected_revision):
    """Invoke Studio's actual offline LCI authorization checks, not a new ACL.

    Rails Gatekeeper::AuthorizationService requires a registered capability and
    appropriate persisted subject. The console-approved draft preview does not
    authorize saved-project or autonomous dispatch; a valid LCI identity still
    cannot authorize queued creative execution.
    Credentials are never put in plan/journal/request digests.
    """
    import time
    import lci_service
    blockers = ["GATEKEEPER_LII_BINDING_UNVERIFIED"]
    try:
        if project_pin(db, project) != (expected_head, expected_revision):
            return blockers + ["STALE_PROJECT"]
        if db.execute("SELECT 1 FROM lci_halts WHERE project=?", (project,)).fetchone():
            return blockers + ["LCI_HALTED"]
        grant = lci_service.authenticated_grant(db, project, credential, int(time.time()))
        if grant["actor"] != actor:
            return blockers + ["LCI_ACTOR_MISMATCH"]
        # Only the existing governance-read permission supports metadata inspection.
        # It is NOT a grant to run LII or any production operation.
        lci_service.permission(grant["permissions"], "lci.perm.governance.read")
    except (ValueError, TypeError, KeyError):
        return blockers + ["LCI_PERMISSION_OR_AUDIT_DENIED"]
    return blockers


def preflight_lii(service, request, contracts, resource=None, *,
                  credential=None, expected_head=None, expected_revision=None):
    """Use the established Studio Service dry run (rollback); never queue here.

    The supplied archive has no Gatekeeper execution contract. The narrowly
    approved manual preview adapter is not a project queue grant. Keep this
    planning path blocked until a separate project-scoped binding is reviewed.
    Caller booleans cannot override authorization.
    """
    op = contracts["lii"].get(request.get("operation"))
    if not op:
        return ["LII_UNSUPPORTED"]
    blockers = gatekeeper_blockers(service.db, service.p, service.actor, credential,
                                  expected_head, expected_revision)
    local_identity_ok = blockers == ["GATEKEEPER_LII_BINDING_UNVERIFIED"]
    blockers.append("BOUNDED_EXECUTOR_UNVERIFIED")
    perms = contracts["lii_permissions"]
    if (request.get("actor") != service.actor or
            op["permission"] not in perms["roles"].get(service.role, [])):
        return blockers + ["LII_PERMISSION"]
    mode = request.get("mode")
    if mode == "autonomous" and op["permission"] != "create":
        return blockers + ["LII_PERMISSION"]
    if mode == "guided" and request.get("confirmed") is not True:
        return blockers + ["LII_APPROVAL"]
    if mode not in perms["modes"]:
        return blockers + ["LII_MODE"]
    if not local_identity_ok:
        return blockers
    if not op["queued"] or op["operation"] != "generate.create":
        return blockers + ["NO_REVIEWED_ADAPTER"]
    # Only the digest-based generation contract has been reviewed for this slice.
    from film.lii_v1.lii import schema
    if schema.validate(request, op["request"]):
        return blockers + ["LII_INPUT"]
    spec = request["args"]["spec"]
    if spec["rng"] != "cpu":
        return blockers + ["LOCAL_CPU_REQUIRED"]
    if resource is None:
        blockers.append("LPI_RESOURCE_UNVERIFIED")
    else:
        blockers.extend(admission(contracts["profiles"][PROFILE], **resource))
    try:
        if service.db.execute("SELECT 1 FROM lci_halts WHERE project=?", (service.p,)).fetchone():
            return blockers + ["LCI_HALTED"]
        for key in ("promptRef", "negativePromptRef"):
            if spec.get(key):
                vault_digest(service.db, service.t, spec[key])
        # Existing Service enforces the operation schema, permissions, model
        # evidence, weights, compatibility, reference closure and consent.
        # A distinct dry-run key avoids replaying a previous mutation.
        probe = dict(request, dryRun=True, idempotencyKey="za-" + digest(request))
        out = service.call(probe)
        if out.get("status") != "dry_run":
            blockers.append("LII_DRY_RUN_BLOCKED")
    except (ValueError, KeyError, TypeError, UnicodeError):
        blockers.append("LII_INPUT_OR_VAULT")
    return blockers


def inspect_lii_receipt(db, tenant, project, job, actor, request_digest, attempt):
    """Re-read committed LII job/output/record/vault on this machine.

    Technical artifact verification only: not Gatekeeper authorization,
    visual approval, provider performance evidence or publication rights.
    No success record is written. Caller must supply pinned dispatch identity.
    """
    from film.lii_v1.lii import core, store
    from datetime import datetime, timezone
    from png_verify import verify_png
    from io import BytesIO

    if type(attempt) is not int or attempt < 1 or not is_digest(request_digest):
        raise ValueError("RECEIPT_IDENTITY")
    row = db.execute("""SELECT operation,spec,state,attempt,request_digest
          FROM lii_job WHERE tenant=? AND project=? AND id=? AND actor=?""",
                     (tenant, project, job, actor)).fetchone()
    if not row or row[2] != "succeeded" or row[3] != attempt or row[4] != request_digest:
        raise ValueError("RECEIPT_JOB_MISMATCH")
    operation, spec = row[0], json.loads(row[1])
    if core.digest([operation, spec]) != request_digest:
        raise ValueError("RECEIPT_SPEC_MISMATCH")
    # A receipt is not reusable if its privacy closure has been revoked.
    stamp = datetime.now(timezone.utc).isoformat()
    for key in ("promptRef", "negativePromptRef", "mask"):
        if spec.get(key):
            vault_digest(db, tenant, spec[key])
    todo = [spec[k] for k in ("source", "initImage", "style") if k in spec]
    seen = set()
    while todo:
        pin = todo.pop()
        if (pin["id"], pin["revision"]) in seen:
            continue
        seen.add((pin["id"], pin["revision"]))
        record = db.execute("""SELECT body,digest,type FROM lii_record
            WHERE tenant=? AND project=? AND id=? AND revision=?""",
            (tenant, project, pin["id"], pin["revision"])).fetchone()
        if not record or record[1] != pin["digest"]:
            raise ValueError("RECEIPT_CLOSURE")
        body = json.loads(record[0])
        if core.digest(body) != record[1]:
            raise ValueError("RECEIPT_CLOSURE")
        if record[2] == "reference":
            store.consent_ok(db, tenant, body["consent"], "storage", stamp)
            vault_digest(db, tenant, body["blob"])
        for child in db.execute("""SELECT r.id,r.revision,r.digest FROM lii_edge e
            JOIN lii_record r ON r.tenant=e.tenant AND r.id=e.dst AND r.revision=e.dst_rev
            WHERE e.tenant=? AND e.src=? AND e.src_rev=?""",
            (tenant, pin["id"], pin["revision"])):
            todo.append(dict(zip(("id", "revision", "digest"), child)))
    event = db.execute("""SELECT state,attempt FROM lii_job_event WHERE tenant=? AND job=?
                         ORDER BY seq DESC LIMIT 1""", (tenant, job)).fetchone()
    if not event or tuple(event) != ("succeeded", attempt):
        raise ValueError("RECEIPT_EVENT_MISMATCH")
    rows = db.execute("""SELECT idx,digest,attempt FROM lii_output
                        WHERE tenant=? AND job=? ORDER BY idx""", (tenant, job)).fetchall()
    if not rows or (operation == "generate" and len(rows) != spec.get("batch")):
        raise ValueError("RECEIPT_OUTPUT_COUNT")
    outputs = []
    for i, row in enumerate(rows):
        idx, h, output_attempt = row
        if idx != i or output_attempt != attempt:
            raise ValueError("RECEIPT_OUTPUT_MISMATCH")
        n = vault_digest(db, tenant, h)
        ident = "lii:artwork/%s-%d" % (job, i)
        record = db.execute("""SELECT body,digest FROM lii_record
            WHERE tenant=? AND project=? AND id=? AND revision=1 AND type='artwork'""",
                            (tenant, project, ident)).fetchone()
        if not record:
            raise ValueError("RECEIPT_RECORD_MISSING")
        body = json.loads(record[0])
        if core.digest(body) != record[1] or body.get("blob") != h:
            raise ValueError("RECEIPT_RECORD_MISMATCH")
        data = db.execute("SELECT content FROM lii_vault WHERE tenant=? AND digest=?",
                          (tenant, h)).fetchone()[0]
        # Reuse the existing PNG integrity checker with a read-only in-memory
        # path adapter. Private bytes never touch the filesystem or LOM.
        class VaultStream:
            name = "vault-artifact"
            def open(self, mode):
                if mode != "rb":
                    raise ValueError("READ_ONLY")
                return BytesIO(data)
        verify_png(VaultStream(), (body["width"], body["height"]))
        if operation == "generate" and (body["width"], body["height"]) != (
                spec.get("width"), spec.get("height")):
            raise ValueError("RECEIPT_DIMENSIONS")
        outputs.append(dict(digest=h, bytes=n, recordDigest=record[1]))
    return dict(status="artifact_verified", requestDigest=request_digest,
                attempt=attempt, outputs=outputs, visualApproval="unverified")


def record_lii_blockers(service, request, contracts, resource=None, *, credential=None):
    """Durable preflight for trusted local service callers; no dispatch.

    Uses LOM's LPI journal, not the separate Nevaeh proposal-store commits.
    The service connection must already refer to the authorized project.
    """
    from film.lii_v1.lii import store
    head, revision = project_pin(service.db, service.p)
    blockers = preflight_lii(service, request, contracts, resource, credential=credential,
                             expected_head=head, expected_revision=revision)
    op = contracts["lii"].get(request.get("operation"))
    fingerprint = digest(request)
    run = "za-" + digest([service.t, service.p, head, revision, fingerprint])
    with store.tx(service.db):
        if project_pin(service.db, service.p) != (head, revision):
            blockers.append("STALE_PROJECT")
        journal(service.db, run, "blocked", dict(
            project=service.p, revision=revision, commit=head,
            requestDigest=fingerprint, operation=op["operation"] if op else None,
            blockers=blockers, contractStatus=op["status"] if op else "unverified"))
    return dict(run=run, state="blocked", blockers=blockers)


def audit_lii_artifact(service, job, request_digest, attempt, expected_head, expected_revision):
    """Read-back and journal a technical receipt, atomically on the LOM store.

    Not a dispatch acceptance: historical LII jobs have no Z→A authorization
    chain. No new LII job/output or LOM commit is created.
    """
    from film.lii_v1.lii import core, store
    if not re.fullmatch(r"job-[0-9a-f]{20}", job):
        raise ValueError("RECEIPT_IDENTITY")
    run = "za-" + digest([service.t, service.p, job, request_digest, attempt])
    with store.tx(service.db):
        try:
            if project_pin(service.db, service.p) != (expected_head, expected_revision):
                raise ValueError("STALE_PROJECT")
            if service.db.execute("SELECT 1 FROM lci_halts WHERE project=?", (service.p,)).fetchone():
                raise ValueError("LCI_HALTED")
            receipt = inspect_lii_receipt(service.db, service.t, service.p, job,
                                          service.actor, request_digest, attempt)
        except (ValueError, KeyError, TypeError, OSError, core.LIIError):
            journal(service.db, run, "blocked", dict(job=job, reason="RECEIPT_UNVERIFIED"))
            return dict(run=run, state="blocked", blockers=["RECEIPT_UNVERIFIED"])
        journal(service.db, run, "artifact_verified", dict(job=job, receipt=receipt,
                revision=expected_revision, commit=expected_head, authorization="unverified"))
    return dict(run=run, state="artifact_verified", receipt=receipt)
