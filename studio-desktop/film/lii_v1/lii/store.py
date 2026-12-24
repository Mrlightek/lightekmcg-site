"""SQLite behaviour: blobs, immutable records, consent erasure, leased jobs."""
import json, sqlite3
from pathlib import Path
from . import core
from .core import need, LIIError
ROOT = Path(__file__).resolve().parent.parent

def open_db(path=':memory:', upstream=True):
    db = sqlite3.connect(str(path), isolation_level=None, timeout=5)
    db.execute('PRAGMA foreign_keys=ON')
    if upstream and not db.execute("SELECT 1 FROM sqlite_master WHERE name='projects'").fetchone():
        db.executescript((ROOT/'vendor/upstream_ddl.sql').read_text())
    return db

def script(db, name): db.executescript((ROOT/'sql'/(name + '.sql')).read_text())
def migrate(db): script(db, '001_up'); script(db, '002_up')

def add_project(db, pid='p-synthetic'):
    db.execute("INSERT OR IGNORE INTO projects VALUES(?,?,?,?,?,?,?,?,?,?)", (pid, 'Synthetic', 'Studio.Project', 'r', 'h', 1, '[]', None, None, 't'))
    return pid

class tx:
    def __init__(self, db): self.db = db
    def __enter__(self): self.db.execute('BEGIN IMMEDIATE')
    def __exit__(self, kind, *_):
        self.db.execute('ROLLBACK' if kind else 'COMMIT')

def put_blob(db, tenant, data, private=False, consent=None):
    h = core.sha(data)
    store = 'vault' if private else 'lom_assets'
    row = db.execute('SELECT store,erased_at FROM lii_blob WHERE tenant=? AND digest=?', (tenant, h)).fetchone()
    if row:
        need(row[1] is None, 'LII_CONSENT', 'these bytes were erased')
        need(not (private and row[0] != 'vault'), 'LII_PRIVATE', 'bytes already in permanent store; cannot make them erasable')
        store = row[0]
    else: db.execute('INSERT INTO lii_blob VALUES(?,?,?,?,NULL)', (tenant, h, len(data), store))
    if store == 'vault': db.execute('INSERT OR IGNORE INTO lii_vault VALUES(?,?,?)', (tenant, h, data))
    else: db.execute('INSERT OR IGNORE INTO assets VALUES(?,?)', (h, data))
    if consent: db.execute('INSERT OR IGNORE INTO lii_blob_consent VALUES(?,?,?)', (tenant, h, consent))
    return h

def commit_record(db, tenant, project, ident, type_, body, expected, edges=(), now='2026-12-22T00:00:00Z'):
    """Caller holds the transaction. expected = head revision seen (0 = new)."""
    text = core.canonical(body).decode()
    need('data:' not in text or ';base64,' not in text, 'LII_PRIVATE', 'inline bytes in a portable record')
    row = db.execute('SELECT revision FROM lii_head WHERE tenant=? AND id=?', (tenant, ident)).fetchone()
    head = row[0] if row else 0
    need(head == expected, 'LII_CONFLICT', 'head is %d' % head)
    rev = head + 1; d = core.digest(body)
    db.execute('INSERT INTO lii_record VALUES(?,?,?,?,?,?,?,?,?)', (tenant, project, ident, rev, type_, '1.0.0', d, text, now))
    db.execute('INSERT OR REPLACE INTO lii_head VALUES(?,?,?)', (tenant, ident, rev))
    for relation, p in edges:
        found = db.execute('SELECT digest FROM lii_record WHERE tenant=? AND id=? AND revision=?', (tenant, p['id'], p['revision'])).fetchone()
        need(found and found[0] == p['digest'], 'LII_ORPHAN', 'edge target missing or changed: ' + p['id'])
        db.execute('INSERT INTO lii_edge VALUES(?,?,?,?,?,?)', (tenant, ident, rev, relation, p['id'], p['revision']))
    return {'id': ident, 'revision': rev, 'digest': d}

def get(db, tenant, p):
    row = db.execute('SELECT body,digest,type FROM lii_record WHERE tenant=? AND id=? AND revision=?', (tenant, p['id'], p['revision'])).fetchone()
    need(row and row[1] == p['digest'], 'LII_NOT_FOUND', p['id'])
    return json.loads(row[0]), row[2]

def consent_ok(db, tenant, cid, purpose, now):
    row = db.execute('SELECT purposes,expires_at,revoked_at FROM lii_consent WHERE tenant=? AND id=?', (tenant, cid)).fetchone()
    need(row, 'LII_CONSENT', 'no consent receipt')
    need(row[2] is None, 'LII_CONSENT', 'consent revoked')
    need(row[1] is None or core.when(now) < core.when(row[1]), 'LII_CONSENT', 'consent expired')
    need(purpose in json.loads(row[0]), 'LII_CONSENT', 'purpose not granted: ' + purpose)

def impact(db, tenant, digest):
    """Every record that names the digest, and everything derived from those."""
    hit = {(r[0], r[1]) for r in db.execute('SELECT id,revision FROM lii_record WHERE tenant=? AND instr(body,?)>0', (tenant, digest))}
    todo = list(hit)
    while todo:
        i, r = todo.pop()
        for row in db.execute('SELECT src,src_rev FROM lii_edge WHERE tenant=? AND dst=? AND dst_rev=?', (tenant, i, r)):
            if (row[0], row[1]) not in hit: hit.add((row[0], row[1])); todo.append((row[0], row[1]))
    return sorted(hit)

def revoke_and_erase(db, tenant, cid, now):
    """Erases private bytes whose consents are all revoked. Records and derived outputs are reported, not destroyed."""
    with tx(db):
        db.execute('UPDATE lii_consent SET revoked_at=? WHERE tenant=? AND id=?', (now, tenant, cid))
        rows = [r[0] for r in db.execute('SELECT digest FROM lii_blob_consent WHERE tenant=? AND consent=?', (tenant, cid))]
        erased, affected = [], set()
        for h in rows:
            live = db.execute('SELECT 1 FROM lii_blob_consent b JOIN lii_consent c ON c.tenant=b.tenant AND c.id=b.consent WHERE b.tenant=? AND b.digest=? AND c.revoked_at IS NULL', (tenant, h)).fetchone()
            affected |= set(impact(db, tenant, h))
            if not live:
                db.execute('DELETE FROM lii_vault WHERE tenant=? AND digest=?', (tenant, h))
                db.execute("UPDATE lii_blob SET erased_at=? WHERE tenant=? AND digest=? AND store='vault'", (now, tenant, h))
                db.execute('DELETE FROM lii_cache WHERE tenant=?', (tenant,))
                erased.append(h)
        derived = set()
        for ident in {i for i, _ in affected} | set(erased):
            derived |= {r[0] for r in db.execute('SELECT o.digest FROM lii_output o JOIN lii_job j ON j.tenant=o.tenant AND j.id=o.job WHERE j.tenant=? AND instr(j.spec,?)>0', (tenant, ident))}
    return {'erased': erased, 'affected': sorted(affected), 'derivedOutputs': sorted(derived)}

# ---- jobs
def event(db, tenant, job, note=None):
    db.execute('INSERT INTO lii_job_event(tenant,job,state,attempt,note) SELECT tenant,id,state,attempt,? FROM lii_job WHERE tenant=? AND id=?', (note, tenant, job))

def submit(db, tenant, project, actor, idem, operation, spec, job_id):
    d = core.digest([operation, spec])
    row = db.execute('SELECT id,request_digest FROM lii_job WHERE tenant=? AND actor=? AND idem_key=?', (tenant, actor, idem)).fetchone()
    if row:
        need(row[1] == d, 'LII_CONFLICT', 'idempotency key reused'); return row[0]
    db.execute("INSERT INTO lii_job(tenant,id,project,actor,idem_key,request_digest,operation,spec,state) VALUES(?,?,?,?,?,?,?,?,'queued')",
               (tenant, job_id, project, actor, idem, d, operation, core.canonical(spec).decode()))
    event(db, tenant, job_id); return job_id

def lease(db, tenant, worker, now, ttl=60, guard=None):
    with tx(db):
        w = db.execute('SELECT authorized FROM lii_worker WHERE tenant=? AND id=?', (tenant, worker)).fetchone()
        need(w and w[0], 'LII_WORKER', 'worker not authorized')
        if db.execute("SELECT 1 FROM lii_job WHERE tenant=? AND state IN('leased','running','checkpointed','cancel_requested')", (tenant,)).fetchone(): return None
        row = db.execute("SELECT id,operation FROM lii_job WHERE tenant=? AND state='queued' ORDER BY rowid LIMIT 1", (tenant,)).fetchone()
        if not row: return None
        if guard:
            try: guard(row[1])
            except LIIError as exc:
                db.execute("UPDATE lii_job SET state='interrupted',error_class=? WHERE tenant=? AND id=? AND state='queued'", (exc.code, tenant, row[0]))
                event(db, tenant, row[0], exc.code)
                return None  # denied before lease or incrementing the attempt
        db.execute("UPDATE lii_job SET state='running',attempt=attempt+1,fence=fence+1,lease_owner=?,lease_expires=? WHERE tenant=? AND id=?", (worker, now + ttl, tenant, row[0]))
        event(db, tenant, row[0])
        return row[0], db.execute('SELECT fence FROM lii_job WHERE tenant=? AND id=?', (tenant, row[0])).fetchone()[0]

def _held(db, tenant, job, fence, now):
    row = db.execute('SELECT fence,lease_expires,state,attempt FROM lii_job WHERE tenant=? AND id=?', (tenant, job)).fetchone()
    need(row and row[0] == fence and row[1] is not None and now < row[1] and row[2] in ('running', 'checkpointed', 'cancel_requested'), 'LII_LEASE_LOST', 'stale worker')
    return row

def checkpoint(db, tenant, job, fence, data, now, ttl=60):
    with tx(db):
        state = _held(db, tenant, job, fence, now)[2]
        db.execute('UPDATE lii_job SET checkpoint=?,lease_expires=?,state=? WHERE tenant=? AND id=?',
                   (data, now + ttl, state if state == 'cancel_requested' else 'checkpointed', tenant, job))
        return state != 'cancel_requested'

def complete(db, tenant, job, fence, outputs, now, guard=None, stamp=None):
    """All outputs and the state change commit together, or none do."""
    with tx(db):
        _, _, state, attempt = _held(db, tenant, job, fence, now)
        if state == 'cancel_requested':
            db.execute("UPDATE lii_job SET state='cancelled',lease_owner=NULL,lease_expires=NULL WHERE tenant=? AND id=?", (tenant, job))
        else:
            if guard: guard()
            need(outputs, 'LII_INTEGRITY', 'no outputs')
            project, spec = db.execute('SELECT project,spec FROM lii_job WHERE tenant=? AND id=?', (tenant, job)).fetchone()
            spec = json.loads(spec)
            edges = [('uses' if k == 'style' else 'derived_from', spec[k]) for k in ('initImage', 'source', 'style') if k in spec]
            for i, data in enumerate(outputs):
                w, h, _, color = core.png_header(data)
                d = put_blob(db, tenant, data, private=True)
                db.execute('INSERT INTO lii_output VALUES(?,?,?,?,?)', (tenant, job, i, d, attempt))
                body = {'blob': d, 'width': w, 'height': h, 'alpha': 'opaque' if color in (0, 2) else 'straight', 'matteReview': 'pending',
                        'origin': 'local_edit' if 'source' in spec else 'local_generation', 'contentKind': 'synthesized'}
                commit_record(db, tenant, project, 'lii:artwork/%s-%d' % (job, i), 'artwork', body, 0, edges, **({'now':stamp} if stamp else {}))
            db.execute("UPDATE lii_job SET state='succeeded',lease_owner=NULL,lease_expires=NULL WHERE tenant=? AND id=?", (tenant, job))
        event(db, tenant, job)

def recover(db, now):
    """Run at startup and periodically. Expired leases are fenced off, then requeued or left interrupted."""
    with tx(db):
        rows = db.execute("SELECT tenant,id,attempt,max_attempts,state FROM lii_job WHERE lease_expires IS NOT NULL AND lease_expires<=?", (now,)).fetchall()
        for t, j, a, m, s in rows:
            new = 'cancelled' if s == 'cancel_requested' else 'queued' if a < m else 'interrupted'
            db.execute('UPDATE lii_job SET state=?,fence=fence+1,lease_owner=NULL,lease_expires=NULL WHERE tenant=? AND id=?', (new, t, j))
            event(db, t, j, 'lease expired')
        return [(r[0], r[1]) for r in rows]

def cancel(db, tenant, job):
    row = db.execute('SELECT state FROM lii_job WHERE tenant=? AND id=?', (tenant, job)).fetchone()
    need(row, 'LII_NOT_FOUND', job)
    need(row[0] in ('queued', 'leased', 'running', 'checkpointed', 'interrupted'), 'LII_STATE', 'cannot cancel ' + row[0])
    db.execute('UPDATE lii_job SET state=? WHERE tenant=? AND id=?', ('cancel_requested' if row[0] in ('leased','running','checkpointed') else 'cancelled', tenant, job))
    event(db, tenant, job)

def resume(db, tenant, job):
    row = db.execute('SELECT state FROM lii_job WHERE tenant=? AND id=?', (tenant, job)).fetchone()
    need(row and row[0] == 'interrupted', 'LII_STATE', 'only interrupted jobs resume')
    db.execute("UPDATE lii_job SET state='queued',max_attempts=max_attempts+1 WHERE tenant=? AND id=?", (tenant, job))
    event(db, tenant, job, 'manual resume')

def sweep_orphans(db, tenant):
    """Private blobs that no output, consent, record or cache refers to (crashed intake)."""
    rows = [r[0] for r in db.execute("""SELECT b.digest FROM lii_blob b WHERE b.tenant=? AND b.store='vault' AND b.erased_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM lii_output o WHERE o.tenant=b.tenant AND o.digest=b.digest)
      AND NOT EXISTS(SELECT 1 FROM lii_blob_consent c WHERE c.tenant=b.tenant AND c.digest=b.digest)
      AND NOT EXISTS(SELECT 1 FROM lii_cache k WHERE k.tenant=b.tenant AND k.output=b.digest)
      AND NOT EXISTS(SELECT 1 FROM lii_record r WHERE r.tenant=b.tenant AND instr(r.body,b.digest)>0)""", (tenant,))]
    for h in rows:
        db.execute('DELETE FROM lii_vault WHERE tenant=? AND digest=?', (tenant, h))
        db.execute('DELETE FROM lii_blob WHERE tenant=? AND digest=?', (tenant, h))
    return rows

def ticket(db, tenant, job, exc):
    text = core.redact(str(exc))
    db.execute('INSERT OR IGNORE INTO lii_ticket(tenant,job,error_type,fingerprint) VALUES(?,?,?,?)', (tenant, job, type(exc).__name__, core.sha(text.encode())))
