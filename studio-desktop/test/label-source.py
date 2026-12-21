from pathlib import Path
from tempfile import TemporaryDirectory
import json,os,shutil,base64,hashlib
import lom_music_label
root=Path(__file__).resolve().parents[1]/'web/assets/label'
with TemporaryDirectory() as tmp:
    folder=Path(tmp)
    os.environ.update(LIGHTEK_BUNDLED_LABEL=tmp,LIGHTEK_MUSIC_LIBRARY=str(folder/'local'))
    doc=json.loads((root/'catalog.json').read_text())
    doc['masters']=[x for x in doc['masters'] if x['id'].startswith('empire-grace')]
    for m in doc['masters']:
        for part in m['parts']:shutil.copy(root/part,folder)
    (folder/'catalog.json').write_text(json.dumps(doc))
    db=folder/'label.sqlite'
    rows=lom_music_label.act({'action':'list'},db)['masters']
    assert len(rows)==13
    (folder/'catalog.json').unlink()
    for row in rows:
        d=lom_music_label.act(dict(action='get',id=row['id']),db)
        assert hashlib.sha256(base64.b64decode(d['data'].split(',')[1])).hexdigest()==row['sha256']
    print('Verified database-only label retrieval',len(rows))
