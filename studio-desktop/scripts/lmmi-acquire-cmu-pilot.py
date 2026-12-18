#!/usr/bin/env python3
"""Acquire bounded, pinned CMU Haitian mirror pilot for quarantine, not training."""
import argparse, json, hashlib, subprocess, sys
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlparse
import wave
DATASET='phatjmo/cmu_haitian'
REVISION='da8aec66f8ecb3dc78944503a1e57b8b4d87e6f5'
def read_url(url,limit):
    with urlopen(url,timeout=30) as r:
        x=r.read(limit+1)
    if len(x)>limit: raise ValueError('Download exceeds pilot limit')
    return x
def acquire(out):
    out.mkdir(parents=True,exist_ok=False)
    notice=read_url(f'https://huggingface.co/datasets/{DATASET}/resolve/{REVISION}/README.md',65536)
    if b'Carnegie Mellon University' not in notice or b'## License' not in notice: raise ValueError('Expected CMU notice')
    (out/'cmu-notice.md').write_bytes(notice)
    rows=json.loads(read_url('https://datasets-server.huggingface.co/rows?dataset=phatjmo%2Fcmu_haitian&config=default&split=train&offset=0&length=10',262144))['rows']
    if len(rows)!=10 or [r['row_idx'] for r in rows]!=list(range(10)):raise ValueError('Unexpected dataset response')
    paths=[]
    for row in rows:
        url=row['row']['audio'][0]['src']
        u=urlparse(url)
        if u.scheme!='https' or u.hostname!='datasets-server.huggingface.co' or f'/{DATASET}/--/{REVISION}/' not in u.path:raise ValueError('Unexpected dataset revision or audio endpoint')
        path=out/f'cmu-{row["row_idx"]}.wav'
        path.write_bytes(read_url(url,6_000_000))
        with wave.open(str(path)) as w:
            if w.getnchannels()!=1 or w.getsampwidth()!=2 or w.getnframes()>w.getframerate()*60:raise ValueError('Unsupported pilot WAV')
        paths.append(path)
    subprocess.run([sys.executable,str(Path(__file__).with_name('lmmi-audit-acoustic-source.py')),'--notice',str(out/'cmu-notice.md'),'--output',str(out/'audit.json'),*map(str,paths)],check=True)
    audit=json.loads((out/'audit.json').read_text())
    audit.update({'dataset':DATASET,'revision':REVISION,'split':'train','rows':list(range(10)),
       'transcript_sha256':[hashlib.sha256(r['row']['transcription'].encode()).hexdigest() for r in rows]})
    (out/'audit.json').write_text(json.dumps(audit,indent=2)+'\n')
    # Local-only transcript handoff; not reviewed labels or speaker metadata.
    clips=[{'id':f'cmu-train-{row["row_idx"]}','path':path.name,
            'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),
            'language':'ht-native','text':row['row']['transcription']}
           for row,path in zip(rows,paths)]
    (out/'alignment-input.json').write_text(json.dumps({'version':1,'clips':clips},ensure_ascii=False)+'\n')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path)
    acquire(p.parse_args().output)
