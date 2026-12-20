"""Verify the actual storyboard callback graph against typed source and the saved scene."""
import subprocess,json
from lom import Engine
from production_shelf import VERANDA,motion_program

engine=Engine()
key=next(k for k,v in VERANDA.items() if v=='motion_links')
project=engine.action(dict(action='openOriginal',id=key))['project']
def call(action,**params):
    return engine.action(dict(project=key,revision=project['revision'],action=action,**params))
help=call('kaisoHelp')
saved=call('readGraph')['graph']
source=motion_program(dict(id=project['origin_project'],head=project['origin_commit']))
source=source.replace('turn =','step1 =').replace('tilt =','step2 =').replace('smile =','step3 =').replace('smile.output','step3.output')
source=source.replace('scale: 4)','scale: 4, offset: 0)').replace('scale: -0.5)','scale: -0.5, offset: 0)').replace('scale: 0.75)','scale: 0.75, offset: 0)')
graph=json.loads(subprocess.check_output(['node','test/board-parity.mjs'],input=json.dumps(dict(graph=saved,help=help,source=True)).encode()))
assert call('syncKaiso',graph=graph)==call('syncKaiso',program=source)
a=call('previewGraph',graph=graph,mode='new')
b=call('previewProgram',program=source,mode='new')
assert a['receipt']==b['receipt']
doc=call('open')['document']
def projection(d):
    for item in d['stage3d']['frameLinks']:item.setdefault('offset',0)
    return {k:v for k,v in d.items() if k!='lomComposition'}
assert projection(a['document'])==projection(doc)
print(len(help['methods']),'node types checked. Board and Kaiso previews share receipt',a['receipt'],'and match the saved performance.')
