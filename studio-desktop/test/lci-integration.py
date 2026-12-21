"""Run the original strict JSON Schema corpus and exercise real SQLite/Kaiso round trips."""
from copy import deepcopy
import json
from pathlib import Path
import tempfile
from jsonschema import Draft202012Validator
import lom_lci as l
from lom import Engine

schema=l.SPEC['json_schema']
Draft202012Validator.check_schema(schema)
examples={e['id']:e['instance'] for e in l.SPEC['examples']}
def strict(row):
    return Draft202012Validator(dict(schema,**{'$ref':'#/$defs/'+row['type']+'.strict'}))

def reject(fn,*args):
    try:fn(*args)
    except ValueError:return
    raise AssertionError('Accepted invalid data')

for record in l.SPEC['control_catalog']+l.SPEC['profiles']:
    strict(record).validate(record)
    l.validate_record(record)
for row in examples.values():
    strict(row).validate(row)
    l.validate_record(row)
    bad=dict(row,bogus_field=1)
    assert not strict(row).is_valid(bad)
    reject(l.validate_record,bad)
for test in l.SPEC['acceptance_tests']['executable_schema_tests']:
    case=test['executable']
    row=deepcopy(examples[case['base_example']])
    edits=case['mutation']
    for path,value in edits.get('set',{}).items():
        *parents,key=path.split('.')
        child=row
        for part in parents:child=child[part]
        child[key]=value
    for key in edits.get('remove',[]):del row[key]
    assert case['expect']=='invalid' and not strict(row).is_valid(row),test['id']
    reject(l.validate_record,row)
print('22 strict examples, 22 unexpected field checks, 12 supplied negatives passed')

with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/'lci.sqlite'
    engine=Engine(path)
    doc=dict(format='lightek.studio',version=1,title='Offline records',duration=3,actors=[],lines=[],
             shots=[dict(id='master',target='both',focal=35)])
    group=dict(schema=l.VERSION,records=list(examples.values()))
    original=engine.action(dict(action='import',document=dict(doc,lci=group)))['project']
    def call(action,**kw):
        return engine.action(dict(action=action,project=original['id'],revision=1,**kw))
    assert call('lciSchema')['definition']==l.SPEC
    assert call('open')['document']['lci']==group
    with engine.connect() as db:
        assert db.execute("select count(distinct object_type) from lom_properties where schema_id=?",(l.VERSION,)).fetchone()[0]==102
        assert db.execute("select count(*) from edges where relation='lci.evidence_refs'").fetchone()[0]>0
    help=call('kaisoHelp')
    assert call('query',type='lci.core.Provenance')['objects']
    assert any('router' in r['profiles'] for r in help['securityReview'])
    assert len(call('query',type='lci.network.NetworkDevice')['objects'])==1
    assert any(x['id']=='lci.cap.iot.assess_baseline' for x in help['securitySuggestions'])
    router=examples['ex-router']
    node=dict(id='base',type='Project.Source',params=dict(project=original['id'],commit=original['head']),inputs={})
    edit=dict(id='router',type=router['type'],params=dict(id=router['id'],role='switch'),inputs=dict(project='base'))
    out=dict(id='result',type='Production.Output',params=dict(title='Review'),inputs=dict(scene='router'))
    graph=dict(version=1,name='SecurityReview',nodes=[node,edit,out],output='result')
    source=call('syncKaiso',graph=graph)['program']
    assert '.switch' in source and call('syncKaiso',program=source)['graph']==graph
    preview=call('previewProgram',mode='new',program=source)
    saved=call('applyProgram',mode='new',program=source,receipt=preview['receipt'])['project']
    reopened=Engine(path).action(dict(action='open',project=saved['id']))['document']
    assert reopened['lci']['records'][2]==dict(router,role='switch')
    assert call('open')['document']['lci']['records'][2]['role']=='router'
    print('SQLite registry, typed query, references, discovery, Kaiso edit and reopen passed')
