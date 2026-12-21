"""Store immutable local stage prints with their exact project and commit."""
import base64
import hashlib
import json
from pathlib import Path

DDL = """
CREATE TABLE IF NOT EXISTS lom_prints(
 job TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
 source TEXT NOT NULL REFERENCES commits(id), revision INTEGER NOT NULL,
 receipt TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS prints_project ON lom_prints(project,source);
CREATE TABLE IF NOT EXISTS lom_print_assets(
 job TEXT NOT NULL REFERENCES lom_prints(job), file TEXT NOT NULL,
 digest TEXT NOT NULL REFERENCES assets(digest), PRIMARY KEY(job,file));
"""


def catalog(db):
    rows=db.execute("""SELECT s.schema_id,s.digest,count(p.property) fields,
        count(distinct p.object_type) types FROM lom_schemas s LEFT JOIN lom_properties p
        ON p.schema_id=s.schema_id GROUP BY s.schema_id ORDER BY s.schema_id""")
    return [dict(r) for r in rows]


def archive(engine, folder, meta, allowed):
    with engine.connect() as db:
        if db.execute('SELECT 1 FROM lom_prints WHERE job=?',(meta['job'],)).fetchone():
            return
    receipt=json.loads((folder/'receipt.json').read_text())
    if any(receipt.get(k)!=meta[k] for k in ('job','project','revision','commit')):
        raise ValueError('Print metadata does not match the pinned job.')
    if folder.name!=meta['job'] or folder.is_symlink():
        raise ValueError('Invalid print folder.')
    with engine.connect(True) as db:
        if not db.execute('SELECT 1 FROM commits WHERE id=? AND project=?',
                          (meta['commit'],meta['project'])).fetchone():
            raise ValueError('Missing print source.')
        inserted=db.execute('INSERT OR IGNORE INTO lom_prints(job,project,source,revision,receipt) VALUES(?,?,?,?,?)',
            (meta['job'],meta['project'],meta['commit'],meta['revision'],json.dumps(receipt,allow_nan=False)))
        if not inserted.rowcount:return
        for name in [*receipt['files'],'receipt.json']:
            path=folder/name
            if name not in allowed or path.is_symlink() or not path.is_file():
                raise ValueError('Invalid print asset.')
            payload=path.read_bytes()
            digest=hashlib.sha256(payload).hexdigest()
            db.execute('INSERT OR IGNORE INTO assets VALUES(?,?)',(digest,payload))
            db.execute('INSERT INTO lom_print_assets VALUES(?,?,?)',(meta['job'],name,digest))


def history(db, project):
    rows=db.execute("""SELECT job,source,revision,created,receipt FROM lom_prints
        WHERE project=? ORDER BY rowid DESC LIMIT 30""",(project['id'],))
    return [dict(job=r['job'],source=r['source'],revision=r['revision'],created=r['created'],
                 current=r['source']==project['head'],receipt=json.loads(r['receipt'])) for r in rows]


def artifact(db, project, job, name, allowed):
    if name not in allowed:raise ValueError('Unknown print asset.')
    row=db.execute("""SELECT a.bytes,a.digest FROM lom_prints p JOIN lom_print_assets f ON f.job=p.job
        JOIN assets a ON a.digest=f.digest WHERE p.project=? AND p.job=? AND f.file=?""",
        (project,job,name)).fetchone()
    if not row or hashlib.sha256(row['bytes']).hexdigest()!=row['digest']:
        raise ValueError('Missing or damaged print asset.')
    if len(row['bytes'])>48000000:raise ValueError('Print exceeds playback transfer limit.')
    return dict(file=name,mime=allowed[name],data=base64.b64encode(row['bytes']).decode('ascii'))


def desktop(engine, media, pin, count, ffmpeg):
    """Archive the server's own finished encoder output before temporary cleanup."""
    import shutil
    from uuid import uuid4
    import film_jobs
    from film.lmmi_review import review
    with engine.connect() as db:
        row=engine.project(db,pin['project'])
        engine.expected(row,pin['revision'])
        if row['head']!=pin['commit']:
            raise ValueError('Render source changed.')
        doc=engine.materialize(db,row)
    job=uuid4().hex
    folder=media.parent/job
    folder.mkdir()
    name='master'+media.suffix
    if name not in film_jobs.ARTIFACTS:
        raise ValueError('Unsupported print.')
    metrics=pin.get('metrics',[])
    if not isinstance(metrics,list) or len(metrics)>count or not all(isinstance(m,dict) for m in metrics):
        raise ValueError('Invalid desktop frame measurements.')
    meta=dict(job=job,provider='desktop',mode='clip',project=row['id'],revision=row['revision'],commit=row['head'])
    evidence=review(media,doc,dict(count=count),metrics,ffmpeg)
    receipt=dict(meta,frames=count,files=[name,'metrics.json'],review=evidence)
    (folder/'metrics.json').write_text(json.dumps(metrics,allow_nan=False))
    (folder/'receipt.json').write_text(json.dumps(receipt,allow_nan=False))
    shutil.copyfile(media,folder/name)
    archive(engine,folder,meta,film_jobs.ARTIFACTS)
    return receipt
