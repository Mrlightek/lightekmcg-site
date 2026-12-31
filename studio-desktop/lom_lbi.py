"""Local fictional character handoff. No population-to-appearance mappings."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import lom_multimedia as lmmi
from lom_realism import check, component

RAW=(Path(__file__).parent/'schemas/lbi_schema_v1.0.0.json').read_bytes()
SHA=hashlib.sha256(RAW).hexdigest()
VERSION='lbi/1.0.0'
SPEC=json.loads(RAW)
DEFS=SPEC['schemas']['$defs']

def register(db):
    db.execute('INSERT OR IGNORE INTO lom_schemas VALUES(?,?,?)',(VERSION,SHA,RAW.decode()))
    check(db.execute('SELECT digest FROM lom_schemas WHERE schema_id=?',(VERSION,)).fetchone()[0]==SHA,
          'LBI schema version conflict')

CONTROLS={
    'SkinMaterial':{'melanin','hemoglobin','age_spots','micro_normal_strength','periorbital_darkening'},
    'HairMaterial':{'grey_fraction','strand_radius'},
    'HairGroom':{'frizz'},
    'Eye':{'pupil_diameter','arcus_senilis','wetness'},
    'ExpressionModel':{'smile_au12','smile_au6_coupling'},
}

def validate_controls(values):
    check(type(values)==dict and values.keys()<=CONTROLS.keys(),'Invalid portrait controls.')
    for kind,fields in values.items():
        check(type(fields)==dict and fields.keys()<=CONTROLS[kind],'Unsupported portrait control.')
        component(kind,fields,[])

def context(ctx):
    doc=ctx['engine'].materialize(ctx['db'],ctx['row'])
    return context_for_document(doc)

def context_for_document(doc):
    b=doc.get('portraitBrief')
    check(type(b)==dict and set(b)-{'realism','artistry','unit','renderer'}=={'name','text','design','context','voice','focal','fictional'}
          and b['fictional'] is True,'Supply a fictional portrait brief.')
    check(b.get('renderer','cycles') in ('cycles','cycles-core','cycles-host'),'Select standalone or native Cycles core.')
    if 'artistry' in b:
        from film.portrait_landmarks import validate
        validate(b['artistry'])
    validate_controls(b.get('realism',{}))
    for k,n in [('name',48),('text',180),('context',240)]:
        check(type(b[k])==str and 0<len(b[k].strip())<=n,'Invalid '+k)
    d=b['design']
    check(type(d)==dict and set(d)=={'age','hair','wardrobe','face','complexion'}
          and d['hair'] in ('wrap','coils') and d['face'] in ('balanced','angular','rounded')
          and d['wardrobe'] in ('indigo','terracotta') and d['complexion'] in ('warm','deep')
          and type(d['age']) in (float,int) and 0<=d['age']<=1,'Unsupported portrait design.')
    check(type(b['voice'])==dict and set(b['voice'])=={'accent','emotion','pace','f0Hz'}
          and b['voice']['accent'] in ('trinidadEnglish','trinidadElder'),'Specify an original local voice.')
    check(type(b['focal']) in (int,float) and 65<=b['focal']<=90,'Choose a portrait lens from 65 to 90 mm.')
    ident=hashlib.sha256(json.dumps(b,sort_keys=True).encode()).hexdigest()
    ref='lbi:agent/'+ident
    route=next(h for h in SPEC['integration_contract']['handoffs'] if h['engine']=='LMMI')
    check(route['selector']=='lbi.buildContextPack' and route['engine'] in DEFS['enum_handoff']['enum'],
          'Missing multimedia handoff')
    pack=dict(id='lbi:pack/'+ident,type='ContextPack',version='1.0.0',revision=1,
              record_class='fictional',labels=[dict(text=b['name'],lang='en',script='Latn',kind='self',display='restricted')],
              description=b['context'],disclosure='restricted',recorded_at=datetime.now(timezone.utc).isoformat(),
              handoff=route['engine'],payload_refs=[ref],limitations=route['never']+['Fictional local performance only.'])
    check(set(DEFS['ContextPack']['required'])<=pack.keys(),'Incomplete handoff')
    agent={k:pack[k] for k in ('revision','version','record_class','labels','description','recorded_at','disclosure')}
    agent.update(id=ref,type='Agent',agent_kind='person',ext={'studio.lightek:portraitBrief':b})
    pack['ext']={'studio.lightek:agent':agent,'studio.lightek:schemaDigest':SHA}
    return dict(pack=pack)

def direct(ctx):
    handoff=ctx['results'].get('lbi.buildContextPack') or context(ctx)
    pack=handoff['pack']
    agent=pack['ext']['studio.lightek:agent']
    check(pack['payload_refs']==[agent['id']] and pack['handoff']=='LMMI','Unresolved agent.')
    b=agent['ext']['studio.lightek:portraitBrief']
    scene=dict(format='lightek.studio',duration=16,shots=[dict(id='camera')])
    scene=lmmi.apply(scene,'LMMI.Lens',dict(focal=b['focal']),'lens')
    from dialogue.lmmi_portrait import render
    mixed={}
    def synthesize(cue):
        data=render(cue,b)
        mixed.update(data['mixed'])
        return data['dry']
    scene=lmmi.apply(scene,'LMMI.GlottalPhonationModel',dict(b['voice'],text=b['text'],start=.12),'dialogue',voice_source=synthesize)
    lmmi.validate(scene)
    return dict(performanceTake=mixed,lbi=handoff,portraitBrief=b,lmmi=scene['lmmi'],lmmiTakes=scene['lmmiTakes'],focal=scene['shots'][0]['focal'])
