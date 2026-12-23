"""Build a small standalone worker archive from an explicit public asset allowlist."""

import hashlib, json, sys, zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from film.lightek_runtime import FILES, VERSION

entry = """import hashlib,json,os,sys,tempfile,zipfile
from pathlib import Path
import lightek_runtime as rt
with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(sys.argv[0]) as archive:
    rt.ART=Path(tmp)
    manifest=json.loads(archive.read('manifest.json'))
    if manifest['schema']!=rt.VERSION:raise ValueError('Runtime version mismatch')
    for name in rt.FILES.values():
        data=archive.read('assets/'+name)
        if hashlib.sha256(data).hexdigest()!=manifest['assets'][name]:raise ValueError('Asset changed')
        path=rt.ART/name
        path.parent.mkdir(exist_ok=True,parents=True)
        path.write_bytes(data)
    if sys.argv[1:]==['--self-test']:
        result=rt.worker(dict(schema=rt.VERSION,action='render',shots=[dict(keys=['nia','seat-2-1'],camera='in',grade='warm',seconds=1)]))
        print(rt.VERSION,result['frames'],result['sha256'])
    else:
        rt.server(8791,os.environ.get('LIGHTEK_RUNTIME_TOKEN',''),os.getenv('LIGHTEK_RUNTIME_BIND','127.0.0.1')).serve_forever()
"""


def build(dest):
    assets = {
        path: (root / "web/assets" / path).read_bytes() for path in FILES.values()
    }
    manifest = dict(
        schema=VERSION,
        assets={k: hashlib.sha256(v).hexdigest() for k, v in assets.items()},
    )
    files = {
        "__main__.py": entry,
        "lightek_runtime.py": (root / "film/lightek_runtime.py").read_bytes(),
        "manifest.json": json.dumps(manifest, sort_keys=True),
    }
    files.update({"assets/" + name: raw for name, raw in assets.items()})
    with zipfile.ZipFile(dest, "w") as archive:
        for name, data in sorted(files.items()):
            archive.writestr(
                zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED
            )


if __name__ == "__main__":
    build(Path(sys.argv[1]))
