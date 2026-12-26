"""Compile a saved screenplay and pin a separate editorial project to its source."""
import json
from pathlib import Path
import shutil
import subprocess

from film.managed import CURRENT, acquire_runtime

ROOT = Path(__file__).resolve().parents[1]
COMPILE = """
import {episodePlan} from './web/episode-plan.mjs';
import fs from 'node:fs';
const input=JSON.parse(fs.readFileSync(0,'utf8'));
try { process.stdout.write(JSON.stringify(episodePlan(input.script,input.title,input.production3D))); }
catch (e) { console.error(e.message); process.exitCode=1; }
"""


def plan(ctx,production3D=False):
    row=ctx['row']
    if row['kind']!='Studio.Project':
        raise ValueError('Choose a saved Studio screenplay.')
    source=ctx['engine'].materialize(ctx['db'],row)
    script=source.get('planning',{}).get('script','')
    with acquire_runtime():
        binary=CURRENT/'bin/node'
        node=str(binary) if binary.is_file() else shutil.which('node')
        if not node:
            raise ValueError('Install the Studio Node runtime before producing an episode.')
        try:
            proc=subprocess.run([node,'--input-type=module','-e',COMPILE],cwd=ROOT,
                input=json.dumps(dict(script=script,title=row['title'],production3D=production3D)),capture_output=True,text=True,timeout=30)
        except subprocess.TimeoutExpired as exc:
            raise ValueError('Screenplay parsing timed out.') from exc
    if proc.returncode:
        raise ValueError(proc.stderr.strip()[-500:] or 'Screenplay compilation failed.')
    compiled=json.loads(proc.stdout)
    if production3D:
        from film.lpi_inputs import review_renderer
        selected=source.get('planning',{}).get('renderer',review_renderer(source))
        if selected not in ('cycles','cycles-core','cycles-host'):
            raise ValueError('Choose a valid episode renderer.')
        compiled['renderer']=selected
    return dict(project=row['id'],revision=row['revision'],commit=row['head'],
                status='studioRenderRequired',**compiled)


def save(engine,request):
    from lom import require
    with engine.connect(True) as db:
        source=engine.project(db,request.get('project'))
        engine.expected(source,request.get('revision'))
        run=request.get('run')
        match=db.execute("""SELECT 1 FROM lom_intelligence_runs r
            JOIN lom_intelligence_versions v ON v.digest=r.version
            WHERE r.id=? AND r.project=? AND r.source=? AND r.revision=?
            AND v.selector='nevaeh.produceEpisode'""",
            (run,source['id'],source['head'],source['revision'])).fetchone()
        require(match,'Episode plan does not belong to this screenplay revision.')
        doc=request.get('document')
        require(isinstance(doc,dict) and doc.get('format')=='lightek.sequence'
                and doc.get('episode') is True and doc.get('productionRun')==run,'Expected the planned episode.')
        clips=doc.get('clips')
        require(isinstance(clips,list) and 3<=len(clips)<=360,'Invalid episode length.')
        total=0
        for clip in clips:
            scene=clip.get('scene') if isinstance(clip,dict) else None
            require(isinstance(scene,dict) and scene.get('format')=='lightek.studio','Missing episode scene.')
            duration=scene.get('duration')
            require(type(duration) in (int,float) and 1<=duration<=60 and clip.get('inFrame')==0
                    and clip.get('outFrame')==round(duration*24),'Invalid episode scene range.')
            total+=clip['outFrame']
        require(total<=3600*24,'Episode exceeds one hour.')
        row=engine.create(db,doc,'Nevaeh episode '+run,origin=source)
        return dict(project=engine.info(row))


def publish_3d(engine,folder,meta):
    """Validate with Studio's own reader before committing an editable derivative."""
    ready=folder/'production.ready'
    cut=folder/('take.ltkstudio' if meta['task'].get('portrait') else 'episode.ltkcut')
    binary=CURRENT/'bin/node'
    check=subprocess.run([str(binary) if binary.is_file() else 'node','--input-type=module','-e',
        """import {readSequence} from './web/sequence.mjs';
        import {readProject} from './web/project.mjs';
        import fs from 'node:fs';
        (process.argv[1].endsWith('.ltkstudio')?readProject:readSequence)(JSON.parse(fs.readFileSync(process.argv[1],'utf8')));""",
        str(cut.resolve())],cwd=ROOT,capture_output=True,text=True,timeout=60)
    if check.returncode:
        raise ValueError('Studio rejected the generated project. '+check.stderr[:700])
    result=json.loads(ready.read_text())
    doc=json.loads(cut.read_text())
    with engine.connect(True) as db:
        row=engine.project(db,meta['project'])
        if (folder/'cancelled').exists():
            return
        origin=dict(id=row['id'],head=meta['commit'])
        label='Nevaeh speaking portrait ' if meta['task'].get('portrait') else 'Nevaeh 3D episode '
        created=engine.create(db,doc,label+meta['job'],origin=origin)
        result['project']=engine.info(created)
        ready.write_text(json.dumps(result))
    ready.replace(folder/'receipt.json')
