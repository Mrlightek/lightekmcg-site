"""Exercise the shipped source, local edits and cross-project reuse offline."""
import json
from pathlib import Path
import subprocess
import tempfile

import lom

with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / 'studio.sqlite'
    def act(action, **params):
        return lom.act(dict(action=action, **params), path)
    entries = act('studioOriginals')['originals']
    key = next(x['id'] for x in entries if x['label']=='Granny-Ears')
    src = act('openOriginal', id=key)['project']
    assert act('openOriginal', id=key)['project']==src
    objects = act('query', project=src['id'], type='Stage.Object')['objects']
    item = next(x for x in objects if 'Granny' in x['name'])
    blank = json.loads(subprocess.check_output(['node','--input-type=module','-e',
        "import {blankProject} from './web/project.mjs';console.log(JSON.stringify(blankProject()))"]))
    dst = act('import', document=blank)['project']
    args = dict(project=dst['id'],revision=dst['revision'],sourceProject=key,
                sourceCommit=src['head'], sourceObject=item['id'], sourceVersion=item['version'])
    preview = act('previewReuse',**args)
    assert act('open',project=dst['id'])['document']==blank
    subprocess.run(['node','--input-type=module','-e',
        "import fs from 'node:fs';import {readProject} from './web/project.mjs';readProject(JSON.parse(fs.readFileSync(0)))"],
        input=json.dumps(preview['document']).encode(),check=True)
    saved = act('reuse',newId=preview['newId'],**args)
    assert saved['document']==preview['document']
    copied = act('query',project=dst['id'],type='Stage.Object')['objects'][0]
    assert act('inspect',project=dst['id'],object=copied['id'])['lineage'][0]['source_object']==item['id']
    assert act('open',project=dst['id'])['document']==saved['document']
    assert act('undo',project=dst['id'],revision=saved['project']['revision'])['document']==blank
    assert act('openOriginal',id=key)['project']==src
    print('Offline install, duplicate prevention, preview, Studio validation, pinned reuse, reopen and undo passed.')
