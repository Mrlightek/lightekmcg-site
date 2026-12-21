"""Per-character guidance and reusable style plans via the local LOM API."""
from copy import deepcopy
import tempfile
from pathlib import Path
import lom
import lom_realism as r
from lom_procedure import Parser


def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError('Expected validation failure')


base={'format':'lightek.studio','version':1,'title':'Cast study','duration':5,'actors':[],
      'lines':[],'shots':[{'id':'one','target':'both','focal':50}],'stage3d':{'objects':[]}}
anatomy=r.component('FaceAnatomy',{'neck_length':25,'head_to_body_height':.32},[])
block={'schema':r.VERSION,'components':[anatomy]}
for name,tag in [('granny','animated'),('auntie','animated'),('actor','realistic'),('guest','other')]:
    base['stage3d']['objects'].append(dict(id=name,kind='character',characterType=tag,
        realism=deepcopy(block),rig={'materials':[{'surfaceType':'silver','roughness':.61},
        {'surfaceType':'complexion','roughness':.75}]}))
warnings=r.check_cast(base)
assert warnings and all(x.startswith('actor · ') for x in warnings),warnings
preset=r.apply(base,'Preset',{'name':'cinematic_stylized_granny'})
assert not any('FaceAnatomy' in w for w in r.validate(preset['realism']))
bad=deepcopy(block)
bad['components'][0]['neck_length']=-100
reject(lambda:r.validate(bad,'animated'))
reject(lambda:r.apply_style(base,dict(bind='guest',characterType='anything')))
reject(lambda:r.apply_style(base,dict(bind='guest',groups=['hair'],overrides={'SkinMaterial':{'roughness':.1}})))
reject(lambda:r.apply_style(base,dict(bind=['granny','missing'])))
r._templates.cache_clear()
with tempfile.TemporaryDirectory() as tmp:
    def act(action,**kw):return lom.act(dict(action=action,**kw),Path(tmp)/'studio.db')
    source=act('import',document=base)['project']
    found=next(item for item in act('reusableObjects')['items'] if item['bind']=='granny')
    assert found['characterType']=='animated' and found['suggestedStyle']=='cinematic_stylized'
    source_args=dict(project=source['id'],revision=1)
    plan=act('planCharacterStyle',**source_args,params={'bind':['granny','auntie','actor'],'groups':['hair']})
    assert r._templates.cache_info().hits==1
    assert Parser(plan['program']).parse()==plan['graph']
    assert [x['style'] for x in plan['trace'][1]['effects']]==['cinematic_stylized','cinematic_stylized','photoreal']
    assert len(act('list')['projects'])==1
    result=act('applyGraph',**source_args,mode='new',graph=plan['graph'],receipt=plan['receipt'])
    saved=act('open',project=result['project']['id'])['document']
    assert saved==plan['document']
    people=saved['stage3d']['objects']
    assert [x['rig']['materials'][0]['roughness'] for x in people]==[.32,.32,.35,.61]
    assert all(x['rig']['materials'][1]['roughness']==.75 for x in people)
    assert people[3]==base['stage3d']['objects'][3]
    assert act('open',project=source['id'])['document']==base
    changed,_=r.apply_style(saved,{'bind':'granny','groups':['hair'],'overrides':{'HairMaterial':{'roughness':.7}}})
    assert changed['stage3d']['objects'][1:]==people[1:]
    assert people[0]['rig']['materials'][0]['roughness']==.32
    assert changed['stage3d']['objects'][0]['rig']['materials'][0]['roughness']==.7
    print('Mixed cast, advice, limits, template reuse, isolation, preview, commit and reopen passed')
