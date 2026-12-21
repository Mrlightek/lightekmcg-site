"""Run through real Kaiso, the local native worker and LOM publication."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_jobs
import lom
from film.engine_registry import ENGINES


def exercise(root):
    root.mkdir(exist_ok=True)
    engine=lom.Engine(root/'test.db')
    script="""Title: Breakwater

EXT. PIER - DAWN

Mara waves.
Jo walks.

MARA
The sea is singing.

JO
It's calling us home.
"""
    doc=dict(format='lightek.studio',version=1,title='Breakwater',duration=4,actors=[],lines=[],
             shots=[dict(id='master',focal=35,target='both')],planning=dict(script=script,notes='',casting={}))
    p=engine.action(dict(action='import',document=doc))['project']
    def invoke(program):
        return engine.action(dict(action='intelligenceRun',project=p['id'],revision=p['revision'],program=program))['result']
    job=invoke('Nevaeh.produce3D()')
    folder=film_jobs.folder_for(engine,job)
    print(folder,flush=True)
    while job['job'] in film_jobs.RUNNING:
        time.sleep(1)
    result=invoke('Nevaeh.filmResult(job: "'+job['job']+'")')
    assert result['status']=='completed',result
    receipt=result['receipt']
    assert set(receipt['engines'])==set(ENGINES) and len(ENGINES)==14
    assert len(receipt['shots'])==3 and receipt['project']['id']!=p['id']
    cut=engine.action(dict(action='open',project=receipt['project']['id']))['document']
    assert cut==json.loads((folder/'episode.ltkcut').read_text())
    assert engine.action(dict(action='open',project=p['id']))['document']['planning']['script']==script
    scenes=[c['scene'] for c in cut['clips']]
    assert all(len(s['stage3d']['objects'])==2 for s in scenes)
    assert scenes[0]['stage3d']['objects'][1]['blocking']
    assert scenes[1]['lines'][0]['text']=='The sea is singing.'
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(folder/'master.mp4')]))['streams']
    assert {s['codec_type'] for s in streams}=={'video','audio'}
    assert int(next(s for s in streams if s['codec_type']=='video')['nb_frames'])==receipt['frames']
    print('PASS',receipt['frames'],receipt['engines'])


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        exercise(Path(sys.argv[1] if sys.argv[1:] else tmp))
