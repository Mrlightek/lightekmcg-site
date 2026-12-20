"""Exercise compatibility and timing without loading a production character."""
from nevaeh_director import veranda
from lom_procedure import case_table, language_help
import lom_styles
import copy

actor=dict(id="granny",kind="character",clip=0,
           filmExpressions={"Lid L":[dict(time=t,value=v) for t,v in [(1.88,0),(2,1),(2.25,0)]]},
           rig=dict(nodes=[dict(name="Head")],clips=[dict(channels=[
               dict(path="rotation",node=0,times=[0,.6,.72,3],values=[[0,0,0,1]]*4)])]))
src=dict(duration=3,shots=[{}],stage3d=dict(objects=[actor]))
for recipe in lom_styles.DOMAINS['music']:
    options=dict(melody=[60]*16,arrangement=recipe)
    old=veranda(src,options)
    assert old['duration']==3 and 'backdrop' not in old['stage3d']
    assert old==veranda(src,dict(options,edition=1))
    new=veranda(src,dict(options,edition=2))
    assert new['duration']==6 and new['scorePattern']['voicing']==recipe
    assert new['stage3d']['backdrop']=='coast' and len(new['stage3d']['objects'])<=24
    assert [x['time'] for x in new['stage3d']['objects'][0]['filmExpressions']['Lid L']]==[3.18,3.30,3.55]
    assert src['duration']==3 and len(src['stage3d']['objects'])==1
lom_styles.LOOKS['rainy_morning']=copy.deepcopy(lom_styles.LOOKS['blue_hour'])
try:
    assert case_table('productionStyle','style')['rainyMorning']=='rainy_morning'
    assert language_help()['methods']['productionStyle']['enums']['style']['rainyMorning']=='rainy_morning'
finally:
    del lom_styles.LOOKS['rainy_morning']
print('Both editions, timing, source isolation and registry extension passed.')

# Verify source pins are resolved from the destination store on first open.
import tempfile
from pathlib import Path
import lom
import production_shelf as shelf
from lom_procedure import Parser

with tempfile.TemporaryDirectory() as folder:
    engine=lom.Engine(Path(folder)/'studio.sqlite3')
    key=next(iter(shelf.VERANDA))
    opened=engine.action(dict(action='openOriginal',id=key))['project']
    assert engine.action(dict(action='openOriginal',id=key))['project']==opened
    project=engine.action(dict(action='open',project=key))['document']
    composition=project['lomComposition']
    assert Parser(composition['program']).parse()==composition['graph']
    assert composition['graph']['nodes'][0]['params']['commit']==opened['origin_commit']
    assert project['duration']==6 and project['scorePattern']['voicing']=='intimate'
    assert project['stage3d']['backdrop']=='coast'
print('Fresh Studio originals installation and source pin passed.')
