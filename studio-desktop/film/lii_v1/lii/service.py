"""Reference dispatcher: every surface calls this one path. It queues work; it never runs a model."""
import json
from . import core, store, ops, schema
from .core import need, LIIError

class Service:
    def __init__(self, db, tenant, project, actor, role, secret, machine, now='2026-12-22T12:00:00Z', lai_rights=None):
        self.lai_rights = lai_rights or (lambda pin: False)  # host adapter to LAI; default deny
        self.db, self.t, self.p, self.actor, self.role, self.secret, self.machine, self.now = db, tenant, project, actor, role, secret, machine, now

    def call(self, q, attachment=None):
        rid = q.get('requestId', 'invalid'); name = q.get('operation')
        try:
            need(name in ops.OPS, 'LII_UNSUPPORTED', 'unknown operation')
            e = schema.validate(q, 'lii-operations#' + name.replace('.', '_')); need(not e, 'LII_INPUT', '; '.join(e[:3]))
            perm = ops.OPS[name]['perm']
            need(q['actor'] == self.actor and perm in ops.ROLES.get(self.role, []), 'LII_PERMISSION', self.role + ' lacks ' + perm)
            if q['mode'] == 'autonomous': need(perm not in ops.HUMAN_ONLY, 'LII_PERMISSION', 'needs a person')
            if q['mode'] == 'guided' and not q['dryRun']: need(q.get('confirmed') is True, 'LII_APPROVAL', 'confirm the proposal')
            fp = core.digest([q, core.sha(attachment) if attachment else None])
            row = self.db.execute('SELECT digest,response FROM lii_request WHERE tenant=? AND actor=? AND key=?', (self.t, self.actor, q['idempotencyKey'])).fetchone()
            if row:
                need(row[0] == fp, 'LII_CONFLICT', 'idempotency key reused'); return json.loads(row[1])
            self.db.execute('BEGIN IMMEDIATE')
            try:
                self.q, self.attachment = q, attachment
                if name == 'reference.delete' and not q['dryRun']:
                    self.db.execute('COMMIT'); result = self.reference_delete(q['args']); self.db.execute('BEGIN IMMEDIATE')
                else:
                    result = getattr(self, name.replace('.', '_'))(q['args'])
                status = 'dry_run' if q['dryRun'] else 'accepted' if ops.OPS[name]['job'] else 'ok'
                out = {'requestId': rid, 'status': status, 'result': result}
                if q['dryRun']: self.db.execute('ROLLBACK')
                else:
                    self.db.execute('INSERT INTO lii_request VALUES(?,?,?,?,?)', (self.t, self.actor, q['idempotencyKey'], fp, json.dumps(out)))
                    self.db.execute('COMMIT')
                return out
            except BaseException:
                if self.db.in_transaction: self.db.execute('ROLLBACK')
                raise
        except LIIError as x:
            return {'requestId': rid, 'status': 'blocked', 'error': {'code': x.code, 'message': str(x)[:400]}}
        except Exception as x:  # unclassified: redacted ticket, no detail to the caller
            store.ticket(self.db, self.t, None, x)
            return {'requestId': rid, 'status': 'failed', 'error': {'code': 'LII_INTERNAL', 'message': 'Recorded for maintenance'}}

    # ---- helpers
    def rec(self, p, *types):
        body, t = store.get(self.db, self.t, p); need(not types or t in types, 'LII_INPUT', 'wrong record type ' + t); return body
    def save(self, ident, type_, body, edges=(), expected=None):
        exp = self.q['expectedRevision'] if expected is None else expected
        return store.commit_record(self.db, self.t, self.p, ident, type_, body, exp or 0, edges, self.now)
    def head(self, ident):
        r = self.db.execute('SELECT revision FROM lii_head WHERE tenant=? AND id=?', (self.t, ident)).fetchone(); return r[0] if r else 0
    def blob(self, h):
        r = self.db.execute('SELECT content FROM lii_vault WHERE tenant=? AND digest=?', (self.t, h)).fetchone() or \
            self.db.execute('SELECT a.bytes FROM lii_blob b JOIN assets a ON a.digest=b.digest WHERE b.tenant=? AND b.digest=?', (self.t, h)).fetchone()
        need(r, 'LII_NOT_FOUND', 'blob not available'); return r[0]
    def references_in(self, pins):
        """Every reference record reachable from these pins."""
        seen, todo, out = set(), [(p['id'], p['revision']) for p in pins], []
        while todo:
            i, r = todo.pop()
            if (i, r) in seen: continue
            seen.add((i, r))
            body, t = self.db.execute('SELECT body,type FROM lii_record WHERE tenant=? AND id=? AND revision=?', (self.t, i, r)).fetchone()
            if t == 'reference': out.append(json.loads(body))
            todo += [tuple(x) for x in self.db.execute('SELECT dst,dst_rev FROM lii_edge WHERE tenant=? AND src=? AND src_rev=?', (self.t, i, r))]
        return out

    def check_set(self, pin):
        s = self.rec(pin, 'modelSet')
        state = self.db.execute('SELECT state FROM lii_activation WHERE tenant=? AND set_id=? AND set_rev=?', (self.t, pin['id'], pin['revision'])).fetchone()
        need(not state or state[0] != 'quarantined', 'LII_QUARANTINED', 'model set quarantined')
        for c in s['components']:
            need(self.db.execute('SELECT 1 FROM lii_model_artifact WHERE digest=?', (c['digest'],)).fetchone(), 'LII_NO_WEIGHTS', c['role'] + ' not installed')
        ev = [json.loads(r[0]) for r in self.db.execute('SELECT body FROM lii_evidence WHERE subject=?', (pin['digest'],))]
        core.ready(ev, pin['digest'], self.machine, self.now)
        need(state and state[0] == 'active', 'LII_STATE', 'model set is not active')
        return s

    def queue(self, spec, pins, operation):
        for ref in self.references_in(pins):
            store.consent_ok(self.db, self.t, ref['consent'], 'storage', self.now)
        jid = 'job-' + core.digest([self.t, self.actor, self.q['idempotencyKey']])[:20]
        store.submit(self.db, self.t, self.p, self.actor, self.q['idempotencyKey'], operation, spec, jid)
        return {'job': jid}

    def job_spec(self, job):
        r = self.db.execute('SELECT spec,operation FROM lii_job WHERE tenant=? AND id=? AND project=?', (self.t, job, self.p)).fetchone()
        need(r, 'LII_NOT_FOUND', 'job'); return json.loads(r[0]), r[1]

    # ---- generation
    def _generate(self, spec):
        s = self.check_set(spec['modelSet']); core.compatible(spec, s)
        pins = [spec[k] for k in ('initImage', 'style') if k in spec]
        for p in pins: self.rec(p)
        return self.queue(spec, pins, 'generate')
    def generate_create(self, a): return self._generate(a['spec'])
    def _from_job(self, job):
        spec, op = self.job_spec(job); need(op == 'generate', 'LII_INPUT', 'not a generation job'); return spec
    def generate_vary(self, a): return self._generate(dict(self._from_job(a['job']), seed=a['seed']))
    def generate_replay(self, a): return dict(self._generate(self._from_job(a['job'])), replayClass='untested')
    def generate_cancel(self, a): self.job_spec(a['job']); store.cancel(self.db, self.t, a['job']); return {'job': a['job']}
    def generate_resume(self, a):
        spec = self._from_job(a['job']); self.check_set(spec['modelSet'])
        for ref in self.references_in([spec[k] for k in ('initImage', 'style') if k in spec]): store.consent_ok(self.db, self.t, ref['consent'], 'storage', self.now)
        store.resume(self.db, self.t, a['job']); return {'job': a['job']}

    # ---- references
    def reference_ingest(self, a):
        store.consent_ok(self.db, self.t, a['consent'], 'storage', self.now)
        need(self.attachment, 'LII_INPUT', 'no image attached')
        w, h, _, _ = core.png_header(self.attachment)
        d = store.put_blob(self.db, self.t, self.attachment, private=True, consent=a['consent'])
        body = {'blob': d, 'purpose': a['purpose'], 'consent': a['consent'], 'sensitivity': 'private', 'orientation': 1, 'size': [w, h],
                'crop': {'x': 0, 'y': 0, 'w': w, 'h': h}, 'pixelsPerMetre': None, 'trainingEligible': False, 'synthetic': a['synthetic']}
        return {'record': self.save('lii:reference/' + d[:24], 'reference', body)}
    def reference_correct(self, a):
        body = self.rec(a['target'], 'reference')
        store.consent_ok(self.db, self.t, body['consent'], 'storage', self.now)
        if 'analysis' in body:
            old = json.loads(self.blob(body['analysis']))
            prior = {x['name']: x['point'] for x in old['landmarks']}; new = {x['name']: x['point'] for x in a['analysis']['landmarks']}
            for n in old['locked']:
                need(n in a.get('unlock', []) or (new.get(n) == prior.get(n) and n in a['analysis']['locked']), 'LII_LOCKED', n + ' is an approved feature')
        d = store.put_blob(self.db, self.t, core.canonical(a['analysis']), private=True, consent=body['consent'])
        return {'record': self.save(a['target']['id'], 'reference', dict(body, analysis=d), [('supersedes', a['target'])])}
    def reference_delete(self, a):
        need(self.db.execute('SELECT 1 FROM lii_consent WHERE tenant=? AND id=?', (self.t, a['consent'])).fetchone(), 'LII_NOT_FOUND', 'consent')
        if self.q['dryRun']: return {}
        r = store.revoke_and_erase(self.db, self.t, a['consent'], self.now)
        return {'erased': r['erased'], 'affected': [list(x) for x in r['affected']], 'derivedOutputs': r['derivedOutputs']}

    # ---- style, character, material, environment
    def style_author(self, a):
        return {'record': self.save(a['id'], 'style', a['style'])}
    def character_create(self, a): return {'record': self.save(a['id'], 'identity', a['identity'])}
    def character_addLook(self, a):
        l = a['look']; self.rec(l['identity'], 'identity'); self.rec(l['style'], 'style')
        roles = [x['role'] for x in l['layers']]
        need(len(set(roles)) == len(roles) and all(x.get('parent', 'root') in roles + ['root'] for x in l['layers']), 'LII_ORPHAN', 'layer parent')
        return {'record': self.save(a['id'], 'look', l, [('look_of', l['identity']), ('uses', l['style'])])}
    def character_addView(self, a):
        v = a['view']; self.rec(v['identity'], 'identity')
        need((v['content'] == 'unknown') == (v['art'] is None), 'LII_INPUT', 'unknown views have no art; known views need it')
        need(not (v['content'] == 'observed' and v['derivedFrom']), 'LII_INPUT', 'a derived view cannot be observed')
        for p in v['derivedFrom']: self.rec(p)
        return {'record': self.save(a['id'], 'view', v, [('view_of', v['identity'])] + [('derived_from', p) for p in v['derivedFrom']])}
    def character_propagate(self, a):
        ident = a['identity']; self.rec(ident, 'identity')
        need(self.head(ident['id']) == ident['revision'], 'LII_CONFLICT', 'pin the current identity')
        out = []
        for i, rv, body in self.db.execute("SELECT r.id,r.revision,r.body FROM lii_record r JOIN lii_head h ON h.tenant=r.tenant AND h.id=r.id AND h.revision=r.revision WHERE r.tenant=? AND r.project=? AND r.type='view'", (self.t, self.p)).fetchall():
            v = json.loads(body)
            if v['identity']['id'] == ident['id'] and v['identity']['revision'] < ident['revision']:
                out.append(self.save(i, 'view', dict(v, stale=True), [('view_of', ident)], expected=rv))
        return {'stale': out}
    def material_validate(self, a):
        core.check_texture_set(a['textureSet'])
        return {'record': self.save(a['id'], 'textureSet', a['textureSet'])}
    def environment_compose(self, a):
        e = a['environment']; ids = [x['id'] for x in e['layout']]
        need(len(ids) == len(set(ids)), 'LII_INPUT', 'duplicate plate id')
        return {'record': self.save(a['id'], 'environment', e, [('derived_from', e[k]) for k in ('variantOf',) if k in e])}

    # ---- edits
    def _edit(self, kind, a, extra=None):
        src = self.rec(a['source'], 'artwork'); s = self.check_set(a['modelSet'])
        need({'inpaint': 'inpaint', 'outpaint': 'inpaint'}.get(kind, 'image_to_image') in s['capabilities'], 'LII_UNSUPPORTED', 'model set cannot ' + kind)
        spec = dict({'kind': kind, 'source': a['source'], 'modelSet': a['modelSet']}, **(extra or {}))
        return self.queue(spec, [a['source']], 'edit.' + kind)
    def edit_inpaint(self, a):
        src = self.rec(a['source'], 'artwork')
        w, h, mask = json.loads(self.blob(a['mask']))
        need([w, h] == [src['width'], src['height']], 'LII_MASK', 'mask size differs from source'); core.check_mask(mask, (w, h))
        if 'protected' in a:
            _, _, guard = json.loads(self.blob(a['protected']))
            need(len(guard) == len(mask) and not any(m and g for m, g in zip(mask, guard)), 'LII_LOCKED', 'mask overlaps a protected feature')
        return self._edit('inpaint', a, {'mask': a['mask']})
    def edit_outpaint(self, a):
        src = self.rec(a['source'], 'artwork'); w, h = a['expand']
        need(w >= src['width'] and h >= src['height'] and [w, h] != [src['width'], src['height']], 'LII_INPUT', 'outpaint must grow the canvas')
        return self._edit('outpaint', a, {'expand': a['expand']})
    def edit_relight(self, a): return self._edit('relight', a, {'lighting': a['lighting'], 'detail': 'synthesizes_detail'})
    def edit_restore(self, a): return self._edit('restore', a, {'detail': 'synthesizes_detail'})
    def edit_matte(self, a):
        need(self.rec(a['source'], 'artwork')['alpha'] == 'opaque', 'LII_INPUT', 'source already has alpha')
        return self._edit('matte', a, {'matteReview': 'pending'})
    def edit_denoise(self, a): return self._edit('denoise', a, {'detail': 'synthesizes_detail'})
    def edit_upscale(self, a):
        core.tiles(a['tiles']); return self._edit('upscale', a, {'tiles': a['tiles'], 'detail': 'synthesizes_detail'})
    def edit_rollback(self, a):
        t = a['target']; need(a['toRevision'] < t['revision'] and self.head(t['id']) == t['revision'], 'LII_CONFLICT', 'roll back from the current head')
        row = self.db.execute('SELECT body,type FROM lii_record WHERE tenant=? AND id=? AND revision=?', (self.t, t['id'], a['toRevision'])).fetchone()
        need(row, 'LII_NOT_FOUND', 'revision')
        return {'record': self.save(t['id'], row[1], json.loads(row[0]), [('supersedes', t)])}

    # ---- dimensional, evaluation
    def dimensional_handoff(self, a):
        h = a['handoff']; self.rec(h['camera'], 'camera')
        need(not (h['depth'] and h['depthBasis'] == 'unknown'), 'LII_INPUT', 'depth without a basis')
        need(h['shotContract'] != 'v1' or h['fps'] == {'num': 24, 'den': 1}, 'LII_UNSUPPORTED', 'shot v1 is 24 fps')
        return {'record': self.save(a['id'], 'handoff', h, [('uses', h['camera'])])}
    def evaluation_run(self, a):
        self.rec(a['target']); scores = []
        for m in a['measurements']:
            e = schema.validate(m.get('metric'), 'lii-evaluation#metric'); need(not e, 'LII_INPUT', 'metric: ' + '; '.join(e[:2]))
            v, c = m.get('value'), m.get('confidence')
            scores.append({'metric': m['metric']['name'], 'value': v, 'confidence': c, 'verdict': core.verdict(m['metric'], v, c)})
        body = {'target': a['target'], 'technical': a['technical'], 'scores': scores, 'humanApproval': None, 'publicationRights': 'unknown'}
        return {'record': self.save('lii:evaluation/' + a['target']['digest'][:24], 'evaluation', body, [('evaluates', a['target'])], expected=self.head('lii:evaluation/' + a['target']['digest'][:24]))}
    def evaluation_approve(self, a):
        body = self.rec(a['target'], 'evaluation')
        author = self.db.execute('SELECT 1 FROM lii_request WHERE tenant=? AND actor=? AND instr(response,?)>0', (self.t, self.actor, a['target']['digest'])).fetchone()
        need(not author, 'LII_PERMISSION', 'self approval')
        if a['decision'] == 'approved':
            need(body['technical'] == 'pass' and not any(s['verdict'] == 'fail' for s in body['scores']), 'LII_APPROVAL', 'technical gates not passed')
            need(a['visualSignoff'], 'LII_APPROVAL', 'a person must look at it')
        return {'record': self.save(a['target']['id'], 'evaluation', dict(body, humanApproval={'actor': self.actor, 'decision': a['decision']}), [('supersedes', a['target'])])}
    def evaluation_correct(self, a):
        need(all(set(c) == {'id', 'score', 'drift'} for c in a['candidates']), 'LII_INPUT', 'candidate fields')
        return core.correct(a['candidates'], {'iterations': a['iterations'], 'cost': a['cost']}, 1, override=a.get('override'))

    # ---- publication and export
    def _rights_clear(self, pins):
        for ref in self.references_in(pins):
            store.consent_ok(self.db, self.t, ref['consent'], 'redistribution', self.now)
    def rights_publish(self, a):
        body = self.rec(a['target'], 'evaluation')
        need(body['humanApproval'] and body['humanApproval']['decision'] == 'approved', 'LII_APPROVAL', 'not approved')
        self.rec(body['target'], 'artwork')
        need(self.lai_rights(body['target']) is True, 'LII_RIGHTS', 'no LAI publication rights for this revision')
        self._rights_clear([body['target']])
        self.db.execute('INSERT INTO lii_publication VALUES(?,?,?,?,?)', (self.t, a['target']['id'], a['target']['revision'], a['channel'], self.actor))
        return {'published': a['channel']}
    def rights_export(self, a):
        for p in a['targets']: self.rec(p)
        refs = self.references_in(a['targets'])
        need(not any(r['sensitivity'] != 'public' for r in refs), 'LII_PRIVATE', 'closure contains a private reference; export a flattened approved artwork instead')
        return {'records': [p['id'] for p in a['targets']]}

    # ---- models
    def model_install(self, a):
        m = a['artifact']; need(m['licenseTextDigest'] and m['redistribution'] != 'unknown', 'LII_LICENSE', 'record the licence text first')
        need(self.attachment is not None, 'LII_NO_WEIGHTS', 'choose a local file; nothing is downloaded')
        core.verify_bytes(self.attachment, m)
        self.db.execute('INSERT OR IGNORE INTO lii_model_artifact VALUES(?,?)', (m['digest'], core.canonical(m).decode()))
        return {'installed': m['digest']}
    def model_verify(self, a):
        s = self.rec(a['modelSet'], 'modelSet')
        for c in s['components']: need(self.db.execute('SELECT 1 FROM lii_model_artifact WHERE digest=?', (c['digest'],)).fetchone(), 'LII_NO_WEIGHTS', c['role'])
        need(self.attachment, 'LII_NO_EVIDENCE', 'attach the probe log')
        need(core.when(a['expiresAt']) > core.when(self.now), 'LII_STALE_EVIDENCE', 'expiry is in the past')
        body = {'subject': a['modelSet']['digest'], 'system': self.machine[0], 'arch': self.machine[1], 'osVersion': self.machine[2], 'outcome': a['outcome'], 'observedAt': self.now, 'expiresAt': a['expiresAt'], 'logDigest': core.sha(self.attachment)}
        self.db.execute('INSERT OR IGNORE INTO lii_evidence VALUES(?,?,?,?,?,?,?,?,?)', ('ev-' + core.digest(body)[:20], body['subject'], *self.machine, a['outcome'], self.now, a['expiresAt'], core.canonical(body).decode()))
        return {'evidence': core.digest(body)}
    def _set_state(self, p, state):
        self.db.execute('INSERT OR REPLACE INTO lii_activation VALUES(?,?,?,?)', (self.t, p['id'], p['revision'], state)); return {'state': state}
    def _activate(self, p):
        self.rec(p, 'modelSet')
        cur = self.db.execute('SELECT state FROM lii_activation WHERE tenant=? AND set_id=? AND set_rev=?', (self.t, p['id'], p['revision'])).fetchone()
        need(not cur or cur[0] != 'quarantined', 'LII_QUARANTINED', 'repair and re-probe first')
        ev = [json.loads(r[0]) for r in self.db.execute('SELECT body FROM lii_evidence WHERE subject=?', (p['digest'],))]
        core.ready(ev, p['digest'], self.machine, self.now)
        self.db.execute("UPDATE lii_activation SET state='verified' WHERE tenant=? AND set_id=? AND state='active'", (self.t, p['id']))
        return self._set_state(p, 'active')
    def model_activate(self, a): return self._activate(a['modelSet'])
    def model_repair(self, a):
        r = self.db.execute('SELECT body FROM lii_model_artifact WHERE digest=?', (a['digest'],)).fetchone(); need(r, 'LII_NOT_FOUND', 'artifact')
        need(self.attachment is not None, 'LII_NO_WEIGHTS', 'choose a local file')
        core.verify_bytes(self.attachment, json.loads(r[0])); return {'repaired': a['digest'], 'next': 'model.verify'}
    def model_quarantine(self, a): self.rec(a['modelSet'], 'modelSet'); return self._set_state(a['modelSet'], 'quarantined')
    def model_rollback(self, a):
        p = a['modelSet']; active = self.db.execute("SELECT set_rev FROM lii_activation WHERE tenant=? AND set_id=? AND state='active'", (self.t, p['id'])).fetchone()
        need(active and p['revision'] < active[0], 'LII_STATE', 'roll back only to an earlier revision than the active one')
        return self._activate(p)

    # ---- training and external
    def training_dataset(self, a):
        items = a['dataset']['items']; groups = {}
        for i in items:
            store.consent_ok(self.db, self.t, i['consent'], 'model_training', self.now)
            need(groups.setdefault(i['sourceGroup'], i['split']) == i['split'], 'LII_LEAKAGE', 'source group spans splits')
            need(self.db.execute('SELECT 1 FROM lii_blob_consent WHERE tenant=? AND digest=? AND consent=?', (self.t, i['blob'], i['consent'])).fetchone(), 'LII_CONSENT', 'consent does not cover these bytes')
        need(len({i['blob'] for i in items}) == len(items), 'LII_INPUT', 'duplicate bytes')
        r = self.save(a['id'], 'dataset', a['dataset'])
        for i in items: self.db.execute('INSERT INTO lii_dataset_item VALUES(?,?,?,?,?,?,?)', (self.t, a['id'], r['revision'], i['blob'], i['sourceGroup'], i['split'], i['consent']))
        return {'record': r}
    def training_adapter(self, a):
        self.rec(a['base'], 'modelSet'); ds = self.rec(a['dataset'], 'dataset')
        for i in ds['items']: store.consent_ok(self.db, self.t, i['consent'], 'model_training', self.now)
        need(self.db.execute('SELECT 1 FROM lii_model_artifact WHERE digest=?', (a['artifact'],)).fetchone(), 'LII_NO_WEIGHTS', 'adapter file not installed')
        self.db.execute("INSERT INTO lii_adapter VALUES(?,?,?,?,?,'pending')", (self.t, a['id'], a['dataset']['id'], a['dataset']['revision'], a['artifact']))
        return {'adapter': a['id'], 'approval': 'pending'}
    def training_approve(self, a):
        r = self.db.execute('SELECT approval,dataset,dataset_rev FROM lii_adapter WHERE tenant=? AND id=?', (self.t, a['id'])).fetchone()
        need(r, 'LII_NOT_FOUND', 'adapter')
        if a['decision'] == 'approved':
            for (c,) in self.db.execute('SELECT consent FROM lii_dataset_item WHERE tenant=? AND dataset=? AND dataset_rev=?', (self.t, r[1], r[2])).fetchall():
                store.consent_ok(self.db, self.t, c, 'model_training', self.now)
        self.db.execute('UPDATE lii_adapter SET approval=? WHERE tenant=? AND id=?', (a['decision'], self.t, a['id'])); return {'approval': a['decision']}
    def external_edit(self, a):
        store.consent_ok(self.db, self.t, a['consent'], 'external_processing', self.now)
        need(self.db.execute('SELECT 1 FROM lii_blob_consent WHERE tenant=? AND digest=? AND consent=?', (self.t, a['reference'], a['consent'])).fetchone(), 'LII_CONSENT', 'consent does not cover this image')
        return {'authorizedOnce': a['reference'], 'billing': 'external_paid', 'sent': False}
