import lom,lom_music_label as label
from tempfile import TemporaryDirectory
from pathlib import Path
with TemporaryDirectory() as folder:
 db=Path(folder)/'test'
 engine=lom.Engine(db)
 with engine.connect(True) as conn:
  src=engine.create(conn,dict(format='lightek.studio',version=1,title='Sample',actors=[],duration=6,shots=[dict(id='shot',target='both',focal=35)],lines=[]),'Baseline')
 p=dict(project=src['id'],sourceRevision=1,steps=[dict(kind='LMMI.Lens',values={'focal':57.5}),dict(kind='LMMI.Score',values={'bpm':115})])
 r=label.act(dict(action='toolEvaluate',**p),db)
 print(r['program'])
 target=label.act(dict(action='toolCopy',receipt=r['receipt'],**p),db)['project']
 assert target['id']!=src['id']
 with engine.connect() as conn:
  original=engine.materialize(conn,src)
  changed=engine.materialize(conn,engine.project(conn,target['id']))
 assert original['shots'][0]['focal']==35 and changed['shots'][0]['focal']==57.5 and changed['bpm']==115
 try:
  label.act(dict(action='toolCopy',receipt='stale',**p),db)
 except ValueError:pass
 else:raise AssertionError('Wrong receipt accepted')
 def run(action,**kw):return label.act(dict(action=action,workspace='university',**kw),db)
 home=run('toolHome')
 rev=home['revision']
 guide=run('toolGuide')
 assert len(guide['native'])==14
 for i,t in enumerate(guide['bindings']):
  result=run('toolRun',revision=rev,program=f'Nevaeh.lmmi.toolChain(tools: [{i+1}])')
  assert result['result']['steps'][0]['kind']==t['kind']
  assert (Path('web/lessons')/(t['kind'][5:]+'.mp4')).stat().st_size>1000
 program='Nevaeh.lmmi.buildCrown(seed: 274, key: 0.91, rim: 0.9, curl: 1.0)'
 recipe=run('toolRun',revision=rev,program=program)['result']
 assert recipe['seed']==274
 recipe.update(mouthSize=1.15,diademY=-2)
 for clip in ('Crown','SceneWorkflow'):
  assert (Path('web/lessons')/(clip+'.mp4')).stat().st_size>1000
 steps=p['steps']
 run('toolSave',revision=rev,portrait=recipe,steps=steps,name='Gallery')
 saved=run('toolHome')
 assert saved['film']['workshopRecipes']==[dict(name='Gallery',steps=steps)]
 assert saved['film']['crownPortrait']==recipe and saved['film']['workshopSteps']==steps
 for revision,changes in [(rev,{}),(saved['revision'],{'curl':99}),(saved['revision'],{'skin':'url'}),(saved['revision'],{'lidsX':19})]:
  try:run('toolSave',revision=revision,portrait=dict(recipe,**changes))
  except ValueError:pass
  else:raise AssertionError('Bad edit accepted')
 print('Tool course, Kaiso plans, Crown recipe and pinned scene copy passed')
