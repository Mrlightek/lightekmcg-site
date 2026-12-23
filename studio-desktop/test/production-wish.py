"""WDD admission and selected renderer are derived from real deliverable inputs."""
import base64
import json
import os
import subprocess
from pathlib import Path
import sys
import tempfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom
from film.episode import plan
from film.production_admission import portrait_frames,portrait_scratch,episode_scratch,MIB


def reject(fn,*args):
    try:fn(*args)
    except ValueError:return
    raise AssertionError('Expected production admission failure')


def exercise():
    from xml.etree import ElementTree as ET
    from film.cycles_standalone import write_light
    lighting=ET.Element('cycles')
    fixture=write_light(lighting,dict(id='softbox',position=[0,0,2],target=[0,0,0],size=4,color=[1,1,1],power=40))
    assert fixture.get('use_camera')=='false' and fixture.get('use_mis')=='true'
    assert fixture.get('strength')=='160 160 160'
    # Real mono PCM bytes, not the generic project's nominal duration.
    take=dict(rate=24000,pcm=base64.b64encode(bytes(24000*2)).decode())
    frames=portrait_frames(take)
    assert frames==34
    assert portrait_scratch(frames,'cycles')<portrait_scratch(frames,'cycles-host')
    assert portrait_scratch(2*frames,'cycles')>portrait_scratch(frames,'cycles')
    assert portrait_scratch(frames,'cycles',True)==512*MIB
    reject(portrait_frames,dict(take,rate=0))
    reject(portrait_frames,dict(take,pcm=base64.b64encode(bytes(24000*2*20)).decode()))
    assert episode_scratch([(240,4)],'cycles')<episode_scratch([(240,1)],'cycles')
    assert episode_scratch([(240,4)],'cycles')<episode_scratch([(240,4)],'cycles-host')
    script=(Path(__file__).resolve().parents[1]/'examples/The-Other-Shore.fountain').read_text()
    with tempfile.TemporaryDirectory() as folder:
        engine=lom.Engine(Path(folder)/'test.db')
        doc=dict(format='lightek.studio',version=1,title='The Other Shore',duration=4,actors=[],lines=[],
            shots=[dict(id='master',focal=35,target='both')],planning=dict(script=script,notes='',casting={}))
        for selected,expected in ((None,'cycles'),('cycles-host','cycles-host')):
            src=json.loads(json.dumps(doc))
            if selected:src['planning']['renderer']=selected
            project=engine.action(dict(action='import',document=src))['project']
            with engine.connect() as db:
                row=engine.project(db,project['id'])
                result=plan(dict(engine=engine,db=db,row=row),production3D=True)
            assert result['renderer']==expected and result['revision']==project['revision']
            assert result['animationFPS']==6 and result['samples']==4
            assert engine.action(dict(action='open',project=project['id']))['document']==src
    with tempfile.TemporaryDirectory() as folder:
        env=dict(os.environ,HOME=folder)
        subprocess.run([sys.executable,'-c',
            'from film.managed import acquire_production; import subprocess,sys; l=acquire_production(); p=subprocess.Popen([sys.executable,"-c","import time; time.sleep(10)"],pass_fds=(l.fileno(),)); l.close(); bad=subprocess.run([sys.executable,"-c","from film.managed import acquire_production; acquire_production()"],capture_output=True); assert bad.returncode and b"Another Studio production render" in bad.stderr; p.terminate(); p.wait(); acquire_production().close()'],
            cwd=Path(__file__).resolve().parents[1],env=env,check=True)
    print('WDD · production frame budget, saved screenplay source, explicit renderer and cross-process lease passed')


if __name__=='__main__':exercise()
