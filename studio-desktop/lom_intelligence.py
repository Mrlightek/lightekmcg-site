"""Versioned, local, scoped intelligence calls shared by Kaiso and Nevaeh."""
import hashlib
import json
import math
import statistics
import uuid

import lom_site_brain
import lom_lci
import lom_multimedia
import lom_realism
import lom_styles
from lightek_intelligence.store import WorkflowStore, default_workflow_path

DDL = """
CREATE TABLE IF NOT EXISTS lom_intelligence_versions(
 digest TEXT PRIMARY KEY, selector TEXT NOT NULL, definition TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lom_intelligence_runs(
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
 source TEXT NOT NULL REFERENCES commits(id), revision INTEGER NOT NULL,
 version TEXT NOT NULL REFERENCES lom_intelligence_versions(digest),
 input_digest TEXT NOT NULL, result_digest TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS lom_direction_jobs(
 run TEXT PRIMARY KEY REFERENCES lom_intelligence_runs(id) ON DELETE CASCADE, job TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS lom_intelligence_evidence(
 job TEXT PRIMARY KEY REFERENCES lom_prints(job), run TEXT NOT NULL REFERENCES lom_intelligence_runs(id),
 observation TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS intelligence_project ON lom_intelligence_runs(project,source);
"""


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)


def digest(value):
    return hashlib.sha256(encode(value).encode()).hexdigest()


def check(condition, message):
    if not condition:
        raise ValueError(message)


DEFINITIONS = {}
HANDLERS = {}


def capability(selector, description, *, examples=None, requires=(), schemas=()):
    def bind(fn):
        values = examples or {}
        arguments = ', '.join(k + ': ' + encode(v) for k, v in values.items())
        spec = dict(selector=selector, intelligence=selector.split('.')[0], version=1,
                    description=description, parameters=values, requires=list(requires),
                    schemas=list(schemas), scope='localAnalysis',
                    program='Nevaeh.' + selector.removeprefix('nevaeh.') + '(' + arguments + ')')
        check(selector not in DEFINITIONS, 'Duplicate intelligence selector')
        DEFINITIONS[selector] = spec
        HANDLERS[selector] = fn
        return fn
    return bind


@capability('li.workflow', 'Read the local LI workflow head and proposal count.')
def workflow(ctx):
    path = default_workflow_path()
    if not path.is_file():
        return dict(status='unavailable', reason='No local LI workflow database')
    with WorkflowStore(path, uri=path.resolve().as_uri()+'?mode=ro') as store:
        return dict(commit=store.main()['commit'], proposals=len(store.proposals()))


@capability('lti.gcd', 'Greatest common divisor of two nonnegative integers.',
            examples=dict(a=1280, b=720))
def gcd(ctx, a, b):
    return dict(divisor=math.gcd(a, b))


@capability('lsi.energy', 'Estimate watt-hours from constant power and elapsed seconds.',
            examples=dict(watts=45.0, seconds=6.0))
def energy(ctx, watts, seconds):
    return dict(wattHours=watts*seconds/3600)


@capability('lmi.adEstimate', 'Local scenario using supplied impressions and CPM in cents. No account access.',
            examples=dict(impressions=10000, cpmCents=400))
def ads(ctx, impressions, cpmCents):
    return dict(grossCents=(impressions*cpmCents+500)//1000)


@capability('lfi.cashFlow', 'Local scenario in cents using supplied amounts. No ledger access.',
            examples=dict(opening=50000, receipts=4000, expenses=6000))
def cash(ctx, opening, receipts, expenses):
    return dict(closing=opening+receipts-expenses)


@capability('lrsi.compare', 'Compare positive elapsed times in milliseconds by median. No promotion.',
            examples=dict(baseline=[42,43,44], candidate=[37,39,38]))
def compare(ctx, baseline, candidate):
    a, b = map(statistics.median, (baseline, candidate))
    return dict(baselineMs=a, candidateMs=b, speedup=a/b)


@capability('lci.review', 'Match saved LCI records to profiles offline. No changes or approvals.',
            schemas=(lom_lci.VERSION,))
def security(ctx):
    records = ctx['doc'].get('lci', {}).get('records', [])
    return dict(records=len(records), profiles=lom_lci.review(records),
                suggestions=lom_lci.discover(records))


@capability('lom.cast', 'Inspect cast and production style selection.',
            schemas=(lom_realism.VERSION, lom_realism.STYLES['schema'], lom_styles.VERSION))
def cast(ctx):
    doc = ctx['doc']
    actors = list(doc.get('actors', []))
    actors.extend(o for o in doc.get('stage3d', {}).get('objects', [])
                  if o.get('kind') == 'character' and o.get('rig'))
    return dict(actors=sorted({a['name'] for a in actors if a.get('name')}),
                suggestedStyle=lom_styles.automatic(doc))


@capability('lmmi.inspect', 'Validate the saved multimedia plan and list processor nodes.',
            schemas=(lom_multimedia.VERSION,))
def inspect(ctx):
    doc = ctx['doc']
    if 'lmmi' not in doc:
        return dict(status='unavailable', reason='No saved multimedia plan')
    lom_multimedia.validate(doc)
    rows = doc['lmmi']['specifications']
    return dict(nodes=len(rows), processors=sorted({r['kind'] for r in rows}))


@capability('lmmi.review', 'Review the latest clip for this exact revision. Creative checks need evidence.',
            requires=('lmmi.inspect',))
def review(ctx):
    row = ctx['row']
    prints = ctx['db'].execute("""SELECT receipt FROM lom_prints
        WHERE project=? AND source=? AND revision=? ORDER BY rowid DESC""",
        (row['id'], row['head'], row['revision']))
    for record in prints:
        receipt = json.loads(record[0])
        if receipt.get('mode') == 'clip':
            break
    else:
        receipt = {}
    tech=receipt.get('review') or {'status':'unverified'}
    return dict(job=receipt.get('job'), technical=tech,
                creative={k:tech.get('performance',{}).get(k,'unverified') for k in ('mouthClosure','gazeLead','sungPitch',
                                                   'voiceBedBalance','breath','nativeListener')},
                releaseApproved=False)


@capability('nevaeh.production', 'Combine cast, multimedia validation, render evidence and offline security context.',
            requires=('lom.cast','lmmi.inspect','lmmi.review','lci.review'))
def production(ctx):
    return dict(ctx['results'])


@capability('nevaeh.scenario', 'Estimate closing cash including projected advertising receipts in cents.',
            examples=dict(opening=50000, impressions=10000, cpmCents=400, expenses=6000),
            requires=('lmi.adEstimate','lfi.cashFlow'))
def scenario(ctx, opening, impressions, cpmCents, expenses):
    return dict(adCents=ctx['results']['lmi.adEstimate']['grossCents'],
                **ctx['results']['lfi.cashFlow'])


@capability('lmmi.buildCrown', 'Create the editable Crown portrait from the Studio design recipe. No reference pixels are used.',
            examples=dict(seed=274,key=.91,rim=.9,curl=1.0))
def build_crown(ctx,seed,key,rim,curl):
    from film.tool_workshop import portrait
    return portrait(dict(seed=seed,key=key,rim=rim,curl=curl))


@capability('lmmi.toolChain', 'Compile numbered LMMI examples into a local training plan. Numbers start at one.',
            examples=dict(tools=[2,3,14,42,43]))
def tool_chain(ctx,tools):
    from film.tool_workshop import sample_chain
    return sample_chain(tools)


@capability('lsi.filmHost', 'Check local architecture, OS and free space against the film profile.')
def film_host(ctx):
    import film_jobs
    from film import vm_transport
    selected=vm_transport.selection()
    if selected["configured"]:
        try:
            reply=film_jobs.action(ctx["engine"],dict(action="filmInventory"))
            return dict(**selected,compatible=False,connection="connected",executionTarget=reply["executionTarget"])
        except (OSError,ValueError):
            return dict(**selected,compatible=False,connection="unavailable")
    from film.engine_registry import machine
    return machine()


@capability('lti.filmRecovery', 'Read the latest maintenance checks and calculate the dependency repair order.')
def film_recovery(ctx):
    from film import vm_transport
    selected=vm_transport.selection()
    if selected["configured"]:
        return dict(status="guestVerificationRequired",total=14,plan=[],provider=selected["provider"])
    from film.engine_registry import diagnostics
    return diagnostics()


@capability('nevaeh.filmHealth', 'Explain the latest film checks and local recovery options.',
            requires=('lsi.filmHost','lti.filmRecovery'))
def film_health(ctx):
    host = ctx['results']['lsi.filmHost']
    report = ctx['results']['lti.filmRecovery']
    if host.get("provider")=="cloud-os-utm":
        return dict(host=host,lastBuild=report,automaticRepair=host.get("autoRepair",False) and host.get("connection")=="connected",nextStep="verifyGuest" if host.get("connection")=="connected" else "diagnoseGuestConnection")
    return dict(host=host, lastBuild=report, automaticRepair=host['compatible'] and bool(report['plan']),
                nextStep='repair' if host['compatible'] and report['plan'] else 'diagnose')


@capability('lmmi.nativeTools', 'Probe the installed native film libraries and their actual versions.')
def native_tools(ctx):
    import film_jobs,subprocess
    try:
        return film_jobs.action(ctx['engine'],dict(action='filmInventory'))
    except (ValueError,OSError,subprocess.TimeoutExpired):
        return dict(status='unavailable',reason='Check the Studio film runtime')


@capability('lmmi.verifyNativeTools', 'Execute the fourteen native film probes on the selected provider and store observed evidence.')
def verify_native_tools(ctx):
    import film_jobs
    return film_jobs.action(ctx['engine'],dict(action='filmInventory',verify=True))


@capability('lmmi.filmTool', 'Check a native tool or evaluate a geometry, pose or physics exercise.',
            examples=dict(tool=1,amount=.5),requires=('lmmi.nativeTools',))
def film_tool(ctx,tool,amount):
    from film.tool_workshop import native_exercise
    return native_exercise(ctx['results']['lmmi.nativeTools'].get('engines',{}),tool,amount)


@capability('lmmi.toolLibrary', 'Discover live Kaiso operations, multimedia bindings and the material workflow.')
def tool_library(ctx):
    from film.material_tools import library
    return library()


@capability('lmmi.bakeTexture', 'Extract a reusable material from a zero-based reference and layer.',
            examples=dict(index=0,layer=0),requires=('lmmi.referenceLook',),schemas=(lom_multimedia.VERSION,))
def bake_texture(ctx,index,layer):
    from film.material_tools import bake
    look=ctx['results']['lmmi.referenceLook']
    if 'chibiRig' not in look:
        return look
    return bake(look,index,layer)


@capability('lmmi.transferTexture', 'Preview material transfer between compatible layers, without changing either look.',
            examples=dict(index=0,layer=8,target=3,part=6,tint=0.35),
            requires=('lmmi.bakeTexture',),schemas=(lom_multimedia.VERSION,))
def transfer_texture(ctx,index,layer,target,part,tint):
    from film.material_tools import transfer
    texture=ctx['results']['lmmi.bakeTexture']
    if 'detail' not in texture:
        return texture
    return transfer(texture,reference_look(ctx,target),part,tint)


@capability('lmmi.referenceLook', 'Compile a saved reference and its region guides into editable still layers. Index starts at zero.',
            examples=dict(index=0),schemas=(lom_multimedia.VERSION,))
def reference_look(ctx,index):
    from film.looks import build
    doc=ctx['doc']
    if not isinstance(doc.get('surfaces'),list) or not doc['surfaces']:
        return dict(status='unavailable',reason='Choose a project with reference artwork.')
    return doc.get('lookStudies',{}).get(str(index)) or build(doc,index)


def register_processor(name):
    kind = 'LMMI.' + name + 'Intelligence'
    @capability('lmmi.'+name.lower(), 'Read validated '+name.lower()+' controls for the Studio renderer.',
                requires=('lmmi.inspect',))
    def controls(ctx):
        rows = ctx['doc'].get('lmmi', {}).get('specifications', [])
        return dict(method='lmmi'+name+'Intelligence',
                    bindings=[r for r in rows if r['kind']==kind])


for processor in ('Vocal', 'Acoustic', 'Musical', 'Visual', 'Production'):
    register_processor(processor)


@capability('lci.capabilities', 'List registered security operations and their existing permission gates.')
def gates(ctx):
    from lci_engines import CAPS, LOCAL
    return dict(operations=[dict(id=k, permission=v['required_permission'],
                                 localReview=k in LOCAL, service='lciAuthorize')
                            for k,v in sorted(CAPS.items())])


@capability('li.evidence', 'Read prior technical observations for this exact project revision.')
def evidence(ctx):
    row = ctx['row']
    rows = ctx['db'].execute("""SELECT e.job,e.observation,r.created FROM lom_intelligence_evidence e
        JOIN lom_intelligence_runs r ON e.run=r.id
        WHERE r.project=? AND r.source=? AND r.revision=? ORDER BY e.rowid DESC LIMIT 30""",
        (row['id'],row['head'],row['revision']))
    return dict(observations=[dict(job=r[0],technical=json.loads(r[1]),created=r[2]) for r in rows])


@capability('lmmi.render', 'Render the saved LMMI stage clip through Studio.',
            requires=('lmmi.inspect',))
def render(ctx):
    import sys
    row = ctx['row']
    check('lmmi' in ctx['doc'] and ctx['doc'].get('stage3d'), 'Choose an LMMI stage production.')
    if ctx['desktop'] or sys.platform=='darwin':
        return dict(status='desktopRequired', project=row['id'], revision=row['revision'], head=row['head'])
    return ctx['engine'].action(dict(action='filmStart', project=row['id'], revision=row['revision'],
                                     mode='clip', provider='stage', time=min(2,ctx['doc']['duration'])))


@capability('lmmi.job', 'Read the status of a stage job for this saved revision.',
            examples=dict(job='JOB_ID'))
def progress(ctx, job):
    import film_jobs
    row = ctx['row']
    request = dict(action='filmJob',project=row['id'],job=job)
    meta = film_jobs.metadata(film_jobs.folder_for(ctx['engine'], request))
    check(meta['project']==row['id'] and meta['commit']==row['head'] and
          meta['revision']==row['revision'] and meta.get('provider')=='stage', 'Unrelated stage job.')
    return ctx['engine'].action(request)


@capability('lci.runApproved', 'Run the independently approved offline review. Supply a separate local grant.',
            examples=dict(requestId='APPROVED_REQUEST_ID'))
def approved(ctx, requestId):
    import lci_service
    row = ctx['row']
    return lci_service.handle(ctx['engine'], dict(operation='run',project=row['id'],
        revision=row['revision'],requestId=requestId,credential=ctx['grant']))


@capability('nevaeh.produceEpisode', 'Compile a saved screenplay, create an editable episode and render it in Studio.')
def produce_episode(ctx):
    from film.episode import plan
    return plan(ctx)


for key in ('nevaeh.produceEpisode','lmmi.render','lmmi.job','lci.runApproved'):
    DEFINITIONS[key]['scope']='savedOperation'


def register_site(selector, contract):
    capability_id, description, example = contract
    @capability(selector, description, examples=example)
    def remote(ctx, **values):
        return lom_site_brain.invoke(selector, values)
    DEFINITIONS[selector].update(scope='authenticatedSite', capability=capability_id,
        permission='money' if capability_id.startswith('money.') else 'site')


for selector, contract in lom_site_brain.CALLS.items():
    register_site(selector, contract)


def versions():
    resolved = {}
    def visit(key, stack):
        check(key in DEFINITIONS and key not in stack, 'Invalid intelligence dependency')
        if key not in resolved:
            spec = DEFINITIONS[key]
            deps = {k:visit(k, stack+[key]) for k in spec['requires']}
            data = dict(spec, dependencies=deps)
            resolved[key] = dict(data, digest=digest(data))
        return resolved[key]['digest']
    for key in DEFINITIONS:
        visit(key, [])
    return resolved


import lom_lpi
DDL+=lom_lpi.DDL
lom_lpi.bind(capability,DEFINITIONS)
from film import direction
direction.register(capability, DEFINITIONS)

ACTIVE = versions()


def register(db):
    lom_lpi.register(db)
    for key, spec in ACTIVE.items():
        if not db.execute('SELECT 1 FROM lom_intelligence_versions WHERE digest=?',
                          (spec['digest'],)).fetchone():
            db.execute('INSERT OR IGNORE INTO lom_intelligence_versions VALUES(?,?,?)',
                       (spec['digest'], key, encode(spec)))


def catalog(db):
    installed = {r[0] for r in db.execute('SELECT schema_id FROM lom_schemas')}
    items = []
    for key, spec in ACTIVE.items():
        row = db.execute('SELECT definition FROM lom_intelligence_versions WHERE digest=? AND selector=?',
                         (spec['digest'], key)).fetchone()
        check(row and row[0] == encode(spec), 'Intelligence definition mismatch')
        entry = json.loads(row[0])
        check(installed.issuperset(entry['schemas']), 'Missing required intelligence schema')
        if key in lom_site_brain.CALLS:
            try:
                lom_site_brain.session()
                entry['connection']='configured'
            except ValueError:
                entry['connection']='disconnected'
        if key == 'li.workflow':
            entry['workflowPresent'] = default_workflow_path().is_file()
        items.append(entry)
    return items


def parse(source):
    from lom_procedure import Parser
    p = Parser(source)
    p.keyword('Nevaeh')
    p.token('.')
    domain = p.ident()
    selector = domain+'.'+p.ident() if p.accept('.') else 'nevaeh.'+domain
    p.token('(')
    args = {}
    if not p.accept(')'):
        while True:
            name = p.ident()
            check(name not in args, 'Duplicate argument')
            p.token(':')
            args[name] = p.value()
            if p.accept(')'):
                break
            p.token(',')
    p.ws()
    check(p.i == len(source), 'Expected one intelligence expression')
    return selector, args


def validate(args, spec):
    expected = spec['parameters']
    check(type(args) is dict and args.keys() == expected.keys(), 'Expected '+spec['program'])
    if spec['scope'] in ('authenticatedSite','savedOperation'):
        for name, value in args.items():
            example = expected[name]
            check(type(value) is type(example) or
                  (type(example) in (int,float) and type(value) in (int,float)),
                  'Invalid '+name)
        return
    for name, example in expected.items():
        v = args[name]
        if type(example) is list:
            valid = type(v) is list and 0 < len(v) <= 1024 and all(
                type(x) in (int,float) and 1e-9 <= x <= 1e12 for x in v)
        else:
            valid = type(v) in ((int,float) if type(example) is float else (int,)) and 0 <= v <= 10**12
        check(valid, 'Invalid '+name)


# A derived input names both its producer and the exact returned field.
BINDINGS = {
    ("nevaeh.scenario", "lfi.cashFlow", "receipts"): ("lmi.adEstimate", "grossCents")
}


def requirements(specs, goal, args):
    """Compile the entire call graph before invoking even the first handler."""
    steps, active, resolved = [], set(), {}

    def visit(name, values, bindings):
        check(name in specs and name in HANDLERS, "Missing capability " + name)
        check(name not in active, "Circular prerequisite at " + name)
        if name in resolved:
            check(resolved[name] == (values, bindings), "Conflicting inputs for " + name)
            return
        spec = specs[name]
        check(spec.get("connection") != "disconnected", "Connect the site before " + name)
        validate({**values, **{k: spec["parameters"][k] for k in bindings}}, spec)
        active.add(name)
        for dep in spec["requires"]:
            check(dep in specs and spec["dependencies"].get(dep) == specs[dep]["digest"],
                  "Missing or stale prerequisite " + dep)
            inputs, links = {}, {}
            for field in specs[dep]["parameters"]:
                link = BINDINGS.get((name, dep, field))
                if link:
                    check(link[0] in resolved, "Missing producer " + link[0])
                    links[field] = link
                elif field in values:
                    inputs[field] = values[field]
                elif field in bindings:
                    links[field] = bindings[field]
                else:
                    raise ValueError("Supply " + field + " for " + dep)
            visit(dep, inputs, links)
        active.remove(name)
        resolved[name] = (values, bindings)
        steps.append((name, values, bindings))

    visit(goal, args, {})
    return steps


def inspect_inputs(ctx, specs, steps):
    report = []
    for name, values, links in steps:
        entry = specs[name]
        item = dict(selector=name, requires=entry["requires"], inputs=list(entry["parameters"]),
                    derived=links, schemas=entry["schemas"])
        if entry["schemas"] or entry.get("engine") or name in ("nevaeh.directFilm", "lpi.execute"):
            if "doc" not in ctx:
                ctx["doc"] = ctx["engine"].materialize(ctx["db"], ctx["row"])
        probe = entry.get("operation") if entry.get("engine") else None
        if name == "lpi.execute":
            cap = next((c for c in lom_lpi.CAP.values() if c["kaiso"] == values["operation"]), None)
            check(cap is not None, "Unknown production operation")
            adapter = lom_lpi.adapter(cap["id"])
            check(adapter in specs, "No independent film adapter for this operation")
            probe = specs[adapter].get("operation")
        if name == "nevaeh.directFilm":
            probe = "direct"
            check(values["look"] == "auto" or values["look"] in direction.LOOKS, "Choose a valid look")
            check(values["mode"] in ("clip", "still") and
                  (values["mode"] == "still" or ctx["doc"].get("duration", 0) <= 15),
                  "Choose a still or a clip up to 15 seconds.")
        if probe:
            item["target"] = direction.resolve_source(ctx["doc"], probe, values.get("target", "auto"))
        if name in ("lpi.runRecipe", "lpi.renderMaster"):
            recipe = values["recipe"]
            check(recipe in lom_lpi.REC, "Choose a registered recipe")
            item["production"] = lom_lpi.source_plan(ctx["doc"], lom_lpi.REC[recipe])
        report.append(item)
    return report


def action(engine, request):
    history = request['action'] == 'intelligenceHistory'
    with engine.connect() as db:
        row = engine.project(db, request.get('project'))
        engine.expected(row, request.get('revision'))
        if history:
            runs = db.execute("""SELECT r.*,v.selector,d.job FROM lom_intelligence_runs r
                LEFT JOIN lom_direction_jobs d ON d.run=r.id
                JOIN lom_intelligence_versions v ON r.version=v.digest
                WHERE r.project=? ORDER BY r.rowid DESC LIMIT 50""", (row['id'],))
            return dict(runs=[dict(r) for r in runs])
        if 'program' in request:
            check('selector' not in request and 'arguments' not in request, 'Choose one call format')
            key, args = parse(request['program'])
        else:
            key, args = request.get('selector'), request.get('arguments', {})
        specs = {s['selector']:s for s in catalog(db)}
        check(type(key) is str and key in specs, 'Unknown intelligence capability')
        spec = specs[key]
        check(request.get('version', spec['digest']) == spec['digest'], 'Stale intelligence version')
        validate(args, spec)
        ctx = dict(db=db, row=row, results={}, engine=engine, grant=request.get('grant'),
                   desktop=request.get('desktop') is True)
        steps = requirements(specs, key, args)
        report = inspect_inputs(ctx, specs, steps)
        if request.get("inspectInputs") is True:
            return dict(selector=key, revision=row["revision"], steps=report)
        for name, values, links in steps:
            params = dict(values)
            for field, (source, output) in links.items():
                produced = ctx["results"][source]
                check(isinstance(produced, dict) and output in produced, source + " did not produce " + output)
                params[field] = produced[output]
            validate(params, specs[name])
            ctx["results"][name] = HANDLERS[name](ctx, **params)
        result = ctx["results"][key]
    with engine.connect(True) as db:
        current = engine.project(db, row['id'])
        engine.expected(current, row['revision'])
        check(current['head'] == row['head'], 'Source changed during analysis')
        run = uuid.uuid4().hex
        db.execute('INSERT INTO lom_intelligence_runs VALUES(?,?,?,?,?,?,?,CURRENT_TIMESTAMP)',
                   (run,row['id'],row['head'],row['revision'],spec['digest'],digest(args),digest(result)))
        if key.startswith('film.') or key in ('lpi.renderMaster','lpi.runRecipe','lpi.execute','lpi.identityReview','lpi.portrait','lpi.uhdReview','nevaeh.directFilm','nevaeh.produce3D','nevaeh.createHuman','nevaeh.refinePortrait'):
            db.execute('INSERT INTO lom_direction_jobs VALUES(?,?)',(run,result['job']))
        if key in ('lpi.renderMaster','lpi.runRecipe','lpi.identityReview','lpi.execute','lpi.portrait','lpi.uhdReview','nevaeh.filmResult') and result.get('task',{}).get('lpi'):
            lom_lpi.record_job(db,run,result)
            if key=='nevaeh.filmResult':
                lom_lpi.remember_job(db,engine,result)
        if key=='lpi.plan':
            lom_lpi.record_plan(db,run,result)
        if key=='lpi.assess':
            lom_lpi.record_assessment(db,run,result)
        observation = ctx['results'].get('lmmi.review', {})
        if observation.get('job'):
            db.execute('INSERT OR IGNORE INTO lom_intelligence_evidence VALUES(?,?,?)',
                       (observation['job'],run,encode(observation['technical'])))
        return dict(run=run, selector=key, version=spec['digest'], result=result)

