"""Check the bundled readings against the aggregate profile, offline."""
import base64
import json
from pathlib import Path
import tempfile
import wave
from dialogue.lmmi_cadence import measure

profile=json.loads(Path('dialogue/tt-cadence.json').read_text())
takes=json.loads(Path('dialogue/granny-take.json').read_text())
with tempfile.TemporaryDirectory() as folder:
    for take in takes:
        if take['accent']!='trinidadElder':continue
        assert take['cadence']==profile
        old=next(x for x in takes if x['accent']=='trinidadEnglish' and x['emotion']==take['emotion'])
        assert old['phones']!=take['phones']
        assert old['pcm']!=take['pcm']
        file=Path(folder)/'synthetic.wav'
        with wave.open(str(file),'wb') as wav:
            wav.setparams((1,2,take['rate'],0,'NONE','none'))
            wav.writeframes(base64.b64decode(take['pcm'],validate=True))
        stats=measure(file)
        assert abs(stats['registerHz'][1]-profile['registerHz'])<12
        print(take['emotion'],stats)
