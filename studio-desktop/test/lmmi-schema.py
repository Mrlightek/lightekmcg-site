"""Check registry parity, typed relationships and existing LOM revision storage."""
import tempfile
from pathlib import Path
from lom import Engine
from lom_procedure import language_help
from lom_multimedia import TYPES, VERSION, params, apply, validate

def invalid(fn):
    try:fn()
    except ValueError:return
    raise AssertionError('Accepted an invalid multimedia value')

with tempfile.TemporaryDirectory() as tmp:
    engine=Engine(Path(tmp)/'test.db')
    doc=dict(format='lightek.studio',version=1,title='Plan',actors=[],lines=[],duration=3,
             shots=[dict(id='master',target='both',focal=35)])
    methods=language_help()['methods']
    for kind,obj in TYPES.items():
        assert methods[obj['selector']]['fields']==obj['props']
        if not obj['adapter']:doc=apply(doc,kind,{},obj['selector'])
    doc=apply(doc,'LMMI.Note',dict(pitch=72,instrumentId='lmmiInstrument',compositionId='lmmiComposition'),'lmmiNote')
    record=engine.action(dict(action='import',document=doc))['project']
    def call(action,**kw):
        return engine.action(dict(action=action,project=record['id'],revision=record['revision'],**kw))
    assert call('open')['document']==doc
    assert len(call('query',type='LMMI.Note')['objects'])==1
    assert call('kaisoHelp')['objects']['LmmiNote']['members']['pitch']['value']==72
    with engine.connect() as db:
        assert db.execute("select count(*) from edges where relation='referencesSpecification'").fetchone()[0]==2
        assert db.execute('select count(*) from lom_properties where schema_id=?',(VERSION,)).fetchone()[0]==243
    for kind,p in [('Sequence',dict(timecode='drop')),('Instrument',dict(lowKey=65)),
                   ('Edit',dict(inFrame=33)),('Master',dict(container='webm',codec='prores')),
                   ('Note',dict(pitch=129)),('Score',dict(bpm=float('nan')))]:
        invalid(lambda:params('LMMI.'+kind,p))
    invalid(lambda:validate(apply(doc,'LMMI.Note',dict(instrumentId='lmmiComposition'),'lmmiNote')))
    assert params('LMMI.Sequence',dict(timecode='drop',fpsNumerator=30000,fpsDenominator=1001))
    print('LMMI catalog, specification objects, edges, constraints and reopen passed.')
    legacy=apply(dict(format='lightek.studio'),'LMMI.Note',{},'first')
    legacy['lmmi']['schema']='lmmi.multimedia/1.0'
    values=legacy['lmmi']['specifications'][0]['values']
    del values['instrumentId'],values['compositionId']
    validate(legacy)
    revised=apply(legacy,'LMMI.Note',dict(pitch=64),'first')
    assert 'instrumentId' not in values and revised['lmmi']['schema']==VERSION
    validate(revised)

import json
fixtures=json.loads(Path('schemas/audio_voice/lmmi_v2_fixtures.json').read_text())
for fixture in fixtures['fixtures'].values():
    for entry in fixture['objects'].values():
        kind='LMMI.'+entry['type_id'].split('.')[-1]
        fields={field['source']:key for key,field in TYPES[kind]['props'].items() if 'source' in field}
        params(kind,{fields[k]:v for k,v in entry['properties'].items()})
invalid(lambda:params('LMMI.SeparationResult',dict(timeFreqMask=[[1,2]])))
invalid(lambda:params('LMMI.RoomEnvironment',dict(freqResponseCurve=[[500,1],[300,0]])))
invalid(lambda:params('LMMI.VocalTractFilter',dict(formantsHz=[400,300])))

for kind,field,value in [('Vocal','expression',1.1),('Acoustic','duckDb',25),
                         ('Musical','answer',-1),('Visual','push',.4),('Production','ceiling',0)]:
    invalid(lambda:params('LMMI.'+kind+'Intelligence',{field:value}))
previous=dict(format='lightek.studio',lmmi=dict(schema='lmmi.multimedia/1.5',specifications=[]))
validate(previous)
updated=apply(previous,'LMMI.ProductionIntelligence',dict(targetRms=-20),'finish')
validate(updated)
assert previous['lmmi']==dict(schema='lmmi.multimedia/1.5',specifications=[])
assert updated['lmmi']['schema']==VERSION

for bad in [[-1],[85],[60.2],[True],[60]*129]:
    invalid(lambda:params('LMMI.VocalIntelligence',dict(melody=bad)))

# Synthetic PCM fixture exercises the recording path without an external voice service.
import base64, io, wave
data=io.BytesIO()
with wave.open(data,'wb') as wav:
    wav.setparams((1,2,16000,0,'NONE','none'))
    wav.writeframes(bytes(32000))
take=dict(id='v1',audio='data:audio/wav;base64,'+base64.b64encode(data.getvalue()).decode(),
          duration=1,cues=[dict(value='D',start=.1,end=.7),dict(value='A',start=.7,end=.9)])
scene=dict(format='lightek.studio',duration=2,lines=[dict(id='line1',text='Hello',active='v1',takes=[take])])
def bind_recording():
    return apply(scene,'LMMI.GlottalPhonationModel',dict(text='Hello',recordedLine='line1',start=0),'cue')
bound=bind_recording()['lmmiTakes']['cue']
assert bound['phones']==[['pau',1600],['aa',11200],['m',14400],['pau',16000]]
take['lmmi']=dict(reviewOnly=True)
invalid(bind_recording)
del take['lmmi']
take['cues'][1]['start']=.6
invalid(bind_recording)

from dialogue.sustain import sustain
from dialogue.lmmi_take import performance
original=performance('Come darling, dance with me.',160,154,'trinidadElder','warm')
assert sustain(original,[]) is original
invalid(lambda:sustain(original,[20]))
for holds in [[False],[-1],[2001],[1]*129]:
    invalid(lambda:params('LMMI.GlottalPhonationModel',dict(holdMs=holds)))
sung=sustain(original,[100,150,0,130,0,340])
assert sung['phones'][-1][1]>original['phones'][-1][1]
assert all(a[1]<b[1] for a,b in zip(sung['phones'],sung['phones'][1:]))
assert [x[0] for x in sung['phones']]==[x[0] for x in original['phones']]
