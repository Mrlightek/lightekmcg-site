"""Local production originals. Never replace an artist's working revision."""
import gzip
import io
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import uuid

ROOT = Path(__file__).resolve().parent / 'local-productions'
EXTENSIONS = {'.ltkstudio', '.ltkcut', '.ltkseries'}


def production_id(sha):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, 'lightek:production:' + sha))


class _Parts(io.RawIOBase):
    """Expose consecutive shelf parts as one forward-only stream."""
    def __init__(self, paths):
        self.paths = iter(paths)
        self.current = None

    def readable(self):
        return True

    def readinto(self, buffer):
        if not buffer:
            return 0
        while True:
            if self.current is None:
                path = next(self.paths, None)
                if path is None:
                    return 0
                self.current = path.open('rb')
            count = self.current.readinto(buffer)
            if count:
                return count
            self.current.close()
            self.current = None

    def close(self):
        if self.current is not None:
            self.current.close()
        super().close()


@contextmanager
def original_stream(root, sha):
    path = root / (sha + '.gz')
    if path.is_file():
        with gzip.open(path) as stream:
            yield stream
        return
    paths = sorted((root / 'parts').glob(path.name + '.[0-9][0-9]'))
    if not paths or any(p.name != f'{path.name}.{i:02d}' for i,p in enumerate(paths)):
        raise ValueError('Missing Studio original or incomplete parts: ' + sha)
    with io.BufferedReader(_Parts(paths)) as joined:
        with gzip.GzipFile(fileobj=joined, mode='rb') as stream:
            yield stream


def pack(paths, root=ROOT):
    """Build an offline source collection from complete portable documents."""
    from lom import check_document, FORMATS
    root.mkdir(exist_ok=True, parents=True)
    index = catalog(root)
    for path in paths:
        if path.suffix not in EXTENSIONS:
            continue
        data = path.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        key = production_id(sha)
        if key in index and (root / (sha + '.gz')).exists():
            continue
        doc = json.loads(data)
        check_document(doc)
        index[key] = dict(id=key, sha=sha, kind=FORMATS[doc['format']],
                          title=doc.get('title') or path.stem, label=path.stem)
        dest = root / (sha + '.gz')
        if not dest.exists():
            tmp = dest.with_suffix('.tmp')
            tmp.write_bytes(gzip.compress(data, compresslevel=3, mtime=0))
            tmp.replace(dest)
    temp = root / 'index.tmp'
    temp.write_text(json.dumps(index, indent=2, ensure_ascii=False), encoding='utf8')
    temp.replace(root / 'index.json')


def catalog(root=ROOT):
    index = root / 'index.json'
    return json.loads(index.read_text(encoding='utf8')) if index.exists() else {}


def install(engine, key, root=ROOT):
    from lom import require, LIMIT
    entry = catalog(root).get(key)
    require(entry is not None, 'Unknown Studio original.')
    sha = entry['sha']
    require(len(sha)==64 and all(c in '0123456789abcdef' for c in sha)
            and key == production_id(sha), 'Invalid Studio original identity.')
    with engine.connect() as db:
        if db.execute('SELECT 1 FROM projects WHERE id=?',(key,)).fetchone():
            return engine.info(engine.project(db,key))
    with original_stream(root, sha) as stream:
        data = stream.read(LIMIT+1)
    require(len(data)<=LIMIT and hashlib.sha256(data).hexdigest()==sha,
            'Studio original failed its integrity check.')
    doc = json.loads(data)
    for actor in doc.get('stage3d',{}).get('objects',[]):
        tags = entry.get('characterTypes',{})
        if actor['id'] in tags:
            actor.setdefault('characterType',tags[actor['id']])
    with engine.connect(True) as db:
        if not db.execute('SELECT 1 FROM projects WHERE id=?',(key,)).fetchone():
            engine.create(db,doc,'Original production · '+entry['label'],ident=key)
        return engine.info(engine.project(db,key))


def retain(engine, path):
    """Record a generator output directly in the local library, even outside the UI."""
    from lom import check_document, require
    data = path.read_bytes()
    doc = json.loads(data)
    require(path.suffix in EXTENSIONS and doc.get('format') in
            ('lightek.studio','lightek.sequence','lightek.series'), 'Expected a production.')
    check_document(doc)
    key = production_id(hashlib.sha256(data).hexdigest())
    with engine.connect(True) as db:
        if not db.execute('SELECT 1 FROM projects WHERE id=?',(key,)).fetchone():
            engine.create(db,doc,'Generated production · '+path.stem,ident=key)
        return engine.info(engine.project(db,key))


def populate(engine, stop, root=ROOT):
    """Resumable first-run indexing. A bad original must not block local editing."""
    import logging
    import sqlite3
    try:
        originals = catalog(root)
        if not originals:
            return
        with engine.connect() as db:
            present = {r[0] for r in db.execute('SELECT id FROM projects')}
    except (OSError,ValueError,sqlite3.Error):
        logging.exception('Could not read local Studio originals')
        return
    for key in originals:
        if stop.is_set():
            break
        if key in present:
            continue
        try:
            install(engine,key,root)
        except (OSError,ValueError,sqlite3.Error,EOFError):
            logging.exception('Unable to index Studio original %s',key)


if __name__ == '__main__':
    import argparse
    import lom
    parser = argparse.ArgumentParser(description='Save generated productions in the current local Studio workspace.')
    parser.add_argument('--pack',action='store_true',help='Also include sources in the local application build')
    parser.add_argument('paths',nargs='+',type=Path)
    args = parser.parse_args()
    for path in args.paths:
        print(json.dumps(retain(lom.Engine(),path)))
    if args.pack:
        pack(args.paths)


# Local editions keep their project identities across installations. Resolve
# commit pins on this machine because revision IDs belong to the local store.
VERANDA = {
    '89ae5259-68cb-4201-bebc-e5cf2bac58ce': 'cadence',
    # IDs remain stable across local installations.
    '4c04c69b-daff-4dab-a6ac-44c3080ff777': 'island_dawn',
    '39e503ef-fa22-46fb-b357-3add077207bc': 'blue_hour',
    '84c72504-f0b0-452d-a288-ac9fa4017d38': 'mas_night',
    '802e27ae-1c20-44df-aa05-841f74fb2073': 'three_styles',
    '3ac08232-7964-43d7-9498-b4c85c04853b': 'motion_links',
    '94f64535-ccb5-4305-9f92-72556fcbd947': 'instrumental',
    'ed627be7-6d73-45c5-a218-c837459509a1': 'spoken',
    'a4a16339-d313-4d71-b116-77707f51af7e': 'darling',
    '02765eb1-7bf9-4b77-8d3b-468b726dbc11': 'remembered',
    '80cba66d-bf43-4e4c-aa8e-0597ab5c222c': 'concert',
    'f0c1146c-8587-4bc4-9781-2e5ed87ce182': 'granny_amber',
    '107fe63b-267e-4bbd-997a-b53178bdf500': 'refrain',
    '7f59f53f-34ac-4000-9400-9af403f24b67': 'performance_mix',
    '6433f267-f7d6-4939-942e-19117fb13930': 'intelligence',
    '49881b43-127e-4036-8ab1-e99fc95a36ac': 'multimedia',
}


def veranda_originals():
    for key, name in VERANDA.items():
        title = 'Granny · Veranda · ' + name.replace('_', ' ').title()
        if name=='motion_links':title='Granny · A Familiar Tune · Linked performance'
        if name=='instrumental':title='Granny · A Familiar Tune · LMMI production'
        if name=='spoken':title='Granny · A Familiar Tune · Spoken dialogue'
        if name=='darling':title='Granny · A Familiar Tune · Come nah, darling'
        if name=='cadence':title='Granny · Cadence · Veranda solo'
        if name=='remembered':title='Granny · Remembered · Veranda solo'
        if name=='concert':title='Granny · Veranda concert'
        if name=='granny_amber':title='Granny · Remember This One? · Amber'
        if name=='refrain':title='Granny · Remember This One?'
        if name=='performance_mix':title='Granny · A Familiar Tune · Veranda performance'
        if name=='intelligence':title='Granny · A Familiar Tune · Production intelligence'
        if name=='multimedia':title='Granny · Trinidad cadence study'
        yield dict(id=key, title=title, label=title,
                   kind='Editorial.Sequence' if name=='three_styles' else 'Studio.Project')


def install_veranda(engine, key, root=ROOT):
    from nevaeh_director import veranda_programs
    from lom_procedure import evaluate, Parser, source_code, VERSION
    with engine.connect() as db:
        if db.execute('SELECT 1 FROM projects WHERE id=?',(key,)).fetchone():
            return engine.info(engine.project(db,key))
    motion=VERANDA[key]=='motion_links'
    multimedia=VERANDA[key] in ('cadence','remembered','concert','granny_amber','refrain','performance_mix','intelligence','multimedia','instrumental','spoken','darling')
    if multimedia:
        source=install_veranda(engine,next(k for k,v in VERANDA.items() if v=='motion_links'),root)
    else:
        source=install(engine,'93d19cb8-50c9-5d43-8f4b-7c1f9e54b162',root)
    with engine.connect() as db:
        first = db.execute('SELECT id FROM commits WHERE project=? AND parent IS NULL',
                           (source['id'],)).fetchone()
        if not first:
            raise ValueError('Missing original Granny revision.')
        source['head']=first[0]
        takes=[]
        if multimedia:
            filename={'cadence':'granny-cadence.kaiso','remembered':'granny-remembered.kaiso','concert':'granny-concert.kaiso','granny_amber':'granny-amber.kaiso','refrain':'granny-refrain.kaiso','performance_mix':'granny-veranda-mix.kaiso','intelligence':'granny-intelligence.kaiso','darling':'granny-darling.kaiso','multimedia':'granny-production.kaiso','spoken':'granny-spoken.kaiso','instrumental':'granny-score.kaiso'}[VERANDA[key]]
            template=(Path(__file__).parent/'schemas'/filename).read_text(encoding='utf8')
            programs=[(VERANDA[key],template.replace('@revision@',source['head']))]
        else:
            programs=[('motion_links',motion_program(source))] if motion else veranda_programs(source)
        for name, program in programs:
            if name not in VERANDA.values() or VERANDA[key] not in (name,'three_styles'):
                continue
            if motion:
                from lom_members import index
                bindings=index(engine.materialize(db,engine.project(db,source['id']),source['head']))
            else:bindings={}
            doc, graph, trace=evaluate(engine,db,Parser(program,bindings).parse())
            for step in trace:
                step.pop('cacheHit',None)
            doc['lomComposition']=dict(version=VERSION,graph=graph,program=source_code(graph),trace=trace)
            takes.append(dict(id=name,name=name.replace('_',' ').title(),scene=doc,
                              inFrame=0,outFrame=round(doc['duration']*24)))
    if VERANDA[key]=='three_styles':
        if len(takes)!=3:
            raise ValueError('Missing veranda production style.')
        result=dict(format='lightek.sequence',version=1,title='Granny · Veranda · Three Styles',clips=takes)
    else:
        if len(takes)!=1:
            raise ValueError('Missing veranda production style.')
        result=takes[0]['scene']
    with engine.connect(True) as db:
        if not db.execute('SELECT 1 FROM projects WHERE id=?',(key,)).fetchone():
            engine.create(db,result,'Studio original · Veranda',origin=source,ident=key)
        return engine.info(engine.project(db,key))


def motion_program(source):
    from nevaeh_director import veranda_programs
    program=dict(veranda_programs(source))['island_dawn']
    return program[:program.index('    let film =')]+"""    let turn = Granny.frames.link(yawHead: Granny.frames.faceCheekLift, scale: 4)
    let tilt = Granny.frames.link(rollHead: Granny.frames.yawHead, scale: -0.5)
    let smile = Granny.frames.link(faceSmileLift: Granny.frames.faceCheekLift, scale: 0.75)
    let film = smile.output(title: "Granny · A Familiar Tune · Linked performance")
    return film
}"""
