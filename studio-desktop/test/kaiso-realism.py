"""Exercise the public LOM operations, not just the property validator."""
import json
from pathlib import Path
import subprocess
import tempfile
import lom
import lom_realism as r
import lom_procedure as k

def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError('invalid input accepted')

with tempfile.TemporaryDirectory() as temp:
    engine=lom.Engine(Path(temp)/'test.sqlite')
    def act(action,**kw):return engine.action(dict(action=action,**kw))
    d=json.loads(subprocess.check_output(['node','--input-type=module','-e',
        "import {blankProject} from './web/project.mjs';console.log(JSON.stringify(blankProject()))"]))
    d.update(stage3d=dict(objects=[],sky='#000000',floor='#ffffff',light=75))
    src=act('import',document=d)['project']
    with engine.connect() as db:
        assert db.execute('SELECT count(*),sum(animatable) FROM lom_properties WHERE schema_id=?',(r.VERSION,)).fetchone()[:]==(466,33)
    pin=json.dumps(dict(project=src['id'],commit=src['head']))
    rows=['workflow Studio {','let source = [LOM project: '+pin+'];',
          'let start = [source preset: {"name":"cinematic_stylized_granny"}];']
    previous='start'
    params={'JointLimit':{'joint':'jaw'},'Camera':{'focal_length':720},'LightRig':{'key_azimuth':-35},
            'AnimCurve':{'target':'Camera.focal_length','keys':[[0,85,0,0],[1,100,0,0]]}}
    for i,kind in enumerate(r.OBJECTS):
        selector=k.TYPES['Realism.'+kind][0]
        rows.append('let n%d = [%s %s: %s];'%(i,previous,selector,json.dumps(params.get(kind,{}))))
        previous='n'+str(i)
    program='\n'.join(rows+['let finished = ['+previous+' output: {"title":"Test"}];','return finished;','}'])
    request=dict(project=src['id'],revision=1,mode='new',program=program)
    trial=act('previewProgram',**request)
    assert trial['warnings'] and len(act('list')['projects'])==1
    assert k.Parser(trial['program']).parse()==trial['graph']
    reject(lambda:act('applyProgram',receipt='wrong',**request))
    result=act('applyProgram',receipt=trial['receipt'],**request)
    key=result['project']['id']
    doc=act('open',project=key)['document']
    assert doc==trial['document'] and doc['shots'][0]['focal']==720 and doc['stage3d']['keyAzimuth']==-35
    assert len(doc['realism']['components'])==35 and act('open',project=src['id'])['document']==d
    assert len([t for t in act('query',project=key)['types'] if t['type'].startswith('Realism.')])==35
    curve=act('query',project=key,type='Realism.AnimCurve')['objects'][0]
    assert any(x['relation']=='animates' for x in act('inspect',project=key,object=curve['id'])['relationships'])
    subprocess.run(['node','--input-type=module','-e',
        "import fs from 'node:fs';import {readProject} from './web/project.mjs';readProject(JSON.parse(fs.readFileSync(0)))"],
        input=json.dumps(doc).encode(),check=True)
    change=dict(project=key,revision=1,mode='update',program=program.replace('"focal_length": 720','"focal_length": 100'))
    preview=act('previewProgram',**change)
    edited=act('applyProgram',receipt=preview['receipt'],**change)
    assert edited['document']['shots'][0]['focal']==100
    assert act('undo',project=key,revision=2)['document']==doc
    assert act('redo',project=key,revision=3)['document']==edited['document']
    for kind,fields in [('Scene',{'fps':23}),('Scene',{'seed':True}),('Scene',{'resolution':[200]}),
                        ('FaceTissueStack',{'habit_weights':{'smile':2}}),('Camera',{'f_stop':float('nan')}),
                        ('HairMaterial',{'coat':2}),('Light',{'ies_asset':'anything'})]:
        reject(lambda:r.component(kind,fields,[]))
    for target in ('Eye.sclera_color','Camera.sensor_width','missing.x'):
        reject(lambda:r.validate(r.apply(doc,'AnimCurve',{'target':target})['realism']))
    reject(lambda:r.validate(r.apply(doc,'AnimCurve',{'keys':[[0,10,0,0],[0,22,0,0]]})['realism']))
    print('Passed schema, 35 selectors, preset, preview, receipt, graph, SQLite, editor, curve edge, update, undo, redo and invalid values.')
