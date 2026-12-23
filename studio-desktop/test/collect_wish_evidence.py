"""Collect real job evidence only; no placeholder delivery on failed production."""
import hashlib
import json
from pathlib import Path
import shutil
import sys

root,out=map(Path,sys.argv[1:])
out.mkdir(parents=True,exist_ok=True)
mapping={
    'granny':('portrait.png','master.mp4','portrait.ltkstudio','take.ltkstudio'),
    'episode':('master.mp4','episode.ltkcut','timeline.otio','preview.png'),
}
report={}
for wish,files in mapping.items():
    for job in sorted((root/wish/'film-jobs').glob('*')):
        target=out/wish/job.name
        target.mkdir(parents=True,exist_ok=True)
        completed=(job/'receipt.json').is_file()
        accepted=(job/'acceptance.json').is_file() and json.loads((job/'acceptance.json').read_text()).get('accepted') is True
        names=['job.json','receipt.json','acceptance.json','failure.json','worker.log','cycles-engine.log']
        if completed:names.extend(files)
        artifact={}
        for name in names:
            if not (job/name).is_file():continue
            p=target/name
            shutil.copyfile(job/name,p)
            with p.open('rb') as stream:sha=hashlib.file_digest(stream,'sha256').hexdigest()
            artifact[name]=dict(sha256=sha,bytes=p.stat().st_size)
        for log in job.glob('shot-*/cycles-engine.log'):
            path=target/(log.parent.name+'-cycles.log')
            shutil.copyfile(log,path)
        report[wish]=dict(completed=completed,accepted=accepted,job=job.name,artifacts=artifact)
(out/'deliveries.json').write_text(json.dumps(report,indent=2))
