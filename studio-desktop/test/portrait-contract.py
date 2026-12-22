"""Offline contract and refusal checks, independent of the rendering host."""
import copy
import json
from pathlib import Path
import sys
import tempfile

import jsonschema

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import lom
import lom_lbi

def validate(value,kind):
    jsonschema.validate(value,{'$defs':lom_lbi.DEFS,'$ref':'#/$defs/'+kind},
                        format_checker=jsonschema.FormatChecker())

def check(folder):
    engine=lom.Engine(folder/'contract.db')
    doc=json.loads((root/'examples/Granny-Veranda.ltkstudio').read_text())
    def context(source):
        p=engine.action(dict(action='import',document=source))['project']
        return engine.action(dict(action='intelligenceRun',project=p['id'],revision=p['revision'],
                             program='Nevaeh.lbi.buildContextPack()'))['result']
    result=context(doc)
    validate(result,'result_ContextPack')
    pack=result['pack']
    validate(pack,'handoff_LMMI')
    agent=pack['ext']['studio.lightek:agent']
    validate(agent,'Agent')
    assert agent['id']==pack['payload_refs'][0]
    assert agent['ext']['studio.lightek:portraitBrief']==doc['portraitBrief']
    assert context(doc)['pack']['id']==pack['id']
    other=copy.deepcopy(doc)
    other['portraitBrief']['name']='Amara'
    assert context(other)['pack']['id']!=pack['id']
    other['portraitBrief']['realism']={'SkinMaterial':{'melanin':.66},'Eye':{'wetness':.74}}
    embedded=context(other)['pack']['ext']['studio.lightek:agent']['ext']['studio.lightek:portraitBrief']
    assert embedded==other['portraitBrief']
    for patch in [dict(realism={'Eye':{'wetness':2}}),dict(realism={'HairGroom':{'children_per_guide':501}}),
                  dict(realism={'SkinMaterial':{'age_spots':-.1}}),dict(realism={'Unknown':{}}),
                  dict(fictional=False),dict(voice={'clone':'person'}),dict(focal=999),
                  dict(voice=dict(doc['portraitBrief']['voice'],recordedLine='recording')),dict(text='')]:
        bad=copy.deepcopy(doc)
        bad['portraitBrief'].update(patch)
        try:context(bad)
        except ValueError:continue
        raise AssertionError(patch)
    print('PASS · fictional LBI agent, handoff, stable identities and invalid inputs')

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:check(Path(tmp))
