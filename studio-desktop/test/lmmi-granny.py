"""Exercise the built-in character, Kaiso and LOM in an isolated Studio library."""
import tempfile
from pathlib import Path
from lom import Engine

with tempfile.TemporaryDirectory() as folder:
    engine=Engine(Path(folder)/'granny.db')
    original=engine.action(dict(action='openOriginal',id='93d19cb8-50c9-5d43-8f4b-7c1f9e54b162'))['project']
    def call(action,**kwargs):
        return engine.action(dict(action=action,project=original['id'],revision=original['revision'],**kwargs))
    program=f"""func GrannyStudy() {{
    let original = LOM.project(project: "{original['id']}", commit: "{original['head']}")
    let rig = Granny.lmmiPerformance(clipRate: 0.8)
    let shot = rig.lmmiLens(focal: 65)
    let stage = shot.lmmiLighting(keyAzimuth: -45, rimGain: 36)
    let score = stage.lmmiScore(music: .enabled, bpm: 92, musicGain: 0.25)
    let style = score.lmmiGenreModel(genre: .calypso)
    let beat = style.lmmiStoryBeat(intent: .recognition)
    let film = beat.output(title: "Granny study")
    return film
}}"""
    state=call('syncKaiso',program=program)
    args=dict(mode='new',graph=state['graph'])
    preview=call('previewGraph',**args)
    result=call('applyGraph',receipt=preview['receipt'],**args)
    saved=engine.action(dict(action='open',project=result['project']['id']))['document']
    assert saved['stage3d']['keyAzimuth']==-45 and saved['stage3d']['rimGain']==36
    assert next(o for o in saved['stage3d']['objects'] if o['id']=='granny')['clipRate']==.8
    assert saved['music'] and saved['bpm']==92 and saved['musicGain']==.25
    assert all(s['focal']==65 for s in saved['shots'])
    assert saved['lmmi']['specifications'][0]['values']['genre']=='calypso'
    assert call('open')['project']['head']==original['head']
    print('Granny rig, lens, lights, score and two plans saved and reopened. Original unchanged.')
