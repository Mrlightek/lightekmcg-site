"""Exercise the Mac review's real database flow with an isolated shelf."""
from tempfile import TemporaryDirectory
from pathlib import Path
from lom import Engine

with TemporaryDirectory() as temp:
    engine=Engine(Path(temp)/'db.sqlite')
    original=engine.action(dict(action='openOriginal',id='3ac08232-7964-43d7-9498-b4c85c04853b'))['project']
    copy=engine.action(dict(action='fork',project=original['id'],revision=original['revision'],title='Granny · Mac editing review'))['project']
    def call(action,**args):
        return engine.action(dict(action=action,project=copy['id'],revision=copy['revision'],**args))
    graph=call('readGraph')['graph']
    turn=next(n for n in graph['nodes'] if n['id']=='turn')
    assert turn['params']['scale']==4
    turn['params']['scale']=-9
    code=call('syncKaiso',graph=graph)['program']
    assert 'let turn = scene.link(scale: -9,' in code
    args=dict(graph=graph,mode='update')
    preview=call('previewGraph',**args)
    saved=call('applyGraph',receipt=preview['receipt'],**args)
    reopened=engine.action(dict(action='open',project=copy['id']))
    assert reopened['project']['head']==saved['project']['head']!=copy['head']
    assert reopened['document']['lomComposition']['program']==code
    assert reopened['document']['stage3d']['frameLinks'][0]['scale']==-9
    assert engine.action(dict(action='open',project=original['id']))['project']['head']==original['head']
    print('Reopened changed rig. Original intact.')
