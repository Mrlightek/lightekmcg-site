"""Operation catalog: the single source for registry/operations.json and lii-operations schema."""
def S(n=200): return {'type': 'string', 'minLength': 1, 'maxLength': n}
def I(lo=0): return {'type': 'integer', 'minimum': lo}
B = {'type': 'boolean'}; O = {'type': 'object'}
def A(x): return {'type': 'array', 'items': x, 'maxItems': 4096}
PIN = {'$ref': 'lii-common.v1.schema.json#/$defs/pin'}; D = {'$ref': 'lii-common.v1.schema.json#/$defs/digest'}
def R(f, n): return {'$ref': 'lii-%s.v1.schema.json#/$defs/%s' % (f, n)}
EDIT = dict(source=PIN, modelSet=PIN)
def op(perm, req, opt=None, job=False, kaiso=None, ui=''):
    return {'perm': perm, 'req': req, 'opt': opt or {}, 'job': job, 'ui': ui}
OPS = {
 'generate.create': op('create', {'spec': R('generation','generationSpec')}, job=True, ui='Image ▸ Generate'),
 'generate.vary': op('create', {'job': S(), 'seed': I()}, job=True, ui='Result ▸ Vary'),
 'generate.replay': op('create', {'job': S()}, job=True, ui='Receipt ▸ Replay'),
 'generate.cancel': op('create', {'job': S()}, ui='Queue ▸ Cancel'),
 'generate.resume': op('create', {'job': S()}, job=True, ui='Queue ▸ Resume'),
 'reference.ingest': op('reference', {'purpose': {'enum': ['subject','pose','wardrobe','lighting','style']}, 'consent': S(96), 'synthetic': B}, ui='References ▸ Add'),
 'reference.correct': op('reference', {'target': PIN, 'analysis': R('reference','analysis')}, {'unlock': A(S(64))}, ui='Reference ▸ Fix points'),
 'reference.delete': op('reference', {'consent': S(96)}, ui='Reference ▸ Revoke and erase'),
 'style.author': op('create', {'id': S(), 'style': R('style','style')}, ui='Styles ▸ Save look'),
 'character.create': op('create', {'id': S(), 'identity': R('character','identity')}, ui='Cast ▸ New'),
 'character.addLook': op('create', {'id': S(), 'look': R('character','look')}, ui='Cast ▸ Add look'),
 'character.addView': op('create', {'id': S(), 'view': R('character','view')}, ui='Cast ▸ Turnaround'),
 'character.propagate': op('create', {'identity': PIN}, ui='Cast ▸ Update views'),
 'material.validate': op('create', {'id': S(), 'textureSet': R('material','textureSet')}, ui='Materials ▸ Check'),
 'environment.compose': op('create', {'id': S(), 'environment': R('environment','environment')}, ui='Sets ▸ Plate'),
 'edit.inpaint': op('create', dict(EDIT, mask=D), {'protected': D}, job=True, ui='Canvas ▸ Fix area'),
 'edit.outpaint': op('create', dict(EDIT, expand={'$ref': 'lii-common.v1.schema.json#/$defs/size'}), job=True, ui='Canvas ▸ Extend'),
 'edit.relight': op('create', dict(EDIT, lighting=S()), job=True, ui='Canvas ▸ Relight'),
 'edit.restore': op('create', EDIT, job=True, ui='Canvas ▸ Restore'),
 'edit.matte': op('create', EDIT, job=True, ui='Canvas ▸ Cut out'),
 'edit.denoise': op('create', EDIT, job=True, ui='Canvas ▸ Denoise'),
 'edit.upscale': op('create', dict(EDIT, tiles=R('refinement','tilePlan')), job=True, ui='Export ▸ UHD'),
 'edit.rollback': op('create', {'target': PIN, 'toRevision': I(1)}, ui='History ▸ Restore'),
 'dimensional.handoff': op('create', {'id': S(), 'handoff': R('dimensional','handoff')}, ui='Stage ▸ Send to 3D'),
 'evaluation.run': op('create', {'target': PIN, 'technical': {'enum': ['pass','fail','not_run']}, 'measurements': A(O)}, ui='Review ▸ Check'),
 'evaluation.approve': op('review', {'target': PIN, 'decision': {'enum': ['approved','rejected']}, 'visualSignoff': B}, ui='Review ▸ Approve'),
 'evaluation.correct': op('create', {'candidates': A(O), 'iterations': I(1), 'cost': I(1)}, {'override': S(16)}, ui='Review ▸ Auto-correct'),
 'rights.publish': op('publish', {'target': PIN, 'channel': S(64)}, ui='Publish'),
 'rights.export': op('export', {'targets': A(PIN)}, ui='Export ▸ Package'),
 'model.install': op('models', {'artifact': R('generation','modelArtifact')}, ui='Models ▸ Install from file'),
 'model.verify': op('models', {'modelSet': PIN, 'outcome': {'enum': ['pass','partial','fail']}, 'expiresAt': S(32)}, ui='Models ▸ Probe'),
 'model.activate': op('models', {'modelSet': PIN}, ui='Models ▸ Activate'),
 'model.repair': op('models', {'digest': D}, ui='Models ▸ Repair from file'),
 'model.quarantine': op('models', {'modelSet': PIN, 'reason': S()}, ui='Models ▸ Quarantine'),
 'model.rollback': op('models', {'modelSet': PIN}, ui='Models ▸ Use previous'),
 'training.dataset': op('training', {'id': S(), 'dataset': R('training','dataset')}, ui='Training ▸ Dataset'),
 'training.adapter': op('training', {'id': S(), 'base': PIN, 'dataset': PIN, 'artifact': D}, ui='Training ▸ Register adapter'),
 'training.approve': op('review', {'id': S(), 'decision': {'enum': ['approved','rejected','withdrawn']}}, ui='Training ▸ Approve'),
 'external.edit': op('external', {'consent': S(96), 'confirmation': {'const': 'send-one-edit'}, 'reference': D}, ui='Review & send'),
}
ROLES = {'artist': ['create','reference','export','external'], 'reviewer': ['review'], 'librarian': ['create','publish','export','models','training'], 'agent': ['create']}
# Never available to autonomous mode; guided mode needs confirmed=true or dryRun.
HUMAN_ONLY = ['review','publish','export','models','training','external','reference']

def kaiso(name): a, b = name.split('.'); return 'lii' + a.capitalize() + b[0].upper() + b[1:]

def request_schema(name):
    o = OPS[name]; props = dict(o['req'], **o['opt'])
    return {'type': 'object', 'additionalProperties': False,
            'required': ['operation','requestId','idempotencyKey','actor','mode','dryRun','expectedRevision','args'],
            'properties': {'operation': {'const': name}, 'requestId': S(96), 'idempotencyKey': S(96), 'actor': S(), 'mode': {'enum': ['manual','guided','autonomous']},
                           'dryRun': B, 'confirmed': B, 'expectedRevision': {'anyOf': [I(0), {'type': 'null'}]},
                           'args': {'type': 'object', 'properties': props, 'required': list(o['req']), 'additionalProperties': False}}}
