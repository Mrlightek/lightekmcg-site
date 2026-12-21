"""Exercise each registered signature, independent of optional rendering backends."""
import json,subprocess,tempfile
from pathlib import Path
from lom import Engine
from lom_procedure import MESSAGES

with tempfile.TemporaryDirectory() as tmp:
    engine=Engine(Path(tmp)/'catalog.sqlite')
    doc=dict(format='lightek.studio',version=1,title='Catalog',duration=3,actors=[],lines=[],
             shots=[dict(id='master',target='both',focal=50)])
    project=engine.action(dict(action='import',document=doc))['project']
    def call(action,**kw):
        return engine.action(dict(action=action,project=project['id'],revision=1,**kw))
    help=call('kaisoHelp')
    methods=help['methods']
    assert set(methods)==set(MESSAGES)
    pin=dict(project=project['id'],commit=project['head'])
    def node(selector,id,params,**inputs):
        return dict(id=id,type=methods[selector]['kind'],params=params,inputs=inputs)
    def graph(chain):
        return dict(version=help['graphVersion'],name='Catalog',nodes=chain+[node('output','film',dict(title='Study'),scene=chain[-1]['id'])],output='film')
    project_node=node('project','base',pin)
    obj=dict(pin,kind='Character.Instance',version='v',object='Granny')
    graphs=[graph([project_node,node('object','cast',obj),node('inherit','older',dict(overrides={}),base='cast'),
                   node('object','child',dict(obj,object='Child')),node('prepare','stage',dict(segment=0),story='base',granny='older',boy='child'),
                   node('environment','place',dict(recipe='castara',seed=23)),node('direct','directed',dict(profile='granny-opening'),scene='stage',environment='place')])]
    tested={n['type'] for n in graphs[0]['nodes']}
    ref=dict(bind='granny',category='stage',field='x')
    samples=dict(link=dict(source=ref,target=dict(ref,field='z'),scale=.25,offset=0),
        unlink=dict(target=ref),stageEdit=dict(category='stage',bind='granny',x=.2),style=dict(bind='granny',style='custom'),
        veranda=dict(melody=[60]*16,arrangement='intimate'),cover=dict(profile='granny-opening',lensScale=1),
        human=dict(object='granny',name='Granny',age=70),artistry=dict(object='granny',name='Granny'),
        perform=dict(object='granny'),contact=dict(object='granny',contact=None),retarget=dict(object='granny',motion={}),
        atmosphere=dict(center=[0,1,0],size=[3,3,3],color=[1,1,1],density=.5),location=dict(template='room'))
    for selector,m in methods.items():
        if m['kind'] in tested:continue
        chain=[project_node]
        if m['receiver']=='scene':chain.append(node('film','stage',{},project='base'))
        params=samples.get(selector)
        if params is None:params={k:m['choices'].get(k,['Head'])[0] for k in m['required']}
        chain.append(node(selector,'operation',params,**{m['receiver']:chain[-1]['id']}))
        if m['output']=='project':chain.append(node('film','bound',{},project='operation'))
        graphs.append(graph(chain))
    checked=[call('syncKaiso',graph=g) for g in graphs]
    subprocess.run(['node','test/board-parity.mjs'],input=json.dumps(dict(help=help,graph=graphs[0],graphs=graphs)).encode(),check=True)
    for state in checked:assert call('syncKaiso',program=state['program'])==state
    assert {n['type'] for g in graphs for n in g['nodes']}=={m['kind'] for m in methods.values()}
    assert call('open')['document']==doc
    print(len(methods),'registered operations round-tripped through the inspector, Kaiso source and LOM without committing.')
