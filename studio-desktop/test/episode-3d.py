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


def exercise(root,renderer="cycles"):
    root.mkdir(exist_ok=True)
    engine=lom.Engine(root/'test.db')
    script=(Path(__file__).resolve().parents[1]/'examples/The-Other-Shore.fountain').read_text()
    doc=dict(format='lightek.studio',version=1,title='The Other Shore',duration=4,actors=[],lines=[],
             shots=[dict(id='master',focal=35,target='both')],planning=dict(script=script,notes='',casting={},renderer=renderer))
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
    assert receipt['renderer']==renderer
    assert set(receipt['engines'])==set(ENGINES)-({'Cycles'} if renderer=='cycles' else {'Cycles Standalone'})
    assert any('Cycles standalone' in s['renderer'] if renderer=='cycles' else 'optional local Blender' in s['renderer'] for s in receipt['shots'])
    assert len(receipt['shots'])==5 and receipt['project']['id']!=p['id']
    cut=engine.action(dict(action='open',project=receipt['project']['id']))['document']
    assert cut==json.loads((folder/'episode.ltkcut').read_text())
    assert engine.action(dict(action='open',project=p['id']))['document']['planning']['script']==script
    scenes=[c['scene'] for c in cut['clips'] if c['scene'].get('use3D')]
    assert all(len(s['stage3d']['objects'])==2 for s in scenes)
    for scene in scenes:
        for actor in scene['stage3d']['objects']:
            assert actor['characterType']=='realistic' and actor['realism']['components']
            assert actor['rig']['skins'] and 'eye-left-closure' in actor['filmExpressions']
            assert any(m.get('normalMap') for m in actor['rig']['materials'])
    assert 'mouth-open' in scenes[1]['stage3d']['objects'][0]['filmExpressions']
    assert scenes[0]['stage3d']['objects'][0]['blocking']
    assert scenes[1]['lines'][0]['text']=='Granny? Am I dead?'
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(folder/'master.mp4')]))['streams']
    assert {s['codec_type'] for s in streams}=={'video','audio'}
    video=next(s for s in streams if s['codec_type']=='video')
    assert (video['width'],video['height'],video['r_frame_rate'])==(1920,1080,'24/1')
    assert int(video['nb_frames'])==receipt['frames']==sum(c['outFrame'] for c in cut['clips'])
    assert receipt['animationFPS']==6
    assert receipt['delivery']['audioChannels']==2 and receipt['delivery']['audioRate']==48000
    assert receipt['delivery']['sha256']
    audio=next(s for s in streams if s['codec_type']=='audio')
    assert abs(float(audio['duration'])-receipt['frames']/24)<1/24
    (folder/'acceptance.json').write_text(json.dumps(dict(accepted=True,renderer=renderer,source=job['commit'],
        delivery=receipt['delivery'],frames=receipt['frames'],engines=receipt['engines']),indent=2))
    print('PASS',receipt['frames'],receipt['engines'])


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        exercise(Path(sys.argv[1] if sys.argv[1:] else tmp),sys.argv[2] if len(sys.argv)>2 else 'cycles')
