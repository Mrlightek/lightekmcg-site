"""Fast checks for LBI portrait voice selection and landmark validation."""
import base64
import json
from pathlib import Path
import sys
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import lom_lbi
from film.portrait_landmarks import validate


class Fixture:
    def materialize(self,*args):
        return doc


def run():
    with patch('dialogue.lmmi_take.performance',side_effect=AssertionError('legacy voice')):
        result=lom_lbi.direct(dict(results={},engine=Fixture(),db=None,row=None))
    take=result['performanceTake']
    dry=result['lmmiTakes']['dialogue']
    assert dry['pcm']!=take['pcm']
    assert dry['phones']==take['phones']
    ticks=[0]+[end for _,end in take['phones']]
    assert all(a<b for a,b in zip(ticks,ticks[1:]))
    assert ticks[-1]*2==len(base64.b64decode(take['pcm'],validate=True))
    assert take['report']['truePeakDbtp']<0
    return take


doc=json.loads((ROOT/'examples/Granny-Veranda.ltkstudio').read_text())
brief=doc['portraitBrief']
recording=run()
assert recording['source']==brief['unit']['source'] and recording['region']=='en-US'
assert recording['cadence']['phrases']>0
brief['text']='Come nah, darling.'
synth=run()
assert synth['provider']=='LMMI vocal tract · en-tt' and 'source' not in synth
assert synth['pcm']!=recording['pcm']
brief['voice'].update(accent='trinidadEnglish',emotion='quiet')
assert run()['pcm']!=synth['pcm']
art=brief['artistry']
validate(art)
try:
    validate(dict(art,ratios=dict(art['ratios'],chin=.1)))
except ValueError:
    pass
else:
    raise AssertionError('Inverted facial proportions')
print('PASS recorded and generated LMMI portrait voices, mix, sample timing and landmark checks')

# Applying a new Kaiso cue on a saved portrait must not revert to the legacy provider.
with patch('dialogue.lmmi_take.performance',side_effect=AssertionError('legacy voice')):
    edited=lom_lbi.lmmi.apply(doc,'LMMI.GlottalPhonationModel',
        dict(brief['voice'],text=brief['text'],start=.12),'dialogue')
    assert edited['lmmiTakes']['dialogue']['provider'].startswith('LMMI ')
print('PASS edited portrait dialogue stays on LMMI')
