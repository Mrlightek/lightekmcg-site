"""Offline readings must survive host changes, including a missing speech provider."""
from unittest.mock import patch
from dialogue.lmmi_take import performance
from lom_multimedia import apply
import json, sys
from pathlib import Path
doc=json.loads(Path(sys.argv[1]).read_text())
cue=next(row for row in doc['lmmi']['specifications'] if row['kind']=='LMMI.GlottalPhonationModel')
performance.cache_clear()
takes=[]
with patch('subprocess.run',side_effect=AssertionError('Unexpected voice engine call')):
    for emotion in ['warm','quiet','neutral']:
        edited=apply(doc,cue['kind'],{'emotion':emotion},cue['id'])
        take=edited['lmmiTakes'][cue['id']]
        assert take['emotion']==emotion
        assert emotion!='warm' or take==doc['lmmiTakes'][cue['id']]
        takes.append(take['pcm'])
    assert len(set(takes))==3
assert cue['values']['emotion']=='warm'
for invalid in [{'actorId':'missing'},{'anticipationMs':-1},{'start':4.5}]:
    try:apply(doc,cue['kind'],invalid,cue['id'])
    except ValueError:continue
    raise AssertionError(invalid)
print('Three local readings verified. Invalid actor, timing and truncation rejected.')
